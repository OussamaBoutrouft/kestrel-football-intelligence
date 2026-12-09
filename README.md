# KESTREL — Football Intelligence

A local-first scouting workspace for the 2026/27 season. Kestrel turns thousands of professional players into one decision surface: percentile scouting, model valuation, squad fit, match probabilities, live scores and one-page dossiers.

**15,978 players · 34 competitions · 596 clubs · 8,790 fixtures**

## Run it

### Windows

Double-click **start.bat**. It opens the app at http://localhost:8086.

### macOS / Linux / manual

```bash
npm start
# or: node server.js
```

Then open **http://localhost:8086**. No build step. Run `npm install` once to install the Postgres client (`pg`); Node.js 18+ is the only runtime requirement.

The server proxies and caches player headshots in `assets/img/players/`, so portraits load quickly and keep working after the first visit. Live scores come from the server-side `/api/live` proxy, cached for 15 seconds.

## Deploy

The app is a single Node process with no build step. `render.yaml` deploys it as a Render web service:

1. Push this folder to a GitHub/GitLab repository.
2. In Render, choose **New > Blueprint** and select the repository. Render reads `render.yaml`, builds with Node 22 and starts `node server.js`.
3. Open the generated `https://<service>.onrender.com` URL.

The Blueprint defaults to Render's free plan, which sleeps after inactivity; use a paid instance for an always-warm link. The free web filesystem is ephemeral, so the Blueprint disables the automatic scraper with `KESTREL_AUTO_REFRESH=0`, and production state is stored in Postgres through `DATABASE_URL` (see **Durable storage** below). For any Docker host, `Dockerfile` exposes port 10000 and reads Render's `PORT`.

## What you can do

- **Players** — filter the full index by competition, position, age, foot, minutes and score; open a profile with radar, percentile shape, market vs model value and similar players.
- **Live centre** — every tracked match in play, later today, results and a post-match layer; scores, clock and match state update automatically every 20 seconds. Played matches remain visible as **FT** with the final score. Click any match for a full **match centre**: timeline, statistics, line-ups, head-to-head, standings and each club's last and next fixtures.
- **Intelligence Lab** — scouting quadrant scatter, age curve, league benchmark, archetype heatmap, forward match probabilities and a value-surplus board, all filterable.
- **AI Scout** — a deterministic, explainable brief parser. Describe a profile; it returns a ranked shortlist with fit, player type, reasons and a copy-ready scouting memo. No external LLM.
- **Predictions** — Poisson match model for every upcoming fixture, with win/draw/loss probabilities and scorelines.
- **Competitions** — league tables, xG context, team pages and squads across 34 competitions, including the **UEFA Champions League** (real club crests, league-phase table and live scores), **Botola Pro (Morocco)**, **Egyptian Premier League**, **Tunisian Ligue 1**, **Algerian Ligue 1**, **Betway Premiership (South Africa)** and the **Libyan Premier League** (curated, limited coverage).
- **Workbench** — shortlists, saved dossiers, an XI builder, side-by-side comparison and the Scout Copilot.
- **Reports** — print-ready scouting dossiers with model read, strengths, risks and notes. Use **Print / PDF** to export.
- **Plans** — Pro €19/month, Pro annual €180/year or Club €49/month. With Paddle configured, analysis stays private until a paid membership is active; without payment credentials the free-test fallback applies. A **Federation** tier is quoted per organisation from €249/month; it does not change the Pro or Club prices.
- **Mobile** — App Store / Google Play private-beta page with 500 seats per platform, live capacity, direct install links when configured, and owner notifications for every request.
- **Competition workspace** — `#/competitions/new` lets Club and Founder members create and remove up to 24 private competitions with country, season, format, team count and notes. Pro members see a Club upgrade path instead.
- **Founder access** — `#/account` includes a private founder unlock. A valid `KESTREL_OWNER_CODE` grants a lifetime free account with every Club capability, including competition creation, and cannot be cancelled. The code is compared server-side and is never sent to the browser.
- **Member account** — `#/account` shows plan, renewal, identity, mobile installs, billing portal and a passwordless email sign-in link. New signup and checkout ask only for a name and email.
- **Owner console** — `#/ops` (also `#/admin`) is an unlinked, passphrase-protected surface for beta requests, members, revenue, geography, email delivery and setup. Members never see it.
- **Light & dark** — instant theme switch in the top bar, remembered per browser.

Keyboard: **Ctrl/⌘ K** opens player search.

## Memberships & billing

