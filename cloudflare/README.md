# Hunger Strike — Cloudflare deployment

This is a separate Cloudflare implementation. It does not replace or alter the Python app in the repository root.

## What is included

- `public/`: the site's HTML, CSS, browser JavaScript, and images. Workers Static Assets serves these files.
- `src/index.js`: Cloudflare Worker routes for the public site APIs, verified member accounts, admin dashboard/content management, subscriber export and email updates, and resource file handling.
- `migrations/0001_init.sql`: D1 schema plus initial topic, post, resource, and site-copy records.
- `wrangler.toml`: Worker, asset, D1, and R2 bindings. Replace the D1 ID after creating the database.
- `.dev.vars.example`: names and example formats for local development only. Copy to `.dev.vars` for local work; never put real credentials in Git.

This uses one Worker project with static assets rather than Pages plus a separately routed API. Pages is not required for this deployment.

## Deploy steps

Use the Wrangler CLI from this directory. The account must have Workers, D1, and R2 enabled, and these products must be available to you in your location.

Before deploying, check current Cloudflare quotas and pricing for Workers, D1, and R2, plus your email provider's limits. Free-tier terms and availability can change.

1. Install/use Wrangler and authenticate with the Cloudflare account you control.
2. Create the D1 database `hunger-strike` and R2 bucket `hunger-strike-uploads`. Replace `database_id` in `wrangler.toml` with the D1 ID returned by Cloudflare.
3. Apply the schema and starter content with `wrangler d1 migrations apply DB --remote`.
4. Create long random values locally and add them as Worker secrets. Required:
   - `APP_SECRET`: at least 32 characters, used to protect verification-code hashes.
   - `BOOTSTRAP_TOKEN`: at least 32 characters, used once to enable the first admin.
   - `EMAIL_API_KEY`: API credential for a Resend-compatible outbound email API.
5. In Worker settings, configure non-secret variables:
   - `ADMIN_EMAIL`: the inbox you control that will become the first admin.
   - `EMAIL_FROM`: a sender address verified with your email provider.
   - `PUBLIC_BASE_URL`: the final HTTPS website origin, such as `https://your-domain.example`.
   - `EMAIL_API_URL`: optional; defaults to the Resend email endpoint in `wrangler.toml`.
6. Deploy with `wrangler deploy`. Test the `workers.dev` address before connecting your domain.
7. Create a member account using the configured `ADMIN_EMAIL`, verify the email code, then make the one-time admin claim from a trusted terminal:

   ```sh
   curl --fail-with-body -X POST "https://YOUR-WORKER-DOMAIN/api/admin/claim" \
     -H "Authorization: Bearer YOUR_BOOTSTRAP_TOKEN" \
     -H "Origin: https://YOUR-WORKER-DOMAIN" \
     -H "Content-Type: application/json" \
     --data '{}'
   ```

   Do not paste the token into chat or commit it. Remove/rotate `BOOTSTRAP_TOKEN` in Worker secrets after the claim succeeds. The endpoint refuses further claims once an admin exists.
8. Sign in again at `/account`, confirm `/admin` opens, test subscriber signup/unsubscribe and a small email update, then attach your domain using Cloudflare's dashboard and follow its DNS instructions.

For local development, copy `.dev.vars.example` to `.dev.vars`, use local bindings, and never commit `.dev.vars`. `wrangler.toml` contains only a placeholder database ID and non-secret settings.

Run the dependency-free route smoke test with `node tests/smoke.mjs`. Apply the D1 migration to a local test database with Python's built-in `sqlite3` before deploying schema changes.

## Email provider contract

The Worker sends JSON requests to an HTTPS endpoint using a bearer API key and a Resend-compatible body:

```json
{"from":"Verified Sender <sender@example.com>","to":["person@example.com"],"subject":"Subject","text":"Plain text message"}
```

Confirm your provider accepts this API shape, permits your use case and location, and has verified your sender. Until all email values are configured, account verification and password-reset requests are unavailable. The admin dashboard reports email delivery as disabled.

## Scope and safeguards

- Email verification is required for account creation and every password sign-in. Codes expire in ten minutes, have five attempts, and requests are rate-limited in D1.
- Session cookies are Secure, HttpOnly, SameSite=Lax, and CSRF-protected for state-changing requests.
- The first-admin route requires the private bootstrap token and a verified account matching `ADMIN_EMAIL`.
- Admin APIs require an admin session; the dashboard file itself is gated by the Worker.
- Subscriber exports are private CSV responses. Resource uploads are limited to 5 MB and checked by extension; objects are served as attachments with `nosniff`.
- Community mail sends at most 100 opted-in recipients per request. Review the provider limits before sending updates.
- AI guide and Google/GitHub OAuth are intentionally reported disabled in this Cloudflare starter. Their backend integrations need separate provider setup and testing.
- Paid subscriptions or crypto payments are not included.
- Do not migrate production subscriber/password data by copying a live database into the repo. No database or credentials are included here.
