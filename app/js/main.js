// App entry: loads settings, runs first-run setup if needed, routes by hash.

import { h, mount } from './ui.js';
import { getSettings, saveSettings } from './db.js';
import { renderOnboarding } from './screens/onboarding.js';
import { renderToday } from './screens/today.js';
import { renderTrends } from './screens/trends.js';
import { renderSummary } from './screens/summary.js';
import { renderLearn } from './screens/learn.js';
import { renderSettings } from './screens/settings.js';
import { movedCard, isOldAddress } from './move.js';

const ROUTES = {
  today: ['Today', renderToday],
  trends: ['Trends', renderTrends],
  summary: ['Visit', renderSummary],
  learn: ['Learn', renderLearn],
  settings: ['Settings', renderSettings],
};

const main = document.getElementById('main');
const nav = document.getElementById('nav');
let ctx = null;

function route() {
  const name = location.hash.slice(1);
  return ROUTES[name] ? name : 'today';
}

async function render() {
  if (!ctx) return;
  const name = route();
  mount(nav, Object.entries(ROUTES).map(([k, [label]]) => h('a', { href: `#${k}`, class: k === name ? 'on' : '', 'aria-current': k === name ? 'page' : null }, label)));
  nav.hidden = false;
  main.scrollTop = 0;
  window.scrollTo(0, 0);
  await ROUTES[name][1](main, ctx);
  if (isOldAddress()) main.prepend(movedCard(ctx, { compact: name !== 'settings' }));
}

async function start() {
  const settings = await getSettings();
  const make = (s) => ({
    settings: s,
    saveSettings: (next) => saveSettings(next),
    go: (r) => { location.hash = r; render(); },
  });
  if (!settings) {
    nav.hidden = true;
    renderOnboarding(main, async (draft) => {
      await saveSettings(draft);
      ctx = make(draft);
      location.hash = 'today';
      render();
    });
    return;
  }
  ctx = make(settings);
  render();
}

window.addEventListener('hashchange', render);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

start().catch((err) => {
  mount(main, h('div', { class: 'card danger' }, h('h2', null, 'Something went wrong'), h('p', null, String(err && err.message ? err.message : err))));
});
