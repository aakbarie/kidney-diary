// Visit summary: one page for the next clinic visit. Leaves the phone only
// when the patient prints it, saves it as a PDF, or shares it.

import { h, mount, fmtDate, toast } from '../ui.js';
import { allEntries } from '../db.js';
import { TREATMENTS, toDisplay, todayKey, shiftDay, round } from '../fields.js';
import { rangeFlags, warningSigns } from '../safety.js';

const state = { days: 30, includeName: true };

const ROWS = [
  ['Weight', (e) => e.weight, 'weight'],
  ['BP top (morning)', (e) => e.bp?.sys, null, 'mmHg'],
  ['BP bottom (morning)', (e) => e.bp?.dia, null, 'mmHg'],
  ['BP top (evening)', (e) => e.bpPm?.sys, null, 'mmHg'],
  ['Initial drain', (e) => e.initialDrain, null, 'mL'],
  ['Fluid removed (UF)', (e) => e.uf, null, 'mL'],
  ['Average dwell', (e) => e.dwell, null, 'min'],
  ['Weight before dialysis', (e) => e.preWeight, 'weight'],
  ['Weight after dialysis', (e) => e.postWeight, 'weight'],
  ['Fluid drunk', (e) => e.fluidIn, null, 'cups'],
  ['Blood sugar', (e) => e.sugar, null, 'mg/dL'],
  ['Temperature', (e) => e.temp, 'temp'],
  ['How I feel (1 to 5)', (e) => e.feel, null, ''],
];

export async function renderSummary(root, ctx) {
  const { settings } = ctx;
  const entries = await allEntries();
  const end = todayKey();
  const start = shiftDay(end, -(state.days - 1));
  const days = Object.keys(entries).filter((k) => k >= start && k <= end).sort();
  const unitFor = (kind, u) => (kind === 'weight' ? (settings.units === 'lb' ? 'lb' : 'kg') : kind === 'temp' ? (settings.temp === 'F' ? '°F' : '°C') : u);

  const rows = ROWS.map(([label, get, kind, u]) => {
    const vals = days.map((d) => get(entries[d])).filter((v) => v != null).map((v) => (kind ? toDisplay(kind, v, settings) : v));
    if (!vals.length) return null;
    const avg = round(vals.reduce((a, b) => a + b, 0) / vals.length, 1);
    const unit = unitFor(kind, u);
    const lo = round(Math.min(...vals), 1), hi = round(Math.max(...vals), 1);
    return h('tr', null, h('th', { scope: 'row' }, label, unit ? h('span', { class: 'unit-label' }, ` (${unit})`) : null), h('td', null, `${avg}`), h('td', null, lo === hi ? `${lo}` : `${lo} to ${hi}`), h('td', null, String(vals.length)));
  }).filter(Boolean);

  const flagged = days.map((d) => ({ d, why: [...warningSigns(entries[d]), ...rangeFlags(entries[d], settings)] })).filter((x) => x.why.length);
  const notes = days.filter((d) => entries[d].note).map((d) => ({ d, text: entries[d].note }));
  const symptoms = {};
  for (const d of days) for (const sy of entries[d].symptoms || []) symptoms[sy] = (symptoms[sy] || 0) + 1;

  const page = h(
    'article',
    { class: 'summary-page' },
    h('h1', null, 'Visit summary'),
    h('p', null, [state.includeName && settings.name ? `${settings.name}. ` : '', `${TREATMENTS[settings.treatment].label}. `, `${fmtDate(start, { month: 'short', day: 'numeric' })} to ${fmtDate(end, { month: 'short', day: 'numeric', year: 'numeric' })}. `, `Logged on ${days.length} of ${state.days} days.`]),
    h('p', { class: 'quiet' }, 'Patient-recorded at home. Not a medical record.'),
    rows.length
      ? h('table', null, h('thead', null, h('tr', null, h('th', null, 'Measure'), h('th', null, 'Average'), h('th', null, 'Range'), h('th', null, 'Days'))), h('tbody', null, rows))
      : h('p', null, 'Nothing logged in this period yet.'),
    flagged.length ? [h('h2', null, 'Days that needed attention'), h('ul', null, flagged.map((x) => h('li', null, h('strong', null, fmtDate(x.d)), ': ', x.why.join(' '))))] : null,
    Object.keys(symptoms).length ? [h('h2', null, 'Symptoms noted'), h('p', null, Object.entries(symptoms).map(([k, n]) => `${k} (${n} ${n === 1 ? 'day' : 'days'})`).join(', '))] : null,
    notes.length ? [h('h2', null, 'My notes and questions'), h('ul', null, notes.map((n) => h('li', null, h('strong', null, fmtDate(n.d)), ': ', n.text)))] : null,
    settings.ranges && Object.keys(settings.ranges).length ? h('p', { class: 'quiet' }, 'Flags use ranges the patient entered from their care team.') : null
  );

  const textVersion = () => page.innerText;

  mount(
    root,
    h(
      'div',
      { class: 'no-print controls' },
      h('div', { class: 'segmented small' }, [14, 30, 90].map((d) => h('button', { class: state.days === d ? 'on' : '', onclick: () => { state.days = d; renderSummary(root, ctx); } }, `${d} days`))),
      settings.name ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: state.includeName, onchange: (e) => { state.includeName = e.target.checked; renderSummary(root, ctx); } }), ' Include my name') : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn big', onclick: () => window.print() }, 'Print or save as PDF'),
        navigator.share ? h('button', { class: 'btn big ghost', onclick: async () => { try { await navigator.share({ title: 'Visit summary', text: textVersion() }); } catch { /* cancelled */ } } }, 'Share as text') : h('button', { class: 'btn big ghost', onclick: async () => { await navigator.clipboard.writeText(textVersion()); toast('Copied. Paste it into an email or message.'); } }, 'Copy as text')
      ),
      h('p', { class: 'quiet' }, 'Email and text messages are not encrypted. Share only with people you trust.')
    ),
    page
  );
}
