# MAETRADE backend foundation

## Planned runtime

- Cloudflare Worker API (TypeScript; Hono after dependency and runtime setup).
- Cloudflare D1 for relational records.
- Google and email authentication must be verified server-side. The API must never trust a client-supplied `user_id`.
- Every account-owned query must include the authenticated user identity. Composite foreign keys also prevent a record from linking an account owned by another user.
- Secrets and OAuth credentials belong in Cloudflare Worker secrets, never in Git or browser code.

## Database

Apply SQL migrations in order using the Cloudflare D1 migration workflow after the user has selected/connected the intended Cloudflare account and approved resource creation. This migration is a fresh schema: it does not import or modify the legacy localStorage workspace.

The schema supports USD, USC, IDR, and EUR account currencies. Broker-reported gross P&L is stored separately from commission, signed swap, and other fees. Closed trades require close time, exit price, and gross P&L.

## Security invariants

1. Resolve identity from a verified server-side session/token only.
2. Never accept `user_id` from request bodies as authority.
3. Scope all SELECT, UPDATE, and DELETE operations by authenticated user ID.
4. Use parameterized SQL statements.
5. Keep OAuth secrets and session-signing keys in Worker secrets.
6. Do not deploy or create paid resources without explicit approval.
