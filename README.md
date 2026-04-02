# Golf Charity Subscription Platform (PRD Sample Build)

This project is a full-stack sample implementation of the Digital Heroes PRD (March 2026) for a golf subscription platform that combines:

- subscription lifecycle
- stableford score tracking
- monthly reward draws
- charity contribution logic
- winner verification and payout tracking
- subscriber + admin dashboards

## Stack

- Backend: Node.js + Express
- Database: SQLite (`better-sqlite3`)
- Auth: JWT
- Frontend: Responsive HTML/CSS/JS (single deployed app + landing page)

## Local Setup

1. Install dependencies:
```bash
npm install
```

2. Create environment file:
```bash
copy .env.example .env
```

3. Seed demo data:
```bash
npm run seed
```

4. Start server:
```bash
npm run dev
```

5. Open:
- Landing: `http://localhost:4000`
- App panel: `http://localhost:4000/app.html`

## Demo Credentials

- Admin:
  - Email: `admin@golfclarity.app`
  - Password: `Admin@123`
- Subscriber:
  - Email: `user@golfclarity.app`
  - Password: `User@123`

## Feature Coverage (PRD Mapping)

1. Subscription & access control
- Monthly and yearly plans
- Active/cancelled/lapsed states
- Protected score entry flow requires active subscription

2. Score management
- Score range validation: `1–45`
- Date required per score
- Auto rolling logic to keep latest 5 scores only
- Reverse chronological display

3. Draw & reward engine
- Draw modes: `random` and `algorithmic`
- Simulation endpoint
- Publish endpoint
- 5/4/3 match tiers
- Jackpot rollover when no 5-match winner

4. Prize pool
- Prize share captured from each subscription
- Auto tier split:
  - 5-match: 40%
  - 4-match: 35%
  - 3-match: 25%
- Equal split among winners per tier

5. Charity
- Charity selection at signup
- Minimum charity share 10%
- User can update charity percentage
- Admin charity CRUD
- Featured charity support

6. Winner verification
- Winner proof URL upload
- Admin approve/reject flow
- Payment state tracking (`pending -> paid`)

7. Dashboards
- Subscriber dashboard:
  - subscription state
  - score management
  - charity preference
  - draw participation
  - winnings summary and status
- Admin dashboard:
  - users
  - draw controls
  - winners verification + payout
  - charity management
  - analytics overview

## Key API Routes

- Auth: `/api/auth/register`, `/api/auth/login`, `/api/auth/me`
- Subscriptions: `/api/subscriptions/me`, `/api/subscriptions/subscribe`, `/api/subscriptions/cancel`
- Scores: `/api/scores/me`, `/api/scores`, `/api/scores/:scoreId`
- Draws: `/api/draws`
- Winnings: `/api/winnings/me`, `/api/winners/:winnerId/proof`
- Public charities: `/api/public/charities`
- Admin:
  - `/api/admin/users`
  - `/api/admin/subscriptions/:subscriptionId`
  - `/api/admin/charities`
  - `/api/admin/draw/config`
  - `/api/admin/draw/simulate`
  - `/api/admin/draw/publish`
  - `/api/admin/winners`
  - `/api/admin/reports/overview`
  - `/api/admin/reports/emails`

## Production Notes (for Vercel/Supabase adaptation)

This sample is implemented in a single Node + SQLite service to keep evaluation quick.

For strict PRD deployment constraints:

1. Move SQLite schema to Supabase (Postgres).
2. Deploy frontend + API separately to new Vercel account.
3. Replace local JWT auth with secure cookie sessions or Supabase Auth.
4. Replace mock subscription activation endpoint with Stripe checkout + webhooks.
5. Replace proof URL input with storage upload pipeline (Supabase Storage / S3).

## Testing Checklist

- [x] Signup and login
- [x] Monthly and yearly subscription actions
- [x] 5-score rolling replacement logic
- [x] Draw simulation and publish
- [x] Charity selection and percentage updates
- [x] Winner proof submission and admin verification
- [x] Payout state update
- [x] User and admin dashboard modules
- [x] Responsive UI (mobile + desktop)
