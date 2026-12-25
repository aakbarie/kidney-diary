// Encrypted backup files.
//
// The backup is encrypted on the phone with a password the patient chooses
// (PBKDF2-SHA256 -> AES-GCM). The file is useless without that password.
// A later version uploads this same encrypted file automatically to storage
// that cannot read it; this module already produces the right format.

import { getSettings, allEntries, replaceAll } from './db.js';

const ITERATIONS = 310000;
const enc = new TextEncoder();
const dec = new TextDecoder();

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const BACKUP_FORMATS = ['kidney-diary-backup', 'one-kidney-day-backup'];

export async function makeBackup(password) {
  const payload = { version: 1, createdAt: new Date().toISOString(), settings: await getSettings(), entries: await allEntries() };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(payload))));
  const file = { format: 'kidney-diary-backup', version: 1, kdf: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: b64(salt), iv: b64(iv), data: b64chunked(data) };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

// btoa on a huge spread can overflow the call stack; encode in chunks.
function b64chunked(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function restoreBackup(file, password) {
  const parsed = JSON.parse(await file.text());
  // 'kidney-diary-backup' is the original internal id and is still what we write, so files
  // made by any version open in any version. The new id is accepted for the future.
  if (!BACKUP_FORMATS.includes(parsed.format)) throw new Error('This is not a One Kidney Day (or Kidney Diary) backup file.');
  const key = await deriveKey(password, unb64(parsed.salt));
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(parsed.iv) }, key, unb64(parsed.data));
  } catch {
    throw new Error('That password does not open this backup.');
  }
  const payload = JSON.parse(dec.decode(plain));
  await replaceAll(payload.settings, payload.entries);
  return payload;
}
