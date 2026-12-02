# Chess Hero — Production Operations, Backup & Disaster Recovery Runbook

## 1. Production Architecture Overview

```text
                    Internet
                       │
                       ▼
              Reverse Proxy / TLS (HTTPS + WSS)
                       │
          ┌────────────┴────────────┐
          ▼                         ▼
   Next.js Frontend          Express Backend + Socket.IO
   (port 3000)               (port 5000, SINGLE INSTANCE)
                                    │
                         ┌──────────┴──────────┐
                         ▼                     ▼
               Managed MongoDB Atlas      Python FastAPI ML Sidecar
                 (TLS + Auth)              (port 8001, private net)
                         │
                         ▼
                Encrypted Backups
```

### Multi-Instance Scaling Constraint (Phase 7/8 State)
- **Current Design**: `MatchmakingService`, `GameRoomManager`, and `TournamentService` locks store live clocks, socket mappings, and disconnect grace timers in backend process memory.
- **Requirement**: Deploy the Express + Socket.IO backend strictly as a **single instance** (`replicas: 1`) with TLS/WSS proxy sticky termination until Redis adapter + distributed locks are implemented in a future scaling phase.

---

## 2. Environment Setup & Configuration Validation

Reference template: [root `.env.example`](../.env.example). Never commit `.env` or `.env.local`.

### Startup Fail-Fast Rules (`backend/src/config/env.ts` & `ml/service/app.py`)
In `NODE_ENV=production` (or `ENVIRONMENT=production` for Python), services refuse to start if:
- `MONGODB_URI` is missing or invalid (`mongodb://` / `mongodb+srv://`).
- `JWT_SECRET` is missing, `< 32` characters, or matches known dev/default values.
- `FRONTEND_URL` is missing or uses plaintext `http://` (unless `ALLOW_HTTP_LOCALHOST=true` for local smoke testing).
- `ML_INTERNAL_SECRET` is missing, `< 24` characters, or matches dev defaults.

---

## 3. Deployment Targets & Commands

### Frontend (`frontend/`)
- **Build**: `npm --prefix frontend run build`
- **Start**: `npm --prefix frontend run start` (port `3000`)
- **Required Env**: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, `BACKEND_URL` (for `/api/*` rewrite if proxied)
- **HTTPS / Security Headers**: Enforced in `frontend/next.config.mjs` (CSP compatible with Stockfish `blob:` Web Worker, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `HSTS` in prod).

### Backend (`backend/`)
- **Build**: `npm --prefix backend run build`
- **Start**: `node dist/server.js` (port `5000`)
- **Networking**: Reverse proxy must forward HTTP + WebSocket upgrades (`Upgrade`, `Connection: upgrade`, `X-Forwarded-For`, `X-Forwarded-Proto`) over HTTPS/WSS.

### ML Microservice (`ml/`)
- **Install**: `pip install -r ml/requirements.txt`
- **Start**: `python -m uvicorn ml.service.app:app --host 0.0.0.0 --port 8001`
- **Model Artifacts**: Located under `ml/models/` (`production_status.json` checked on startup). If `NOT_READY`, service stays up cleanly and returns `predictionStatus: "NOT_READY"` so backend stays on Phase 10+11 deterministic fallback.
- **Isolation**: Keep `8001` on private VPC / Docker `internal` network only; never expose publicly.

### Managed MongoDB Setup
- Use MongoDB Atlas (or managed replica set) with TLS enforced, SCRAM-SHA-256 least-privilege app user (`readWrite` on `chess_academy` only), IP allowlist / VPC peering restricted to backend hosts, connection pool defaults (`maxPoolSize=20`, `minPoolSize=2`, `serverSelectionTimeoutMS=5000`), and `autoIndex: false` in production (sync indexes via CI/release step).

---

## 4. Health Checks & Observability

- `GET /api/health`: Combined dependency report returning HTTP `200` when API + MongoDB are healthy (even if `mlService` is `not_ready` or `unavailable`, since deterministic Phase 10+11 adaptive logic remains operational), or HTTP `503` if MongoDB is disconnected.
- `GET /api/health/live`: Fast process liveness probe (`200`).
- `GET /api/health/ready`: Readiness probe verifying MongoDB connection (`200` / `503`) plus ML fallback state.
- **ML Health**: Internal `GET http://127.0.0.1:8001/health`.

---

## 5. Structured Logs

Backend logs structured JSON lines (`timestamp`, `level`, `service`, `requestId`, `method`, `route`, `status`, `durationMs`, `errorType`) controlled by `LOG_LEVEL` (`info` default in prod).
- Every HTTP response returns `X-Request-Id`.
- Automatic redaction filters `password`, `token`, `cookie`, `secret`, `authorization`, `parentLinkCode`, and credentials inside `mongodb://` URIs.
- Complete request bodies and child PII are never logged.

---

## 6. Backup Strategy

> **Verification Note**: Live managed MongoDB Atlas automated cloud backups are deployment-dependent and must be enabled and verified during cloud provisioning. Local/CI verification tests DB connectivity and CRUD integrity (`db:verify`), not live cloud snapshots.

- **Frequency**: Continuous Point-in-Time Cloud Backup (oplog window) + automated daily snapshots.
- **Retention**: Daily snapshots kept `14` days; weekly snapshots kept `8` weeks (`56` days).
- **Location**: Encrypted cloud snapshots in a separate region/storage bucket from the primary cluster.
- **Pre-Migration Manual Snapshot (CLI)**:
  ```bash
  mongodump --uri="$MONGODB_URI" --archive="backups/chess_academy_$(date +%Y%m%d_%H%M%S).gz" --gzip
  ```

