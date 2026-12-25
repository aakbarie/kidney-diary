// Settings: treatment, units, ranges, plan, clinic phone, backup, erase.

import { h, mount, toast } from '../ui.js';
import { TREATMENTS, toDisplay, fromDisplay, todayKey } from '../fields.js';
import { RANGE_LABELS } from '../safety.js';
import { makeBackup, restoreBackup } from '../backup.js';
import { eraseEverything } from '../db.js';

export async function renderSettings(root, ctx) {
  const { settings } = ctx;
  const save = async (patch) => { Object.assign(settings, patch); await ctx.saveSettings(settings); toast('Saved.'); };

  const field = (label, input, help) => h('label', { class: 'field' }, h('span', null, label), input, help ? h('small', null, help) : null);

  // Ranges are stored in canonical units; weight converts for display.
  const rangeKind = (key) => (key === 'weight' ? 'weight' : null);
  const rangeRows = Object.keys(RANGE_LABELS).map((key) => {
    const r = (settings.ranges || {})[key] || {};
    const kind = rangeKind(key);
    const show = (v) => (v == null ? '' : String(kind ? toDisplay(kind, v, settings) : v));
    const parse = (v) => (v === '' ? null : kind ? fromDisplay(kind, v, settings) : Number(v));
    const update = async (part, value) => {
      const ranges = { ...(settings.ranges || {}) };
      const next = { ...(ranges[key] || {}), [part]: parse(value), setOn: todayKey() };
      if (next.min == null && next.max == null) delete ranges[key]; else ranges[key] = next;
      await save({ ranges });
    };
    return h('div', { class: 'range-row' },
      h('span', null, RANGE_LABELS[key] + (key === 'weight' ? ` (${settings.units === 'lb' ? 'lb' : 'kg'})` : '')),
      h('input', { inputmode: 'decimal', 'aria-label': `${RANGE_LABELS[key]} lowest`, placeholder: 'low', value: show(r.min), onchange: (e) => update('min', e.target.value) }),
      h('input', { inputmode: 'decimal', 'aria-label': `${RANGE_LABELS[key]} highest`, placeholder: 'high', value: show(r.max), onchange: (e) => update('max', e.target.value) }),
      r.setOn ? h('small', null, `set ${r.setOn}`) : h('small', null, '')
    );
  });

  const medsList = h('ul', { class: 'meds' });
  const drawMeds = () => mount(medsList, (settings.meds || []).map((m, i) => h('li', null, m, h('button', { class: 'ghost', 'aria-label': `Remove ${m}`, onclick: async () => { const meds = [...settings.meds]; meds.splice(i, 1); await save({ meds }); drawMeds(); } }, 'Remove'))));
  drawMeds();
  const medInput = h('input', { placeholder: 'e.g. Tacrolimus 2 mg', 'aria-label': 'Medicine name' });

  const pw = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Backup password', 'aria-label': 'Backup password' });
  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', 'aria-label': 'Backup file' });

  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : false;

  mount(
    root,
    h('header', { class: 'page-head' }, h('h1', null, 'Settings')),

    h('section', { class: 'card' }, h('h2', null, 'About me'),
      field('My name (only shown on the visit summary)', h('input', { value: settings.name || '', onchange: (e) => save({ name: e.target.value.trim() }) })),
      field('My treatment', h('select', { onchange: (e) => save({ treatment: e.target.value }) }, Object.entries(TREATMENTS).map(([k, t]) => h('option', { value: k, selected: settings.treatment === k }, t.label))), 'Changing treatment keeps all your history.'),
      field('Weight unit', h('select', { onchange: (e) => save({ units: e.target.value }) }, h('option', { value: 'kg', selected: settings.units !== 'lb' }, 'kg'), h('option', { value: 'lb', selected: settings.units === 'lb' }, 'lb'))),
      field('Temperature unit', h('select', { onchange: (e) => save({ temp: e.target.value }) }, h('option', { value: 'C', selected: settings.temp !== 'F' }, '°C'), h('option', { value: 'F', selected: settings.temp === 'F' }, '°F'))),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!settings.diabetic, onchange: (e) => save({ diabetic: e.target.checked }) }), ' I check my blood sugar')
    ),

    h('section', { class: 'card' }, h('h2', null, 'My ranges from my care team'),
      h('p', { class: 'quiet' }, 'Copy these from your clinic. The app flags readings outside them. Leave blank if you don’t have one.'),
      rangeRows,
      field('My action plan', h('textarea', { rows: 3, placeholder: 'e.g. Call the PD nurse if my weight is up 2 kg', onchange: (e) => save({ actionPlan: e.target.value.trim() }) }, settings.actionPlan || '')),
      field('My clinic’s phone number', h('input', { type: 'tel', value: settings.clinicPhone || '', onchange: (e) => save({ clinicPhone: e.target.value.trim() }) }))
    ),

    h('section', { class: 'card' }, h('h2', null, 'My medicines'),
      medsList,
      h('div', { class: 'row' }, medInput, h('button', { class: 'btn', onclick: async () => { const v = medInput.value.trim(); if (!v) return; await save({ meds: [...(settings.meds || []), v] }); medInput.value = ''; drawMeds(); } }, 'Add'))
    ),

    h('section', { class: 'card' }, h('h2', null, 'Backup'),
      h('p', null, 'Your data lives only on this phone. A backup file lets you move to a new phone. It is encrypted with your backup password, and nobody, including us, can open it without that password.'),
      h('p', { class: 'quiet' }, 'Automatic backup is coming in the next version.'),
      pw,
      h('button', { class: 'btn', onclick: async () => {
        if (pw.value.length < 8) return toast('Use a backup password of at least 8 characters.');
        const blob = await makeBackup(pw.value);
        const name = `one-kidney-day-backup-${todayKey()}.json`;
        const file = new File([blob], name, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'One Kidney Day backup' }); } catch { /* cancelled */ } }
        else { const a = h('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
        await save({ lastBackup: new Date().toISOString() });
      } }, 'Make a backup file'),
      settings.lastBackup ? h('p', { class: 'quiet' }, `Last backup: ${new Date(settings.lastBackup).toLocaleDateString()}`) : null,
      h('h3', null, 'Restore from a backup'),
      fileIn,
      h('button', { class: 'btn ghost', onclick: async () => {
        if (!fileIn.files[0]) return toast('Choose your backup file first.');
        try { const p = await restoreBackup(fileIn.files[0], pw.value); Object.assign(settings, p.settings); toast('Restored.'); ctx.go('today'); }
        catch (err) { toast(err.message); }
      } }, 'Restore'),
      h('p', { class: 'quiet' }, 'If you forget your backup password, the backup cannot be opened. Write it down somewhere safe.')
    ),

    h('section', { class: 'card' }, h('h2', null, 'This phone'),
      h('p', null, standalone ? 'Installed on your home screen.' : 'Not installed. Add the app to your home screen so your data stays in one place.'),
      h('p', null, persisted ? 'Your browser has agreed to keep this data.' : 'Your browser may clear this data if the phone runs low on space. Keep a backup.'),
      h('p', { class: 'quiet' }, 'Clearing your browser’s website data will erase this app’s data.'),
      h('button', { class: 'btn danger-btn', onclick: async () => {
        const typed = prompt('This erases everything on this phone. Type ERASE to confirm.');
        if (typed !== 'ERASE') return;
        await eraseEverything();
        location.reload();
      } }, 'Erase all my data')
    )
  );
}
