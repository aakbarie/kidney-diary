// Safety logic. Runs only on the device.
//
// Three layers:
// 1. Plausibility: catch typos and unit mix-ups before saving ("Is this right?").
// 2. Personal ranges: flags against ranges the patient copied from their team.
// 3. Fixed warning signs: always show "Call your clinic now", with or without
//    ranges. The app never says "all good" and never contacts anyone itself.

import { FIELDS, toDisplay, unitLabel, round } from './fields.js';

export function plausibility(field, value, previous) {
  const f = FIELDS[field];
  if (value == null) return null;
  if (f.kind === 'bp') {
    const { sys, dia } = value;
    if (sys == null || dia == null) return null;
    if (sys < 60 || sys > 250 || dia < 30 || dia > 150) return 'That blood pressure is unusual. Is it right?';
    if (dia >= sys) return 'The top number is usually bigger than the bottom one. Is it right?';
    return null;
  }
  if (f.kind !== 'number') return null;
  if (value < f.min || value > f.max) return `${f.label} of that size is unusual. Is it right?`;
  if (f.jump && previous != null && Math.abs(value - previous) > f.jump) {
    return `That is a big change from your last ${f.label.toLowerCase()}. Is it right?`;
  }
  return null;
}

const RANGE_FIELDS = {
  weight: (e) => e.weight,
  bpSys: (e) => e.bp && e.bp.sys,
  bpDia: (e) => e.bp && e.bp.dia,
  uf: (e) => e.uf,
  sugar: (e) => e.sugar,
};

export const RANGE_LABELS = {
  weight: 'Weight',
  bpSys: 'Blood pressure, top number',
  bpDia: 'Blood pressure, bottom number',
  uf: 'Fluid removed (mL)',
  sugar: 'Blood sugar (mg/dL)',
};

export function rangeFlags(entry, settings) {
  const flags = [];
  const ranges = (settings && settings.ranges) || {};
  for (const [key, get] of Object.entries(RANGE_FIELDS)) {
    const r = ranges[key];
    const v = get(entry);
    if (!r || v == null) continue;
    if (r.min != null && v < r.min) flags.push(`${RANGE_LABELS[key]} is below the range your team set.`);
    if (r.max != null && v > r.max) flags.push(`${RANGE_LABELS[key]} is above the range your team set.`);
  }
  return flags;
}

export function warningSigns(entry) {
  const out = [];
  if (entry.cloudy === 'yes') out.push('Cloudy drain fluid can be a sign of infection.');
  if (entry.temp != null && entry.temp >= 38) out.push('You have a fever.');
  const s = entry.symptoms || [];
  if (s.includes('Chest pain')) out.push('You noted chest pain.');
  if (s.includes('Short of breath')) out.push('You noted shortness of breath.');
  return out;
}

export function staleRanges(settings, now = new Date()) {
  const ranges = (settings && settings.ranges) || {};
  const stale = [];
  for (const [key, r] of Object.entries(ranges)) {
    if (!r || !r.setOn) continue;
    const days = (now - new Date(r.setOn)) / 864e5;
    if (days > 90) stale.push(RANGE_LABELS[key]);
  }
  return stale;
}

// One plain sentence after an entry. Compares with the patient's own recent
// average. Never says "good" or "normal".
export function feedback(field, value, history, settings) {
  if (value == null) return '';
  const past = history.map((e) => pick(field, e)).filter((v) => v != null);
  if (field === 'bp' || field === 'bpPm') {
    const sys = past.map((v) => v.sys).filter((v) => v != null);
    if (sys.length < 3 || value.sys == null) return 'Saved.';
    const avg = mean(sys);
    const d = Math.round(value.sys - avg);
    if (Math.abs(d) < 5) return `Saved. Top number is close to your 7-day average (${Math.round(avg)}).`;
    return `Saved. Top number is ${Math.abs(d)} ${d > 0 ? 'above' : 'below'} your 7-day average (${Math.round(avg)}).`;
  }
  if (FIELDS[field].kind !== 'number' || past.length < 3) return 'Saved.';
  const avg = mean(past);
  const decimals = (FIELDS[field].step || 1) < 1 ? 1 : 0;
  const dShown = round(toDisplay(field, value, settings) - toDisplay(field, avg, settings), decimals);
  const u = unitLabel(field, settings);
  if (Math.abs(dShown) < (field === 'weight' ? 0.3 : 1)) return `Saved. Close to your 7-day average.`;
  return `Saved. ${Math.abs(dShown)} ${u} ${dShown > 0 ? 'above' : 'below'} your 7-day average.`;
}

function pick(field, e) {
  return e ? e[field] : null;
}

function mean(xs) {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
