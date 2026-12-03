# Kids Chess & Strategic Thinking Academy

> **Learn chess. Think strategically. Grow confidently.**

A modern, gamified web platform designed to teach children chess fundamentals, tactical pattern recognition, strategic decision-making, and emotional resilience through guided reflection and friendly competition.

---

## 1. Project Overview

**Kids Chess & Strategic Thinking Academy** combines interactive chess practice with structured learning milestones, gamification (XP, streaks, achievement badges), tournament play, and non-clinical emotional self-reflection.

The platform provides dedicated, tailored experiences for four roles:
- **Student**: Child-friendly, gamified learning with daily tactics, AI sparring bots, level progression, and post-game reflection.
- **Teacher / Coach**: Class cohort management, lesson assignments, tactical puzzle creation, and student learning history.
- **Parent**: Educational monitoring, activity streaks, practice hours, and constructive emotional growth trends.
- **Admin**: Platform oversight, user management, and system-level diagnostics.

---

## 2. Technology Stack

- **Frontend**: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Lucide Icons
- **Backend**: Node.js, Express.js, TypeScript
- **Database**: MongoDB with Mongoose ODM
- **Real-Time / Chess (Prepared)**: Socket.IO, chess.js, Stockfish WebAssembly
- **Tooling & Quality**: Git, ESLint, TypeScript Strict Mode, Concurrently

---

## 3. Project Structure

```text
online-chess-academy/
├── frontend/
│   ├── app/
│   │   ├── globals.css         # Global Tailwind styles & tokens
│   │   ├── layout.tsx          # Root HTML shell & metadata
│   │   └── page.tsx            # Modern Academy landing page
│   ├── components/             # Reusable UI components
│   │   ├── Navbar.tsx          # Academy header & navigation
│   │   ├── Hero.tsx            # Hero with live game mockup & stats
│   │   ├── Features.tsx        # 6 core academy capabilities
│   │   ├── HowItWorks.tsx      # 4-step learning cycle
│   │   ├── LearningPath.tsx    # 3-tier curriculum preview
│   │   ├── PracticeArena.tsx   # Tactics & AI bot difficulty tiers
│   │   ├── TournamentsOverview.tsx # Friendly events & sportsmanship
│   │   ├── ProgressSection.tsx # XP, streaks, and badge showcase
│   │   ├── CallToAction.tsx    # Enrollment action section
│   │   └── Footer.tsx          # Legal disclaimer & academy links
│   ├── next.config.mjs
│   ├── tailwind.config.ts
│   ├── tsconfig.json
│   ├── package.json
│   └── .env.example
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.ts          # Validated environment configuration
│   │   │   └── database.ts     # Mongoose connection & disconnect handlers
│   │   ├── middleware/
│   │   │   ├── errorHandler.ts # Centralized Express error handler
│   │   │   └── notFoundHandler.ts # 404 JSON fallback handler
│   │   ├── routes/
│   │   │   └── health.routes.ts # /api/health endpoint
│   │   ├── controllers/        # (Prepared for subsequent phases)
│   │   ├── models/             # (Prepared for Phase 2)
│   │   └── server.ts           # Express application & lifecycle management
│   ├── tsconfig.json
│   ├── eslint.config.mjs
│   ├── package.json
│   └── .env.example
│
├── .gitignore                  # Production Git exclusions
├── package.json                # Monorepo root scripts & dev orchestration
└── README.md                   # Project documentation
```

---

## 4. Prerequisites

- **Node.js**: `v20.x` or higher (tested on `v23.1.0`)
- **npm**: `v10.x` or higher
- **MongoDB**: Local MongoDB instance running on port `27017` or a MongoDB Atlas URI
- **Git**: Installed and configured

---

## 5. Environment Setup

### Backend Environment Configuration
Copy the sample environment file in `backend/`:
```bash
cp backend/.env.example backend/.env
```

Contents of `backend/.env`:
```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/chess_academy
FRONTEND_URL=http://localhost:3000
JWT_SECRET=your_jwt_secret_key_here
JWT_EXPIRES_IN=7d
```

### Frontend Environment Configuration
Copy the sample environment file in `frontend/`:
```bash
cp frontend/.env.example frontend/.env.local
```

Contents of `frontend/.env.local`:
```env
NEXT_PUBLIC_API_URL=http://localhost:5000/api
NEXT_PUBLIC_SOCKET_URL=http://localhost:5000
```

---

## 6. Installation

Install all dependencies across the workspace:

```bash
# Root dependencies
npm install

# Backend dependencies
cd backend && npm install && cd ..

# Frontend dependencies
cd frontend && npm install && cd ..
```

