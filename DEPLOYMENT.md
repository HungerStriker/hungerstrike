# Deployment notes

This repository contains the application source. GitHub Pages cannot run the Python backend, so the admin dashboard, member accounts, and subscriber features require a Python web host with persistent storage. Do not treat a temporary preview or an ephemeral filesystem as a production home for member data.

For the Cloudflare file map and the separate Worker/D1/R2 implementation, see [CLOUDFLARE.md](CLOUDFLARE.md) and [`cloudflare/README.md`](cloudflare/README.md). The root-level Python app still requires a Python-capable host.

## Required configuration

Set these values in your host's private environment settings, not in source files:

- `PORT` and `HOST=0.0.0.0` as required by the host.
- `HUNGER_STRIKE_DB` and `HUNGER_STRIKE_UPLOADS` on persistent storage.
- `PUBLIC_BASE_URL` to the canonical HTTPS site URL.
- `COOKIE_SECURE=1` when serving over HTTPS.
- `ADMIN_EMAIL` to an email address you control.
- SMTP settings (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM`) from a mail provider you control.

The admin panel and subscriber email verification depend on working SMTP. After deployment, create an account for the configured admin email at `/account`, verify it, and run `python3 server.py claim-admin` once from the host's console using the same environment and database. Do not share passwords or place them in this repository. The account must then sign in again to reach `/admin`.

The dashboard manages site copy, topics, posts, learning resources, and opted-in subscribers. Member accounts and subscriber data belong in the application's private persistent database and must not be uploaded to GitHub. Back up the database and uploaded files securely.

Optional Google/GitHub sign-in and the AI learning guide need additional provider credentials. Keep all credentials in the host's private settings. Configure provider callback URLs and review each provider's terms and data practices before enabling these features.

## Domain

Point your domain to the Python host according to that host's instructions, and enable HTTPS. Cloudflare can manage DNS and proxying, but it does not run this Python application by itself. GitHub Pages can serve static files only and will not provide the account, admin, or subscriber backend.
