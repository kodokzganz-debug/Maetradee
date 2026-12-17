# MAETRADE Worker API

Routes:
- GET /api/health
- POST /api/auth/register { email, password } (12+ character password)
- POST /api/auth/login { email, password }
- POST /api/auth/google { credential } (Google ID token)
- GET /api/auth/me
- POST /api/auth/logout
- GET /api/accounts
- POST /api/accounts { name, broker?, currency, initialBalance? }

Set Worker bindings/secrets: D1 binding `DB`, secret `GOOGLE_CLIENT_ID`, variable `APP_ORIGIN` (exact HTTPS app origin). Cookies are Secure, HttpOnly, SameSite=Lax. Passwords use PBKDF2-SHA256 (210,000 iterations) with random salts. Session tokens are random and only SHA-256 hashes are stored.

Google credential verification is performed server-side using Google's tokeninfo endpoint and checks audience, subject, email, and email_verified. Do not enable production traffic until OAuth client configuration, exact app origin, HTTPS, abuse/rate limiting, and deployment smoke tests are configured. The API never accepts a client-provided user ID; account queries are scoped to the authenticated session.

Apply the fresh D1 migration using `wrangler d1 migrations apply` after creating/binding the intended database. This repo commit does not create Cloudflare resources or deploy anything.
