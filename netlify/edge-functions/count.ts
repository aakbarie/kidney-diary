// Anonymous page-view counter for the companion site.
// Records one empty blob per human page view, keyed by
//   day / page / where-from (referring site) / country / random id
// No cookies, no IP address, no user agent and no full referrer URL are stored,
// and nothing is sent to anyone else. The diary app is a separate project and is never counted.
import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/edge-functions";

const BOT = /bot|crawl|spider|slurp|preview|monitor|headless|lighthouse|pingdom|curl|wget|python|node|go-http|java\/|axios|scrapy/i;
// Site pages are "/" or "/slug/". Anything else (assets, typos, scanners) is ignored.
const PAGE = /^\/(?:[a-z0-9-]{1,60}\/)?$/;

export default async (req: Request, context: Context) => {
  try {
    if (req.method !== "GET") return;
    if (context.deploy?.context && context.deploy.context !== "production") return;
    const url = new URL(req.url);
    if (!PAGE.test(url.pathname)) return;
    if (!(req.headers.get("accept") ?? "").includes("text/html")) return;
    const ua = req.headers.get("user-agent") ?? "";
    if (!ua || BOT.test(ua)) return;
    if (/prefetch|prerender/i.test((req.headers.get("sec-purpose") ?? "") + (req.headers.get("purpose") ?? ""))) return;

    let from = "direct";
    const ref = req.headers.get("referer");
    if (ref) {
      try {
        const host = new URL(ref).hostname.replace(/^www\./, "");
        from = host === url.hostname ? "internal" : host.slice(0, 80);
      } catch { /* keep "direct" */ }
    }
    const country = (context.geo?.country?.code ?? "XX").slice(0, 2);
    const day = new Date().toISOString().slice(0, 10);
    const key = [day, encodeURIComponent(url.pathname), encodeURIComponent(from), country, crypto.randomUUID().slice(0, 8)].join("/");

    context.waitUntil(getStore("visits").set(key, "").catch((e) => console.error("count failed", e)));
  } catch (e) {
    console.error("count error", e);
  }
  // Return nothing so the static page and its security headers are served unchanged.
};

export const config: Config = {
  path: "/*",
  excludedPath: ["/assets/*", "/stats", "/*.png", "/*.svg", "/*.ico", "/*.css", "/*.js", "/*.json", "/*.webmanifest", "/*.txt", "/*.xml"],
  onError: "bypass",
};
