// Today: the daily log. Designed for a tired patient standing at the cycler.
// Every tap saves. No required fields, no Submit button, no streaks.

import { h, mount, fmtDate } from '../ui.js';
import { getEntry, saveEntry } from '../db.js';
import { FIELDS, TREATMENTS, momentFields, currentMoment, toDisplay, fromDisplay, unitLabel, todayKey, shiftDay } from '../fields.js';
import { plausibility, rangeFlags, warningSigns, staleRanges, feedback } from '../safety.js';

const state = { date: null, moment: null };

export async function renderToday(root, ctx) {
  const { settings } = ctx;
  const today = todayKey();
  if (!state.date || state.date > today) state.date = today;
  if (state.moment == null) state.moment = currentMoment();

  const entry = await getEntry(state.date);
  const history = [];
  for (let i = 1; i <= 7; i++) history.push(await getEntry(shiftDay(state.date, -i)));
  const yesterday = history[0];
  const lastValue = (field) => {
    for (const e of history) if (e[field] != null) return e[field];
    return null;
  };

  const fields = momentFields(settings.treatment, settings, state.moment);
  const momentNames = TREATMENTS[settings.treatment].moments;

  // Slow-changing settings carry over from yesterday (never weight or BP).
  for (const f of fields) {
    if (FIELDS[f].carry && entry[f] == null && yesterday[f] != null) entry[f] = yesterday[f];
  }

  const alerts = h('div', { class: 'alerts', 'aria-live': 'polite' });
  const renderAlerts = () => mount(alerts, alertCards(entry, settings));

  async function save(field, value) {
    entry[field] = value;
    entry._updated = new Date().toISOString();
    await saveEntry(state.date, entry);
    renderAlerts();
  }

  const isToday = state.date === today;
  const header = h(
    'header',
    { class: 'today-head' },
    h(
      'div',
      { class: 'datebar' },
      h('button', { class: 'ghost', 'aria-label': 'Previous day', onclick: () => { state.date = shiftDay(state.date, -1); renderToday(root, ctx); } }, '‹'),
      h('h1', null, isToday ? 'Today' : fmtDate(state.date), h('span', { class: 'sub' }, isToday ? fmtDate(state.date) : '')),
      h('button', { class: 'ghost', 'aria-label': 'Next day', disabled: isToday, onclick: () => { state.date = shiftDay(state.date, 1); renderToday(root, ctx); } }, '›')
    ),
    h(
      'div',
      { class: 'segmented', role: 'tablist' },
      momentNames.map((name, i) =>
        h('button', { role: 'tab', 'aria-selected': String(state.moment === i), class: state.moment === i ? 'on' : '', onclick: () => { state.moment = i; renderToday(root, ctx); } }, name)
      )
    ),
    h('p', { class: 'privacy-line' }, 'Only you see this. Your care team sees nothing unless you share it.')
  );

  const tiles = fields.map((f) => tile(f, entry, settings, lastValue(f), history, save));

  mount(
    root,
    header,
    alerts,
    h('div', { class: 'tiles' }, tiles),
    h('p', { class: 'quiet center' }, 'Everything saves as you go. Log as much or as little as you like.')
  );
  renderAlerts();

  // Save carried-over values only once the patient logs something else today.
  if (Object.keys(entry).some((k) => !k.startsWith('_') && !FIELDS[k]?.carry)) await saveEntry(state.date, entry);
}

function alertCards(entry, settings) {
  const cards = [];
  const signs = warningSigns(entry);
  if (signs.length) {
    cards.push(
      h(
        'div',
        { class: 'card danger', role: 'alert' },
        h('h2', null, 'Call your clinic now'),
        signs.map((s) => h('p', null, s)),
        settings.clinicPhone ? h('a', { class: 'btn big danger-btn', href: `tel:${settings.clinicPhone.replace(/[^0-9+]/g, '')}` }, 'Call my clinic') : h('p', { class: 'quiet' }, 'Add your clinic’s phone number in Settings for a one-tap call button.'),
        h('p', { class: 'quiet' }, 'If it feels like an emergency, call 911.')
      )
    );
  }
  const flags = rangeFlags(entry, settings);
  if (flags.length) {
    cards.push(
      h(
        'div',
        { class: 'card amber' },
        flags.map((f) => h('p', null, f)),
        settings.actionPlan ? h('p', null, h('strong', null, 'Your plan: '), settings.actionPlan) : null,
        settings.clinicPhone ? h('a', { class: 'btn', href: `tel:${settings.clinicPhone.replace(/[^0-9+]/g, '')}` }, 'Call my clinic') : null
      )
    );
  }
  const stale = staleRanges(settings);
  if (stale.length) {
    cards.push(h('div', { class: 'card quiet-card' }, h('p', null, `Some of your ranges are over 90 days old (${stale.join(', ')}). Check them with your team at your next visit.`)));
  }
  return cards;
}

