// Builds the public site from site-src/ and syncs shared content into the app.
// No dependencies: run with `node scripts/build.mjs`.
//
// - content/*.json is the single source for the guides, warning signs and
//   Learn cards. The app reads the JSON at runtime (copied to app/content/).
// - The site gets static HTML generated from the same JSON, so it works with
//   no JavaScript and can be found by search engines.

import { readFile, writeFile, mkdir, readdir, copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(join(root, 'scripts/config.json'), 'utf8'));
const read = (p) => readFile(join(root, p), 'utf8');
const json = async (p) => JSON.parse(await read(p));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// 1. Shared content into the app
await mkdir(join(root, 'app/content'), { recursive: true });
for (const f of ['learn.json', 'warning-signs.json']) await copyFile(join(root, 'content', f), join(root, 'app/content', f));

// 2. Content
const signs = await json('content/warning-signs.json');
const learn = await json('content/learn.json');
const { paths, reviewed: pathsReviewed } = await json('content/paths.json');
const living = await json('content/living.json');
const ins = await json('content/insurance.json');
if (ins.costYear < new Date().getFullYear()) console.warn(`Warning: insurance costs are for ${ins.costYear}. Update content/insurance.json.`);

const signGroup = (g) =>
  `<section class="card signs"><h2 id="${esc(g.id)}">${esc(g.title)}</h2><ul>${g.signs.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></section>`;

// Insurance pages. Every block of facts ends with links to where they came from.
const insSources = (ids) =>
  `<p class="note sources">Sources: ${ids
    .map((id) => {
      if (!ins.sources[id]) throw new Error(`Unknown insurance source: ${id}`);
      const [label, url] = ins.sources[id];
      return `<a href="${esc(url)}">${esc(label)}</a>`;
    })
    .join(' · ')}</p>`;
const insTopic = (t) =>
  t.body.map((p) => `<p>${esc(p)}</p>`).join('') +
  `<h3>What to do</h3><ul class="checks">${t.do.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` +
  (t.more ? `<p><a href="${esc(t.more[0])}">${esc(t.more[1])}</a></p>` : '') +
  insSources(t.sources);
const insHelp = (rows, sources) =>
  `<div class="grid2${rows.length === 4 ? ' pairs' : ''}">${rows
    .map(([name, what, tel]) => `<section class="card"><h3>${esc(name)}</h3><p>${esc(what)}</p>${tel ? `<p><a class="tel" href="tel:${tel.replace(/\D/g, '')}">${esc(tel)}</a></p>` : ''}</section>`)
    .join('')}</div>` + insSources(sources);
const insRows = (rows) => `<dl class="track">${rows.map(([k, v, note]) => `<div><dt>${esc(k)}</dt><dd>${note ? `<strong>${esc(v)}</strong> ${esc(note)}` : esc(v)}</dd></div>`).join('')}</dl>`;

const fragments = {
  INS_SHORT: `<div class="grid2 pairs">${ins.short.map(([h, p]) => `<section class="card"><h2>${esc(h)}</h2><p>${esc(p)}</p></section>`).join('')}</div>`,
  INS_TIMELINE:
    `<ol class="steps">${ins.timeline.map(([when, what, note]) => `<li><span class="when">${esc(when)}</span><h3>${esc(what)}</h3><p>${esc(note)}</p></li>`).join('')}</ol>` +
    insSources(ins.timelineSources),
  INS_SITUATIONS: ins.situations
    .map((t) => `<details class="card situation" id="${esc(t.id)}"><summary><strong>${esc(t.title)}</strong><span>${esc(t.short)}</span></summary>${insTopic(t)}</details>`)
    .join('\n'),
  INS_YEAR: String(ins.costYear),
  INS_COSTS: insRows(ins.costs) + insSources(ins.costSources),
  INS_GAP: insRows(ins.gap) + insSources(ins.gapSources),
  INS_EXTRAS: insRows(ins.extras) + insSources(ins.extrasSources),
  INS_ADVICE: `<section class="card ask"><h3>Who is giving you advice?</h3><p>${esc(ins.advice)}</p>${insSources(ins.adviceSources)}</section>`,
  INS_HELP: insHelp(ins.help, ins.helpSources),
  INS_CA: ins.california.sections.map((t) => `<section class="card" id="${esc(t.id)}"><h2>${esc(t.title)}</h2>${insTopic(t)}</section>`).join('\n'),
  INS_CA_HELP: insHelp(ins.california.help, ins.california.helpSources),
  INS_REVIEWED: esc(ins.reviewed),
  WARNING_SIGNS:
    `<p class="emergency">${esc(signs.emergency)}</p>\n<div class="grid2">` +
    signs.groups.map(signGroup).join('\n') +
    `</div>\n<p class="note">${esc(signs.reviewed)}</p>`,
  LEARN_CARDS: learn.cards
    .map((c) => `<article class="card" id="${esc(c.id)}"><h3>${esc(c.title)}</h3>${c.body.map((p) => `<p>${esc(p)}</p>`).join('')}</article>`)
    .join('\n'),
  PATH_CARDS:
    `<div class="paths">` +
    paths.map((p) => `<a class="path-card" href="/${esc(p.slug)}/"><strong>${esc(p.title)}</strong><span>${esc(p.short)}</span></a>`).join('') +
    `</div>`,
  LIVING:
    `<nav class="toc" aria-label="Topics">${living.topics.map((t) => `<a href="#${esc(t.id)}">${esc(t.title)}</a>`).join('')}</nav>` +
    living.topics.map((t) => `<section class="card" id="${esc(t.id)}"><h2>${esc(t.title)}</h2>${t.body.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`).join('\n') +
    `<p class="note">${esc(living.reviewed)}</p>`,
};

