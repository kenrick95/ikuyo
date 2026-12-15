# Ikuyo! Backend — Laravel + MySQL JSON API

> **What this is:** the Laravel **v13** JSON API that replaces the InstantDB backend
> during the migration. It runs on the same PHP we target (hosting uses **PHP 8.4**).
> It is a **JSON API only** — the React SPA stays the frontend.
>
> See `docs/migration/implementation-status.md` for current status and the exact
> cutover runbook.

## Requirements (already set up on this machine)

- PHP 8.4 (with `mbstring`, `curl`, `pdo_mysql`, `pdo_sqlite`, `dom`, `zip`, `xml`, `intl`, `gd`)
- Composer 2.10

> Composer was installed to `/usr/local/bin/composer` as `composer.phar`.

## Run it

```bash
cd backend
composer install          # only needed once
php artisan migrate       # creates the sqlite tables
php artisan tinker --execute='(new \Database\Seeders\TripsSeeder)->run()'
php artisan serve --port=8999
```

Then open:

```
GET http://127.0.0.1:8999/api/csrf-token
GET http://127.0.0.1:8999/api/auth/me
GET http://127.0.0.1:8999/api/trips/public
GET http://127.0.0.1:8999/api/metadata/trips/{publicTripId}
GET http://127.0.0.1:8999/up   (health)
```

Most endpoints require a valid session. Log in first via `POST /api/auth/login`
(or use `POST /api/auth/guest`), then authenticate your browser/dev client with the
session cookie before calling `/api/trips` or `/api/trips/{id}`.

The exploration routes `/api/trips/1/sql`, `/api/users/1/trips`, and
`/api/db/example` shown previously are no longer registered; use the routes above.

## What's here — the Eloquent patterns you should learn from

| .                           | File | Pattern |
|-----------------------------|------|---------|
| `trips` + `trip_user` pivot | `database/migrations/2026_01_01_000001_*.php`, `app/Models/Trip.php` | `hasMany`, `belongsToMany(...)->withPivot('role')->withTimestamps()` |
| `activities` (1:N child)    | `2026_01_01_000002_*.php`, `app/Models/Activity.php` | `hasMany` on Trip, `belongsTo` on Activity |
| polymorphic comments         | `2026_01_01_000003_*.php`, `app/Models/Comment.php` | `morphs('commentable')` column, `morphMany`/`morphTo` |
| sample relation queries      | `routes/api.php` | `with()`, `withCount()`, `toSql()`, `DB::table()->join()` |

These map directly onto the Instant graph:

- `trip_user.role` ⇄ Instant `trip$tripUser.role` (owner/editor/viewer)
- `commentable_type/commentable_id` ⇄ Instant `commentGroupObject` polymorphic
- ms-Epoch `BIGINT` timestamps kept as-is (not MySQL `datetime`)

## Deploying on shared hosting

1. Copy `.env.mysql.example` to `.env`, set real database/mail values, and run `php artisan key:generate` once.
2. Upload the repository without `vendor/`; run `composer install --no-dev --optimize-autoloader --prefer-dist` over SSH.
3. Point the hosting document root at `backend/public` (never expose the project root or `.env`).
4. Ensure `storage/` and `bootstrap/cache/` are writable.
5. Run `php artisan migrate --force` and optionally `php artisan optimize`.
6. Confirm `APP_DEBUG=false`, HTTPS, secure cookies, and the `/up` health route.

For the current React app, deploy its static build separately and route `/api/*` to Laravel. Keep the existing SEO front-controller behavior for non-API SPA routes until that code is repointed to MySQL.

### Sentry distributed tracing

Create a Laravel project in the same Sentry organization as the React project.
Set `SENTRY_LARAVEL_DSN` and `SENTRY_TRACES_SAMPLE_RATE=0.1` in the server's
`backend/.env`. If Laravel uses cached config, rebuild it after updating the
environment. Optionally set `SENTRY_RELEASE` to the same release as the frontend.

The frontend build uses its existing `SENTRY_ENABLED` and `SENTRY_DSN` settings.
Set `SENTRY_TRACES_SAMPLE_RATE` in the frontend `.env` for local builds or as a
GitHub Actions variable. The frontend defaults to `0.1` when Sentry is enabled.
Laravel follows the incoming trace's sampling decision and uses its own rate
for requests that start a new trace.

To verify on staging, temporarily use a sample rate of `1` on both sides, rebuild
the frontend, and open the public trips page. In the browser's Network panel,
inspect the `GET /api/trips/public` request for `sentry-trace` and `baggage`.
Look up the trace ID (the first part of `sentry-trace`) in Sentry and check that
the Laravel `http.server` span is a child of the browser's HTTP span.