Kestrel uses **Paddle Billing** as its paid checkout. Paddle is the merchant of record: it collects card details, handles tax and sends the subscription webhooks. Kestrel only stores the Paddle customer, subscription and transaction identifiers, and never sees card numbers.

```bash
PADDLE_API_KEY=pdl_live_...
PADDLE_WEBHOOK_SECRET=pdl_ntfset_...
PADDLE_CLIENT_TOKEN=live_... # test_... in sandbox
PADDLE_ENV=production # production (or live), or sandbox for testing
PADDLE_PRICE_PRO_MONTHLY=pri_...
PADDLE_PRICE_PRO_YEARLY=pri_...
PADDLE_PRICE_CLUB_MONTHLY=pri_...
PUBLIC_URL=https://kestrel-football-intelligence.onrender.com
```

Set the webhook destination in Paddle to **https://kestrel-football-intelligence.onrender.com/api/paddle/webhook** and subscribe to `transaction.completed`, `transaction.paid`, `subscription.*`, `customer.created` and `customer.updated`. The endpoint verifies the raw `Paddle-Signature` before changing any account.

In Paddle, create the three prices and paste their `pri_...` IDs above. Set **Checkout > Checkout configuration > Default payment link** to `https://kestrel-football-intelligence.onrender.com/welcome`, and approve the site domain under **Website approval** for live checkout. The browser is returned to that URL after payment; the webhook activates access even if the return is interrupted.

### What the browser and the server each do

- **Browser** (`assets/js/paddle.js`): reads `/api/paddle/config`, loads Paddle.js v2, sets the environment, initialises with the client-side token, and calls `Paddle.PricePreview()` for the three price IDs. Every amount comes straight from Paddle's `formattedTotals`. A Monthly/Yearly toggle swaps the Pro card; the country comes from the visitor's IP (a real two-letter country header is passed as `address.countryCode`, otherwise the field is omitted so Paddle detects it).
- **Checkout** opens as `Paddle.Checkout.open()` with `displayMode: 'overlay'`, `variant: 'one-page'` and `successUrl` pointing at `/welcome`, which redirects to `/?billing=success#/account`. The same price ID that was displayed is the one sent to checkout.
- **Server**: `/api/paddle/webhook` verifies the `Paddle-Signature` on the raw body (HMAC-SHA256 over `ts:rawBody`, 300 s tolerance), deduplicates on `event_id`, ignores events older than what it has already applied, and routes typed handlers for `subscription.created/updated/canceled/paused/resumed/past_due`, `customer.created/updated` and `transaction.completed/paid`. Anything else is acknowledged and ignored.
- **Mirror**: customers and subscriptions are upserted into `.kestrel-data/paddle-mirror.json` (mirrored to Postgres through the existing state writer), keyed on `ctm_` / `sub_` ids with `lastEventAt` ordering.
- **Access**: `active` and `trialing` grant access; `paused`, `past_due` and `canceled` do not. A scheduled cancel does not revoke access — it only sets `cancelAtPeriodEnd`. `/api/me` returns `subscription.access` (`granted`, `source`, `status`, `plan`, `cancelAtPeriodEnd`, `endsAt`).
- **Customer portal**: `POST /api/paddle/portal` resolves the Paddle customer from the signed-in session (user → mirror → `ctm_`), never from the request body, and mints a Paddle portal session.

### Environment

`PADDLE_ENV` has no default. If any Paddle credential is set without `PADDLE_ENV=sandbox|production` the server refuses to start rather than guessing, and `PADDLE_CLIENT_TOKEN` must start with `test_` in sandbox and `live_` in production. `.env.example` lists every variable. The API key is only ever read server-side; the client token is public by design.

Set `KESTREL_OWNER_CODE` to a strong private value and `KESTREL_OWNER_EMAIL` to the owner address. Both are server-only: the browser can submit a code to `/api/founder`, but the expected value never leaves the process. The local `.env` is gitignored; on Render use the service environment variables instead.
### Create the catalog without clicking through the dashboard

The repository includes `tools/paddle-catalog.mjs`, which creates exactly the Kestrel catalog and prints the Render mapping. It is idempotent: products are reused by name and prices by description, so it is safe to rerun.

```bash
PADDLE_API_KEY="pdl_sdbx_..." node tools/paddle-catalog.mjs --environment sandbox --out .kestrel-data/paddle-catalog.sandbox.json
```

After a successful sandbox purchase, repeat with `--environment live --confirm-live`.
Before switching Render to live, run the read-only audit with the live variables loaded:

```bash
PADDLE_ENV=production PADDLE_API_KEY="pdl_live_..." node tools/paddle-audit.mjs
```

