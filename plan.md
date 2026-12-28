# LivePulse — Live Polling Application Architecture & Execution Plan

A production-grade, real-time live polling platform built with **React (Vite + TypeScript + Tailwind CSS)**, **Go (Gin)**, **MongoDB**, and **Redis** for the HCL GUVI Full-Stack Developer Internship assignment.

---

## 1. System Architecture Diagram (ASCII)

```
┌────────────────────────────────────────────────────────────────────────────┐
│                            CLIENT (React + Vite)                           │
│   Landing  │  Auth (JWT)  │  Creator Dashboard  │  Live Poll & Results     │
│            │              │                     │  (Vote + QR + Bars)      │
└───────────────────┬───────────────────────────────────────┬────────────────┘
                    │ HTTPS / REST (JSON)                   │ WSS / WebSocket
                    │ Auth Bearer JWT + HttpOnly Cookie     │ /api/polls/:id/live
                    ▼                                       ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                        BACKEND API (Go + Gin Framework)                    │
│  ┌──────────────┐   ┌────────────────┐   ┌──────────────────────────────┐  │
│  │ Middleware   │   │ Handlers       │   │ Realtime Hub (WS Manager)    │  │
│  │ - CORS       │   │ - AuthHandler  │   │ - Per-poll client registry   │  │
│  │ - JWT Auth   │──▶│ - PollHandler  │   │ - Ping/Pong heartbeat        │  │
│  │ - Rate Limit │   │ - VoteHandler  │   │ - Broadcasts Pub/Sub events  │  │
│  │ - Recovery   │   │ - LiveHandler  │   └──────────────┬───────────────┘  │
│  └──────────────┘   └───────┬────────┘                  │                  │
│                             │                           │                  │
│                     ┌───────▼────────┐                  │                  │
│                     │ Services       │                  │                  │
│                     │ - Validation   │                  │                  │
│                     │ - Auth (bcrypt)│                  │                  │
│                     │ - Poll Logic   │                  │                  │
│                     │ - Sync Engine  │                  │                  │
│                     └───────┬────────┘                  │                  │
└─────────────────────────────┼───────────────────────────┼──────────────────┘
                              │                           │
              ┌───────────────┴───────────────┐           │ Subscribe /
              ▼                               ▼           │ Publish
┌───────────────────────────┐   ┌─────────────────────────▼──────────────────┐
│        MongoDB            │   │                   Redis                    │
│  (Source of Truth)        │   │       (Realtime Engine & Fast Path)        │
│                           │   │                                            │
│  • users collection       │   │  • poll:{id}:votes    (Hash: opt -> count) │
│    - _id, name, email     │   │  • poll:{id}:voters   (Set: voter hashes)  │
│    - password_hash        │   │  • poll:{id}:viewers  (Set/Counter: live)  │
│    - created_at           │   │  • poll:{id}:channel  (Pub/Sub broadcast)  │
│                           │   │  • Atomic HINCRBY + SADD + PUBLISH         │
│  • polls collection       │   │  • Cache warm-up on miss from MongoDB      │
│    - _id, creator_id      │   └────────────────────────────────────────────┘
│    - title, description   │
│    - options[] (id, text, │
│      votes)               │
│    - is_open, expires_at  │
│    - created_at           │
└───────────────────────────┘
```

### Flow Summary
1. **Create Poll (Authenticated):** React sends `POST /api/polls` with JWT → Go validates payload → saves poll document in MongoDB → seeds `poll:{id}:votes` hash in Redis (all options initialized to `0`).
2. **Share Link:** Creator gets shareable URL `/poll/:id`, one-click copy, and an auto-generated QR code modal.
3. **Audience Connects (`Live`):** Client opens WebSocket `GET /api/polls/:id/live` → Go registers client in local Hub → adds unique connection ID to Redis `poll:{id}:viewers` → publishes `viewer_count` to `poll:{id}:channel`.
4. **Audience Votes (Frictionless, No Login):** Client sends `POST /api/polls/:id/vote` with `{ optionId }` (plus server-issued HttpOnly `voter_id` cookie) → Go validates poll exists, is open, not expired, and `optionId` is valid → checks/records `sha256(voterToken + ":" + clientIP)` atomically in Redis Set `poll:{id}:voters` via `SADD` → if new voter, runs atomic `HINCRBY poll:{id}:votes <optionId> 1` → persists `$inc` to MongoDB → publishes `vote_update` JSON to `poll:{id}:channel` → every subscribed backend instance pushes the update immediately over WebSocket to all connected viewers.
5. **Close/Open Poll (Creator):** `PATCH /api/polls/:id/status` verifies ownership → updates MongoDB → publishes `poll_status` event to `poll:{id}:channel` → all viewers immediately lock/unlock their voting UI without refreshing.

---

