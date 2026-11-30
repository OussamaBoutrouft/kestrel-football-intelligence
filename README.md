# KESTREL — Football Intelligence

A local-first scouting workspace for the 2026/27 season. Kestrel turns thousands of professional players into one decision surface: percentile scouting, model valuation, squad fit, match probabilities, live scores and one-page dossiers.

**15,978 players · 33 competitions · 591 clubs · 8,601 fixtures**

## Run it

### Windows

Double-click **start.bat**. It opens the app at http://localhost:8086.

### macOS / Linux / manual

```bash
npm start
# or: node server.js
```

Then open **http://localhost:8086**. No build step and no dependencies — Node.js 18+ is the only requirement.

The server proxies and caches player headshots in `assets/img/players/`, so portraits load quickly and keep working after the first visit. Live scores come from the server-side `/api/live` proxy, cached for 15 seconds.

## Deploy

The app is a single Node process with no build step. `render.yaml` deploys it as a Render web service:

1. Push this folder to a GitHub/GitLab repository.
2. In Render, choose **New > Blueprint** and select the repository. Render reads `render.yaml`, builds with Node 22 and starts `node server.js`.
3. Open the generated `https://<service>.onrender.com` URL.

The Blueprint defaults to Render's free plan, which sleeps after inactivity; use a paid instance for an always-warm link. The free filesystem is ephemeral, so the Blueprint disables the automatic scraper with `KESTREL_AUTO_REFRESH=0`. Remove that variable only when the service has a persistent disk or you refresh data before deploying. For any Docker host, `Dockerfile` exposes port 10000 and reads Render's `PORT`.

## What you can do

- **Players** — filter the full index by competition, position, age, foot, minutes and score; open a profile with radar, percentile shape, market vs model value and similar players.
- **Live centre** — every tracked match in play, later today, results and a post-match layer; scores, clock and match state update automatically every 20 seconds. Played matches remain visible as **FT** with the final score.
- **Intelligence Lab** — scouting quadrant scatter, age curve, league benchmark, archetype heatmap, forward match probabilities and a value-surplus board, all filterable.
- **AI Scout** — a deterministic, explainable brief parser. Describe a profile; it returns a ranked shortlist with fit, player type, reasons and a copy-ready scouting memo. No external LLM.
- **Predictions** — Poisson match model for every upcoming fixture, with win/draw/loss probabilities and scorelines.
- **Competitions** — league tables, xG context, team pages and squads across 33 competitions, including **Botola Pro (Morocco)**, **Egyptian Premier League**, **Tunisian Ligue 1**, **Algerian Ligue 1**, **Betway Premiership (South Africa)** and the **Libyan Premier League** (curated, limited coverage).
- **Workbench** — shortlists, saved dossiers, an XI builder, side-by-side comparison and the Scout Copilot.
- **Reports** — print-ready scouting dossiers with model read, strengths, risks and notes. Use **Print / PDF** to export.
- **Plans** — a 7-day trial starts automatically (no card), then Pro €19/month, Pro annual €180/year or Club €49/month.
- **Mobile** — App Store / Google Play beta page with a working waitlist; no fake store links.
- **Light & dark** — instant theme switch in the top bar, remembered per browser.

Keyboard: **Ctrl/⌘ K** opens player search.

## Billing

By default the app runs in **test mode**: checkout is clearly labelled, no card is charged, and activation is immediate for reviewing the paid experience. The server exposes `/api/me`, `/api/subscribe`, `/api/activate`, `/api/cancel`, `/api/stripe/confirm` and `/api/health`. Cancelling keeps access until the end of the paid period and, with Stripe configured, also sets the subscription to cancel at period end upstream.

To connect Stripe, set these environment variables before starting the server:

```bash
STRIPE_SECRET_KEY=sk_live_...
STRIPE_PRICE_PRO_MONTHLY=price_...
STRIPE_PRICE_PRO_YEARLY=price_...
STRIPE_PRICE_CLUB_MONTHLY=price_...
PUBLIC_URL=https://your-domain.example
```

The checkout session is created server-side and redirects to Stripe. `DEMO_PAYMENTS=1` keeps the test activation path available while Stripe is configured. Subscription state is stored privately in `.kestrel-data/subscriptions.json`; the HTTP-only `kestrel_uid` cookie identifies the browser. Never commit `.kestrel-data`.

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
