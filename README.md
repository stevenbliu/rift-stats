# Rift Stats

A fast, ad-free League of Legends stats site that runs entirely on Cloudflare's free tier.

- **Champion tier list:** win rate (with ±95% margin of error), pick rate and games, filtered by role, rank and patch.
- **Champion pages:** keystones, completed items, and best/worst lane matchups.
- **Player lookup:** type `Name#TAG` to see rank and the last 10 matches, then click a match to see all 10 players.
- `/` focuses search from anywhere. Champion names, items and runes come from Riot's Data Dragon.

## How it works

One Cloudflare Worker does everything:

| Piece | What it is |
|---|---|
| `public/` | The site: plain HTML/CSS/JS, no framework, no build step. Served as static assets. |
| `src/api.ts` | `/api/*` routes: tier list, champion detail, player lookup, status. |
| `src/crawler.ts` | Runs every minute (cron). Pulls ladder players, queues their ranked games, folds each match into running totals. |
| `src/stats.ts` | Pure logic: match JSON to stat rows, merging totals. |
| D1 (SQLite) | Crawler queue, running totals per patch/tier/champion/role, response cache. |

The crawler rotates through tiers (Iron to Challenger) so every rank gets data. A match's rank is the rank of the ladder player it was found through, which is an approximation.

### Free-tier budget
- Default: **3 matches per minute, about 4,300 a day.** That's about 12 D1 row writes per match, roughly 55k writes a day, under the free limit of 100k.
- Riot calls per run are capped (`MAX_RIOT_CALLS_PER_RUN`), leaving room in a dev key's 100 requests per 2 minutes for player lookups.
- On a 429 the crawler backs off for as long as Riot's `Retry-After` header says.
- With a production key and Workers Paid ($5/mo), raise `MATCHES_PER_RUN` in `wrangler.jsonc`.

## Run locally

```bash
npm install
npx wrangler d1 migrations apply rift-stats --local
npm run sample   # fake champion stats so pages have something to show
npm run dev      # http://localhost:8787
```

With no API key the site runs in **sample mode**: player lookups return made-up data and the crawler stays off.

To use real data, copy `.dev.vars.example` to `.dev.vars` and paste your key from <https://developer.riotgames.com>. Dev keys expire every 24 hours.

While `npm run dev` is running, trigger a crawl manually with:

```bash
curl "http://localhost:8787/__scheduled?cron=*+*+*+*+*"
```

> **Windows:** if local D1 commands fail with "internal error", the project path is probably too long (Windows' 260-character limit). Move the project to a shorter path, or add `--persist-to C:/rs-state` to the `wrangler d1` and `wrangler dev` commands.

## Tests

```bash
npm test          # unit tests plus a crawler test against in-memory SQLite and a fake Riot API
npm run typecheck
```

## Deploy (free)

```bash
npx wrangler login
npx wrangler d1 create rift-stats      # paste the printed database_id into wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put RIOT_API_KEY
npm run deploy
```

The site goes live at `https://rift-stats.<your-subdomain>.workers.dev`, and the crawler starts on the next minute. Check progress at `/api/status`.

Before going public, register your product on the Riot developer portal and apply for a production key. Keep the Riot disclaimer in the footer.

## Ideas for next steps
- Skill order and summoner spells (needs match timelines, which cost one extra API call per match).
- Build order instead of final-inventory items (also from timelines).
- Multi-region crawling (one cron per platform).
- Personal analytics on the player page: lane-phase gold and CS differences, champion pool trends.
