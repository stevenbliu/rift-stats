import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";
import { type StatsQuery, computeStats, handleApi } from "./api";
import { CrawlEngine, TICK_MS, cleanup, type Progress } from "./crawler";

/** The crawler: a single object that stays in memory and wakes itself with an alarm every few seconds. */
export class Crawler extends DurableObject<Env> {
  private engine = new CrawlEngine(this.env);
  private log = { ticks: 0, calls: 0, ingested: 0, ignored: 0, failed: 0, clears: 0 };

  /** Adds up stats for a page. Called on a separate "reader" object, so it never holds up crawling. */
  compute(q: StatsQuery): Promise<string> {
    return computeStats(this.env, q);
  }

  /** What the crawler is doing, for the progress page. */
  progress(): Progress & { since: number; totals: { ticks: number; calls: number; ingested: number; ignored: number; failed: number; clears: number } } {
    return { ...this.engine.progress(), since: this.startedAt, totals: { ...this.log } };
  }
  private startedAt = Date.now();

  async ensureRunning() {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now());
  }

  async alarm() {
    const now = Date.now();
    // Set first, so a crash or timeout below can't stop the crawler for good.
    await this.ctx.storage.setAlarm(now + TICK_MS);
    const r = await this.engine.tick(now);
    this.log.ticks++;
    this.log.calls += r.calls;
    this.log.ingested += r.ingested;
    this.log.ignored += r.ignored;
    this.log.failed += r.failed;
    this.log.clears += r.clears;
    // One line a minute, or whenever something notable happens.
    if (this.log.ticks % 8 === 1 || r.saved || r.converting || r.stopped.length) {
      console.log("crawl", JSON.stringify({ ...this.log, saved: r.saved, stopped: r.stopped, skipped: r.skipped, converting: r.converting }));
    }
    if (r.skipped) await this.ctx.storage.setAlarm(now + 60_000);
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) return handleApi(req, env);
    return env.ASSETS.fetch(req);
  },

  // Once a minute: make sure the crawler is running (it normally keeps itself going).
  async scheduled(event: ScheduledController, env: Env) {
    if (env.RIOT_API_KEY) await env.CRAWLER.get(env.CRAWLER.idFromName("main")).ensureRunning();
    if (new Date(event.scheduledTime).getUTCMinutes() === 0) await cleanup(env, event.scheduledTime);
  },
} satisfies ExportedHandler<Env>;
