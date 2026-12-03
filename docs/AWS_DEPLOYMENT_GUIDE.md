# Chess Hero — AWS Production Deployment Guide (Phase 14.1)

## 1. Target AWS Architecture & Service Choices

```text
                    INTERNET
                       │
                    HTTPS / WSS
                       │
                 Route 53 + ACM TLS
                       │
        ┌──────────────┴──────────────┐
        ▼                             ▼
[ AWS Amplify Hosting ]       [ Application Load Balancer ]
Next.js 14 SSR + CloudFront    HTTPS:443 -> WSS & idle=300s
(https://your-domain.com)      (https://api.your-domain.com)
                                      │
                                      ▼ Private Subnet (SG -> Port 5000 only)
                              [ ECS Fargate Single Instance ]
                              Node + Express + Socket.IO
                                      │
                         ┌────────────┴────────────┐
                         ▼                         ▼
            [ MongoDB Atlas ]        [ ECS Fargate Private Service ]
            (chess_academy_prod)      FastAPI ML Sidecar (:8001)
            TLS + Least-Privilege     ECS Service Connect (No Public IP/ALB)
```

### Why These Services Were Selected
- **Frontend — AWS Amplify Hosting vs S3 + CloudFront**: S3+CloudFront only serves static exports unless rebuilt with OpenNext/Lambda@Edge. Next.js 14 App Router in `frontend/` uses dynamic routes (`/learn/[lessonId]`, `/play/[gameId]`, etc.), `next.config.mjs` `async headers()`, and SSR—supported directly out-of-the-box by AWS Amplify SSR + managed CloudFront CDN via [frontend/amplify.yml](../frontend/amplify.yml).
- **Backend — Amazon ECS Fargate (Single Instance) vs Lambda**: Phase 7 Socket.IO matchmaking, `GameRoomManager` server clocks, and Phase 8 `TournamentService` locks require long-lived WebSocket state in one process (`DesiredCount: 1`, recreate deployment `MinimumHealthyPercent: 0`, `MaximumPercent: 100` to avoid split-brain matchmaking during rollout).
- **ML Sidecar — ECS Fargate Private Service (`chess-hero-ml`)**: Runs in Private Subnets with `AssignPublicIp: DISABLED`, zero ALB/TargetGroup, and Security Group ingress restricted strictly to `BackendSecurityGroup` on port `8001`. Communicates via ECS Service Connect (`http://chess-hero-ml:8001`) authenticated with `ML_INTERNAL_SECRET`.
- **Database — MongoDB Atlas (`chess_academy_prod`)**: Retains existing Mongoose schemas, aggregation pipelines, and TTL indexes without migrating to DynamoDB.
- **Secrets — AWS Secrets Manager**: Injects `MONGODB_URI`, `JWT_SECRET`, and `ML_INTERNAL_SECRET` at container boot without plaintext `.env` files.
- **IaC — AWS CloudFormation (`infrastructure/aws/`)**: Single cohesive YAML IaC system (`bootstrap-ci-oidc.yaml` + `production-stack.yaml`) with zero remote Terraform state bucket dependencies.

---

## 2. Environment Variables Matrix

| Variable | Service | Exposure | Source |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Frontend | Public Browser (`https://api.your-domain.com/api`) | Amplify Env Vars |
| `NEXT_PUBLIC_SOCKET_URL` | Frontend | Public Browser (`https://api.your-domain.com`) | Amplify Env Vars |
| `BACKEND_URL` | Frontend | SSR Rewrite Edge (`https://api.your-domain.com`) | Amplify Env Vars |
| `NODE_ENV` | Backend | Container (`production`) | ECS Task Def |
| `PORT` | Backend | Container (`5000`) | ECS Task Def |
| `FRONTEND_URL` | Backend | Container (`https://your-domain.com`) | ECS Parameter |
| `CORS_ORIGINS` | Backend | Container (`https://your-domain.com`) | ECS Parameter |
| `ML_SERVICE_URL` | Backend | Private Internal (`http://chess-hero-ml:8001`) | ECS Service Connect |
| `MONGODB_URI` | Backend | **SECRET** (`mongodb+srv://...`) | AWS Secrets Manager |
| `JWT_SECRET` | Backend | **SECRET** (`>= 32` random chars) | AWS Secrets Manager |
| `ML_INTERNAL_SECRET` | Backend + ML | **SECRET** (`>= 24` random chars) | AWS Secrets Manager |

