// First run, under 2 minutes. No account, no email.

import { h, mount } from '../ui.js';
import { TREATMENTS } from '../fields.js';
import { requestPersistence } from '../db.js';
import { restoreBackup } from '../backup.js';

export function isStandalone() {
  return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function renderOnboarding(root, onDone) {
  const draft = { treatment: null, units: 'kg', temp: 'C', diabetic: false, meds: [], ranges: {} };
  let step = isStandalone() ? 1 : 0;

  const RESTORE = 5;
  const next = () => { step++; draw(); };

  function draw() {
    const steps = [
      // 0. Install first: on iPhone the home-screen app and Safari keep separate data.
      () => [
        h('h1', null, 'One Kidney Day'),
        h('p', { class: 'lead' }, 'Your daily numbers, kept private on your phone.'),
        h('div', { class: 'card' },
          h('h2', null, 'First, add it to your home screen'),
          isIOS()
            ? h('ol', null, h('li', null, 'Tap the Share button at the bottom of Safari.'), h('li', null, 'Tap “Add to Home Screen”.'), h('li', null, 'Open One Kidney Day from your home screen.'))
            : h('ol', null, h('li', null, 'Tap the menu (⋮) in your browser.'), h('li', null, 'Tap “Install app” or “Add to Home screen”.'), h('li', null, 'Open One Kidney Day from your home screen.')),
          h('p', { class: 'quiet' }, isIOS() ? 'On iPhone, the home-screen app keeps its own data, separate from Safari. Installing first keeps everything in one place.' : 'Installing keeps your data in one place and lets the app open without a connection.')
        ),
        h('button', { class: 'btn ghost', onclick: next }, 'Continue in the browser for now'),
        h('button', { class: 'btn ghost', onclick: () => { step = RESTORE; draw(); } }, 'I have a backup file')
      ],
      // 1. Treatment
      () => [
        h('h1', null, 'What treatment are you on?'),
        h('p', { class: 'quiet' }, 'This decides which numbers the app asks for. You can change it any time.'),
        h('div', { class: 'stack' }, Object.entries(TREATMENTS).map(([k, t]) => h('button', { class: 'btn big option', onclick: () => { draft.treatment = k; next(); } }, t.label))),
        h('button', { class: 'btn ghost', onclick: () => { step = RESTORE; draw(); } }, 'I have a backup file')
      ],
      // 2. Units
      () => [
        h('h1', null, 'A couple of quick choices'),
        h('div', { class: 'card' },
          h('h2', null, 'I weigh myself in'),
          h('div', { class: 'choices' }, ['kg', 'lb'].map((u) => h('button', { class: `choice ${draft.units === u ? 'on' : ''}`, onclick: () => { draft.units = u; draw(); } }, u))),
          h('h2', null, 'Temperature in'),
          h('div', { class: 'choices' }, ['C', 'F'].map((u) => h('button', { class: `choice ${draft.temp === u ? 'on' : ''}`, onclick: () => { draft.temp = u; draw(); } }, `°${u}`))),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: draft.diabetic, onchange: (e) => { draft.diabetic = e.target.checked; } }), ' I check my blood sugar')
        ),
        h('button', { class: 'btn big', onclick: next }, 'Next')
      ],
      // 3. Privacy, said plainly
      () => [
        h('h1', null, 'Who sees your data'),
        h('div', { class: 'card' },
          h('p', { class: 'lead' }, 'Only you. Your care team sees nothing unless you share it.'),
          h('ul', null,
            h('li', null, 'Everything stays on this phone, encrypted.'),
            h('li', null, 'No account, no email, no tracking.'),
            h('li', null, 'The app never contacts your clinic on its own. If something looks wrong, it tells you to call.'),
            h('li', null, 'Lock your phone with a passcode or Face ID to keep it private.')
          )
        ),
        h('button', { class: 'btn big', onclick: next }, 'I understand')
      ],
      // 4. Clinic phone (optional)
      () => {
        const phone = h('input', { type: 'tel', placeholder: 'Clinic phone number', 'aria-label': 'Clinic phone number' });
        return [
          h('h1', null, 'Your clinic’s number'),
          h('p', { class: 'quiet' }, 'Optional. It gives you a one-tap “Call my clinic” button when a warning sign shows up.'),
          phone,
          h('button', { class: 'btn big', onclick: async () => { draft.clinicPhone = phone.value.trim(); await finish(); } }, 'Start'),
          h('button', { class: 'btn ghost', onclick: finish }, 'Skip for now')
        ];
      },
      // 5. Restore from a backup file (moving phones, or from the old Kidney Diary address)
      () => {
        const fileIn = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Backup file' });
        const pw = h('input', { type: 'password', placeholder: 'Backup password', 'aria-label': 'Backup password', autocomplete: 'current-password' });
        const msg = h('p', { class: 'quiet', 'aria-live': 'polite' });
        return [
          h('h1', null, 'Bring your entries back'),
          h('p', { class: 'quiet' }, 'Choose the backup file you made, including one from Kidney Diary, and type its password.'),
          fileIn, pw, msg,
          h('button', { class: 'btn big', onclick: async () => {
            if (!fileIn.files[0]) { msg.textContent = 'Choose your backup file first.'; return; }
            try { await restoreBackup(fileIn.files[0], pw.value); await requestPersistence(); location.hash = 'today'; location.reload(); }
            catch (err) { msg.textContent = err.message; }
          } }, 'Restore'),
          h('button', { class: 'btn ghost', onclick: () => { step = 1; draw(); } }, 'Start fresh instead')
        ];
      },
    ];
    mount(root, h('div', { class: 'onboarding' }, steps[step]()));
  }

  async function finish() {
    draft.createdAt = new Date().toISOString();
    await requestPersistence();
    onDone(draft);
  }

  draw();
}
