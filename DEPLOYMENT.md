# CRM staging deployment

The production container serves the React frontend and Express API from one domain. This keeps login cookies and project webhook URLs stable.

## Required environment variables

```env
NODE_ENV=production
PORT=5000
MONGODB_URI=mongodb+srv://...
JWT_SECRET=use-a-random-secret-with-at-least-32-characters
ADMIN_USERNAME=admin
ADMIN_PASSWORD=use-a-unique-random-password-with-at-least-12-characters
ADMIN_EMAIL=admin@example.com
RESEND_API_KEY=your-resend-api-key
EMAIL_FROM=CRM Security <security@your-verified-domain.com>
CRM_TIMEZONE=Asia/Karachi
FRONTEND_URL=https://your-staging-domain.example
PUBLIC_API_URL=https://your-staging-domain.example
MIGRATE_LEGACY_DATA=false
TURNSTILE_SITE_KEY=your-cloudflare-turnstile-site-key
TURNSTILE_SECRET_KEY=your-cloudflare-turnstile-secret-key
META_APP_ID=your-meta-app-id
META_APP_SECRET=your-meta-app-secret
META_TOKEN_ENCRYPTION_KEY=64-hexadecimal-characters
META_OAUTH_ENABLED=true
META_LOGIN_CONFIG_ID=your-facebook-login-for-business-config-id
META_GRAPH_API_VERSION=v23.0
META_MAX_RETRY_ATTEMPTS=10
META_RETRY_INTERVAL_MS=60000
```

`ADMIN_USERNAME` and `ADMIN_PASSWORD` are bootstrap credentials used only when the customer database has no administrator. Generate a unique password in the Render environment settings, never reuse the example value, and complete the compulsory account setup immediately after the first login. An existing customer database can omit both variables; restarting the service never resets an existing administrator's password.

Create a Cloudflare Turnstile widget for the CRM domain and configure both Turnstile keys in Render. Until both keys are present, the CRM remains available but public inquiry submission is safely disabled. Public CRM inquiry forms validate every single-use Turnstile token on the backend; manual admin leads and secret project webhook URLs use their own authenticated paths.

## Meta Lead Ads

Create a Meta Business app and add Webhooks. Use `https://YOUR-DOMAIN/api/integrations/meta/webhook` as the Page callback and subscribe it to `leadgen`. The CRM securely derives a stable verify token from `META_APP_SECRET` and shows it only to an authenticated administrator in Project → Connect Source → Meta Ads; copy that value into Meta's Verify Token field. Existing deployments that already define `META_VERIFY_TOKEN` continue using that value for backward compatibility.

For the primary Connect Facebook flow, create a Facebook Login for Business configuration containing `leads_retrieval`, `pages_manage_metadata`, `pages_show_list` and `pages_read_engagement`. Add `https://YOUR-DOMAIN/api/integrations/meta/oauth/callback` as an exact valid OAuth redirect URI, set its configuration ID as `META_LOGIN_CONFIG_ID`, then enable `META_OAUTH_ENABLED=true`. OAuth state is single-use and short-lived, tokens are exchanged only on the backend, and the selected Page token is encrypted before storage. The manual Page ID + Page Access Token connector remains available under Advanced / Manual backup setup; both paths run the same Page, permission, expiry, form and `leadgen` subscription checks.

Name, email and phone must be present in the Instant Form; all other answers are stored dynamically. Back up `META_TOKEN_ENCRYPTION_KEY` separately in the deployment provider's secret storage and preserve the same key during database restoration. Never store this key in Git; restoring MongoDB without the matching key makes encrypted Page tokens unusable.

## Container commands

```bash
docker build -t crm-app .
docker run --env-file .env.production -p 5000:5000 crm-app
```

## Staging verification

1. Open `/api/health` and confirm `database: connected`.
2. Sign in and immediately change the initial admin password.
   On every fresh customer database, the first login opens a compulsory one-time setup for company name, administrator profile and replacement credentials. Completion applies the company branding everywhere and then opens CRM Settings.
3. Create a test project and open Connect Source.
4. Confirm its webhook uses the permanent staging domain.
5. Submit website leads with required `name`, `email`, and `phone` fields.
6. Confirm duplicate submissions do not create duplicate leads.
7. Confirm extra fields, assignment, bell notifications, follow-ups, archive and restore.
8. Configure managed MongoDB backups before inviting a pilot customer.
9. Send a Meta Lead Ads test lead and verify source, project, dynamic answers, assignment and notification.

Never commit `.env` files, access tokens, database credentials, or generated webhook URLs.

Password recovery requires a verified sender domain with the email provider. The reset token expires after 15 minutes, is stored only as a hash, can be used once, and invalidates existing admin sessions after a successful reset.
Every successful admin login also sends a security notification to the registered admin email with the time, IP address and browser/device. Email delivery failures are logged but never block a valid login.

## Preserve existing local data

Deployment does not automatically copy local MongoDB data to Atlas. After creating the Atlas database, run the non-destructive migration from the backend directory with temporary environment variables:

```powershell
$env:MIGRATE_DATA='true'
$env:SOURCE_MONGODB_URI='mongodb://127.0.0.1:27017/real_estate_crm'
$env:TARGET_MONGODB_URI='mongodb+srv://.../real_estate_crm'
npm.cmd run migrate:data
```

This upserts users, settings, projects, leads and Meta integration records by their existing IDs; it does not delete target records. Run the deployed app afterward so Mongoose creates/validates indexes. Keep the same `META_TOKEN_ENCRYPTION_KEY` when moving encrypted Meta Page tokens. Clear the temporary PowerShell variables after migration.

Meta deliveries use `leadgen_id` as a permanent unique key. Failed Graph API fetches are stored in MongoDB and retried with exponential backoff, surviving server restarts.
