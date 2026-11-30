# Rift Stats

A fast, ad-free League of Legends stats site that runs entirely on Cloudflare's free tier.

- **Champion tier list:** win rate (with ±95% margin of error), pick and ban rate, KDA, kill participation, CS, gold and damage per minute, damage per gold, damage share, gold difference vs lane opponent, vision and games. Every column sorts; filter by role, server, rank and one or more patches.
- **Champion pages:** all of the above plus CS at 10 minutes, jungle clear speed (fastest and average first clear, by starting buff and team; jungle CS by 10 minutes, camps, scuttles), damage type, objective and building damage, damage taken and mitigated, ally healing and shielding, crowd control, first blood rate and game length; every rune's pick and win rate, build rows (a keystone's runes beside its item tree, first to sixth item), skill order, starting items, summoner spells, completed items, win rate by game length and side, and best/worst lane matchups.
- **Player lookup:** type `Name#TAG` to see rank, averages, champion pool and the last 10 matches, then click a match to see all 10 players.
- `/` focuses search from anywhere. Champion names, items and runes come from Riot's Data Dragon.

## How it works

One Cloudflare Worker does everything:

| Piece | What it is |
|---|---|
| `public/` | The site: plain HTML/CSS/JS, no framework, no build step. Served as static assets. |
| `src/api.ts` | `/api/*` routes: tier list, champion detail, player lookup, status. |
| `src/crawler.ts` | Runs inside a Durable Object that ticks every 8 seconds. Walks each server's Master+ ladder from the top, fetches those players' ranked games, adds them up in memory and saves in batches. |
| `src/stats.ts` | Pure logic: match JSON to stat rows, merging totals. |
| D1 (SQLite) | Running totals per patch, server and champion (split by role and tier), crawler progress, response cache. |

It crawls **Master and above** on the servers in `CRAWL_PLATFORMS` (KR, EUW, NA, EUNE, BR, VN). On each server it visits the highest-LP Challenger who is due and works down: Challengers every 2 hours, Grandmasters every 4, the top 1,000 Masters every 12. Master is only reached once everyone above is done. A match's rank is the rank of the ladder player it was found through, which is an approximation. Games from before the newest patch are skipped. China isn't available through Riot's public API.

**Item order and skill order** (`src/build.ts`) and **jungle clear times** (`src/clear.ts`) come from match timelines, which get up to `TIMELINE_SHARE` of calls (35%) until the champions in a match have 300 each on that server and patch. Rare item paths and rune pages are dropped when a champion's row is saved, so the database stays small. Riot doesn't record camp kills, so a clear is the exact moment a jungler reaches level 4 (by 4:00), confirmed by 24+ jungle CS and no lane CS in the next once-a-minute snapshot, with no kill, assist or death before it. The starting buff is where they stood in the 1:00 snapshot.

### Free-tier budget
- **Riot:** limits are per region, so the crawler spends up to `RIOT_CALLS_PER_2MIN` (80 of a dev or personal key's 100) in each of four regions at once: up to 160 calls a minute, minus ladder and player visits. The rest is left for player lookups.
- **D1:** matches are added up in memory and each server is saved every `FLUSH_MINUTES`. A save is one write per champion played (about 170) whether it covers 10 matches or 1,000: at most ~50k of the free 100k row writes a day. Totals and progress are saved in one transaction, so a restart refetches at most that window and never double-counts.
- **Durable Object:** one object, always in memory: about 11,000 of the free 13,000 GB-s a day, and 10,800 of the free 100,000 requests.
- On a 429 the crawler backs off from that region for as long as Riot's `Retry-After` header says.
- If Riot rejects the key, the crawler pauses for an hour at a time, the site shows a banner and `/api/status` reports `key_rejected`. Replacing the key (`npx wrangler secret put RIOT_API_KEY`) resumes it within a minute. Dev keys expire every 24 hours, so round-the-clock crawling needs a personal or production key.
- A match Riot keeps failing to return is retried 5 times, then skipped.
- With a production key, raise `RIOT_CALLS_PER_2MIN`; past ~45 calls per tick, Workers Paid ($5/mo) lifts the request limit.

## Run locally

```bash
npm install
npx wrangler d1 migrations apply rift-stats --local
npm run sample   # fake champion stats so pages have something to show
npm run dev      # http://localhost:8787
```

With no API key the site runs in **sample mode**: player lookups return made-up data and the crawler stays off.

To use real data, copy `.dev.vars.example` to `.dev.vars` and paste your key from <https://developer.riotgames.com>. Dev keys expire every 24 hours.

While `npm run dev` is running, start the crawler with:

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

### Deploy on push

Cloudflare Workers Builds watches `main`: every push runs the checks, applies new migrations and deploys. A failed check or migration stops the deploy. To set it up, open the Worker in the Cloudflare dashboard, go to Settings → Builds, connect this repository and use:

- Production branch: `main`, with builds for other branches off
- Build command: `npm run check`
- Deploy command: `npm run deploy:ci`
- Build watch paths, exclude: `*.md`, `test/*`
- API token: create a new one, then add **Account → D1 → Edit** to it under My Profile → API Tokens (migrations need it; the generated token doesn't have it)

A deploy restarts the crawler, which refetches matches it hadn't saved yet (up to `FLUSH_MINUTES`). Secrets such as `RIOT_API_KEY` stay on the Worker and are not part of a deploy.

Before going public, register your product on the Riot developer portal and apply for a production key. Keep the Riot disclaimer in the footer.

## Ideas for next steps
- Personal analytics on the player page: lane-phase gold and CS differences, champion pool trends.
