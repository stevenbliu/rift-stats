export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Secret. Absent = sample mode (fake player data, crawler off). */
  RIOT_API_KEY?: string;
  /** Local preview only: in sample mode, copy champion stats from this site (the live one) instead of the local database. */
  LIVE_DATA?: string;
  PLATFORM: string;
  /** Servers to crawl, comma separated. Defaults to PLATFORM. */
  CRAWL_PLATFORMS?: string;
  /** Riot calls the crawler may make per region every 2 minutes. */
  RIOT_CALLS_PER_2MIN?: string;
  /** Share of calls (0 to 1) that may go to match timelines for builds, skill order and jungle clears. 0 turns them off. */
  TIMELINE_SHARE?: string;
  /** How often each server's totals are saved. */
  FLUSH_MINUTES?: string;
  CRAWLER: DurableObjectNamespace<import("./index").Crawler>;
}