function tile(field, entry, settings, last, history, save) {
  const f = FIELDS[field];
  const fb = h('p', { class: 'feedback', 'aria-live': 'polite' });
  const confirmBox = h('div', { class: 'confirm' });
  const head = h('div', { class: 'tile-head' }, h('label', { for: `f-${field}` }, f.label), f.clinical && f.clinical !== f.label ? h('span', { class: 'clinical' }, f.clinical) : null);

  const commit = async (value) => {
    const msg = plausibility(field, value, numeric(last));
    if (msg) {
      mount(
        confirmBox,
        h('p', null, msg),
        h('button', { class: 'btn', onclick: async () => { mount(confirmBox); await save(field, value); fb.textContent = feedback(field, value, history, settings); } }, 'Yes, save it'),
        h('button', { class: 'btn ghost', onclick: () => { mount(confirmBox); document.getElementById(`f-${field}`)?.focus(); } }, 'Let me fix it')
      );
      return;
    }
    mount(confirmBox);
    await save(field, value);
    fb.textContent = feedback(field, value, history, settings);
  };

  let body;
  switch (f.kind) {
    case 'number': {
      const hint = last != null ? `Last: ${toDisplay(field, last, settings)}` : '';
      const carried = f.carry && entry[field] != null;
      body = h(
        'div',
        { class: 'num-row' },
        h('input', {
          id: `f-${field}`,
          inputmode: 'decimal',
          autocomplete: 'off',
          enterkeyhint: 'next',
          placeholder: hint,
          value: entry[field] != null ? String(toDisplay(field, entry[field], settings)) : '',
          onchange: (e) => commit(fromDisplay(field, e.target.value.replace(',', '.'), settings)),
        }),
        h('span', { class: 'unit' }, unitLabel(field, settings)),
        carried ? h('span', { class: 'tag' }, 'same as yesterday') : null
      );
      break;
    }
    case 'bp': {
      const cur = entry[field] || {};
      const lastBp = last || {};
      const val = { sys: cur.sys ?? null, dia: cur.dia ?? null };
      const onc = (part) => (e) => {
        const n = e.target.value === '' ? null : Number(e.target.value);
        val[part] = Number.isFinite(n) ? n : null;
        if (val.sys != null && val.dia != null) commit({ ...val });
      };
      body = h(
        'div',
        { class: 'num-row' },
        h('input', { id: `f-${field}`, inputmode: 'numeric', 'aria-label': 'Top number', placeholder: lastBp.sys ? String(lastBp.sys) : 'top', value: val.sys ?? '', onchange: onc('sys') }),
        h('span', { class: 'slash' }, '/'),
        h('input', { inputmode: 'numeric', 'aria-label': 'Bottom number', placeholder: lastBp.dia ? String(lastBp.dia) : 'bottom', value: val.dia ?? '', onchange: onc('dia') }),
        h('span', { class: 'unit' }, 'mmHg')
      );
      break;
    }
    case 'yesno':
    case 'choice': {
      const opts = f.kind === 'yesno' ? ['no', 'yes'] : f.options;
      const group = h('div', { class: 'choices', role: 'group', 'aria-label': f.label });
      const draw = () =>
        mount(
          group,
          opts.map((o) =>
            h('button', { class: `choice ${entry[field] === o ? 'on' : ''} ${f.danger === o ? 'danger-opt' : ''}`, 'aria-pressed': String(entry[field] === o), onclick: async () => { await save(field, o); draw(); } }, cap(o))
          )
        );
      draw();
      body = group;
      break;
    }
    case 'counter': {
      const out = h('output', { class: 'count' }, String(entry[field] || 0));
      const bump = async (d) => { const v = Math.max(0, (entry[field] || 0) + d); out.textContent = String(v); await save(field, v); };
      body = h('div', { class: 'counter' }, h('button', { class: 'btn round', 'aria-label': 'One less', onclick: () => bump(-1) }, '−'), out, h('span', { class: 'unit' }, f.unitLabel), h('button', { class: 'btn round', 'aria-label': 'One more', onclick: () => bump(1) }, '+'));
      break;
    }
    case 'feel': {
      const faces = ['Awful', 'Poor', 'Okay', 'Fine', 'Great'];
      const group = h('div', { class: 'choices feel', role: 'group', 'aria-label': f.label });
      const draw = () => mount(group, faces.map((w, i) => h('button', { class: `choice ${entry.feel === i + 1 ? 'on' : ''}`, 'aria-pressed': String(entry.feel === i + 1), onclick: async () => { await save('feel', i + 1); draw(); } }, w)));
      draw();
      body = group;
      break;
    }
    case 'chips': {
      const group = h('div', { class: 'chips', role: 'group', 'aria-label': f.label });
      const draw = () => {
        const cur = entry[field] || [];
        mount(group, f.options.map((o) => h('button', { class: `chip ${cur.includes(o) ? 'on' : ''}`, 'aria-pressed': String(cur.includes(o)), onclick: async () => { const next = cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o]; await save(field, next); draw(); } }, o)));
      };
      draw();
      body = group;
      break;
    }
    case 'meds': {
      const list = settings.meds || [];
      if (!list.length) {
        body = h('p', { class: 'quiet' }, 'Add your medicines in Settings to get a checklist here.');
        break;
      }
      const group = h('div', { class: 'chips' });
      const momentKey = `meds${currentMomentKey(entry)}`;
      const draw = () => {
        const cur = entry[momentKey] || [];
        mount(group, list.map((m) => h('button', { class: `chip ${cur.includes(m) ? 'on' : ''}`, 'aria-pressed': String(cur.includes(m)), onclick: async () => { const next = cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]; await save(momentKey, next); draw(); } }, cur.includes(m) ? `✓ ${m}` : m)));
      };
      draw();
      body = group;
      break;
    }
    case 'text': {
      let timer;
      body = h('textarea', {
        id: `f-${field}`,
        rows: 3,
        placeholder: 'Anything to remember or ask. Your keyboard’s microphone works here.',
        oninput: (e) => { clearTimeout(timer); const v = e.target.value; timer = setTimeout(() => save(field, v), 600); },
      });
      body.value = entry[field] || '';
      break;
    }
    default:
      body = null;
  }

  return h('section', { class: 'tile' }, head, body, confirmBox, fb);
}

// Morning and evening medicine checks are stored separately.
function currentMomentKey() {
  return state.moment === 0 ? 'Am' : 'Pm';
}

function numeric(v) {
  return typeof v === 'number' ? v : null;
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
