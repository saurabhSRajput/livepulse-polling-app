# LivePulse — Real-Time Live Polling Application

**LivePulse** is a full-stack, real-time polling platform built for the **HCL GUVI Full-Stack Developer Internship** task. Create a poll, share a link or QR code, and watch votes stream in live across every connected device with **zero page refreshes**.

## Live Deployment

- **Live App (Vercel):** https://livepulse-polling-app.vercel.app
- **Backend API Health (Render):** https://livepulse-polling-app.onrender.com/api/health
- **Database:** MongoDB Atlas (`ap-south-1`)
- **Realtime:** Upstash Redis (TLS `rediss://` + Pub/Sub + WebSockets)

---

## Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | React 18, Vite, TypeScript, Tailwind CSS v4 | Responsive UI, dark/light theme, animated results, QR share modal, auto-reconnecting WebSocket client |
| **Backend** | Go (Gin), Gorilla WebSocket | REST API, bcrypt + JWT auth, strict server-side validation, rate limiting, WebSocket hub |
| **Database** | MongoDB | Persistent source of truth for `users`, `polls`, option metadata, and synced vote counts |
| **Realtime** | Redis | Atomic vote counters (`HINCRBY`), duplicate-vote protection (`SADD`), live viewer tracking (`SADD`/`SREM`/`SCARD`), and Pub/Sub broadcasting (`PUBLISH`/`SUBSCRIBE`) |

---

## Architecture & Key Decisions

- **Why Redis does real work (not bolted on):**
  - Every valid vote checks duplicate-voter membership atomically via Redis Set `poll:{id}:voters` (`SADD`).
  - Votes increment atomically in Redis Hash `poll:{id}:votes` (`HINCRBY`) before persisting `$inc` to MongoDB (with rollback compensation if MongoDB fails).
  - Active WebSocket connections are tracked in Redis Set `poll:{id}:viewers`, enabling an accurate `"X people watching"` count.
  - Updates (`vote_update`, `viewer_count`, `poll_status`, `poll_deleted`) are published over **Redis Pub/Sub** (`poll:{id}:channel`), so multiple backend instances stay in sync automatically.
  - On cache miss, Redis hashes warm seamlessly from MongoDB's persisted option counts.
- **Frictionless Voting + Protected Creation:**
  - Poll creation, toggling Open/Closed, and deletion require a valid **JWT Bearer token** (with bcrypt-hashed passwords).
  - Audience voting requires **no login**, while combining an `HttpOnly` voter cookie with a client IP hash (SHA-256) in Redis to prevent vote spamming.
- **Clean Layered Backend:**
  - `cmd/server` → `internal/handlers` → `internal/services` → `internal/repository` → MongoDB & Redis.
  - Dedicated `internal/realtime/hub.go` manages per-poll WebSocket rooms and ping/pong heartbeats.

See [plan.md](./plan.md) for the full ASCII architecture diagram, Redis key schema, API contract, and milestone checklist.

---

## Project Structure

```
/
├── plan.md                 # Architecture plan, API contract & checklist
├── docker-compose.yml      # Local MongoDB 7 + Redis 7
├── backend/                # Go (Gin) API + WebSocket Hub + Dockerfile
│   ├── cmd/server/main.go
│   └── internal/
│       ├── config/         # Environment configuration
│       ├── database/       # MongoDB & Redis connection managers
│       ├── models/         # Domain structs & request/response DTOs
│       ├── repository/     # MongoDB repos & Redis store
│       ├── services/       # Auth, validation, vote sync & rollback
│       ├── realtime/       # WebSocket Hub backed by Redis Pub/Sub
│       ├── middleware/     # CORS, JWT Auth, Token-Bucket Rate Limiter
│       └── handlers/       # REST & WebSocket HTTP handlers
└── frontend/               # React + Vite + TypeScript + Tailwind CSS
    ├── vercel.json         # SPA rewrite rules for Vercel
    └── src/
        ├── context/        # AuthContext & ThemeContext
        ├── hooks/          # usePollSocket (exponential backoff reconnect)
        ├── services/       # Typed API client
        ├── components/     # Navbar, LiveBadge, ResultBars, ShareModal, Toast
        └── pages/          # Home, Auth, Dashboard, CreatePoll, Live Poll
```

