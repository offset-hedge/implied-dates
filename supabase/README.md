# Paper exchange: Supabase setup

The exchange is one Postgres migration (`migrations/20261205000000_exchange.sql`) on a
Supabase project. The site stays a static GitHub Pages export: browsers talk to Supabase
directly with the public key, row-level security keeps each account's data private, and
every write goes through database functions (`place_order`, `cancel_order`, …). The daily
GitHub Action pushes marks, house quotes and settlements with `pipeline/exchange_sync.py`.

Paper money only: $10,000 per account, no deposits, withdrawals or prizes.

## One-time setup (about 10 minutes)

1. **Create a project** at https://supabase.com (the free tier is enough). Note the
   database password somewhere safe; you won't need it below.
2. **Run the migration.** SQL Editor → New query → paste the whole of
   `migrations/20261205000000_exchange.sql` → Run. (With the Supabase CLI instead:
   `supabase link` then `supabase db push`.)
3. **Sign-in by email link.** Authentication → Sign In / Providers → Email should be
   enabled (it is by default). Authentication → URL Configuration:
   - Site URL: `https://offset-hedge.github.io/implied-dates/`
   - Redirect URLs: `https://offset-hedge.github.io/implied-dates/account/` and
     `http://127.0.0.1:3000/account/` (for local testing)
4. **Email sending.** Supabase's built-in mailer only sends a few emails an hour and is
   meant for testing. Before inviting people, add an SMTP provider under
   Authentication → Emails → SMTP settings.
5. **Give GitHub the keys** (Project Settings → API Keys). The URL and the anon / publishable
   key are public by design; the service-role / secret key is not:

   ```bash
   gh variable set SUPABASE_URL --body "https://<project-ref>.supabase.co"
   gh variable set SUPABASE_ANON_KEY --body "<anon or publishable key>"
   gh secret set SUPABASE_SERVICE_ROLE_KEY   # paste when prompted; never commit it
   ```

6. **First sync and deploy.** Actions → daily → Run workflow. The `exchange` job lists
   today's contracts and posts the house quotes; `publish` rebuilds the site with
   sign-in turned on.

Until steps 5–6 are done the site shows the quotes with "The exchange isn't open yet",
and the `exchange` job skips itself.

## How it fits together

| Piece | Where |
|---|---|
| Tables, RLS, matching, settlement | `migrations/20261205000000_exchange.sql` |
| Daily marks / house quotes / settlement | `pipeline/exchange_sync.py` → `daily_sync(payload)` (service role) |
| Browser client | `web/lib/exchange/supabase.ts` (anon key + user session) |
| Tests (migration on PGlite, no server) | `web/tests/exchange.test.mjs`, run with `npm test` in `web/` |
| Local stand-in for Supabase's auth schema and roles | `tests/shim.sql` (tests and local mode only) |

## Local development without Supabase

```bash
cd web
NEXT_PUBLIC_EXCHANGE=local npm run build && npm run serve
```

This runs the same migration in the browser (PGlite, stored in IndexedDB). "Sign in" makes a
local user at once, with no email, so you can trade between several local accounts. To point a
local build at the real project instead, copy `web/.env.example` to `web/.env.local` and fill in
the URL and public key.

## Privacy

Supabase stores each user's email (for sign-in only). The public views (`order_book`,
`recent_fills`, `leaderboard`) carry no user ids or emails, and the leaderboard shows only
the display name a user picks. `delete_my_account()` removes the user and everything tied to
them, except anonymous trade prints.