## 2. Data Models & Redis Key Schema

### MongoDB Collections

#### `users`
```go
type User struct {
    ID           primitive.ObjectID `bson:"_id,omitempty" json:"id"`
    Name         string             `bson:"name" json:"name"`
    Email        string             `bson:"email" json:"email"`
    PasswordHash string             `bson:"password_hash" json:"-"`
    CreatedAt    time.Time          `bson:"created_at" json:"createdAt"`
}
```
- **Indexes:**
  - `{ email: 1 }` — `unique: true`

#### `polls`
```go
type PollOption struct {
    ID    string `bson:"id" json:"id"`
    Text  string `bson:"text" json:"text"`
    Votes int64  `bson:"votes" json:"votes"`
}

type Poll struct {
    ID          primitive.ObjectID `bson:"_id,omitempty" json:"id"`
    CreatorID   primitive.ObjectID `bson:"creator_id" json:"creatorId"`
    Title       string             `bson:"title" json:"title"`
    Description string             `bson:"description,omitempty" json:"description,omitempty"`
    Options     []PollOption       `bson:"options" json:"options"`
    TotalVotes  int64              `bson:"total_votes" json:"totalVotes"`
    IsOpen      bool               `bson:"is_open" json:"isOpen"`
    ExpiresAt   *time.Time         `bson:"expires_at,omitempty" json:"expiresAt,omitempty"`
    CreatedAt   time.Time          `bson:"created_at" json:"createdAt"`
    UpdatedAt   time.Time          `bson:"updated_at" json:"updatedAt"`
}
```
- **Indexes:**
  - `{ creator_id: 1, created_at: -1 }` — fast creator dashboard queries
  - `{ expires_at: 1 }` — sparse index for expiry lookups

### Redis Key Schema & Sync Strategy

| Key Pattern | Type | TTL | Purpose |
| :--- | :--- | :--- | :--- |
| `poll:{id}:votes` | Hash | 7 days (refreshed on activity) | Maps `optionId -> count`. Updated atomically with `HINCRBY` on every valid vote. |
| `poll:{id}:voters` | Set | 30 days (or poll TTL) | Stores `sha256(voterToken + ":" + ipHash)` via `SADD`. Return `0` rejects duplicate votes cleanly (`409 Conflict`). |
| `poll:{id}:viewers` | Set | 2 minutes (refreshed) | Tracks active WebSocket connection IDs across instances via `SADD`/`SREM`/`SCARD`. |
| `poll:{id}:channel` | Pub/Sub | N/A | Broadcast channel for `vote_update`, `viewer_count`, and `poll_status` events. |

**How Redis & MongoDB Stay in Sync:**
- **Write path:** Redis is the fast atomic counter (`SADD` duplicate check → `HINCRBY` vote tally). Immediately after `HINCRBY` succeeds, the backend performs an atomic MongoDB `$inc` on `options.$.votes` and `total_votes`. If the MongoDB write fails, the backend compensates with `HINCRBY ... -1` and `SREM` (rollback) and logs the error, ensuring consistency.
- **Read path / Cache warm-up:** On `GET /api/polls/:id`, the backend fetches poll metadata from MongoDB and reads live vote counts from Redis `HGETALL poll:{id}:votes`. If the Redis key is missing (cold start, eviction, or TTL expiry), it atomically warms Redis from MongoDB's persisted option counts.
- **Poll deletion:** Deletes MongoDB document and removes `poll:{id}:votes`, `poll:{id}:voters`, and `poll:{id}:viewers` from Redis, and publishes `poll_deleted`.

---

## 3. API & Realtime Contract

### Base URL: `/api`

#### Authentication
- **`POST /api/auth/register`**
  - Request: `{ "name": "Jane Doe", "email": "jane@example.com", "password": "strongpassword" }`
  - Validation: `name` (2–60 chars), valid `email`, `password` (≥ 8 chars).
  - Response `201`: `{ "token": "<jwt>", "user": { "id", "name", "email", "createdAt" } }`
  - Errors: `400` validation error, `409` email already exists.
- **`POST /api/auth/login`**
  - Request: `{ "email": "jane@example.com", "password": "strongpassword" }`
  - Validation: valid `email`, non-empty `password`.
  - Response `200`: `{ "token": "<jwt>", "user": { "id", "name", "email", "createdAt" } }`
  - Errors: `400` validation error, `401` invalid credentials.
- **`GET /api/auth/me`** *(Protected: Bearer JWT)*
  - Response `200`: `{ "user": { "id", "name", "email", "createdAt" } }`

#### Polls
- **`GET /api/health`**
  - Checks MongoDB and Redis connectivity.
  - Response `200`: `{ "status": "ok", "mongo": "up", "redis": "up" }`