It checks the environment/key/token prefixes, the exact EUR 19 / EUR 180 / EUR 49 catalog, the active webhook destination and its events, the default payment link, and (live only) the approved checkout domain. It performs no writes and exits non-zero if anything is missing.
 The live guard is deliberate: sandbox and live IDs are not interchangeable.

The script creates **Kestrel Pro** (€19/month, €180/year) and **Kestrel Club** (€49/month), with a `saas` tax category and no trial. It does not create USD Starter/Pro/Advanced products, a 7-day trial, or UK/Ireland/Australia overrides: those were Paddle's example values, not Kestrel's established offer. Country overrides can be added later without changing these base prices.

When Paddle is configured, the pricing cards switch from "Free" to the localized Paddle amounts, **Choose a plan** opens the Paddle overlay, and **Manage billing** opens the Paddle customer portal. Without the API key, webhook secret, client token and all three price IDs, Kestrel keeps the free-test fallback so local development and the current public test still work.

The server exposes `/api/me`, `/api/subscribe`, `/api/cancel`, `/api/paddle/checkout`, `/api/paddle/confirm`, `/api/paddle/portal`, `/api/paddle/webhook`, `/api/paddle/config`, `/api/stripe/confirm`, `/api/auth/magic`, `/api/billing/portal` and `/api/health`.

### Stripe (legacy fallback)

```bash
STRIPE_SECRET_KEY=sk_live_...
STRIPE_PRICE_PRO_MONTHLY=price_...
STRIPE_PRICE_PRO_YEARLY=price_...
STRIPE_PRICE_CLUB_MONTHLY=price_...
PUBLIC_URL=https://your-domain.example
```

The checkout session is created server-side and redirects to Stripe. Without configured price IDs the server creates dynamic `price_data` from the plan catalog, so a Stripe secret key is enough to start. `DEMO_PAYMENTS=1` is a local test bypass only; never enable it on a public deployment.

Without Paddle or Stripe, the plan dialog creates the account and opens the workbench immediately as free test access. The owner console records the plan choice for tracking only. Once Paddle credentials are present, free auto-activation is disabled; a missing price ID blocks checkout instead of silently granting access.

With `DATABASE_URL` set, subscription state, beta requests, members, analytics, auth tokens and the email outbox are persisted in Postgres; `.kestrel-data` remains a local cache and the fallback when no database is configured. The HTTP-only `kestrel_uid` cookie identifies the browser. Never commit `.kestrel-data`.

### Paddle MCP servers

The project was prepared against the official Paddle documentation and installed the Paddle skills under `.agents/`. To give an MCP-capable editor direct Paddle tools, add these HTTP servers in the editor's MCP settings (not in this repository, because they carry OAuth/API credentials):

| Name | URL | Auth |
| --- | --- | --- |
| `paddle-sandbox` | `https://sandbox-mcp.paddle.com/mcp` | API key |
| `paddle-live` | `https://mcp.paddle.com/mcp` | OAuth |
| `paddle-docs` | `https://paddlehq.mcp.kapa.ai` | Google or GitHub |

Use `paddle-docs` for API questions, `paddle-sandbox` for catalog and checkout tests, and `paddle-live` only for approved production changes.

## Private beta, email & owner console

- **Beta page** (`#/apps`) reserves one of 500 iOS or Android seats, stores name/email/platform/country/source, and returns the live seat position. Store links are configured in the owner console; until then the page collects the request and sends a confirmation.
- **Owner console** (`#/ops` or `#/admin`) is not linked from the public navigation. It is protected by an HMAC-signed, HttpOnly owner session derived from `KESTREL_ADMIN_PASSWORD`.
- **Email** uses Resend when `RESEND_API_KEY` is set. Beta confirmations, owner notifications, invites, member welcome and magic sign-in links are queued in `.kestrel-data/outbox.json` until the provider is connected.
- **Privacy** — the owner console is never rendered for members; the beta list and member directory are returned only by authenticated `/api/admin/*` routes.

```bash
KESTREL_ADMIN_PASSWORD=use-a-long-random-passphrase
KESTREL_ADMIN_EMAIL=you@yourdomain.com
KESTREL_SUPPORT_EMAIL=support@yourdomain.com
KESTREL_FROM_EMAIL='Kestrel <beta@yourdomain.com>'
RESEND_API_KEY=re_...
PUBLIC_URL=https://your-domain.example
```

Verify the sending domain in Resend before using a branded `From` address. The free Render web filesystem is ephemeral, so connect a Postgres database and set `DATABASE_URL`; the owner console also keeps a CSV export for backup. Render's **free Postgres expires after 30 days** and is deleted unless upgraded. Before that date, upgrade the database or point `DATABASE_URL` at a durable managed Postgres and redeploy.

