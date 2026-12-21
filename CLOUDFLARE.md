# Cloudflare deployment map

The GitHub repository is the source of truth. A separate Cloudflare project is prepared in [`cloudflare/`](cloudflare/README.md); the existing Python implementation at the repository root remains unchanged.

## Which files go where

| Files | Cloudflare product / location |
| --- | --- |
| `cloudflare/public/*.html`, `*.css`, `*.js`, `*.svg`, and `cloudflare/public/assets/` | Worker Static Assets. These are the frontend files; keep their relative paths intact. |
| `cloudflare/src/index.js` | Cloudflare Worker entry point. It implements public content, member sign-in/verification, admin routes, subscriber management, and R2 resource files. |
| `cloudflare/migrations/0001_init.sql` | D1 migration. It creates the content, subscriber, session, verification, and rate-limit tables and seeds the starter library. |
| `cloudflare/wrangler.toml` | Wrangler deployment configuration. It binds the Worker to static assets, D1, and R2. Replace the placeholder D1 ID after creating the database. |
| `cloudflare/.dev.vars.example` | Local-development variable-name/example file. Copy it to `.dev.vars` for testing; keep real values in Cloudflare Worker settings/secrets, never Git. |
| `cloudflare/README.md` | Deployment, first-admin setup, email contract, and feature limitations. |
| `server.py` and the root-level static files | Original Python app and frontend; retained separately and not used by the Cloudflare Worker project. |

This prepared version uses **Workers Static Assets**, not Cloudflare Pages. The complete setup uses:

- **Workers + Static Assets** for the frontend and application routes.
- **D1** for topics, posts, settings, member accounts, sessions, and subscribers.
- **R2** for resource uploads.
- **Worker secrets/variables** for app secrets, bootstrap token, email API key, admin email, sender, and canonical domain.
- **Cloudflare DNS** to connect your domain after the Worker has been deployed and tested.

The Worker supports the current admin and free subscriber flows. Email verification requires a configured HTTPS email API that accepts the Resend-compatible request format documented in `cloudflare/README.md`. The AI guide and Google/GitHub OAuth are deliberately disabled in this port. Paid checkout and crypto payments are not included.

The Cloudflare project is prepared but not deployed: you still need a Cloudflare account with Workers, D1, and R2 available, create the database and bucket, set secrets and email configuration, apply the migration, and deploy. Do not point your real domain at it until the test deployment passes. Verify product and provider availability for your location.
