// Builds the public site from site-src/ and syncs shared content into the app.
// No dependencies: run with `node scripts/build.mjs`.
//
// - content/*.json is the single source for warning signs and Learn cards.
// - The app reads the JSON at runtime (copied to app/content/).
// - The site gets static HTML generated from the same JSON, so search engines
//   and people without JavaScript see it.

import { readFile, writeFile, mkdir, readdir, copyFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(join(root, 'scripts/config.json'), 'utf8'));
const read = (p) => readFile(join(root, p), 'utf8');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// 1. Shared content into the app
await mkdir(join(root, 'app/content'), { recursive: true });
for (const f of await readdir(join(root, 'content'))) await copyFile(join(root, 'content', f), join(root, 'app/content', f));

// 2. Generated fragments
const signs = JSON.parse(await read('content/warning-signs.json'));
const learn = JSON.parse(await read('content/learn.json'));

const signsHtml =
  `<p class="emergency">${esc(signs.emergency)}</p>\n` +
  signs.groups.map((g) => `<section class="card"><h2 id="${esc(g.id)}">${esc(g.title)}</h2><ul>${g.signs.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></section>`).join('\n') +
  `\n<p class="note">${esc(signs.reviewed)}</p>`;

const learnHtml = learn.cards
  .map((c) => `<article class="card" id="${esc(c.id)}"><h3>${esc(c.title)}</h3>${c.body.map((p) => `<p>${esc(p)}</p>`).join('')}</article>`)
  .join('\n');

// 3. Render pages
const layout = await read('site-src/partials/layout.html');
const pagesDir = join(root, 'site-src/pages');
const out = join(root, 'site');

for (const file of await readdir(pagesDir)) {
  const src = await read(`site-src/pages/${file}`);
  const [, meta, body] = src.match(/^<!--([\s\S]*?)-->\n([\s\S]*)$/);
  const m = Object.fromEntries(meta.trim().split('\n').map((l) => l.split(/:\s*/).map((x) => x.trim())).map(([k, ...v]) => [k, v.join(': ')]));
  const html = layout
    .replaceAll('{{TITLE}}', esc(m.title))
    .replaceAll('{{DESCRIPTION}}', esc(m.description))
    .replaceAll('{{BODY}}', body)
    .replaceAll('{{WARNING_SIGNS}}', signsHtml)
    .replaceAll('{{LEARN_CARDS}}', learnHtml)
    .replaceAll('{{APP_URL}}', esc(config.appUrl))
    .replaceAll('{{YEAR}}', String(new Date().getFullYear()));
  const target = file === 'index.html' ? join(out, 'index.html') : join(out, file.replace('.html', ''), 'index.html');
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html);
}

console.log('Built site/ and synced app/content/');