// 3. Path pages from content/paths.json
function pathPage(p) {
  const groups = signs.groups.filter((g) => g.id === 'all' || g.id === p.signs);
  const others = paths.filter((o) => o.slug !== p.slug);
  return `<!--
title: ${p.title} · One Kidney Day
description: ${p.short}
nav: /start/
-->
<p class="crumb"><a href="/start/">Your path</a></p>
<h1>${esc(p.title)}</h1>
<p class="lead">${esc(p.lead)}</p>

<div class="two-col">
  <div>
    <section><h2>What it is</h2>${p.what.map((x) => `<p>${esc(x)}</p>`).join('')}</section>
    <section><h2>A typical day</h2>${p.day.map((x) => `<p>${esc(x)}</p>`).join('')}</section>
    <section>
      <h2>What to track, and why</h2>
      <dl class="track">${p.track.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <p class="actions"><a class="btn" href="{{APP_URL}}">Track these in the free app</a> <a class="btn ghost" href="/printables/">Prefer paper? Print a log</a></p>
    </section>
    <section class="card ask">
      <h2>Questions to ask your team</h2>
      <ul class="checks">${p.ask.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <p class="note">Print these from <a href="/printables/#questions">Printables</a>.</p>
    </section>
  </div>
  <aside>
    <section class="card warn">
      <h2>Call your clinic the same day if</h2>
      ${groups.map((g) => `<h3>${esc(g.title)}</h3><ul>${g.signs.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`).join('')}
      <p class="emergency small">${esc(signs.emergency)}</p>
    </section>
    <section class="card">
      <h2>Insurance</h2>
      <p>${esc(p.insurance[1])}</p>
      <p><a href="${esc(p.insurance[0])}">Read the insurance guide</a></p>
    </section>
    <section class="card">
      <h2>Other paths</h2>
      <ul class="plain">${others.map((o) => `<li><a href="/${esc(o.slug)}/">${esc(o.title)}</a></li>`).join('')}</ul>
    </section>
  </aside>
</div>
<p class="note">${esc(pathsReviewed)}</p>
`;
}

// 4. Render
const layout = await read('site-src/partials/layout.html');
const out = join(root, 'site');

function render(src, file) {
  const [, meta, body] = src.match(/^<!--([\s\S]*?)-->\n([\s\S]*)$/);
  const m = Object.fromEntries(
    meta.trim().split('\n').map((l) => {
      const i = l.indexOf(':');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
  );
  const current = m.nav || (file === 'index.html' ? '/' : `/${file.replace('.html', '')}/`);
  let html = layout.replaceAll('{{TITLE}}', esc(m.title)).replaceAll('{{DESCRIPTION}}', esc(m.description)).replaceAll('{{BODY}}', body);
  for (const [k, v] of Object.entries(fragments)) html = html.replaceAll(`{{${k}}}`, v);
  html = html
    .replaceAll('{{APP_URL}}', esc(config.appUrl))
    .replaceAll('{{YEAR}}', String(new Date().getFullYear()))
    .replace(/<a href="([^"]+)" data-nav>/g, (all, href) => (current.startsWith(href) && href !== '/' ? `<a href="${href}" aria-current="page">` : `<a href="${href}">`));
  return html;
}

async function emit(file, html) {
  const target = file === 'index.html' || file === '404.html' ? join(out, file) : join(out, file.replace('.html', ''), 'index.html');
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html);
}

for (const file of await readdir(join(root, 'site-src/pages'))) await emit(file, render(await read(`site-src/pages/${file}`), file));
for (const p of paths) await emit(`${p.slug}.html`, render(pathPage(p), `${p.slug}.html`));

console.log(`Built site/ (${(await readdir(join(root, 'site-src/pages'))).length + paths.length} pages) and synced app/content/`);
