# WhatsApp Automation & CRM Messaging Service

A provider-agnostic WhatsApp messaging microservice and dark-mode CRM dashboard built with **React, TypeScript, Express, and PostgreSQL (Prisma)**. Supports templated single & bulk outbound messaging, PostgreSQL-backed rate-limited queuing with exponential backoff retries, future message scheduling, inbound webhook handling (`STOP` opt-outs & `FEES` keyword auto-replies), role-based access control (`OWNER` vs `STAFF`), team access management, and a built-in **Live Webhook Simulator** drawer.

---

## Architecture

```mermaid
flowchart LR
  UI["React + Vite + Tailwind UI"] -->|JWT + REST| API["Express + TypeScript API"]
  API --> DB[("PostgreSQL (Prisma)")]
  SCHED["Scheduler Worker (10s, FOR UPDATE SKIP LOCKED)"] --> DB
  QUEUE["Queue Worker (Token Bucket 5 msg/s + Retries)"] --> DB
  QUEUE --> FACTORY["provider.factory.ts (WHATSAPP_PROVIDER)"]
  FACTORY -->|mock| MOCK["MockWhatsAppProvider"]
  FACTORY -->|meta| META["MetaWhatsAppProvider (Graph API v21.0)"]
  META -->|Webhooks| API
  UI -->|Simulator Drawer| API
```

### Key Architectural Highlights
- **Provider Isolation (`backend/src/providers/`)**: All messaging goes through the `WhatsAppProvider` interface (`sendMessage`, `parseWebhook`). Switching between `MockWhatsAppProvider` and `MetaWhatsAppProvider` requires only toggling `WHATSAPP_PROVIDER=mock|meta` in `.env` — zero changes to business logic or workers.
- **Zero-Redis PostgreSQL Queue & Scheduler (`backend/src/workers/`)**: Uses `FOR UPDATE SKIP LOCKED` with a 30-second visibility lease on `next_retry_at` so multiple server instances never double-pick a message, eliminating external Redis dependencies on single-container deployments.
- **Rate Limiting & Exponential Backoff**: A token-bucket rate limiter caps outbound throughput at **5 messages/second**. Transient failures (`429`, `5xx`, network errors) retry up to 3 times with `2s → 4s → 8s` exponential backoff; permanent errors (`400`, `131026`, `CONTACT_OPTED_OUT`) fail immediately.
- **Idempotency**: Outbound requests are deduplicated both by explicit `idempotencyKey` and by matching `(contactId, templateId, renderedBody)` within a 60-second window.

---

## Tech Stack
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Axios, Lucide Icons
- **Backend**: Node.js, Express, TypeScript, Zod, JWT (`jsonwebtoken`), `bcryptjs`
- **Database**: PostgreSQL + Prisma ORM

---

## Local Setup

### 1. Prerequisites
- Node.js 18+
- PostgreSQL 14+

### 2. Backend Setup
```bash
cd backend
cp .env.example .env
# Update DATABASE_URL and JWT_SECRET in backend/.env

npm install
npx prisma generate
npx prisma db push
npx prisma db seed
npm run dev
```
Backend starts on `http://localhost:4000` (health check: `GET http://localhost:4000/api/health`).

### 3. Frontend Setup
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Frontend starts on `http://localhost:5173`.

---

## Seeded Demo Credentials & Test Contacts

| Role | Email | Password | Permissions |
| :--- | :--- | :--- | :--- |
| **OWNER** | `owner@demo.com` | `owner123` | Full access (templates, contacts CRUD/opt-in, team/role management, send, schedule, logs) |
| **STAFF** | `staff@demo.com` | `staff123` | View logs/contacts/templates, send & schedule messages |

### Seeded Edge-Case Contacts
- **`Vikram Patel` (`+919876543212`)** & **`Arjun Malhotra` (`+919876543217`)**: Seeded with `optedOut: true` to test `CONTACT_OPTED_OUT` blocking and Owner opt-in recovery.
- **`Retry Test User (999)` (`+919000000999`)**: Phone ending in `999` triggers simulated `429`/`503` transient errors in `MockWhatsAppProvider` so exponential backoff retries (`attempts: 1 → 2 → 3`) are easy to observe in logs.

