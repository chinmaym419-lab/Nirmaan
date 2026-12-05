# NELE AI — Rent Right (ClauseGuard)

**Understand your rental agreement before you sign. Protect your deposit after you move in.**

NELE AI (ClauseGuard) is a working full-stack prototype of an AI Tenant Protection Copilot built for Indian tenants. Tenants can upload or import a rental agreement, extract structured key terms, review deterministic + AI risk flags, draft fair negotiation messages, store timestamped move-in/move-out condition evidence, track rent receipts and complaints, and ask questions in English, Kannada (ಕನ್ನಡ), or Hindi (हिन्दी).

> **Disclaimer**: ClauseGuard / NELE AI provides legal information, not legal advice. Consult a qualified lawyer for your situation.

---

## Quick Start & Demo Account

The fastest way to test the full end-to-end flow (under 90 seconds) is clicking **"Try with sample agreement"** on the landing page, which signs into the pre-seeded Bengaluru tenant demo account and opens a complete risk report immediately.

- **Demo Email**: `demo@clauseguard.test`
- **Demo Password**: `TenantDemo@2026`

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide icons, jsPDF
- **Backend**: Express (`server.ts`), WebSockets (`ws`) for real-time voice assistance
- **Database**: Cloud SQL (PostgreSQL) via `pg` + Drizzle ORM (`src/db/schema.ts`, 18 tables)
- **AI**: Google GenAI SDK (`@google/genai`) server-side only:
  - `gemini-4-hydrogen` (Multimodal extraction, High-Thinking Risk Analysis, Negotiation Drafting, Grounded Q&A)
  - `gemini-3.1-flash-lite` (Complaint follow-up drafts)
  - `gemini-embedding-2` (Semantic clause search and Q&A context retrieval)
  - `gemini-4-live` (Real-time voice assistant via `/ws/live`)
- **Workspace & Auth**: Firebase Auth (Google Sign-In) + Google Drive API (`drive.readonly`, `drive.file`) + server-side `scrypt` email/password authentication.

---

## Environment Variables

See `.env.example` for all supported variables:

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | Server-side Gemini API key (never exposed to browser) |
| `APP_URL` | Public URL of the running applet |
| `SQL_HOST`, `SQL_PORT`, `SQL_DATABASE`, `SQL_USER`, `SQL_PASSWORD` | Cloud SQL PostgreSQL connection details (auto-injected when Cloud SQL is provisioned) |
| `PORT` | Server port (defaults to `3000`) |

---

## Commands

```bash
# Install dependencies
npm install

# Run development server (Express + Vite middleware on port 3000)
npm run dev

# Build for production
npm run build

# Start production server
npm start

# Run pure-logic unit tests (PII masking, clause splitting, 12-rule risk engine, rent validation)
npx --yes tsx --test src/lib/rulesEngine.test.ts
```

---

## Prototype Scope (Honest Labels)

- **Real (Working)**:
  - Email + password auth (`scrypt`), password reset, Google Sign-In, instant sample-agreement demo flow.
  - Upload PDF, JPG, PNG, DOCX, XLSX, PPTX (max 10 MB), camera capture, manual text paste, and Google Drive import/export.
  - PII masking prior to Gemini calls, 12 deterministic risk rules, AI high-thinking risk explanation & severity clamping (±1), semantic search.
  - Legal benchmarking strictly against `verified` rows in `legal_knowledge` (includes the attached official Karnataka Gazette Act No. 07 of 2026 PDF). Unverified state topics explicitly display `"No verified source for your state"`.
  - Negotiation drafter (Polite / Firm / Short; WhatsApp / Email / Formal letter; Copy, `wa.me`, `mailto:`, PDF export).
  - Move-in / move-out evidence checklists, immutable server timestamps & SHA-256 photo hashes, Finalise lock, side-by-side comparison, and PDF evidence report export.
  - Rent tracker, numbered PDF rent receipts, complaint tracker with status timeline, grounded Ask AI chat + live voice assistant, Notification Bell, Admin Legal Knowledge verification, and Settings data export / account deletion.
- **Simulated (Labelled `Demo`)**:
  - In-app scheduled rent/expiry reminders (no external SMS/WhatsApp/email dispatch).
  - Manual landlord response status tracking in Negotiation.
- **Planned (Greyed `Planned` cards only)**:
  - Real SMS/WhatsApp/email delivery, e-stamping/e-signing, lawyer marketplace, payment gateway, multi-state law expansion beyond seeded states, landlord portal, third-party notarisation.