---

## Local Setup

### 1. Start MongoDB & Redis
```bash
docker compose up -d
```

### 2. Configure & Run Backend (`/backend`)
```bash
cd backend
cp .env.example .env
go mod tidy
go run ./cmd/server
```
The API will start on `http://localhost:8080`. Verify health at `GET http://localhost:8080/api/health`.

To run backend unit tests:
```bash
cd backend
go test -v ./...
```

### 3. Configure & Run Frontend (`/frontend`)
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api` (including WebSocket upgrades) to `http://localhost:8080`.

---

## Environment Variables

### Backend (`backend/.env`)
| Variable | Example | Description |
| :--- | :--- | :--- |
| `PORT` | `8080` | HTTP server port |
| `ENV` | `development` / `production` | Enables Gin release mode & strict secret check |
| `ALLOWED_ORIGINS` | `https://your-app.vercel.app` | Comma-separated CORS & WebSocket allowed origins |
| `MONGODB_URI` | `mongodb+srv://...` | MongoDB / Atlas connection string |
| `MONGODB_DB` | `livepulse` | Database name |
| `REDIS_URL` | `rediss://...` | Redis / Upstash URL (`redis://` or `rediss://`) |
| `JWT_SECRET` | *(strong random hex)* | Secret for signing HS256 JWTs |
| `JWT_EXPIRY_HOURS` | `72` | JWT expiration window |
| `COOKIE_SECURE` | `true` (prod) / `false` (dev) | Sets `Secure` + `SameSite=None` on voter cookie in prod |

### Frontend (`frontend/.env`)
| Variable | Example | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | `https://your-api.onrender.com/api` | Deployed Go backend API base URL (WebSocket URL is derived automatically) |

---

## Deployment Guide

1. **Database (MongoDB Atlas):** Create a free M0 cluster, copy the connection string (`MONGODB_URI`), and allow network access from your backend host.
2. **Realtime Cache (Upstash Redis):** Create a free Redis database and copy its TLS URL (`rediss://...`) into `REDIS_URL`.
3. **Backend (Render / Railway):**
   - Point to the `/backend` folder (uses the multi-stage `backend/Dockerfile`).
   - Set all backend environment variables (`ENV=production`, `COOKIE_SECURE=true`, strong `JWT_SECRET`, and `ALLOWED_ORIGINS` set to your Vercel domain).
4. **Frontend (Vercel):**
   - Set Root Directory to `frontend`.
   - Build command: `npm run build` | Output directory: `dist`.
   - Set `VITE_API_URL` to `https://<your-backend-url>/api`.
   - `frontend/vercel.json` is already included to handle SPA routing (`/poll/:id`, `/dashboard`, etc.).

---

## API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | MongoDB & Redis health check |
| `POST` | `/api/auth/register` | Public | Create account (bcrypt + JWT) |
| `POST` | `/api/auth/login` | Public | Authenticate & receive JWT |
| `GET` | `/api/auth/me` | JWT | Current user profile |
| `POST` | `/api/polls` | JWT | Create a new poll |
| `GET` | `/api/my-polls` | JWT | List creator's polls with live counts |
| `GET` | `/api/polls/:id` | Public | Fetch poll details, vote status, viewer count |
| `POST` | `/api/polls/:id/vote` | Public | Cast a vote (duplicate-checked via Redis) |
| `PATCH` | `/api/polls/:id/status` | JWT (Owner) | Toggle poll Open / Closed live |
| `DELETE` | `/api/polls/:id` | JWT (Owner) | Delete poll & clean up Redis keys |
| `GET` | `/api/polls/:id/live` | Public (WS) | WebSocket stream for live updates |
