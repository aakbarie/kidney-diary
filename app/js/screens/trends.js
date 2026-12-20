// Trends: one measure at a time, with the patient's own range shaded.
// A plain sentence above the chart says what changed; no verdicts.

import { h, s, mount, fmtDate } from '../ui.js';
import { allEntries } from '../db.js';
import { toDisplay, todayKey, shiftDay, round } from '../fields.js';

const METRICS = {
  weight: { label: 'Weight', get: (e) => e.weight, field: 'weight', range: 'weight' },
  bpSys: { label: 'BP top number', get: (e) => e.bp?.sys, unit: 'mmHg', range: 'bpSys' },
  bpDia: { label: 'BP bottom number', get: (e) => e.bp?.dia, unit: 'mmHg', range: 'bpDia' },
  uf: { label: 'Fluid removed', get: (e) => e.uf, unit: 'mL', range: 'uf' },
  initialDrain: { label: 'Initial drain', get: (e) => e.initialDrain, unit: 'mL' },
  sugar: { label: 'Blood sugar', get: (e) => e.sugar, unit: 'mg/dL', range: 'sugar' },
  temp: { label: 'Temperature', get: (e) => e.temp, field: 'temp' },
  feel: { label: 'How I feel', get: (e) => e.feel, unit: '1 to 5' },
};

const state = { metric: 'weight', days: 14 };

export async function renderTrends(root, ctx) {
  const { settings } = ctx;
  const entries = await allEntries();
  const end = todayKey();
  const keys = [];
  for (let i = state.days - 1; i >= 0; i--) keys.push(shiftDay(end, -i));

  const available = Object.keys(METRICS).filter((m) => Object.values(entries).some((e) => METRICS[m].get(e) != null));
  if (!available.includes(state.metric) && available.length) state.metric = available[0];
  const M = METRICS[state.metric];
  const unit = M.field === 'weight' ? (settings.units === 'lb' ? 'lb' : 'kg') : M.field === 'temp' ? (settings.temp === 'F' ? '°F' : '°C') : M.unit;
  const show = (v) => (M.field ? toDisplay(M.field, v, settings) : v);

  const pts = keys.map((k) => ({ k, v: entries[k] ? M.get(entries[k]) : null })).filter((p) => p.v != null).map((p) => ({ ...p, v: show(p.v) }));

  const picker = h('div', { class: 'chips' }, (available.length ? available : ['weight']).map((m) => h('button', { class: `chip ${m === state.metric ? 'on' : ''}`, onclick: () => { state.metric = m; renderTrends(root, ctx); } }, METRICS[m].label)));
  const span = h('div', { class: 'segmented small' }, [14, 30, 90].map((d) => h('button', { class: state.days === d ? 'on' : '', onclick: () => { state.days = d; renderTrends(root, ctx); } }, `${d} days`)));

  let sentence = 'Nothing logged for this yet. Your trend appears after a few days.';
  if (pts.length >= 2) {
    const first = pts[0], last = pts[pts.length - 1];
    const avg = round(pts.reduce((a, p) => a + p.v, 0) / pts.length, 1);
    const d = round(last.v - first.v, 1);
    sentence = `${M.label}: ${first.v} on ${fmtDate(first.k, { month: 'short', day: 'numeric' })}, ${last.v} on ${fmtDate(last.k, { month: 'short', day: 'numeric' })} (${d >= 0 ? '+' : ''}${d} ${unit}). Average ${avg} ${unit} over ${pts.length} days logged.`;
  } else if (pts.length === 1) {
    sentence = `${M.label}: one reading so far (${pts[0].v} ${unit}).`;
  }

  const r = (settings.ranges || {})[M.range];
  const band = r ? { min: r.min != null ? show(r.min) : null, max: r.max != null ? show(r.max) : null } : null;

  mount(
    root,
    h('header', { class: 'page-head' }, h('h1', null, 'Trends')),
    picker,
    span,
    h('p', { class: 'sentence' }, sentence),
    chart(pts, keys, unit, band),
    band ? h('p', { class: 'quiet' }, 'Shaded area: the range your care team set.') : null
  );
}

function chart(pts, keys, unit, band) {
  const W = 360, H = 220, L = 44, R = 12, T = 12, B = 28;
  if (!pts.length) return h('div', { class: 'chart-empty' });
  const vals = pts.map((p) => p.v);
  if (band) { if (band.min != null) vals.push(band.min); if (band.max != null) vals.push(band.max); }
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.1;
  lo -= pad; hi += pad;
  const x = (k) => L + (keys.indexOf(k) / Math.max(1, keys.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad].map((v) => round(v, 1));

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `Chart of ${pts.length} readings` });
  if (band) {
    const top = y(band.max ?? hi), bot = y(band.min ?? lo);
    svg.append(s('rect', { x: L, y: top, width: W - L - R, height: Math.max(0, bot - top), class: 'band' }));
  }
  for (const t of ticks) {
    svg.append(s('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: 'grid' }));
    svg.append(s('text', { x: L - 6, y: y(t) + 4, 'text-anchor': 'end', class: 'tick' }, String(t)));
  }
  svg.append(s('text', { x: L, y: H - 8, class: 'tick' }, fmtDate(keys[0], { month: 'short', day: 'numeric' })));
  svg.append(s('text', { x: W - R, y: H - 8, 'text-anchor': 'end', class: 'tick' }, fmtDate(keys[keys.length - 1], { month: 'short', day: 'numeric' })));
  svg.append(s('polyline', { points: pts.map((p) => `${x(p.k)},${y(p.v)}`).join(' '), class: 'line' }));
  for (const p of pts) svg.append(s('circle', { cx: x(p.k), cy: y(p.v), r: 4, class: 'dot' }, s('title', null, `${p.k}: ${p.v} ${unit}`)));
  return svg;
}
