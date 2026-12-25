// Address move: the app was first served at kidney-diary-app.netlify.app as "Kidney Diary".
// It now lives at app.onekidneyday.com as "One Kidney Day". Browsers keep each address's
// data separate, so entries do NOT follow on their own. At the old address we show a
// card that walks the person through backup there, then restore at the new address.
// Internal names (database "kidney-diary", backup format "kidney-diary-backup") are kept
// on purpose so existing data and backup files keep working.

import { h } from './ui.js';

export const NEW_APP_URL = 'https://app.onekidneyday.com/';
const OLD_HOSTS = ['kidney-diary-app.netlify.app'];

export const isOldAddress = () => OLD_HOSTS.includes(location.hostname);

export function movedCard(ctx, { compact = false } = {}) {
  if (!isOldAddress()) return null;
  return h('section', { class: 'card amber moved', role: 'note' },
    h('h2', null, 'This app has moved'),
    h('p', null, 'Kidney Diary is now One Kidney Day, at a new address. Your entries are saved at this old address and won’t move on their own.'),
    compact ? null : h('ol', null,
      h('li', null, location.hash === '#settings' ? 'Make a backup file in the Backup section below.' : 'Make a backup file here (Settings, then Backup).'),
      h('li', null, 'Open the new address and choose “I have a backup file”.'),
      h('li', null, 'Add the new one to your home screen. You can remove this old one after.')
    ),
    h('div', { class: 'row' },
      ctx && location.hash !== '#settings' ? h('button', { class: 'btn', onclick: () => ctx.go('settings') }, 'Make a backup') : null,
      h('a', { class: 'btn ghost', href: NEW_APP_URL, rel: 'noopener' }, 'Open the new address')
    )
  );
}