- **`POST /api/polls`** *(Protected: Bearer JWT)*
  - Request: `{ "title": "...", "description": "...", "options": ["Opt A", "Opt B"], "expiresAt": "2026-12-31T23:59:59Z" }`
  - Validation: `title` (3–180 chars), `description` (≤ 500 chars), `options` (2–10 items, each trimmed, 1–100 chars, no case-insensitive duplicates), optional `expiresAt` must be in the future.
  - Response `201`: `{ "poll": Poll }`
- **`GET /api/my-polls`** *(Protected: Bearer JWT)*
  - Response `200`: `{ "polls": [Poll, ...] }` (with live Redis counts synced).
- **`GET /api/polls/:id`** *(Public)*
  - Validates ObjectID format. Also reports `hasVoted: true|false` and `activeViewers`.
  - Response `200`: `{ "poll": Poll, "hasVoted": boolean, "activeViewers": number }`
  - Errors: `400` invalid id, `404` not found.
- **`POST /api/polls/:id/vote`** *(Public, Frictionless)*
  - Request: `{ "optionId": "<option_id>" }`
  - Server also reads/sets an `HttpOnly; SameSite=Lax` cookie `lp_voter_id` (UUID v4) so returning voters are identified even if localStorage is cleared.
  - Validation: poll exists, `isOpen == true`, not past `expiresAt`, `optionId` belongs to poll, voter fingerprint not in Redis Set `poll:{id}:voters`.
  - Response `200`: `{ "poll": Poll, "hasVoted": true, "votedOptionId": "<option_id>" }`
  - Errors: `400` invalid payload/option, `403` poll is closed or expired, `404` poll not found, `409` duplicate vote detected.
- **`PATCH /api/polls/:id/status`** *(Protected: Bearer JWT, Creator only)*
  - Request: `{ "isOpen": false }`
  - Response `200`: `{ "poll": Poll }`
  - Errors: `403` not poll owner, `404` poll not found.
- **`DELETE /api/polls/:id`** *(Protected: Bearer JWT, Creator only)*
  - Response `200`: `{ "deleted": true, "id": "<id>" }`

#### Realtime WebSocket Endpoint
- **`GET /api/polls/:id/live`** *(WebSocket upgrade)*
  - On connect: sends initial snapshot event so late joiners are immediately synchronized, registers client in Redis viewer set, broadcasts `viewer_count`.
  - On disconnect: removes client from Redis viewer set, broadcasts updated `viewer_count`.
  - Heartbeat: server pings every 30s; closes stale connections after 60s pong timeout.

**JSON Event Payloads:**
```json
// vote_update
{
  "type": "vote_update",
  "pollId": "67...",
  "options": [{ "id": "opt_1", "text": "Go", "votes": 14 }],
  "totalVotes": 22,
  "timestamp": "2026-12-28T14:00:00Z"
}

// viewer_count
{
  "type": "viewer_count",
  "pollId": "67...",
  "activeViewers": 19,
  "timestamp": "2026-12-28T14:00:00Z"
}

// poll_status (sent when creator toggles Open/Closed)
{
  "type": "poll_status",
  "pollId": "67...",
  "isOpen": false,
  "timestamp": "2026-12-28T14:00:00Z"
}

// poll_deleted
{
  "type": "poll_deleted",
  "pollId": "67...",
  "timestamp": "2026-12-28T14:00:00Z"
}
```

---

## 4. Directory Structure

