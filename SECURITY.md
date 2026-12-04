# Kestrel security model

Kestrel is a local-first scouting workspace served by `server.js`. Security is enforced at the HTTP boundary so every route and every static asset inherits the same protections.

## Required production configuration

Set these in the Render environment — never in the repository or client code:

| Variable | Purpose |
| --- | --- |
| `KESTREL_ADMIN_PASSWORD` | Owner console password. **At least 12 characters.** No default exists; without it the owner console returns `503`. |
| `KESTREL_OWNER_CODE` | One-off founder unlock code. Keep it long and private. |
| `PADDLE_WEBHOOK_SECRET` | Paddle notification signature secret. |
| `STRIPE_WEBHOOK_SECRET` | Stripe notification signature secret. |
| `RESEND_API_KEY` | Transactional email delivery. |
| `PUBLIC_URL` | Canonical public origin. Prevents Host-header poisoning of billing and sign-in links. |
| `TRUST_PROXY` | Set to `1` only behind exactly one trusted TLS-terminating proxy. Render sets this automatically. |

Rotate any credential that has ever been committed, pasted into chat, or shared. Rotating `KESTREL_ADMIN_PASSWORD` invalidates existing owner sessions.

## Controls in place

- **Transport and headers:** HSTS on HTTPS, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy, a restrictive Content Security Policy with Paddle/Stripe/Google Fonts allowlists, COOP and same-origin CORP.
- **Request gate:** method allowlist (`GET`, `HEAD`, `POST`, `OPTIONS`), JSON-only API bodies, 64 KB body ceiling, 16 KB header ceiling, request and header timeouts.
- **Rate limits:** per-IP API and write ceilings plus tighter limits on checkout, confirmations, account changes, competitions, magic links, founder unlock and owner sign-in.
- **CSRF:** every unsafe request must be same-origin, except the signed Paddle webhook. Cookies are `HttpOnly`, `SameSite`, and `Secure` on HTTPS. Owner sessions use the `__Host-` prefix on HTTPS.
- **Sessions:** owner sessions are HMAC-signed and expire after 12 hours. Magic links are single-use, SHA-256 hashed at rest, and expire after 30 minutes. Sign-in responses never disclose whether an email exists.
- **Static files:** URL decoding, null/backslash rejection, dotfile blocking, sensitive-path blocking, root containment before and after `realpath`, and no POST fall-through.
- **Secrets and comparisons:** no built-in owner password, constant-time hash comparisons, and no secrets in client responses or logs.
- **Billing:** Paddle and Stripe signatures use timestamp tolerance and timing-safe comparison; webhook event IDs are deduplicated.
- **Export:** CSV cells are quoted and spreadsheet formula injection is neutralized.

## Deployment checklist

1. Keep `.env`, `.kestrel-data/`, local generated data and `version.json` out of deployments.
2. Serve only over HTTPS at the proxy; keep HSTS enabled.
3. Verify `/api/health` and load the main routes after each deploy.
4. Confirm `/api/admin/summary` returns `401` without an owner session.
5. Confirm direct requests to `/server.js`, `/.env`, `/.git/config` and `.kestrel-data` return `404`.
6. Rotate owner and webhook secrets on staff changes or suspected exposure.

## Operational limits

Rate-limit state is in memory and resets on restart. For multi-instance deployments, move counters to a shared store. Keep `TRUST_PROXY` unset unless a trusted proxy terminates TLS; otherwise clients could spoof forwarding headers.

Report a suspected issue privately to the maintainers rather than opening a public issue with exploit details.