### Staging verification checklist

Run these on a staging database, not the local SQLite playground:

```bash
cp .env.mysql.example .env
# Set DB_* and mail values in .env
php artisan key:generate
php artisan migrate:fresh
php artisan test
php artisan route:list --path=api
```

Test one public trip, one private trip, one viewer/editor account, guest upgrade,
password reset, CRUD, task movement,
comments, and the SEO metadata endpoint. Do not run `migrate:fresh` against production.

The `instant:import` command is deprecated. The one-time InstantDB migration is
complete. Keep the command for historical data recovery on a disposable database.

## Concurrency tests

CI runs `php artisan test tests/Concurrency` separately against MariaDB 11.8.
For a local run, set `DB_CONNECTION=mariadb` and the `DB_*` credentials for a
disposable database, with `APP_ENV=testing` and `SESSION_DRIVER=array`. This suite
runs `migrate:fresh` before each test and requires PHP's `pdo_mysql`, `pcntl`, and
`posix` extensions plus permission to read InnoDB lock diagnostics (`PROCESS`).
It uses separate processes/connections and observes actual lock waits before
releasing the competing transaction. The default SQLite suite excludes it.

## Layout (Laravel 13)

```
app/
  Http/Controllers/   # controllers go here (routes/api.php uses closures for demo)
  Models/             # Eloquent models
  Providers/          # service providers
bootstrap/app.php     # registers routes (added `api:` here) + middleware
config/               # .env-driven config
database/migrations/  # schema
database/seeders/     # demo data
routes/api.php        # exploration API
```

Laravel is configured as a **pure JSON API**: routes live in `routes/api.php`,
errors on `/api/*` render as JSON (`bootstrap/app.php` → `shouldRenderJsonWhen`).

## Gotchas already baked in (see migration doc §10)

- The API routes are registered via `withRouting(api:)`, so **do not** re-add an
  `/api` prefix inside `routes/api.php` (that caused a double `/api/api/` — fixed
  here).
- `php artisan route:cache` breaks closure-based routes — use controller-action
  routes if you need route caching.
- Keep ms-Epoch timestamps as `BIGINT`, not `datetime` casts.

## Current implementation status

Auth is implemented:

- `POST /api/auth/login` (password)
- `POST /api/auth/logout`
- `POST /api/auth/guest` (guest account)
- `POST /api/auth/upgrade` (guest → email/password)
- `POST /api/auth/forgot` + `POST /api/auth/reset` (password recovery mail)

Sanctum can be added later if a token API client is needed; same-origin session
cookies are used today.

## Notes

- MySQL config — it uses SQLite now so it runs with zero setup. To switch, edit
  `.env` `DB_CONNECTION=mysql` + credentials; the schema is driver-agnostic.
- **Composer is the only dependency step.** The default `package.json`/Vite/Tailwind
  scaffold was removed because this is a JSON-only API with no Blade views to
  compile — `npm install`/`npm run build` are never needed. Visiting `/` returns a
  small JSON hello instead of the Vite-backed welcome page.
- WebSockets/SSE — not needed (no realtime).

## Signup switch and inactive-account cleanup

Set `REGISTRATION_ENABLED=false` in the backend `.env` to close new password
signups, guest creation, and first-time Google signups. It defaults to `true`.
Existing accounts can still log in, recover passwords, and upgrade existing
guest accounts. Explicit trip invitations can still create invited accounts.
The login page gets the flag from `/api/auth/me`; no frontend rebuild is needed.
If production uses cached configuration, rebuild it with `php artisan config:cache`
after changing these settings.

The cleanup command defaults to a preview:

```bash
cd backend
php artisan users:prune-inactive
php artisan users:prune-inactive --days=90 --limit=100
# Apply recoverable soft deletions after reviewing the preview:
php artisan users:prune-inactive --days=90 --limit=100 --execute
```

Eligibility is deliberately conservative: activated guests or unverified password
accounts with creation, profile-update, and login timestamps older than the
cutoff, and no recent database session. Administrators, verified accounts,
imported accounts, Google-linked accounts, passwordless invitees, any trip
membership (including deleted trips), and any authored comments are preserved.
Eligibility is checked again under the existing account-deletion locks. Soft
deletion follows the existing recoverable deletion behavior: user rows, unique
email addresses, and handles remain reserved; this is not permanent data erasure.
The command requires database sessions on the default connection so it can
inspect recent usage. It refuses to prune with file/Redis/other session drivers.

