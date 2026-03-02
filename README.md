# Bitespeed Identity Reconciliation

A web service that identifies and consolidates customer contact information across multiple purchases — even when different emails and phone numbers are used.

## Live Endpoint

```
POST https://bitespeed-identity-lxsj.onrender.com/identify
```

## API

### `POST /identify`

**Request body** (JSON):
```json
{
  "email": "user@example.com",
  "phoneNumber": "123456"
}
```
At least one of `email` or `phoneNumber` must be provided.

**Response** (`200 OK`):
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

### `GET /health`
Returns `{ "status": "ok" }` — used for health checks on Render.

---

## Local Development

### Prerequisites
- Node.js 18+
- PostgreSQL database

### Setup

```bash
# Install dependencies
npm install

# Set environment variables
cp .env.example .env
# Edit .env and set your DATABASE_URL

# Run database migrations
npx prisma migrate dev --name init

# Start dev server
npm run dev
```

### Environment Variables

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `PORT` | Port to listen on (default: `3000`) |

---

## Deployment on Render.com

1. Push this repo to GitHub
2. Create a **PostgreSQL** database on Render (free tier)
3. Create a **Web Service** connected to your GitHub repo
4. Set environment variable `DATABASE_URL` to the Render internal connection string
5. **Build Command:** `npm install && npx prisma migrate deploy && npm run build`
6. **Start Command:** `npm start`

Render auto-deploys on every push to `main`.

---

## Tech Stack

- **Runtime:** Node.js + TypeScript
- **Framework:** Express.js
- **ORM:** Prisma
- **Database:** PostgreSQL
- **Hosting:** Render.com

---

## Reconciliation Logic

1. **No match** → create a new primary contact
2. **Match found, same cluster** → if new info present, create a secondary; otherwise return existing consolidated contact
3. **Match spans multiple clusters** → merge: oldest primary wins, newer primaries become secondaries; all their secondaries are re-linked to the winner
