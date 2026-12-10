# MediNexus – AI Telemedicine Platform

React (Vite + Tailwind) frontend + Node/Express (TypeScript) backend. AI via the free Groq API,
video via Jitsi Meet.

## Database
Set `MONGODB_URI=mongodb://localhost:27017/medinexus` in `.env` to store everything in MongoDB
(database `medinexus`, one collection per entity, indexes created automatically, file/text fields encrypted).
First start seeds demo data. Check the connection with `npm run db:check`.
Without `MONGODB_URI` the app falls back to an encrypted local JSON file.

## Run it
```bash
npm install
cp .env.example .env        # add GROQ_API_KEY (optional but needed for AI features)
npm run build               # builds telemedicine-frontend/dist
npm run dev                 # http://localhost:3000  (API + built frontend)
```
For frontend hot-reload: `cd telemedicine-frontend && npx vite` (set `VITE_API_URL=http://localhost:3000`).

## Demo accounts (password `MediNexusDemo123!`)
| Role | Email |
|---|---|
| Patient | ayesha.khan@medinexus.local |
| Doctor | sana.malik@medinexus.local |
| Admin | admin@medinexus.local |

Doctors/admins use a 2-step login. The server issues a one-time 6-digit code (5 min, 5 attempts).
In development the code is shown on screen and printed in the server log; in production
(`NODE_ENV=production`) it is **not** returned – connect an email/SMS provider in `server.ts` (`MFA_CHALLENGE_ISSUED`).
Admin accounts cannot be self-registered (set `ALLOW_ADMIN_SIGNUP=true` only to bootstrap one).

## What follows the system-design PDF
- 17 screens + Messages/Notifications/Settings; patient / doctor / admin RBAC
- Red-flag rules run before the LLM; emergency escalation
- Slot holds, booking, consultation notes, Jitsi video
- Reports: type + magic-byte validation, malware/active-content scan, SHA-256, OCR text, chunking, source evidence, correction
- RAG chat: scoped to selected reports, TF-IDF retrieval, citations, explicit "cannot confirm" answers
- Prescription safety: signing blocked while high-severity alerts are unresolved (override reason required)
- Chest X-ray: AI findings come only from the vision model (no invented numbers); heatmap drawn from model regions; doctor confirm / modify / reject
- Consent is explicit (no record = no consent); doctors see patient data only with an appointment **and** consent
- Append-only hash-chained audit log, safety events, agent runs, admin policy/reviewers/audit export
- Rate limiting, `Idempotency-Key` on booking/holds/prescriptions/uploads, security headers

## Known limits (be honest in your viva/report)
- MongoDB path was unit-tested against a fake driver only (the build sandbox cannot run mongod); run `npm run db:check` and a quick login on your machine to confirm. Retrieval is keyword/TF-IDF, not a vector DB.
- No trained X-ray model / Grad-CAM: findings are from a general vision LLM, decision support only.
- Data file is AES-256-GCM encrypted at rest (`DATA_ENCRYPTION_KEY`; auto-generated `.data-key` in dev). Malware scan is a lightweight built-in check (use ClamAV in production).
- MFA code delivery (email/SMS) must be wired for production.
- Demo accounts are seeded; remove them before any real deployment.