For automatic cleanup, configure the backend environment:

```dotenv
INACTIVE_USER_CLEANUP_ENABLED=true
INACTIVE_USER_DAYS=90
```

Then add this cron entry using the actual absolute deployment path and the
host's PHP 8.4 CLI executable:

```cron
* * * * * cd /absolute/path/to/ikuyo/backend && /usr/bin/php artisan schedule:run >> /absolute/path/to/ikuyo/backend/storage/logs/scheduler.log 2>&1
```

The Laravel task runs daily at 03:00 in the application's configured timezone
(UTC by default), considers at most 100 accounts per run, and prevents overlapping
scheduled runs. Cleanup is disabled by default. Keep the log rotated on shared
hosting. Running the command manually with `--execute` is an explicit request to
apply deletions regardless of the scheduler's enable flag. No schema migration
is needed for either feature.

## Google sign-in

Google OAuth uses Laravel's existing HTTP client and session authentication; no
additional packages are required. Both login and guest-account upgrade are
available once the backend credentials are configured.

1. Reuse the Ikuyo Google Cloud project and consent screen. Under **Google Auth
   Platform → Clients**, create a **Web application** OAuth client (or reuse a
   web client).
2. Add the exact authorized redirect URIs:
   - Production: `https://ikuyo.kenrick95.org/api/auth/google/callback`
   - Development: `http://localhost:5173/api/auth/google/callback`
   Use the frontend's `/api` proxy in development so the callback uses the same
   session cookie as the login page. This server redirect flow does not require
   the Google JavaScript SDK or an authorized JavaScript origin.
3. Set these in the **backend** environment, never the frontend bundle:
   ```dotenv
   APP_URL=https://ikuyo.kenrick95.org
   GOOGLE_CLIENT_ID=your-web-client-id
   GOOGLE_CLIENT_SECRET=your-web-client-secret
   GOOGLE_REDIRECT_URI=https://ikuyo.kenrick95.org/api/auth/google/callback
   ```
   Locally use `APP_URL=http://localhost:5173` and the development redirect URI.
4. Apply the migration adding the unique `users.google_subject` column using the
   existing deployment migration approval workflow, and rebuild Laravel's config
   cache if used (`php artisan config:cache`). The button is hidden until all
   three Google settings are filled.
5. Add test users if the Google consent screen is in Testing. Use only the
   `openid email` scopes. The host must allow outbound HTTPS to
   `oauth2.googleapis.com` and `openidconnect.googleapis.com`.

The flow uses a CSRF-protected POST to start, a one-use session-bound state with a
10-minute expiry, and PKCE. Tokens are exchanged and identity is fetched only on
the backend; tokens are neither persisted nor sent to the frontend.

Existing Google links are matched by Google's stable subject ID. First-time
sign-in can match imported accounts, invited passwordless accounts, or verified
accounts by email only when Google is authoritative for that email (Gmail or
verified Workspace). Other existing email matches, including unverified password
accounts, must use password login/recovery. New users can sign up using any
Google-verified email. Deleted accounts cannot sign in or be recreated through
Google. Google sign-in does not change an existing account's email or password.
If the Google subject and email match different accounts, sign-in is rejected
without modifying either account. Google subject IDs are hidden from serialized
user responses. All Google starts respect the frontend read-only flag because
the callback can create or link an account, including from the login page.

Guest upgrades retain the user ID and trip memberships. If the Google subject or
email belongs to another account, the upgrade stops and keeps the guest session;
accounts and trips are not automatically merged.

## Connect Ikuyo to an AI app

Use `https://ikuyo.kenrick95.org/api/mcp` as the Streamable HTTP MCP endpoint.
Sign in on Ikuyo and approve the connection. Call `who_am_i` to verify the
connected account. Request `mcp:use` for the account handle, or
`mcp:use mcp:itinerary` for trip and account tools. If the client omits the
scope, Ikuyo grants only `mcp:use`.