### Durable storage

```bash
DATABASE_URL=postgresql://user:password@host:5432/database
```

On boot the server creates the `kestrel_state` table if needed, loads the latest JSON snapshot for each private store, and writes every change back with an upsert. If the database is unavailable, the server logs a warning and continues with `.kestrel-data` only, so local development needs no database. On Render, add the **Internal Database URL** from the Kestrel database as `DATABASE_URL`; keep it secret.

## Refresh the dataset

The app ships with a versioned dataset. Refreshing never requires a rebuild.

```bash
npm run scrape        # reuse payloads cached for up to 12 h
npm run scrape:fresh  # ignore the cache and refetch every feed
```

The scraper pulls public FotMob league, team, player and fixture data, rebuilds the model fields and writes the chunked dataset to `assets/js/data/`. Writes are atomic and each build gets a version in `version.json`; the app polls `/api/data-version` and shows **Fresh data is ready — Reload** when a newer build exists, so a visitor never mixes two datasets.

The live layer overlays current scores on the same fixture index without rebuilding player pages. To recalibrate model values and surplus on an existing dataset without re-scraping, run `npm run revalue`.

### Automatic refresh

While `server.js` is running it checks the dataset once an hour. If the data is older than 24 hours it starts a background scrape; the first check runs about 25 seconds after boot. Progress is available at `/api/refresh/status`.

```bash
KESTREL_AUTO_REFRESH=0        # disable the scheduler
KESTREL_REFRESH_HOURS=12      # refresh threshold (hours)
KESTREL_REFRESH_CACHE_HOURS=6 # cache TTL used by scheduled scrapes
```

On Windows, set them for the session before `start.bat`:

```powershell
$env:KESTREL_REFRESH_HOURS="12"; npm start
```

If the server is not running, schedule the scraper with Windows Task Scheduler (or cron) instead:

```powershell
$action = New-ScheduledTaskAction -Execute "node" -Argument "tools/scrape.js --fresh" -WorkingDirectory "C:\path\to\Kestrel"
Register-ScheduledTask -TaskName "Kestrel data refresh" -Action $action -Trigger (New-ScheduledTaskTrigger -Daily -At 4am)
```

### Where the data lives

| Location | What it holds | Rough size |
| --- | --- | --- |
| `assets/js/data/` | Player, club, competition and fixture dataset | ~14.5 MB |
| `assets/img/players/` | Headshot cache, filled on demand | grows over time |
| `assets/img/teams/`, `assets/img/leagues/` | Crest and badge cache | a few MB |
| `.kestrel-data/` | Private subscriptions and waitlist | a few KB |
| `tools/libya-snapshot.json` | Curated Libyan league snapshot | ~186 KB |

At this size the dataset is still comfortable in the browser. Roughly 30,000–40,000 players is the practical ceiling for a single client-side index; beyond that, split the index by competition and paginate, or move search and squad data behind an API/database. Images, not JSON, are the long-term disk cost.

## Data notes

- Player, team, league and fixture data is sourced from FotMob's public endpoints. Headshots and club/competition badges are proxied and cached locally for reliability.
- The **Libyan Premier League** is not in FotMob's public catalog. It is supplied by a curated SofaScore snapshot (28 clubs, 82 fixtures, 586 players) and visibly marked **limited coverage** in the app. Replace `tools/libya-snapshot.json` with a newer export to update it; player ratings and model values are estimates derived from lineup totals, not full-season advanced stats.
- Advanced per-90 metrics, percentiles, Kestrel Score, potential and model value are **model estimates** derived from available match data, not official league statistics. Model value is anchored to the player's market value where available, then adjusted for performance, age curve and a scoring premium, so surplus stays a screening signal rather than an inflated price. The methodology note in the app explains the weighting.
- Live scores are indicative and depend on the upstream public feed. The product is a decision aid, not a betting service.
- Shortlists, comparison selections, XI, notes and theme are stored in the browser (localStorage); reports and notes stay on the device.

## Structure

```
index.html              shell + module loading
server.js               static server, live proxy, photo cache, billing API
start.bat               Windows launcher
assets/css/             tokens, base, components, pages, intel
assets/js/              router, data layer, charts, motion, live, billing, views
assets/js/data/         chunked dataset, version.json + runtime loader
assets/img/             cached players, teams, leagues
tools/scrape.js         data pipeline
tools/libya-snapshot.json  curated Libyan league snapshot
```

---

Kestrel is an independent scouting concept. Not affiliated with any league, club or data provider.
