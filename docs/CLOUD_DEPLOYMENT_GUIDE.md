# Chess Hero — Cloud Deployment Guide & Readiness Report (Phase 14)

## 1. Pre-Deployment Readiness Audit

- **Frontend (`frontend/`)**: Next.js `14.2.23` App Router with CSP security headers, Stockfish `worker-src 'self' blob:` support, Error Boundaries (`app/error.tsx`, `app/global-error.tsx`), relative `/api` production API fallback (zero hardcoded production `localhost`), and `frontend/vercel.json`.
- **Backend (`backend/`)**: Node.js + Express + Socket.IO single-instance architecture (`backend/Dockerfile`), Helmet headers, strict explicit CORS (`config/cors.ts`), tiered rate limiters + per-socket spam guards, `100kb` payload caps, JSON logging w/ secret redaction, `/api/health` & `/api/health/ready` probes, and strict `NODE_ENV=production` fail-fast validation (`config/env.ts`).
- **ML Sidecar (`ml/`)**: Private Python `3.11` FastAPI (`ml/Dockerfile`), no HTTP training routes, `hmac.compare_digest` auth on `/internal/*` BEFORE body parsing, disabled `/docs` & `/openapi.json`, `ML_SERVICE_URL` hostport normalization for Render `pserv`, honest `NOT_READY` fallback to Phase 10+11.
- **Database (`MongoDB`)**: Connection pooling + timeouts (`config/database.ts`), `autoIndex: false` in prod paired with `npm run db:indexes` (`syncIndexes.ts`).

---

## 2. Selected Cloud Deployment Architecture

```text
Internet
   │
   ▼ HTTPS Edge
[ Vercel — Next.js Frontend ] (https://<frontend-domain>)
   │
   ▼ HTTPS / WSS (Strict Origin CORS + HttpOnly Secure Cookie / Bearer)
[ Render Web Service (Single Instance) — Node + Express + Socket.IO ] (https://api.<domain>)
   │
   ├─── TLS (SCRAM-SHA-256 Least-Privilege) ───▶ [ MongoDB Atlas ] (chess_academy_prod)
   │
   └─── Private Network (http://chess-hero-ml:8001 + x-internal-ml-secret) ───▶ [ Render Private Service — FastAPI ML ]
```

### Why Vercel Serverless Alone Is NOT Used For the Backend
- Phase 7 real-time multiplayer rooms, `GameRoomManager` clocks/timers, `MatchmakingService` queue, and Phase 8 `TournamentService` locks require long-lived WebSocket connections (`WSS`) and persistent single-process memory.
- Render's Web Service (`numInstances: 1`) preserves sticky Socket.IO state reliably without adding premature Redis complexity, while Render's **Private Service (`type: pserv`)** keeps `chess-hero-ml` strictly off the public internet.

---

## 3. Manual Provisioning Steps Required From Repository Owner

### Step A — MongoDB Atlas (Database & Backups)
1. Sign in to **MongoDB Atlas** and create a dedicated production cluster (`chess-academy-prod`, separate from local dev `mongodb://127.0.0.1:27017/chess_academy`).
2. Under **Database Access**, create a dedicated SCRAM user `chess_hero_app` granted **Read and write to any database** (scoped to `chess_academy_prod` only — never Atlas Project Owner or dev credentials).
3. Under **Network Access**, add Render's outbound static IPs (found in Render Dashboard -> Service -> Connect / Outbound) or tightly scoped NAT IPs rather than `0.0.0.0/0` where possible.
4. Copy the TLS connection string:
   `mongodb+srv://chess_hero_app:<STRONG_PASSWORD>@<cluster>.mongodb.net/chess_academy_prod?retryWrites=true&w=majority`
5. Under **Backup**, enable Automated Continuous Cloud Backup (`daily snapshots >= 14 days`, `weekly >= 8 weeks`).
6. Sync all 24 production indexes & baseline badges/daily challenge once from a trusted admin shell:
   ```bash
   MONGODB_URI="<ATLAS_URI>" NODE_ENV=production npm --prefix backend run db:indexes
   ```

### Step B — Generate Strong Production Secrets
Run locally (never commit output):
```bash
openssl rand -hex 32   # Use for JWT_SECRET (>= 32 chars)
openssl rand -hex 32   # Use for ML_INTERNAL_SECRET (>= 24 chars)
```

### Step C — Deploy Backend + Private ML Sidecar on Render (`render.yaml`)
1. Go to **Render Dashboard -> New -> Blueprint** and connect your GitHub repository (`ujjwal-alhawath/online-Chess-Academy-for-kids`, branch `main`).
2. Render reads root `render.yaml` and creates:
   - `chess-hero-ml` (`type: pserv` — private network only, NO public URL)
   - `chess-hero-backend` (`type: web`, `numInstances: 1`, health check `/api/health/ready`)
3. Enter the `sync: false` secrets in Render:
   - On `chess-hero-ml`: `ML_INTERNAL_SECRET`
   - On `chess-hero-backend`: `MONGODB_URI`, `JWT_SECRET`, `ML_INTERNAL_SECRET`, `FRONTEND_URL` (`https://<your-frontend-domain>`), `CORS_ORIGINS` (`https://<your-frontend-domain>`)
4. Confirm Render assigns an HTTPS URL (`https://api.<your-domain>` or `https://chess-hero-backend.onrender.com`). Note: WebSocket support (`WSS`) is enabled natively on Render HTTPS endpoints.

### Step D — Deploy Frontend on Vercel (`frontend/`)
1. Sign in to Vercel (`vercel login` or Vercel Dashboard -> **Add New Project**).
2. Import this GitHub repository and set **Root Directory** to `frontend`.
3. Configure Environment Variables in Vercel (Production):
   - `NEXT_PUBLIC_API_URL=https://<your-backend-domain>/api`
   - `NEXT_PUBLIC_SOCKET_URL=https://<your-backend-domain>`
   - `BACKEND_URL=https://<your-backend-domain>`
4. Deploy and copy your assigned domain (`https://<frontend-domain>`), ensuring Render `FRONTEND_URL` & `CORS_ORIGINS` match it **exactly** (no trailing slash).

### Step E — Custom Domain HTTPS & DNS (Recommended Structure)
- Point `app.<domain>` (or apex `@`) to Vercel per Vercel DNS instructions.
- Point `api.<domain>` (`CNAME`) to Render backend target and enable automatic TLS certificates in Render.
- Once verified on custom domains, set `FRONTEND_URL=https://app.<domain>`, `CORS_ORIGINS=https://app.<domain>`, `NEXT_PUBLIC_API_URL=https://api.<domain>/api`, `NEXT_PUBLIC_SOCKET_URL=https://api.<domain>`, and redeploy frontend so Next.js bakes `NEXT_PUBLIC_*` cleanly.

### Step F — GitHub Actions CI/CD Secrets & Remote Smoke Verification
Add these optional repository secrets in GitHub (**Settings -> Secrets and variables -> Actions**):
- `RENDER_DEPLOY_HOOK_URL` (Render service Settings -> Deploy Hook)
- `VERCEL_DEPLOY_HOOK_URL` (Vercel Project Settings -> Git -> Deploy Hooks)
- `PROD_FRONTEND_URL` (`https://<frontend-domain>`)
- `PROD_BACKEND_URL` (`https://<backend-domain>`)

Run live end-to-end verification immediately after deployment:
```bash
npm --prefix backend run p14:smoke-remote -- --frontend=https://<frontend-domain> --backend=https://<backend-domain> --require-live
```
