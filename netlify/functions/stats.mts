// Private stats page: https://<site>/stats?key=STATS_KEY
// Reads the anonymous counts written by netlify/edge-functions/count.ts.
import { getStore } from "@netlify/blobs";
import type { Config } from "@netlify/functions";

type Row = { day: string; page: string; from: string; country: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const dec = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

function tally(rows: Row[], f: (r: Row) => string) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(f(r), (m.get(f(r)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function table(title: string, entries: [string, number][], limit = 15) {
  if (!entries.length) return `<section><h2>${title}</h2><p class="q">Nothing yet.</p></section>`;
  const max = entries[0][1];
  return `<section><h2>${title}</h2><table>${entries.slice(0, limit).map(([k, v]) =>
    `<tr><td>${esc(k)}</td><td class="n">${v}</td><td class="bar"><span style="width:${Math.max(2, Math.round((v / max) * 100))}%"></span></td></tr>`).join("")}</table></section>`;
}

export default async (req: Request) => {
  const want = Netlify.env.get("STATS_KEY");
  const url = new URL(req.url);
  const headers = {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "x-robots-tag": "noindex",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  };
  if (!want || url.searchParams.get("key") !== want) {
    return new Response("<!doctype html><title>Not found</title><p>Not found.</p>", { status: 404, headers });
  }

  const days = Math.min(365, Math.max(1, Number(url.searchParams.get("days")) || 30));
  const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);

  const rows: Row[] = [];
  const { blobs } = await getStore("visits").list();
  for (const { key } of blobs) {
    const [day, page, from, country] = key.split("/");
    if (day >= since) rows.push({ day, page: dec(page), from: dec(from), country });
  }

  // Daily series with zero days filled in
  const perDay = new Map(tally(rows, (r) => r.day));
  const series: [string, number][] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    series.push([d, perDay.get(d) ?? 0]);
  }
  const peak = Math.max(1, ...series.map((s) => s[1]));
  const today = series[series.length - 1][1];
  const week = series.slice(-7).reduce((a, s) => a + s[1], 0);
  const outside = rows.filter((r) => r.from !== "internal");

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>One Kidney Day · Visits</title>
<style>
:root{color-scheme:light dark;--bg:#fbfaf8;--ink:#111214;--q:#5f6368;--line:#e6e3dd;--bar:#4f8df7}
@media(prefers-color-scheme:dark){:root{--bg:#0e0f11;--ink:#f2f2f0;--q:#a8adb3;--line:#2b2e33;--bar:#8ab4f8}}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:960px;margin:0 auto;padding:32px 20px 64px}h1{font-size:2.2rem;letter-spacing:-.02em;margin:.2em 0}
h2{font-size:1.1rem;margin:0 0 .6em}.q{color:var(--q)}.big{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:24px 0}
.big div{border:1px solid var(--line);border-radius:18px;padding:16px 18px}.big b{display:block;font-size:2rem;letter-spacing:-.02em}
.chart{display:flex;align-items:flex-end;gap:2px;height:140px;border-bottom:1px solid var(--line);margin:8px 0 4px}
.chart span{flex:1;background:var(--bar);border-radius:3px 3px 0 0;min-height:1px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:28px;margin-top:32px}
table{width:100%;border-collapse:collapse}td{padding:6px 0;border-bottom:1px solid var(--line);vertical-align:middle}
td.n{text-align:right;padding:0 10px;font-variant-numeric:tabular-nums;width:3rem}td.bar{width:30%}td.bar span{display:block;height:8px;border-radius:4px;background:var(--bar)}
nav a{color:inherit;margin-right:14px}
</style></head><body><main>
<p class="q">One Kidney Day companion site</p><h1>Visits, last ${days} days</h1>
<nav class="q">Show: ${[7, 30, 90, 365].map((d) => `<a href="?key=${encodeURIComponent(want)}&days=${d}">${d} days</a>`).join("")}</nav>
<div class="big"><div><b>${today}</b><span class="q">today (UTC)</span></div><div><b>${week}</b><span class="q">last 7 days</span></div><div><b>${rows.length}</b><span class="q">last ${days} days</span></div></div>
<div class="chart" role="img" aria-label="Page views per day">${series.map(([d, v]) => `<span title="${d}: ${v}" style="height:${Math.round((v / peak) * 100)}%"></span>`).join("")}</div>
<p class="q">${series[0][0]} to ${series[series.length - 1][0]}</p>
<div class="grid">
${table("Pages", tally(rows, (r) => r.page))}
${table("Where visitors came from", tally(outside, (r) => r.from))}
${table("Countries", tally(rows, (r) => r.country))}
</div>
<p class="q" style="margin-top:40px">Page views from people, not bots. No cookies, IP addresses or devices are stored, so one person reading three pages counts as three views. "direct" means no referring site, such as a typed link or an app.</p>
</main></body></html>`;
  return new Response(html, { headers });
};

export const config: Config = { path: "/stats" };
