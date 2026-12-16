# MAETRADE P&L Manager

A separate Android-first React + TypeScript foundation inside the existing repository. The legacy root application is intentionally untouched.

## Run locally
```bash
cd pnl-manager
npm install
npm run dev
```

## Build
```bash
npm run build
```

## Current foundation
- Responsive dark purple glassmorphism dashboard.
- Overview metrics and recent-trades table.
- Temporary in-memory manual trade entry for UI validation.
- No authentication, persistence, broker import, or live analytics are wired yet.

## Planned next slices
1. Domain model, account isolation, and P&L/fee calculation tests.
2. Cloudflare Worker + Hono API and D1 schema.
3. Google OAuth and email authentication.
4. CSV mapping, preview, validation, and duplicate-safe import.
5. Risk profiles, expenses, and verified analytics.

The existing root-level app remains the legacy version. This folder is the new application workspace.