---

## 3. Estimated Monthly AWS + Atlas Costs (Realistic Estimates, `us-west-2`)

> Estimates reflect standard on-demand pricing without assuming perpetual AWS Free Tier credits.

| Component | Dev / Idle Staging | Small Public Launch (~200–500 students) | Growing Academy (~2,000+ students) |
| --- | --- | --- | --- |
| **Frontend (AWS Amplify + CloudFront)** | `$0 – $3` (low build/transfer) | `$5 – $15` | `$25 – $60` |
| **Backend ECS Fargate (`0.5 vCPU / 1 GB`)** | `$0` when scaled `0` / `~$18` running | `~$18.10` (`1` task 24/7) | `~$36.20` (`1` larger `1 vCPU / 2 GB` task*) |
| **ML Sidecar ECS Fargate (`0.5 vCPU / 1 GB`)** | `$0` when stopped / `~$18` running | `~$18.10` (`1` task 24/7) | `~$18.10 – $36.20` |
| **Application Load Balancer + LCUs** | `~$16` (if kept live) | `~$18 – $22` | `~$25 – $40` |
| **VPC NAT Gateway (Private Subnets)** | `$0` when torn down | `~$32.40 + ~$2` data | `~$32.40 + ~$10` data |
| **MongoDB Atlas (`chess_academy_prod`)** | `$0` (M0 Sandbox) | `$0` (M0) or `$9` (M2 Shared) | `$57+` (M10 Dedicated w/ PIT Backup) |
| **Secrets Manager (`1` secret)** | `$0.40` | `$0.40` | `$0.40` |
| **Route 53 Hosted Zone + DNS Queries** | `$0.50` | `$0.50 – $1.00` | `$1.00` |
| **CloudWatch Logs (`30`-day) + 7 Alarms + CI** | `$1 – $3` | `$3 – $6` | `$10 – $20` |
| **Optional Future Scaling (ElastiCache Redis)** | N/A | N/A (`1` backend instance) | `~$15 – $30` (only when moving to multi-instance) |
| **Estimated Monthly Total** | **`~$2 – $40` (depends on teardown)** | **`~$97 – $118 / mo`** | **`~$215 – $315 / mo`** |

*\*Until `@socket.io/redis-adapter` + distributed locks are added in a future scaling phase, scale vertically (`1 vCPU / 2 GB`) rather than increasing backend replica count above `1`.*

---

## 4. Custom Domain, Route 53, ACM TLS & Socket.IO WSS Checklist

1. **ACM Certificates**:
   - Issue **public ACM certificate** in your ECS region (`us-west-2`) for `api.your-domain.com` (validate via Route 53 CNAME) -> pass ARN as `AcmCertificateArn` to `production-stack.yaml`.
   - Amplify automatically manages CloudFront TLS certificates for `your-domain.com` (`@` / `www`).
2. **Route 53 DNS Records**:
   - `your-domain.com` -> Amplify CloudFront Alias.
   - `api.your-domain.com` (`A` Alias / `CNAME`) -> `ChessHeroAlb.DNSName`.
3. **Socket.IO & ALB Compatibility**:
   - ALB listens on `HTTPS:443` and forwards `Upgrade: websocket` natively to port `5000` with `idle_timeout.timeout_seconds = 300` and sticky `lb_cookie` draining (`30s`).
   - Backend trusts proxy (`app.set('trust proxy', 1)`) and issues `HttpOnly; Secure; SameSite=None; Partitioned` auth cookies cleanly across `your-domain.com` <-> `api.your-domain.com`.

---

## 5. Step-by-Step Deployment Commands (Operator Executed)