---

## API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Returns DB connection status & active provider (`mock` \| `meta`) |
| `POST` | `/api/auth/login` | Public | Authenticates user and returns JWT + role |
| `GET` | `/api/auth/me` | All | Returns current authenticated user profile |
| `GET` | `/api/templates` | All | Lists all message templates |
| `POST` | `/api/templates` | `OWNER` | Creates template & auto-extracts `{{variables}}` |
| `DELETE` | `/api/templates/:id` | `OWNER` | Deletes template |
| `GET` | `/api/contacts` | All | Lists contacts with opt-out & pending fee info |
| `POST` | `/api/contacts` | `OWNER` | Creates a new contact (E.164 validated) |
| `PATCH` | `/api/contacts/:id` | `OWNER` | Updates contact name, phone, or pending fee |
| `DELETE` | `/api/contacts/:id` | `OWNER` | Deletes contact and associated message history |
| `PATCH` | `/api/contacts/:id/opt-in` | `OWNER` | Re-enables an opted-out contact |
| `GET` | `/api/users` | `OWNER` | Lists all team accounts |
| `POST` | `/api/users` | `OWNER` | Creates a new `STAFF` or `OWNER` account |
| `PATCH` | `/api/users/:id/role` | `OWNER` | Promotes/demotes user role (`OWNER` ↔ `STAFF`) |
| `DELETE` | `/api/users/:id` | `OWNER` | Revokes user access and deletes account |
| `POST` | `/api/messages/send` | All | Queues single or bulk CSV messages (immediate or scheduled) |
| `PATCH` | `/api/messages/:id/cancel` | All | Cancels a pending scheduled message |
| `GET` | `/api/messages` | All | Paginated, filterable message log |
| `GET` | `/api/webhooks/whatsapp` | Public | Meta Cloud API webhook verification handshake |
| `POST` | `/api/webhooks/whatsapp` | Public | Handles inbound replies (`STOP`, `FEES`) & delivery receipts |

---

## Core Features

- **Template Management**: `{{variable}}` auto-extraction, duplicate name/empty body rejection, `OWNER`-only create/delete.
- **Outbound Sending & Reliability**: Single & CSV bulk send (with per-row error isolation), live WhatsApp bubble preview, `CONTACT_OPTED_OUT` enforcement, 5 msg/sec token-bucket rate limiter, 3x exponential backoff retries (`2s → 4s → 8s`), and idempotency (UUID key + 60s window).
- **Message Scheduling**: Future timestamp scheduling, 10s `FOR UPDATE SKIP LOCKED` scheduler worker, and cancellation for pending `QUEUED` messages.
- **Inbound Webhooks & Auto-Reply**: `GET`/`POST /api/webhooks/whatsapp` with Meta challenge verification, `STOP` opt-out + auto-cancellation of pending scheduled messages, `FEES` auto-reply with `pending_fee` balance, and `SENT → DELIVERED / FAILED` status updates.
- **Contacts CRM & Team Access Control**: Full Owner-gated Contacts CRUD + Opt-In recovery, plus a Team management panel to create new Staff/Owner IDs, switch roles, or revoke access.
- **Message Logs & Simulator**: Auto-polling (5s) paginated & filterable dashboard + built-in **Webhook Simulator** drawer.

### Future Improvements
- Verify Meta webhook `X-Hub-Signature-256` HMAC signatures in production mode.
- Add automated unit & integration tests (Vitest / Supertest) for worker retries and webhook flows.
- Support rich media attachments and Meta pre-approved template syncing.
- Add BullMQ + Redis adapter option for multi-region high-throughput worker scaling.

---

## Assumptions
1. **Zero-Redis Worker**: PostgreSQL `FOR UPDATE SKIP LOCKED` is used instead of Redis/BullMQ for simpler single-container deployment while maintaining concurrency safety.
2. **Phone Format**: All contacts use E.164 format (e.g., `+919876543210`).
3. **`FEES` Auto-Reply**: System auto-replies bypass the user-selected template requirement and render directly from `contacts.pending_fee`.
4. **Mock Provider Behavior**: Simulates 200–500ms latency and ~10% random `429`/`503` transient failures (plus deterministic failures on numbers ending in `999`).
