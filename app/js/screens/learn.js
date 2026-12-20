// Learn: short plain cards matched to the patient's treatment, plus the
// warning signs. Content comes from the shared /content JSON files, the same
// source the public site is built from.

import { h, mount } from '../ui.js';

const GROUP = { pd: 'pd', hdHome: 'hd', hdCenter: 'hd', ckd: 'ckd', tx: 'tx' };
let cache = null;

async function load() {
  if (cache) return cache;
  const [learn, signs] = await Promise.all([fetch('content/learn.json').then((r) => r.json()), fetch('content/warning-signs.json').then((r) => r.json())]);
  cache = { learn, signs };
  return cache;
}

export async function renderLearn(root, ctx) {
  const g = GROUP[ctx.settings.treatment] || 'ckd';
  let data;
  try {
    data = await load();
  } catch {
    mount(root, h('p', null, 'Learn cards could not load. Open the app once with a connection and they will be saved for offline use.'));
    return;
  }
  const signGroups = data.signs.groups.filter((x) => x.id === 'all' || x.id === g);
  const cards = data.learn.cards.filter((c) => c.for.includes('all') || c.for.includes(g));

  mount(
    root,
    h('header', { class: 'page-head' }, h('h1', null, 'Learn')),
    h(
      'details',
      { class: 'card danger-soft', open: true },
      h('summary', null, h('strong', null, 'When to call your clinic')),
      signGroups.map((sg) => [h('h3', null, sg.title), h('ul', null, sg.signs.map((x) => h('li', null, x)))]),
      h('p', null, data.signs.emergency)
    ),
    cards.map((c) => h('details', { class: 'card' }, h('summary', null, c.title), c.body.map((p) => h('p', null, p)))),
    h('p', { class: 'quiet' }, data.learn.reviewed)
  );
}
