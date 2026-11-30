# Rift Stats

League of Legends stats site on Cloudflare's free tier (Worker + D1 + one Durable Object). See README.md for how it works and its budgets. Live at https://rift-stats.stevenbliu.workers.dev.

## Rules
- **A push to `main` deploys to the live site** (Workers Builds: `npm run check`, then `npm run deploy:ci`). Only push to `main` when the user asks. Pushes touching only `*.md` or `test/*` don't deploy.
- A deploy restarts the crawler, which refetches up to 30 minutes of unsaved matches. Group changes.
- Never read, print or enter the Riot key (`.dev.vars`, the `RIOT_API_KEY` secret). Only the user replaces it.
- Deleting database tables or data needs the user's explicit OK.
- Stay inside the free tier: 100k D1 row writes a day, 13,000 GB-s a day for the Durable Object (about 11k used), 50 outgoing requests per tick.

## Working here
- Check changes with `npm run check` (type check and tests).
- No framework or build step: `public/app.js`, `public/style.css`, `public/index.html`. Syntax check: `node --input-type=module --check < public/app.js`.
- Statistics rules live in `src/stats.ts`; crawler in `src/crawler.ts`; builds in `src/build.ts`; jungle clears in `src/clear.ts`.
- The champion list only carries the first `SUMMARY_METRICS` metrics, so role rankings work only for those.
- Preview with sample data (README, "Run locally"). Responses cache for 10 minutes on the server and 5 in the browser.

## Design
- Lime is for branding and highlights only. Blue and red mean winning and losing. Text uses text colors, not chart colors.
- Dark by default with a light theme; check both, and phone width.
- Keep the Riot disclaimer in the footer.
- Queued work is in TODO.md.
