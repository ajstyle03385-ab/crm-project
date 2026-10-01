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
META_TOKEN_ENCRYPTION_KEY_PREVIOUS=
META_OAUTH_ENABLED=true
META_LOGIN_CONFIG_ID=your-facebook-login-for-business-config-id
META_GRAPH_API_VERSION=v25.0
META_MAX_RETRY_ATTEMPTS=10
META_RETRY_INTERVAL_MS=60000
META_RECONCILE_WORKER_INTERVAL_MS=60000
META_RECONCILE_LOOKBACK_DAYS=7
META_RECONCILE_MAX_FORMS=500
META_RECONCILE_MAX_LEADS_PER_FORM=250
META_AUTO_RECONCILE_INTERVAL_HOURS=6
```

`ADMIN_USERNAME` and `ADMIN_PASSWORD` are bootstrap credentials used only when the customer database has no administrator. Generate a unique password in the Render environment settings, never reuse the example value, and complete the compulsory account setup immediately after the first login. An existing customer database can omit both variables; restarting the service never resets an existing administrator's password.

Create a Cloudflare Turnstile widget for the CRM domain and configure both Turnstile keys in Render. Until both keys are present, the CRM remains available but public inquiry submission is safely disabled. Public CRM inquiry forms validate every single-use Turnstile token on the backend; manual admin leads and secret project webhook URLs use their own authenticated paths.

## Meta Lead Ads

Create a Meta Business app and add Webhooks. Use `https://YOUR-DOMAIN/api/integrations/meta/webhook` as the Page callback and subscribe it to `leadgen`. The CRM securely derives a stable verify token from `META_APP_SECRET` and shows it only to an authenticated administrator in Project → Connect Source → Meta Ads; copy that value into Meta's Verify Token field. Existing deployments that already define `META_VERIFY_TOKEN` continue using that value for backward compatibility.

For the primary Connect Facebook flow, create a Facebook Login for Business configuration containing `leads_retrieval`, `pages_manage_ads`, `pages_manage_metadata`, `pages_show_list`, `pages_read_engagement` and `business_management`. `pages_manage_ads` is required by Meta when reading a Page's Instant Forms, while `business_management` lets the backend discover Business Portfolio-owned Pages that Meta omits from `/me/accounts`; it then obtains the selected Page token server-side. Add `https://YOUR-DOMAIN/api/integrations/meta/oauth/callback` as an exact valid OAuth redirect URI, set its configuration ID as `META_LOGIN_CONFIG_ID`, then enable `META_OAUTH_ENABLED=true`. OAuth state is single-use and short-lived, tokens are exchanged only on the backend, and the selected Page token is encrypted before storage. The manual Page ID + Page Access Token connector remains available under Advanced / Manual backup setup; both paths run the same Page, permission, expiry, form and `leadgen` subscription checks.

### Meta production go-live gate

This implementation expects the Facebook Login for Business configuration to issue a **User access token**. The backend exchanges the authorization code, extends that user token, calls `/me/accounts`, and obtains a Page access token for the selected Page. Do not select a System User/BISU token configuration unless the backend is first extended and tested for that different token and asset-discovery flow. See Meta's [Facebook Login for Business documentation](https://developers.facebook.com/docs/facebook-login/facebook-login-for-business/).

Development-mode success is not production approval. Complete every gate below before allowing a customer who is not an App admin, developer or tester to click Connect Facebook:

