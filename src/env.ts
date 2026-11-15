export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Secret. Absent = sample mode (fake player data, crawler off). */
  RIOT_API_KEY?: string;
  PLATFORM: string;
  MATCHES_PER_RUN: string;
  MAX_RIOT_CALLS_PER_RUN: string;
}