---

## 7. Running The Application

### Option A: Run Both Services Concurrently (Recommended)
From the root directory:
```bash
npm run dev
```
- **Frontend**: Accessible at `http://localhost:3000`
- **Backend API**: Accessible at `http://localhost:5000`
- **API Health Check**: `http://localhost:5000/api/health`

### Option B: Run Services Individually

**Backend only:**
```bash
npm run dev:backend
# or: cd backend && npm run dev
```

**Frontend only:**
```bash
npm run dev:frontend
# or: cd frontend && npm run dev
```

---

## 8. Verification & Diagnostics

### Health Check Endpoint
```bash
curl http://localhost:5000/api/health
```
Response:
```json
{
  "success": true,
  "message": "Chess Academy API is running",
  "timestamp": "2026-11-12T08:32:12.484Z",
  "environment": "development",
  "database": "connected"
}
```

### Type Checking & Linting
Run checks across all workspaces:
```bash
# TypeScript verification
npm run typecheck

# Code quality linting
npm run lint
```

### Production Build
```bash
npm run build
```

---

## 9. Current Implementation Status

- **Phases 1–6 (Complete)**: Foundation, Mongoose data models, cookie-based JWT RBAC auth, Student dashboard & XP/streaks/badges, server-authoritative `chess.js` + Stockfish AI games, tactical puzzles, and progressive curriculum lessons.
- **Phase 7 (Complete)**: Real-time Socket.IO matchmaking queue, live rooms, server clocks, disconnect grace/reconnect, and rematches.
- **Phase 8 (Complete)**: Single-elimination tournaments with bracket generation, BYE advancement, live tournament games, and final standings.
- **Phase 9 (Complete)**: Teacher class management, join codes, derived assignment tracking, parent linking, IDOR protections, and activity feeds.
- **Phase 10 (Complete)**: Explainable Adaptive Learning & Personalization Engine (`MasteryService`, `RecommendationService`, weakness detection, difficulty adaptation, personalized learning path, and Student/Teacher/Parent integrations). See [Adaptive Learning Documentation](./docs/ADAPTIVE_LEARNING_ENGINE.md).
- **Phase 11 (Complete)**: Non-clinical, privacy-first Emotion & Engagement Intelligence layer (`StudentEngagementState`, `RuleBasedEngagementProvider`, temporal decay, confidence estimation, voluntary self-reflection check-ins, and contextual recommendation modifiers). See [Engagement Intelligence Documentation](./docs/ENGAGEMENT_INTELLIGENCE.md).
- **Phase 12 (Complete)**: Explainable AI / ML Intelligence Engine (`MLFeatureService` 25 non-PII temporal features, isolated Python FastAPI + `scikit-learn` + SHAP service in `ml/`, `MLPredictionService`, `ModelPredictionLog` drift monitoring, deterministic fallback safety when production real data `< 100` rows, and role-safe insights). See [Explainable AI Engine Documentation](./docs/EXPLAINABLE_AI_ENGINE.md).
- **Phase 13 (Complete)**: Production Hardening & Deployment Readiness (strict startup config validator, explicit CORS allowlist for HTTP & Socket.IO, `helmet` & Next.js CSP headers compatible with Stockfish Web Worker, tiered rate limiting + WebSocket flood throttling, query/pagination bounds, structured JSON logging w/ secret redaction, operational `/api/health` readiness probes, multi-stage non-root Dockerfiles, GitHub Actions CI pipeline, security verification & full built-stack smoke tests). See [Production Runbook](./docs/PRODUCTION_RUNBOOK.md) and [Production Security Checklist](./docs/PRODUCTION_SECURITY_CHECKLIST.md).
- **Phase 14 / 14.1 (AWS & Cloud Infrastructure Ready)**: Cloud IaC Blueprints ([render.yaml](./render.yaml) & AWS CloudFormation in [infrastructure/aws/](./infrastructure/aws/)), AWS Amplify config ([frontend/amplify.yml](./frontend/amplify.yml)), Vercel Next.js config ([frontend/vercel.json](./frontend/vercel.json)), production index sync (`npm run db:indexes`), isolated backup/restore verification (`npm run p14:verify`), AWS stack validation (`npm run p14_1:verify`), and OIDC-federated CI/CD deployment ([aws-deploy.yml](./.github/workflows/aws-deploy.yml)). See [AWS Deployment Guide](./docs/AWS_DEPLOYMENT_GUIDE.md) and [Cloud Deployment Guide](./docs/CLOUD_DEPLOYMENT_GUIDE.md).