---

## 7. Restore Procedure & Recovery Testing

1. **Provision isolated staging/recovery DB** (never overwrite primary without verification).
2. **Restore archive or Atlas snapshot**:
   ```bash
   mongorestore --uri="$STAGING_MONGODB_URI" --archive="backups/<snapshot>.gz" --gzip --drop
   ```
3. **Rebuild / verify indexes & model health**:
   ```bash
   MONGODB_URI="$STAGING_MONGODB_URI" npm --prefix backend run db:verify
   ```
4. **Validate critical collections**: verify counts and referential integrity across `users`, `studentprofiles`, `games`, `puzzleattempts`, `studentlessonprogresses`, `studentskillmasteries`, `tournaments`, and `teacherclasses`.
5. **Cut over DNS/env `MONGODB_URI`** only after staging health checks pass. Schedule quarterly restore drills on staging.

---

## 8. Rollback Procedure

1. Re-point load balancer / deployment alias to previous immutable image/tag (e.g., previous passing release SHA).
2. Restart backend single instance and verify `GET /api/health/ready` returns `200`.
3. If a DB index/data migration caused regressions, restore snapshot per Section 7.
4. Confirm WebSocket clients reconnect cleanly and receive `game:resync`.

---

## 9. Secret Rotation (`JWT_SECRET`, `ML_INTERNAL_SECRET`, `MONGODB_URI`)

1. **`ML_INTERNAL_SECRET`**: Update secret simultaneously on ML sidecar and Backend env, restart ML sidecar first (or during maintenance window), then restart Backend; verify `GET /api/health` shows ML `healthy` / `not_ready` cleanly.
2. **`MONGODB_URI` DB Password**: Create new least-privilege user or staged Atlas password, update Backend env, verify `/api/health/ready`, revoke old DB credentials.
3. **`JWT_SECRET`**: Update `JWT_SECRET` in secrets manager and restart Backend (invalidates existing tokens cleanly; users re-authenticate via `/login`).

---

## 10. Incident Response

1. Capture `X-Request-Id` and timestamp from error report or proxy logs.
2. Filter backend JSON logs by `requestId` (`"requestId":"..."`).
3. Inspect `GET /api/health` to isolate Backend vs MongoDB vs ML sidecar.
4. Preserve logs and capture read-only diagnostics before restarting pods.
5. Notify stakeholders if child data exposure or prolonged downtime is suspected; trigger secret rotation per Section 9 if credential compromise is possible.

---

## 11. Database Recovery

- If `MONGODB_URI` fails (`503` from `/api/health`): verify Atlas cluster health, IP allowlist on backend egress IP, TLS cert validity, and connection string credentials.
- Backend reconnects automatically via Mongoose connection promise reset on transient failures (`connectDatabase`).

---

## 12. ML Service Recovery

- If Python sidecar crashes or fails `health`: recommendations and dashboards **do not fail**; `MLPredictionService` times out at `1200ms` and drops cleanly to Phase 10+11 deterministic adaptive engine.
- Check ML container logs for `model_bundle.joblib` integrity or secret mismatch (`401`/`403` in backend logs).
- Restart `ml-service`; `GET /api/health` automatically switches `mlService.status` back when ready.

---

## 13. Socket.IO Recovery

- Ensure reverse proxy has WebSocket timeouts `>= 60s` (`proxy_read_timeout`) and `Upgrade`/`Connection` headers enabled.
- Ensure strictly 1 backend replica is active. Clients automatically attempt exponential reconnects (`socket.service.ts`) and emit `game:resync` on reconnect.

---

## 14. Common Failures & Triage

| Symptom | Likely Cause | Action |
| --- | --- | --- |
| Startup crash `Production configuration validation failed` | Missing or weak `JWT_SECRET`, `MONGODB_URI`, `FRONTEND_URL`, or `ML_INTERNAL_SECRET` | Supply strong env values (`JWT_SECRET >= 32 chars`, `ML_INTERNAL_SECRET >= 24 chars`, `https://` origin) |
| Browser login cookie rejected | Mixed HTTP/HTTPS or origin mismatch in `CORS_ORIGINS` | Serve over HTTPS, verify `FRONTEND_URL` & `CORS_ORIGINS` match exact origin |
| `403 Origin not allowed by CORS` | Unauthorized origin hitting API or Socket.IO | Add legitimate frontend domain to `CORS_ORIGINS` |
| `429 Too many attempts` | Triggered brute-force or gameplay rate limiter | Wait window reset or verify proxy forwards real client IP (`trust proxy: 1`) |
| `mlService: unavailable` in `/api/health` | Python sidecar stopped/unreachable | Inspect `ml-service`; student flows continue on Phase 10+11 deterministic fallback |

---

## 15. Emergency Shutdown

- **Graceful stop**: Send `SIGTERM` to backend container/process; `server.ts` closes HTTP/Socket listener and invokes `disconnectDatabase()` cleanly before exiting `0`.
- **Immediate isolation**: Set maintenance target at reverse proxy / remove backend service from ingress, scale `backend` and `ml-service` replicas to `0`, and keep database intact for forensic inspection.
