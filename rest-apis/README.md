# REST APIs — Auth Service (Express 5 + MongoDB)

Production-style authentication backend: register with email verification, login with short-lived access tokens, refresh-token rotation with reuse detection, password reset, role-based authorization, rate limiting, and DTO validation.

Built with **Express 5**, **Mongoose 9**, **JWT**, **Joi**, **Nodemailer**, and **bcryptjs**. Tested with the built-in Node test runner and an in-memory MongoDB.

---

## Table of Contents

1. [Tech Stack](#tech-stack)
2. [Project Structure](#project-structure)
3. [Architecture — How a Request Flows](#architecture--how-a-request-flows)
4. [Auth Flows Explained (with Diagrams)](#auth-flows-explained-with-diagrams)
   - [Registration & Email Verification](#1-registration--email-verification)
   - [Login — The Two-Token Model](#2-login--the-two-token-model)
   - [Refresh Rotation & Reuse Detection](#3-refresh-rotation--reuse-detection)
   - [Password Reset](#4-password-reset)
5. [Security Design Decisions](#security-design-decisions)
6. [API Reference](#api-reference)
7. [Environment Variables](#environment-variables)
8. [Getting Started](#getting-started)
9. [Testing](#testing)
10. [Real-Life Usage & Extension Points](#real-life-usage--extension-points)
11. [Troubleshooting & Notes](#troubleshooting--notes)

---

## Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Runtime | Node.js (ESM, `"type": "module"`) | Native `import`, no transpiler |
| Web framework | Express 5 | Async errors forwarded to error handler automatically; `app.all("{*path}")` wildcard syntax |
| Database | MongoDB + Mongoose 9 | Schema validation, `select: false` for secrets, unique indexes |
| Validation | Joi (class-based DTOs) | Declarative request schemas, `stripUnknown` hardening |
| Auth | jsonwebtoken + bcryptjs | Stateless access tokens, salted password hashing |
| Email | Nodemailer | SMTP-agnostic (Mailtrap, Gmail, SendGrid…) |
| Rate limiting | express-rate-limit | Brute-force protection on `/api/auth` |
| Tests | `node:test` + mongodb-memory-server | Zero test-framework deps, real Mongo behavior in memory |

---

## Project Structure

```
rest-apis/
├── server.js                      # Entry point: load env, connect DB, listen
├── docker-compose.yml             # Local MongoDB with healthcheck
├── .env.example                   # Template for required environment variables
├── src/
│   ├── app.js                     # Express app: CORS, parsing, rate limit, routes, error handler
│   ├── common/                    # Framework-agnostic building blocks
│   │   ├── config/
│   │   │   ├── db.js              # mongoose.connect wrapper
│   │   │   └── email.js           # Nodemailer transporter + email templates
│   │   ├── dto/
│   │   │   └── base-dto.js        # Base DTO: Joi validate → {errors, value}
│   │   ├── middleware/
│   │   │   └── validate.middleware.js   # Attaches DTO to route, replaces req.body
│   │   └── utils/
│   │       ├── api-error.js       # ApiError with statusCode factories (400/401/403/404/409)
│   │       ├── api-response.js    # Uniform {success, message, data} envelope
│   │       └── jwt.utils.js       # Sign/verify helpers, reset-token generator
│   └── modules/
│       └── auth/                  # Feature module — pattern repeats for future features
│           ├── auth.routes.js     # Route definitions + middleware wiring
│           ├── auth.controller.js # HTTP in/out: cookies, status codes, response shape
│           ├── auth.service.js    # Business logic: token lifecycle, reuse detection
│           ├── auth.model.js      # Mongoose schema + bcrypt pre-save hook
│           ├── auth.middleware.js # authenticate (Bearer) + authorize (roles)
│           └── dto/               # Per-endpoint Joi schemas
│               ├── register.dto.js
│               ├── login.dto.js
│               ├── forgot-password.js
│               ├── reset-password.js
│               └── password.rule.js    # Shared password rule (min 8, upper, digit)
└── tests/
    └── auth.service.test.js       # End-to-end security flow tests
```

**Layering rule** — every request passes through the same chain, and each layer only talks to the one below it:

```
routes  →  validate(DTO)  →  controller  →  service  →  model (MongoDB)
                │                │             │
           strip unknown    cookies/status   business rules,
           bad input → 400   response shape  token hashing, emails
```

This is what makes the code testable: tests import `auth.service.js` directly and skip HTTP entirely.

---

## Architecture — How a Request Flows

```mermaid
flowchart TD
    Client["Client (browser / mobile / Postman)"] -->|"HTTP + Bearer / cookie"| CORS
    subgraph Express["src/app.js — Express pipeline"]
        CORS["CORS<br/>origin = CLIENT_URL, credentials on"] --> JSON["express.json / urlencoded / cookie-parser"]
        JSON --> RL["authLimiter<br/>10 req / 15 min / IP"]
        RL --> ROUTES["/api/auth routes"]
        ROUTES --> NF["404 catch-all<br/>app.all('{*path}')"]
        NF --> ERR["Error handler<br/>statusCode + safe message"]
    end
    ROUTES --> CTRL["controller<br/>cookies + ApiResponse"]
    CTRL --> SVC["service<br/>business logic"]
    SVC --> DB[("MongoDB<br/>users collection")]
    SVC --> MAIL["Nodemailer → SMTP"]
    SVC --> JWT["JWT sign / verify"]
    ERR --> Client
```

Key behaviors visible in the diagram:

- **Rate limit sits before routing** — brute force gets throttled even on invalid routes.
- **4404 before error handler** — unknown routes throw `ApiError.notFound`, which the final handler renders. Express 5 forwards both thrown and rejected-promise errors to it, so `async` controllers need no `try/catch`.
- **Single error handler** — anything with `statusCode` (our `ApiError`) is shown to the client; anything else becomes a generic `500 Internal Server Error` so internals never leak.

---

## Auth Flows Explained (with Diagrams)

### 1. Registration & Email Verification

```mermaid
sequenceDiagram
    participant C as Client
    participant API as API
    participant DB as MongoDB
    participant M as SMTP Provider

    C->>API: POST /api/auth/register {name,email,password,role}
    Note over API: Joi DTO validates & strips unknown fields<br/>(role limited to customer|seller — admin cannot self-register)
    API->>DB: findOne({email}) → exists? 409 Conflict
    API->>DB: create user (password hashed by pre-save hook)
    Note over API: raw token sent by email, SHA-256 hash stored
    API->>M: sendVerificationEmail(email, rawToken)
    API-->>C: 201 Registration successful
    C->>API: GET /api/auth/verify-email/:token
    API->>DB: match hash + not expired (24h)
    API->>DB: isVerified = true, token unset
    API-->>C: 200 Email verified
```

Why this design:

- **Only the hash is stored.** A database leak gives attackers useless SHA-256 hashes, not working verification links. Same principle as password storage — never keep the usable secret.
- **Email failure doesn't fail registration.** The send is wrapped in `try/catch` and logged; the user exists and can request a new link later.
- **Duplicate races handled twice**: pre-check `findOne` for the friendly 409, plus the `err.code === 11000` unique-index catch for the race where two requests register the same email simultaneously.

### 2. Login — The Two-Token Model

```mermaid
flowchart LR
    subgraph Login["POST /api/auth/login"]
        A["find user +password"] --> B{"bcrypt compare"}
        B -->|no| X1["401 Invalid email or password"]
        B -->|yes| C{"isVerified?"}
        C -->|no| X2["403 Verify email first"]
        C -->|yes| D["sign access JWT<br/>15 min, carries id + role"]
        D --> E["sign refresh JWT<br/>7 days, random jti"]
        E --> F["store SHA-256(refresh) on user"]
        F --> G["Set-Cookie refreshToken<br/>httpOnly + sameSite strict"]
        G --> H["200 {user, accessToken}"]
    end
```

| | Access token | Refresh token |
|---|---|---|
| Sent in | `Authorization: Bearer` header | `httpOnly` cookie only |
| Lifetime | 15 min (`JWT_ACCESS_EXPIRES_IN`) | 7 days (`JWT_REFRESH_EXPIRES_IN`) |
| Carries | `id`, `role` (needed on every request) | `id`, `jti` (only used at refresh) |
|被盗 impact | Useful ≤15 min, cannot refresh | Cannot be read by JS (httpOnly), rotation + reuse detection limits damage |
| Stored server-side | No — stateless | Hash only, single active hash per user |

Real-world analogy: the **access token is a day pass** you show at every door, the **refresh token is your ID card** kept in a locked pocket — you exchange it at the counter for a new day pass, and the counter writes down only a fingerprint of it.

**Why not one long-lived token?** A 7-day token in a header would be replayed forever if stolen. Splitting means the stealable-in-header piece expires in 15 minutes.

### 3. Refresh Rotation & Reuse Detection

The core anti-theft mechanism. Every refresh issues a **new** refresh token and invalidates the old one; presenting an already-used token means either a thief or a buggy client — both get the session killed.

```mermaid
sequenceDiagram
    participant C as Client
    participant API as API
    participant DB as MongoDB

    Note over C: holds refreshToken#1 (cookie)
    C->>API: POST /api/auth/refresh-token (cookie #1)
    API->>DB: verify JWT → find user
    API->>DB: tokensMatch(storedHash, #1)? ✅
    API->>DB: save hash(#2), rotate
    API-->>C: Set-Cookie #2 + new access token

    Note over C: attacker replays stolen token #1
    C->>API: POST /api/auth/refresh-token (cookie #1)
    API->>DB: tokensMatch(storedHash, #1)? ❌ (stored is #2)
    API->>DB: refreshToken = null  ← session revoked
    API-->>C: 401 Invalid or reused refresh token
```

Details that matter:

- **Comparison is timing-safe.** `tokensMatch` hashes the incoming token, then uses `crypto.timingSafeEqual` — prevents timing side-channels that could otherwise leak the stored hash byte-by-byte.
- **Reuse ⇒ revoke, not just reject.** Setting `refreshToken = null` logs out the legitimate user too. That is deliberate: if a token was used twice, one of the two parties is an attacker, and killing the session is the safe response (this is how OAuth 2.1 draft and OWASP recommend it).
- **Rotation gives you audit breadcrumbs** — each hop produces a new `jti` (UUID), useful for session tracking.

### 4. Password Reset

```mermaid
sequenceDiagram
    participant C as Client
    participant API as API
    participant M as Email    participant DB as MongoDB

    C->>API: POST /api/auth/forgot-password {email}
    Note over API: Always 200 — never reveals whether email exists
    API->>DB: generate raw token, store SHA-256 hash + 15 min expiry
    API->>M: reset link → CLIENT_URL/reset-password/:token
    API-->>C: 200 "If an account exists…"

    C->>API: PUT /api/auth/reset-password/:token {password}
    API->>DB: match hash + expiry $gt now
    API->>DB: set new password (re-hashed by hook), clear reset token,<br/>null out refreshToken → all sessions logged out
    API-->>C: 200 Password reset successful
```

Why 15 minutes: long enough for a slow email reader, short enough that a leaked inbox link rots quickly. The expiry check lives **in the query** (`resetPasswordExpires: { $gt: Date.now() }`), so expired tokens never even load a document.

Note `resetPassword` nulls `refreshToken` — resetting a password must kill every existing session, otherwise a thief with a live refresh cookie keeps access after the victim "secures" the account.

---

## Security Design Decisions

| Mechanism | Implementation | Threat addressed |
|---|---|---|
| Password hashing | bcrypt, cost 10, `pre('save')` hook only when `password` modified | DB leak; also prevents double-hashing on unrelated saves |
| Secret fields hidden | `select: false` on password, all tokens | Fields never leave DB unless explicitly `+selected` |
| Token storage | SHA-256 hash of refresh/reset/verification tokens | DB leak ≠ usable tokens |
| Constant-time compare | `crypto.timingSafeEqual` in `tokensMatch` | Timing attacks on refresh rotation |
| Brute force | `express-rate-limit`, 10 req / 15 min on `/api/auth` | Credential stuffing |
| Input validation | Joi DTOs, `abortEarly: false`, `stripUnknown: true` | Mass assignment (e.g. injecting `isVerified: true` or `role: admin`), malformed input |
| Self-promotion blocked | Register DTO allows only `customer \| seller` | Privilege escalation to `admin` |
| Cookie theft | `httpOnly` refresh cookie (no JS access), `sameSite`, `secure` in production | XSS reading the refresh token |
| Generic auth errors | Same 401 message for wrong password vs unknown email | User-enumeration |
| Error leaking | Error handler returns generic message for non-operational 500s | Stack/internal detail disclosure |
| JWT failures → 401 | `jwt.verify` wrapped to throw `ApiError.unauthorized` | Expired/malformed tokens correctly rejected instead of 500 |

---

## API Reference

Base URL: `http://localhost:8000/api/auth`

| Method | Endpoint | Auth | Body / Params | Success | Notes |
|---|---|---|---|---|---|
| POST | `/register` | — | `{name, email, password, role?}` | 201 | Sends verification email; `role` ∈ customer, seller |
| GET | `/verify-email/:token` | — | `token` in URL | 200 | Valid 24 h |
| POST | `/login` | — | `{email, password}` | 200 | Returns `accessToken`; sets refresh cookie |
| POST | `/refresh-token` | refresh cookie | — | 200 | Rotates cookie, returns new `accessToken` |
| POST | `/logout` | Bearer | — | 200 | Revokes refresh token, clears cookie |
| GET | `/me` | Bearer | — | 200 | Current profile |
| POST | `/forgot-password` | — | `{email}` | 200 | Always 200 (no enumeration) |
| PUT | `/reset-password/:token` | — | `{password}` | 200 | 15 min validity; revokes all sessions |

**Response envelope** (all endpoints):

```json
{ "success": true, "message": "Login successful", "data": { "user": {}, "accessToken": "..." } }
```

Errors: `{ "success": false, "message": "..." }` with proper status (400 validation, 401 credentials/token, 403 not verified / forbidden, 404 unknown route, 409 duplicate email, 500 unexpected).

**Password rule:** ≥ 8 and ≤ 72 chars, at least one uppercase letter, at least one digit.

---

## Environment Variables

Copy `.env.example` to `.env` and fill in values.

| Variable | Purpose |
|---|---|
| `PORT` | HTTP port (default 8000) |
| `NODE_ENV` | `development` / `production` — controls `secure` cookies |
| `JWT_ACCESS_SECRET` | HMAC secret for access tokens |
| `JWT_ACCESS_EXPIRES_IN` | e.g. `15m` |
| `JWT_REFRESH_SECRET` | HMAC secret for refresh tokens (use a *different* secret) |
| `JWT_REFRESH_EXPIRES_IN` | e.g. `7d` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | Outgoing mail server (Mailtrap/Gmail/SendGrid) |
| `SMTP_FROM_NAME` / `SMTP_FROM_EMAIL` | From header |
| `CLIENT_URL` | Frontend origin — used for CORS and email links |
| `MONGO_URI` | Connection string, e.g. `mongodb://user:pass@localhost:27017/rest-apis?authSource=admin` |
| `MONGO_ROOT_USER` / `MONGO_ROOT_PASSWORD` | Credentials required by `docker-compose.yml` |

> Generate secrets with: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

---

## Getting Started

### Prerequisites

- Node.js ≥ 20 (test runner with `--env-file` needs it)
- Docker (for the bundled MongoDB) — or any MongoDB you already run

### Steps

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
copy .env.example .env        # Windows: copy, macOS/Linux: cp
# edit .env — set JWT secrets, SMTP creds, MONGO_URI

# 3. Start MongoDB (optional if you have your own)
docker compose up -d
# compose enforces MONGO_ROOT_USER / MONGO_ROOT_PASSWORD from .env

# 4. Run the server
npm run dev                   # nodemon, or: node server.js
```

Expected output:

```
MongoDB Connected: localhost:27017
Server is running at 8000 in development mode.
```

Smoke test:

```bash
curl -X POST http://localhost:8000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Ada","email":"ada@example.com","password":"Password1"}'
```

---

## Testing

```bash
npm test
```

Runs `node --test` against `tests/auth.service.test.js` with two important tricks:

1. **Real MongoDB in memory** — `mongodb-memory-server` downloads/spawns a throwaway `mongod`, so tests exercise real queries, unique indexes, and hooks without a running DB.
2. **Module mocking** — `mock.module("../src/common/config/email.js", …)` intercepts Nodemailer so tests capture the raw verification/reset tokens that would normally go out by email.

Covered flows:

- register → verify → login → refresh → **old refresh token reuse rejected (401)**
- forgot-password → reset-password → login with new password → **expired reset token rejected (400)**

---

## Real-Life Usage & Extension Points

### Where this pattern ships

- **E-commerce backend** — the `role` enum (`customer`, `seller`, `admin`) and the existing `sendOrderConfirmationEmail` helper show the intended direction: sellers get dashboard access, customers shop, admins moderate. `authorize("seller")` on order-creation routes is already implemented and waiting to be used.
- **SaaS multi-tenant API** — access token carrying `role` means every route can gate features statelessly; add a `tenantId` claim to the JWT payload and you have org-scoped auth.
- **Mobile apps** — refresh cookie in an `httpOnly` WebView/cookie jar plus `Bearer` access token in memory is the standard mobile pattern; rotation survives app restarts while the access token does not need to.

### Typical next modules (same layout)

```
src/modules/orders/
├── orders.routes.js      # router.post("/", authenticate, authorize("seller"), validate(OrderDto), ctrl.create)
├── orders.controller.js
├── orders.service.js     # business rules: stock, totals, triggers sendOrderConfirmationEmail
├── orders.model.js
└── dto/order.dto.js
```

The scaffolding you get for free by copying the auth module:

- `ApiError` / `ApiResponse` for uniform errors and payloads
- `validate(Dto)` middleware — swap the DTO class, done
- `authenticate` + `authorize(...roles)` reusable on any route
- Global error handler already converts anything thrown into a safe JSON response (Express 5 forwards async errors automatically)

### Production checklist

- [ ] Serve behind HTTPS (required for `secure` cookies to work)
- [ ] Strong, *separate* secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`
- [ ] Real SMTP provider + deliverability (SPF/DKIM) for verification mails
- [ ] `CLIENT_URL` set correctly — CORS and email links depend on it
- [ ] If frontend is on a **different site** (not just another port): set refresh cookie `sameSite: "none"` + `secure: true`, otherwise the browser will not send it — see notes below
- [ ] Centralized logging/monitoring on the error handler (currently logs nothing)

---

## Troubleshooting & Notes

| Symptom | Cause | Fix |
|---|---|---|
| `MongoDB connection error:` on start | Wrong/missing `MONGO_URI`, or compose env vars unset | Start compose first; ensure `MONGO_ROOT_USER/PASSWORD` present in `.env` |
| Verification email never arrives | SMTP creds wrong, or send error is only `console.error`-ed | Check terminal logs; test with Mailtrap |
| Refresh works locally but not in production | `sameSite: "strict"` cookie is withheld cross-site | Client on another *site* (e.g. `app.vercel.app` → `api.example.com`): use `sameSite: "none"`, `secure: true` |
| `429 Too Many Requests` during testing | Auth limiter: 10 requests / 15 min / IP | Restart server or wait; raise `limit` in `src/app.js` for local dev |
| `jwt malformed` / `Invalid or expired access token` (401) | Missing/rotated `JWT_*` secret, or token from the other pair | Keep access/refresh secrets distinct; restart clients after rotating |
| All routes 404 after adding a new one | Express 5 wildcard is `"{*path}"` — old Express 4 `"*"` syntax throws | Use `app.all("{*path}", …)` as in `src/app.js` |

### Known design trade-offs

- **Single active refresh session per user** — logging in on a second device rotates the token and invalidates the first (last-login-wins). Move to a per-device `sessions` collection if simultaneous multi-device sessions are required.
- **Stateless access tokens cannot be revoked before expiry (15 min)** — acceptable for most apps; for hard revocation add a token-denylist or keep access TTL short.
- **Rate limiter is per-IP and in-memory** — behind a proxy or in multi-instance deployments switch to a shared store (`express-rate-limit` Redis store) or results will be inconsistent.

---

## License

MIT