```
/
├── plan.md
├── README.md
├── docker-compose.yml              # Local MongoDB + Redis (+ optional backend)
├── backend/
│   ├── Dockerfile                  # Multi-stage production Go build
│   ├── .env.example
│   ├── go.mod
│   ├── go.sum
│   ├── cmd/
│   │   └── server/
│   │       └── main.go             # Entrypoint, DI wiring, graceful shutdown
│   └── internal/
│       ├── config/
│       │   └── config.go           # Env var loading & validation
│       ├── database/
│       │   ├── mongo.go            # MongoDB client + index setup
│       │   └── redis.go            # Redis client + ping check
│       ├── models/
│       │   ├── user.go
│       │   └── poll.go
│       ├── repository/
│       │   ├── user_repo.go        # MongoDB user CRUD
│       │   ├── poll_repo.go        # MongoDB poll CRUD + atomic $inc
│       │   └── redis_store.go      # Redis counters, voter sets, viewers, Pub/Sub
│       ├── services/
│       │   ├── auth_service.go     # bcrypt + JWT issue/verify
│       │   └── poll_service.go     # Business rules, sync & rollback, validation
│       ├── realtime/
│       │   └── hub.go              # WebSocket Hub backed by Redis Pub/Sub
│       ├── middleware/
│       │   ├── auth.go             # JWT Bearer auth middleware
│       │   ├── cors.go             # Strict configurable CORS
│       │   └── ratelimit.go        # Lightweight per-IP limiter
│       └── handlers/
│           ├── auth_handler.go
│           ├── poll_handler.go
│           ├── health_handler.go
│           └── ws_handler.go
└── frontend/
    ├── .env.example
    ├── vercel.json                 # SPA routing rewrite for Vercel
    ├── package.json
    ├── vite.config.ts
    ├── tsconfig.json
    ├── index.html
    └── src/
        ├── main.tsx
        ├── index.css               # Tailwind v4 + theme tokens
        ├── App.tsx                 # Routes & layout wrapper
        ├── types/
        │   └── index.ts
        ├── context/
        │   ├── AuthContext.tsx     # JWT session persistence
        │   └── ThemeContext.tsx    # Dark / light mode toggle
        ├── services/
        │   └── api.ts              # Typed REST client with auth header
        ├── hooks/
        │   └── usePollSocket.ts    # Auto-reconnecting WebSocket hook
        ├── components/
        │   ├── Navbar.tsx
        │   ├── ProtectedRoute.tsx
        │   ├── ShareModal.tsx      # Copy link + QR code modal
        │   ├── LiveBadge.tsx       # Connection status + active viewers
        │   ├── ResultBars.tsx      # Animated percentage bars + winner highlight
        │   └── Toast.tsx           # Clean toast notifications
        └── pages/
            ├── HomePage.tsx        # Hero + value prop + how it works
            ├── AuthPage.tsx        # Login / Signup views
            ├── DashboardPage.tsx   # Creator polls list, toggle Open/Close, delete
            ├── CreatePollPage.tsx  # Dynamic options + optional expiry
            └── PollPage.tsx        # Live voting + real-time animated results
```

---

## 5. Step-by-Step Execution Checklist

- [x] **Milestone 1 — Setup & Infrastructure**
  - [x] Create root `docker-compose.yml` (MongoDB 7 + Redis 7 with healthchecks)
  - [x] Scaffold `/backend` (`go.mod`, `.env.example`)
  - [x] Scaffold `/frontend` (Vite + React + TypeScript + Tailwind + `lucide-react` + `qrcode.react` + `react-router-dom`, `.env.example`)
- [x] **Milestone 2 — Backend Core & Auth**
  - [x] Implement config loader, MongoDB & Redis managers with graceful shutdown
  - [x] Define models (`User`, `Poll`, `PollOption`) and indexes
  - [x] Implement bcrypt + JWT `AuthService`, middleware (CORS, JWT, rate limit)
  - [x] Implement `auth_handler` (`/register`, `/login`, `/me`) and `health_handler`
- [x] **Milestone 3 — Realtime Engine (Redis + WebSockets)**
  - [x] Implement `redis_store.go` (atomic `HINCRBY`, `SADD` duplicate check, viewer set, Pub/Sub publish/subscribe, cache warm-up)
  - [x] Implement `poll_repo.go` and `poll_service.go` (strict validation, rollback on Mongo failure, expiry check, ownership checks)
  - [x] Implement `realtime/hub.go` (per-poll WebSocket registry + Redis Pub/Sub bridge + ping/pong heartbeat)
  - [x] Implement `poll_handler.go` and `ws_handler.go`
  - [x] Wire all routes in `cmd/server/main.go`
- [x] **Milestone 4 — Frontend UI/UX**
  - [x] Build theme tokens, `ThemeContext`, `AuthContext`, typed `api.ts`, and `usePollSocket.ts` (with exponential backoff reconnect)
  - [x] Build reusable components (`Navbar`, `LiveBadge`, `ResultBars`, `ShareModal` with QR code, `Toast`, `ProtectedRoute`)
  - [x] Build pages: `HomePage`, `AuthPage`, `DashboardPage`, `CreatePollPage`, `PollPage`
- [x] **Milestone 5 — Verification & Edge Cases**
  - [x] Run TypeScript check & production build (`npm run build`) for `/frontend`
  - [x] Build & verify `/backend` Go compilation (`docker build -t livepulse-backend ./backend`)
  - [x] Add & pass Go unit tests (`internal/services/poll_service_test.go`) for validation & voter fingerprint logic
  - [x] Verify live end-to-end flow: health check, auth guards (401), invalid payload rejection (400), voting, duplicate-vote blocking (409), real-time WebSocket + Redis Pub/Sub events (`vote_update`, `viewer_count`, `poll_status`), and poll closing (403)
- [x] **Milestone 6 — Documentation & Deployment Prep**
  - [x] Write production multi-stage `backend/Dockerfile`
  - [x] Write `frontend/vercel.json` for SPA routing
  - [x] Write recruiter-ready root `README.md` with architecture notes, Redis/MongoDB rationale, local setup, env vars, and deployment guide (Vercel + Render/Railway + MongoDB Atlas + Upstash Redis)
