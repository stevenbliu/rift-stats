// Riot API routing and a small client that respects rate limits.

/** Platform (server) -> regional routing values for match-v5 and account-v1. */
export const PLATFORMS: Record<string, { match: string; account: string; label: string }> = {
  na1: { match: "americas", account: "americas", label: "NA" },
  br1: { match: "americas", account: "americas", label: "BR" },
  la1: { match: "americas", account: "americas", label: "LAN" },
  la2: { match: "americas", account: "americas", label: "LAS" },
  euw1: { match: "europe", account: "europe", label: "EUW" },
  eun1: { match: "europe", account: "europe", label: "EUNE" },
  tr1: { match: "europe", account: "europe", label: "TR" },
  ru: { match: "europe", account: "europe", label: "RU" },
  me1: { match: "europe", account: "europe", label: "ME" },
  kr: { match: "asia", account: "asia", label: "KR" },
  jp1: { match: "asia", account: "asia", label: "JP" },
  oc1: { match: "sea", account: "asia", label: "OCE" },
  sg2: { match: "sea", account: "asia", label: "SEA" },
  tw2: { match: "sea", account: "asia", label: "TW" },
  vn2: { match: "sea", account: "asia", label: "VN" },
};

export const platformHost = (platform: string) => `https://${platform}.api.riotgames.com`;
export const regionHost = (region: string) => `https://${region}.api.riotgames.com`;

export class RateLimitedError extends Error {
  constructor(public retryAfterSec: number) {
    super(`Riot API rate limit hit; retry after ${retryAfterSec}s`);
  }
}

export class RiotApiError extends Error {
  constructor(public status: number) {
    super(`Riot API returned ${status}`);
  }
}

/** The request itself failed: DNS, timeout, connection reset, truncated body. */
export class RiotNetworkError extends Error {}

const TIMEOUT_MS = 10_000;

export class RiotClient {
  /** True once Riot has answered without rejecting the key. */
  accepted = false;

  constructor(private key: string) {}

  /** GET a Riot endpoint. Returns null on 404. */
  async get<T>(url: string): Promise<T | null> {
    let res: Response;
    try {
      res = await fetch(url, { headers: { "X-Riot-Token": this.key }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw new RiotNetworkError(`Couldn't reach Riot: ${(e as Error).message}`);
    }
    if (res.ok || res.status === 404 || res.status === 429) this.accepted = true;
    if (res.status === 404) return null;
    if (res.status === 429) {
      const retry = Number(res.headers.get("Retry-After") ?? "10");
      throw new RateLimitedError(Number.isFinite(retry) && retry > 0 ? retry : 10);
    }
    if (!res.ok) throw new RiotApiError(res.status);
    try {
      return (await res.json()) as T;
    } catch (e) {
      throw new RiotNetworkError(`Incomplete response from Riot: ${(e as Error).message}`);
    }
  }
}
