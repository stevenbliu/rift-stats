import type { Env } from "./env";
import { handleApi } from "./api";
import { cleanup, crawl } from "./crawler";

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) return handleApi(req, env);
    return env.ASSETS.fetch(req);
  },

  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        const result = await crawl(env, event.scheduledTime);
        console.log("crawl", JSON.stringify(result));
        if (new Date(event.scheduledTime).getUTCMinutes() === 0) await cleanup(env, event.scheduledTime);
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
