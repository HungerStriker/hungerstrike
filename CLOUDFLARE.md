# Cloudflare deployment map

The GitHub repository is the source of truth. Connect it to Cloudflare for deployment; do not upload private runtime data or credentials.

## Important: the backend is not migrated yet

The current site is a Python application. Its admin panel, accounts, newsletter subscriptions, post management, and uploads call the Python server in `server.py`. Cloudflare Pages can serve the frontend files, but publishing this repository as a static Pages site alone will not make those features work. Do not point your real domain at a static-only deployment and treat it as the complete site.

## Where the current files belong

| Current repository files | Cloudflare destination | Status |
| --- | --- | --- |
| `index.html`, `topic.html`, `post.html`, `account.html`, `admin.html` | Cloudflare Pages static assets | Frontend files; currently depend on the Python API for dynamic content and account/admin features. |
| `styles.css`, `detail.css`, `account.css`, `admin.css`, `script.js`, `detail.js`, `account.js`, `admin.js`, `mark.svg`, `assets/mark.svg` | Cloudflare Pages static assets | Browser-side styles, scripts, and images. Keep their existing relative paths intact when setting the Pages output directory. |
| `server.py` | Cloudflare Worker backend, after it is rewritten for Workers | Not directly deployable as-is: it starts a Python `ThreadingHTTPServer` and uses SQLite and SMTP. The HTTP routes and data operations need a Worker implementation. |
| SQLite schema and site/member data currently initialized by `server.py` | Cloudflare D1 | Create D1 migrations for topics, posts, settings, subscribers, sessions, challenges, and other required tables. Do not upload a live SQLite database to Pages or commit it to Git. |
| `data/uploads/` at runtime | Cloudflare R2 | Store uploaded files in a private bucket and serve them through authenticated or deliberately public Worker routes. This directory is runtime data and is not part of this source repository. |
| SMTP settings and optional AI/OAuth credentials | Cloudflare Worker secrets | Store credentials using the Cloudflare dashboard or Wrangler secrets. Never put secret values in GitHub, Pages variables exposed to browser code, or checked-in config. |
| `README.md`, `DEPLOYMENT.md`, `CLOUDFLARE.md` | GitHub repository | Project and operator documentation; these are not website runtime services. |

## Cloudflare products needed for a complete migration

1. **Pages** serves the HTML, CSS, JavaScript, and image files.
2. **Workers** implements the existing `/api/...`, `/topics/...`, and `/posts/...` routes and enforces authentication, authorization, CSRF protections, and validation.
3. **D1** stores site content, member accounts, sessions, and subscriber records.
4. **R2** stores uploaded resource files.
5. **Worker secrets** hold credentials used only by server-side code. Email delivery must use a supported email API/service; the current SMTP socket code cannot simply be copied into a Worker.
6. **DNS** connects your domain to the finished Pages/Worker deployment. Enable HTTPS and use the exact domain when configuring account links and any OAuth callbacks.

## Features that must be migrated and tested before launch

- Public content, topic, and post APIs.
- Admin sign-in, first-admin setup, session cookies, CSRF checks, and every admin content/subscriber endpoint.
- Member registration, verification codes, sign-in, password reset, preferences, unsubscribe, and email delivery.
- Resource upload/download behavior, with file-size/type checks and access controls.
- Optional OAuth and AI guide only after their credentials, callback URLs, provider terms, and data handling are configured.

Until that work is complete, the existing Python app is the only implementation of the admin and subscriber backend. Cloudflare DNS/proxying can be used with a separately hosted Python backend, but Pages by itself is not a substitute for that backend. Check service availability and applicable terms for your location before relying on Cloudflare or any integrated provider.
