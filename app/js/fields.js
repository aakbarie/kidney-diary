// What gets tracked, per treatment, and when.
//
// Values are stored in canonical units (kg, °C, mL, minutes, mmHg, mg/dL)
// and converted for display. "carry" marks slow-changing fields that may be
// pre-filled from yesterday. Weight and blood pressure are NEVER carried:
// yesterday's value only shows as a faint hint, so a tired tap cannot record
// a fake reading.

export const TREATMENTS = {
  pd: { label: 'Home PD (cycler or manual exchanges)', moments: ['Unhook', 'Hook up'] },
  hdHome: { label: 'Home hemodialysis', moments: ['Morning', 'Evening'] },
  hdCenter: { label: 'In-center hemodialysis', moments: ['Morning', 'Evening'] },
  ckd: { label: 'Kidney disease, no dialysis yet', moments: ['Morning', 'Evening'] },
  tx: { label: 'Kidney transplant', moments: ['Morning', 'Evening'] },
};

export const FIELDS = {
  weight: { label: 'Weight', kind: 'number', unit: 'weight', min: 25, max: 250, jump: 3, step: 0.1 },
  bp: { label: 'Blood pressure', kind: 'bp' },
  bpPm: { label: 'Evening blood pressure', kind: 'bp' },
  temp: { label: 'Temperature', kind: 'number', unit: 'temp', min: 34, max: 42.5, step: 0.1 },
  sugar: { label: 'Blood sugar', kind: 'number', unitLabel: 'mg/dL', min: 20, max: 600, step: 1 },
  initialDrain: { label: 'Initial drain', kind: 'number', unitLabel: 'mL', min: 0, max: 4000, step: 10, clinical: 'Initial drain' },
  uf: { label: 'Fluid removed', kind: 'number', unitLabel: 'mL', min: -2000, max: 5000, step: 10, clinical: 'Total UF' },
  dwell: { label: 'Average dwell', kind: 'number', unitLabel: 'min', min: 10, max: 720, step: 1, carry: true },
  cloudy: { label: 'Drain looks cloudy?', kind: 'yesno', danger: 'yes' },
  solution: { label: 'Solution strength tonight', kind: 'choice', options: ['1.5%', '2.5%', '4.25%', 'Mixed'], carry: true },
  preWeight: { label: 'Weight before dialysis', kind: 'number', unit: 'weight', min: 25, max: 250, step: 0.1 },
  postWeight: { label: 'Weight after dialysis', kind: 'number', unit: 'weight', min: 25, max: 250, step: 0.1 },
  fluidIn: { label: 'Fluid I drank', kind: 'counter', unitLabel: 'cups' },
  meds: { label: 'Medicines taken', kind: 'meds' },
  feel: { label: 'How I feel', kind: 'feel' },
  symptoms: { label: 'Anything new?', kind: 'chips', options: ['Swelling', 'Cramps', 'Nausea', 'Itching', 'Very tired', 'Short of breath', 'Chest pain'] },
  note: { label: 'Note or question for my team', kind: 'text' },
};

// Two moments a day. For PD these are the unhook (morning) and hook-up
// (night) moments that already exist in the patient's routine.
export function momentFields(treatment, settings, moment) {
  const diabetic = settings && settings.diabetic;
  const sugar = diabetic ? ['sugar'] : [];
  const m = {
    pd: [
      ['weight', 'bp', 'initialDrain', 'uf', 'dwell', 'cloudy', ...sugar, 'feel'],
      ['bpPm', 'solution', 'temp', 'symptoms', 'note'],
    ],
    hdHome: [
      ['weight', 'bp', ...sugar, 'feel'],
      ['preWeight', 'postWeight', 'bpPm', 'symptoms', 'note'],
    ],
    hdCenter: [
      ['weight', 'bp', ...sugar, 'feel'],
      ['fluidIn', 'symptoms', 'note'],
    ],
    ckd: [
      ['weight', 'bp', ...sugar, 'feel'],
      ['bpPm', 'symptoms', 'note'],
    ],
    tx: [
      ['meds', 'weight', 'bp', 'temp', ...sugar],
      ['meds', 'bpPm', 'symptoms', 'note'],
    ],
  };
  return (m[treatment] || m.ckd)[moment];
}

// Morning before 2 pm, evening after. Keeps prompts out of the workday.
export function currentMoment(date = new Date()) {
  return date.getHours() < 14 ? 0 : 1;
}

// Unit helpers (canonical <-> display)
export function toDisplay(field, value, settings) {
  if (value == null || value === '') return '';
  const f = FIELDS[field];
  if (f.unit === 'weight' && settings.units === 'lb') return round(value * 2.20462, 1);
  if (f.unit === 'temp' && settings.temp === 'F') return round(value * 9 / 5 + 32, 1);
  if (typeof value === 'number') return round(value, (f.step || 1) < 1 ? 1 : 0);
  return value;
}

export function fromDisplay(field, value, settings) {
  if (value === '' || value == null) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const f = FIELDS[field];
  if (f.unit === 'weight' && settings.units === 'lb') return round(n / 2.20462, 2);
  if (f.unit === 'temp' && settings.temp === 'F') return round((n - 32) * 5 / 9, 2);
  return n;
}

export function unitLabel(field, settings) {
  const f = FIELDS[field];
  if (f.unit === 'weight') return settings.units === 'lb' ? 'lb' : 'kg';
  if (f.unit === 'temp') return settings.temp === 'F' ? '°F' : '°C';
  return f.unitLabel || '';
}

export function round(n, d) {
  const p = 10 ** d;
  return Math.round(n * p) / p;
}

export function todayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftDay(key, delta) {
  const [y, m, d] = key.split('-').map(Number);
  return todayKey(new Date(y, m - 1, d + delta));
}