| Client | Setup |
| --- | --- |
| ChatGPT | Add the endpoint as a custom MCP server and select OAuth. [ChatGPT OAuth documentation](https://developers.openai.com/plugins/build/auth) |
| Claude web and desktop | Add a custom connector. Choose **OAuth** and **Automatic registration (DCR)**. [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) |
| Claude Code | Run `claude mcp add --transport http --scope user ikuyo https://ikuyo.kenrick95.org/api/mcp`, then `claude mcp login ikuyo` or use `/mcp`. [Claude Code MCP documentation](https://code.claude.com/docs/en/mcp) |
| Gemini Apps | In the web app, open **Settings → Connected Apps → Custom apps**, then add the endpoint. Developer Mode also supports Dynamic Client Registration. Google currently limits consumer custom apps to eligible personal accounts in the US. [Gemini custom apps](https://support.google.com/gemini/answer/17209137) · [Developer Mode](https://developers.google.com/connected-apps/mcp/dev-mode/usage) |
| Gemini CLI | Run `gemini mcp add --transport http --scope user ikuyo https://ikuyo.kenrick95.org/api/mcp`, then `/mcp auth ikuyo`. If you pin scopes in `mcpServers.ikuyo.oauth.scopes`, set both `mcp:use` and `mcp:itinerary` for trip tools. [Gemini CLI MCP documentation](https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md) |
| Meta Muse | Ask Muse to create a custom connector using the endpoint and OAuth. If it prompts for existing credentials, use the registration instructions below and enter the credentials in Muse’s Secure Credentials Store. [Meta custom connectors](https://www.meta.com/help/superintelligence/1687253048996149/) |
| Other MCP clients | Select Streamable HTTP and OAuth authorization code with PKCE S256. Use Dynamic Client Registration or provision credentials as described below. |

### Server setup

1. Deploy through the **Testing** workflow. If migrations are pending, enable
   **Authorize migrations / recovery**.
2. If Passport keys are missing, run `php artisan passport:keys` from the deployed
   `backend` directory. Keep any existing keys.
3. Edit the deployed backend environment.

   ```dotenv
   APP_URL=https://ikuyo.kenrick95.org
   IKUYO_MCP_ENABLED=true
   ```

4. From the deployed `backend` directory, run `php artisan optimize:clear`.
   Then run `php artisan optimize`.
5. Open `https://ikuyo.kenrick95.org/.well-known/oauth-authorization-server`.
   Check that the JSON includes `registration_endpoint`.

To disable MCP, set `IKUYO_MCP_ENABLED=false` and rebuild the Laravel cache.
If the flag is unset, an existing `IKUYO_MCP_CLIENT_ID` still enables the
pre-registered client flow.

### OAuth client registration

The registration endpoint accepts the hosted callbacks for ChatGPT, Claude,
Gemini (including test and sandbox), and Meta Muse. Native public clients can
use HTTP callbacks on `localhost`, `127.0.0.1`, or `[::1]` with an explicit
port and a callback path. Ikuyo prompts for consent on each native sign-in.
For a different hosted client, set `IKUYO_MCP_EXTRA_REDIRECT_URIS` in the
backend environment to a comma-separated list of exact HTTPS callbacks without
query strings or fragments, then rebuild the Laravel cache.

When a client asks for preconfigured credentials, send a JSON POST to the
advertised registration endpoint. For example, a hosted Muse client that
accepts credentials in the token request body can register with:

```json
{
  "client_name": "Meta Muse",
  "redirect_uris": [
    "https://agent.meta.ai/api/hatch/oauth/callback",
    "https://muse.ai/api/hatch/oauth/callback"
  ],
  "token_endpoint_auth_method": "client_secret_post"
}
```

Use the returned `client_id` and `client_secret` in the client’s OAuth
settings. For HTTP Basic authentication at the token endpoint, register with
`client_secret_basic`. For a public client, register with `none`.
Clients using OAuth Client ID Metadata Documents (CIMD) need to select DCR
or supply preconfigured credentials.

### Access and revocation

If a connection has only the `mcp:use` scope, link it again to grant access to
the trip and account tools.

MCP tool calls use the permissions of the connected account. Pass a trip ID to
trip-level tools. For bulk creates, supply a trip or list ID for each item or
on the call. Set the backend `MAPTILER_API_KEY` to enable `place-search`.
Use OAuth sign-in or account creation in the browser to connect an account.
Use `auth-logout` to revoke the current MCP connection.
The scheduler removes MCP retry receipts after 30 days.

Access tokens expire after one hour. Refresh tokens expire after 30 days.
A successful refresh replaces both tokens.
Gemini's optional Persistent Linking profile uses a stable refresh token. Ikuyo
uses rotation, so verify reconnect and refresh behavior before publishing a
Gemini Connected App. [Google OAuth implementation guide](https://developers.google.com/connected-apps/mcp/oauth)
The `auth-logout` tool with `confirmDisconnect: true` revokes the current
connection's access and refresh tokens. The tool requires `mcp:itinerary`.
Open **Account → Connected apps** to see apps with active OAuth access.
Select **Revoke access** to disconnect all grants for that app and account.
You can revoke identity-only grants from this section.