1. Complete Meta [Business Verification](https://developers.facebook.com/docs/development/release/business-verification/) for the business that owns the CRM App.
2. Submit [App Review](https://developers.facebook.com/docs/app-review/) and obtain **Advanced Access** for `leads_retrieval`, `pages_manage_ads`, `pages_manage_metadata`, `pages_show_list`, `pages_read_engagement` and `business_management`.
3. Put the App in **Live** mode only after the approved permissions, exact OAuth redirect URI, App Domain, Privacy Policy URL and User Data Deletion instructions are configured.
4. In Meta Business Settings, confirm the connecting person can manage the selected Page and has Lead Access Manager access to its leads/forms.
5. Run the complete OAuth, Page selection, `leadgen` subscription and test-lead flow with a real non-App-role account. Do not declare production ready from an App admin/developer test alone.

Meta Instant Forms should collect full name, email and phone. To prevent a recoverable lead from being lost, Meta delivery accepts a name plus at least one contact method; all other answers and the Meta Page/Form/Ad identifiers are stored. Back up `META_TOKEN_ENCRYPTION_KEY` separately in the deployment provider's secret storage and preserve the same key during database restoration. Never store this key in Git; restoring MongoDB without the matching key makes encrypted Page tokens unusable.

For key rotation, move the old key to `META_TOKEN_ENCRYPTION_KEY_PREVIOUS`, place the new 64-hex key in `META_TOKEN_ENCRYPTION_KEY`, and redeploy. Startup automatically re-encrypts old Page tokens and encrypted lead snapshots with the current key and reports the migration count in Render logs. Multiple previous keys can be comma-separated temporarily. Keep the previous key through that deployment, test every Meta connection, and remove it only in a later deployment after the migration reports no decryption failures.

## Container commands

### One-by-one lead assignment

Automatic assignment rotates one by one through eligible active agents in stable creation order, using a persisted cursor. Historical lead totals do not affect assignment, and new assistants join the rotation without catch-up leads. Existing assignments are not moved. Project teams, exclusive-team restrictions and open-lead limits still apply. Selected project teams use their own cursor; default teams use the global cursor. The MongoDB assignment lease covers selection and lead creation, so concurrent incoming leads preserve rotation and respect open capacity.

### Assignment email delivery

Set `RESEND_API_KEY` and `EMAIL_FROM` (an address on your verified sender domain) in the hosting environment. HTTPS Resend sending takes priority over legacy Gmail credentials. Render free services block outbound SMTP ports, so Gmail SMTP alone cannot send from those plans. Each assistant needs an email address in Team, and automatic assignment email requires the New Lead notification setting enabled.

SMTP-only installations can use `SMTP_HOST`, `SMTP_PORT` (default 587), `SMTP_SECURE=true` for implicit TLS, `SMTP_USER`, and `SMTP_PASS`. Without a custom host, Gmail is used. Resend rate-limit and server-error responses retry up to three attempts using one idempotency key. This is an in-process retry, not a durable delivery queue; failed emails do not automatically replay after a restart.

Admin lead details show the latest assignment email status. “Accepted” means the provider accepted the request, not proof of inbox delivery; check provider delivery/bounce events to confirm receipt. Status is recorded for new notification attempts, not historical emails.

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

Meta deliveries use `leadgen_id` as a permanent unique key. The project and connection route are captured when the signed webhook is durably stored, so a delayed retry cannot be redirected into another customer's project. Successfully fetched lead fields are encrypted in the durable inbox before CRM validation; temporary Graph failures can therefore recover from the encrypted snapshot. Failed deliveries are retried with exponential backoff and survive server restarts. Permanently deleting an archived Meta lead also purges that encrypted snapshot and leaves a non-replayable tombstone, while ordinary Archive/Restore remains recoverable.
The worker automatically runs bounded reconciliation for active Meta connections every six hours by default; set `META_AUTO_RECONCILE_INTERVAL_HOURS=0` only if automatic recovery must be disabled. Administrators can also safely replay terminal failures and start recovery immediately. Recovery scans recent forms/leads using the configured lookback and limits, never imports records older than that Page's connection to the project, queues only unseen `leadgen_id` values, and revives previously failed deliveries after permissions or tokens are fixed. If a busy form exceeds one run's bound, an encrypted-connection checkpoint continues older pages on later automatic or manual runs while each run still rechecks the newest records.


## Follow-up email reminders

The existing one-minute worker emails active assigned agents starting five minutes before the scheduled follow-up. A separate overdue email is eligible after one hour. Both respect their existing CRM notification toggles. Finished, archived and unassigned leads are excluded. Catch-up covers only the previous 24 hours to avoid emailing an old backlog on rollout.

ReminderEmail records persist schedule/recipient/type deduplication, provider acceptance and failures. Workers claim a five-minute lease and attempt each reminder at most three times; Resend receives the same idempotency key for retries. Rescheduling or changing the assignee creates a new reminder identity. Accepted means provider acceptance, not verified inbox delivery. These reminders do not add delivery/bounce webhooks.

The worker runs inside the web process. A sleeping Render free instance cannot execute it at the scheduled time; use an always-running service for timely reminders. On wake, the 24-hour catch-up window applies. No new email credentials are needed beyond RESEND_API_KEY, EMAIL_FROM and FRONTEND_URL.