### Step 1: Bootstrap GitHub OIDC & ECR Repositories (One-Time)
```bash
aws cloudformation deploy \
  --region us-west-2 \
  --stack-name chess-hero-bootstrap \
  --template-file infrastructure/aws/bootstrap-ci-oidc.yaml \
  --parameter-overrides GitHubRepoOwner=<YOUR_GITHUB_USERNAME> \
  --capabilities CAPABILITY_NAMED_IAM
```
Copy `GitHubDeployRoleArn`, `BackendEcrUri`, and `MlEcrUri` from stack outputs. Set `AWS_DEPLOY_ROLE_ARN` and `AWS_REGION=us-west-2` in GitHub Repository Secrets/Variables.

### Step 2: Build & Push Initial Images to ECR
```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
aws ecr get-login-password --region us-west-2 | docker login --username AWS --password-stdin ${ACCOUNT_ID}.dkr.ecr.us-west-2.amazonaws.com

docker build -f backend/Dockerfile -t ${ACCOUNT_ID}.dkr.ecr.us-west-2.amazonaws.com/chess-hero-backend:v1 .
docker push ${ACCOUNT_ID}.dkr.ecr.us-west-2.amazonaws.com/chess-hero-backend:v1

docker build -f ml/Dockerfile -t ${ACCOUNT_ID}.dkr.ecr.us-west-2.amazonaws.com/chess-hero-ml:v1 .
docker push ${ACCOUNT_ID}.dkr.ecr.us-west-2.amazonaws.com/chess-hero-ml:v1
```

### Step 3: Provision MongoDB Atlas & Sync Production Indexes
1. Provision Atlas cluster (`chess_academy_prod`) with `chess_hero_app` SCRAM least-privilege user, TLS, and continuous backups.
2. Allowlist the NAT Gateway Elastic IP (`NatEip`) after creating the VPC stack (or temporarily peer/restrict CIDR).
3. Sync all 24 production indexes & baseline catalog:
   ```bash
   NODE_ENV=production MONGODB_URI="<ATLAS_URI>" JWT_SECRET="<SECRET>" FRONTEND_URL="https://your-domain.com" ML_INTERNAL_SECRET="<ML_SECRET>" npm --prefix backend run db:indexes
   ```

### Step 4: Deploy AWS Production Stack (`production-stack.yaml`)
```bash
aws cloudformation deploy \
  --region us-west-2 \
  --stack-name chess-hero-prod \
  --template-file infrastructure/aws/production-stack.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    BackendImageUri=${ACCOUNT_ID}.dkr.ecr.us-west-2.amazonaws.com/chess-hero-backend:v1 \
    MlImageUri=${ACCOUNT_ID}.dkr.ecr.us-west-2.amazonaws.com/chess-hero-ml:v1 \
    AcmCertificateArn=<YOUR_ACM_CERT_ARN> \
    FrontendUrl=https://your-domain.com \
    CorsOrigins=https://your-domain.com \
    MongoDbUriSecret="<ATLAS_URI>" \
    JwtSecret="<32_PLUS_CHAR_SECRET>" \
    MlInternalSecret="<24_PLUS_CHAR_SECRET>" \
    AlertEmail=<YOUR_OPS_EMAIL>
```

### Step 5: Connect Frontend in AWS Amplify Hosting & Verify Live Smoke Test
1. Open AWS Amplify -> New App -> Host web app -> Connect GitHub repo `main` (Amplify reads `frontend/amplify.yml`).
2. Add env vars: `NEXT_PUBLIC_API_URL=https://api.your-domain.com/api`, `NEXT_PUBLIC_SOCKET_URL=https://api.your-domain.com`, `BACKEND_URL=https://api.your-domain.com`.
3. Attach `your-domain.com` in Amplify Domain Management and point `api.your-domain.com` in Route 53 to `AlbDnsName`.
4. Execute post-deploy smoke test:
   ```bash
   npm --prefix backend run p14:smoke-remote -- --frontend=https://your-domain.com --backend=https://api.your-domain.com --require-live
   ```
