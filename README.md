# Bitespeed Backend Task: Identity Reconciliation

A production-ready REST API that identifies and consolidates customer contact information across multiple purchases — even when different emails and phone numbers are used for each order.

---

## Problem Statement

FluxKart.com needed a way to link orders made by the same person using different contact details. This service receives contact information at checkout and reconciles it into a single unified customer identity, maintaining a primary/secondary contact hierarchy.

---

## Live Endpoint

```
POST https://bitespeed-identity-lxsj.onrender.com/identify
```

> **Note:** The service is hosted on Render's free tier. The first request after a period of inactivity may take 10–15 seconds to respond (cold start). Subsequent requests are fast.

---

## API Reference

### `POST /identify`

Accepts an email, a phone number, or both. Finds or creates the matching contact cluster and returns the consolidated identity.

**Request Body** (JSON):
```json
{
  "email": "mcfly@hillvalley.edu",
  "phoneNumber": "123456"
}
```

At least one of `email` or `phoneNumber` must be provided.

**Response** `200 OK`:
```json
{
  "contact": {
    "primaryContatctId": 1,
    "emails": ["lorraine@hillvalley.edu", "mcfly@hillvalley.edu"],
    "phoneNumbers": ["123456"],
    "secondaryContactIds": [23]
  }
}
```

| Field | Description |
|---|---|
| `primaryContatctId` | ID of the oldest (primary) contact in the cluster |
| `emails` | All emails in the cluster, primary's email first |
| `phoneNumbers` | All phone numbers in the cluster, primary's first |
| `secondaryContactIds` | IDs of all secondary contacts linked to the primary |

**Error Response** `400 Bad Request`:
```json
{
  "error": "At least one of 'email' or 'phoneNumber' must be provided."
}
```

---

### `GET /health`

Returns service health status.

```json
{ "status": "ok" }
```

---

## Reconciliation Logic

### 1. No existing match → New primary contact
If no contact exists with the given email or phone number, a new `primary` contact is created.

### 2. Match found, new information → New secondary contact
If a match is found but the request contains a new email or phone number not seen before, a new `secondary` contact is created and linked to the primary.

### 3. Match spans two separate clusters → Merge
If the request links two previously unconnected clusters (e.g., an email from cluster A and a phone from cluster B), the clusters are merged. The **older** primary wins — the newer primary is demoted to `secondary` and all its secondaries are re-linked to the winner.

### 4. Exact match, no new info → Return existing consolidated contact
No new records are created. The current state of the cluster is returned.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 22 + TypeScript |
| Framework | Express.js |
| ORM | Prisma v7 |
| Database | PostgreSQL (Neon — free, permanent tier) |
| Hosting | Render.com (free tier) |

---

## Database Schema

```prisma
model Contact {
  id             Int            @id @default(autoincrement())
  phoneNumber    String?
  email          String?
  linkedId       Int?           // ID of the primary contact this is linked to
  linkPrecedence LinkPrecedence // "primary" | "secondary"
  createdAt      DateTime       @default(now())
  updatedAt      DateTime       @updatedAt
  deletedAt      DateTime?
}

enum LinkPrecedence {
  primary
  secondary
}
```

---

## Local Development

### Prerequisites
- Node.js 18+
- Docker (for local PostgreSQL) or a Neon/Render PostgreSQL connection string

### Setup

```bash
# 1. Clone the repository
git clone https://github.com/shatis26/bitespeed-identity.git
cd bitespeed-identity

# 2. Install dependencies
npm install

# 3. Set environment variables
cp .env.example .env
# Edit .env and set your DATABASE_URL

# 4. Start a local PostgreSQL instance (optional, uses Docker)
docker run --name bitespeed-pg \
  -e POSTGRES_USER=bitespeed \
  -e POSTGRES_PASSWORD=bitespeed \
  -e POSTGRES_DB=bitespeed \
  -p 5432:5432 -d postgres:16-alpine

# 5. Run database migrations
npx prisma migrate dev --name init

# 6. Start the development server
npm run dev
```

Server starts at `http://localhost:3000`

### Environment Variables

| Variable | Description | Example |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:pass@host:5432/db` |
| `PORT` | Port to listen on (default: `3000`) | `3000` |

---

## Deployment (Render.com)

1. Push repo to GitHub
2. Create a **Web Service** on Render connected to the GitHub repo
3. Add environment variable `DATABASE_URL` (Neon or Render PostgreSQL connection string)
4. Set the following:
   - **Build Command:** `npm install && npx prisma migrate deploy && npm run build`
   - **Start Command:** `npm start`

Render auto-deploys on every push to `main`.

---

## Test Cases

All scenarios from the task specification are handled and verified:

| Scenario | Behaviour |
|---|---|
| New contact (no match) | Creates primary, returns empty `secondaryContactIds` |
| Same phone + new email | Creates secondary linked to existing primary |
| Same email + new phone | Creates secondary linked to existing primary |
| Exact same data again | Idempotent — no duplicates created |
| Lookup by phone only | Returns full consolidated cluster |
| Lookup by email only | Returns full consolidated cluster |
| Two separate clusters linked | Older primary wins, newer primary demoted to secondary |
| `null` field values | Treated as not provided |
| Both fields missing | Returns `400` with descriptive error |
| Empty string fields | Returns `400` with descriptive error |

---

## Repository

**GitHub:** https://github.com/shatis26/bitespeed-identity  
**Live API:** https://bitespeed-identity-lxsj.onrender.com
