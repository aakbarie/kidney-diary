# One Kidney Day

A free, private daily log for kidney patients, plus a public information site.
Built for tired people: the daily log fits the two moments a home PD patient
already has (unhook in the morning, hook up at night) and takes about 30
seconds. All health data stays encrypted on the patient's phone.

> Working name. Prototype. Content is a draft and has not been clinically reviewed.

Design proposal: https://claude.ai/artifact/3wtDmn1iNRRr364RQ4xvbs

## Architecture

```
kidney-diary/
├── content/                 single source of truth for shared text
│   ├── warning-signs.json   when to call the clinic (app + site)
│   ├── learn.json           short plain-language cards (app + site)
│   └── insurance.json       insurance guide: facts, yearly costs, sources (site only)
├── scripts/
│   ├── build.mjs            builds site/ from site-src/, copies content/ into app/
│   └── config.json          app URL used by the site
├── site-src/                site templates (layout + pages)
├── site/                    GENERATED public site (Netlify project 1, no JavaScript)
└── app/                     installable patient app (Netlify project 2)
    ├── index.html           app shell + bottom tabs
    ├── manifest.webmanifest install to home screen
    ├── sw.js                offline cache of the app's own files
    ├── _headers             strict CSP: no third-party code, no outside network calls
    ├── css/app.css          large type, 48px+ targets, light/dark, print styles
    └── js/
        ├── main.js          settings load, first run, hash routing
        ├── ui.js            DOM helpers (textContent only, never innerHTML)
        ├── db.js            IndexedDB + AES-GCM with a non-extractable device key
        ├── fields.js        fields per treatment, morning/evening moments, units
        ├── safety.js        plausibility checks, personal ranges, fixed warning signs
        ├── backup.js        password-encrypted backup file (PBKDF2 -> AES-GCM)
        └── screens/         onboarding, today, trends, summary, learn, settings
```

Data flow: the patient types a number on **Today** → `safety.js` checks it is
plausible → `db.js` encrypts and stores it in IndexedDB → **Trends** and
**Visit summary** read it back on the device. Nothing leaves the phone unless the
patient prints, shares, or saves a backup file.

Design rules baked into the code:

- No required fields, no Submit button, no streaks. Every tap saves.
- Weight and blood pressure never carry over from yesterday (only a faint hint).
  Slow-changing settings (solution strength, dwell) do.
- Fixed warning signs (cloudy PD drain, fever, chest pain, shortness of breath)
  always show "Call your clinic now", with or without personal ranges.
- The app never says "all good" and never contacts anyone by itself.

## Insurance guide (site only)

`content/insurance.json` → `scripts/build.mjs` → `/insurance/` and `/insurance-california/`.
Every block lists its sources, and the build fails on an unknown source id.

Update it each year when CMS announces costs (October or November): check each source,
then change `costs`, `costYear`, `checked` and `reviewed`. The build warns when `costYear` is past.
Known 2027 dates: Medi-Cal's savings limit is due to change no sooner than July 1, 2027.
For California, check that DHCS letters are still in force (APL 26-021 on rides, ACWDL 26-29 on work rules).

## Visit counter (site only)

```
Visitor's browser ──GET /pd/──► Netlify edge
                                  │
                                  ├─ edge function  netlify/edge-functions/count.ts
                                  │    only: GET, HTML page paths ("/" or "/slug/"), production,
                                  │    not bots, not prefetch
                                  │    writes one empty blob, key = day/page/from-site/country/random
                                  │    (no cookie, no IP, no user agent, no full referrer)
                                  │    returns nothing, so the static page + CSP headers are unchanged
                                  ▼
                                static page (site/)            Netlify Blobs store "visits"
                                                                        ▲
Akbar ──GET /stats?key=…──► function netlify/functions/stats.mts ───────┘ lists keys, tallies
                            (STATS_KEY env var; 404 without it)   days, pages, referrers, countries
```

- The diary app (app/) is a separate Netlify project and is never counted.
- Writes are append-only (one key per view), so there is no read-modify-write race.
- Stats page: add `&days=7|30|90|365`.

## Rename to One Kidney Day (branch rename-one-kidney-day)

Planned addresses: site at https://onekidneyday.com, app at https://app.onekidneyday.com.

- Visible name is One Kidney Day everywhere. Internal names stay as they were so nothing breaks:
  IndexedDB database `kidney-diary`, backup format id `kidney-diary-backup` (both old and new ids are accepted on restore).
- Browsers keep each address's data separate, so app entries do NOT move with the address.
  `app/js/move.js` shows a "This app has moved" card at the old address (kidney-diary-app.netlify.app)
  with a backup button; the new app's first screen has "I have a backup file".
- Deploy order once the domain is bought:
  1. Site project: add onekidneyday.com (and www) as the primary domain. The old netlify.app address then redirects, which is fine for the site. Stats and STATS_KEY stay with this project.
  2. Create a NEW Netlify project for the app and give it app.onekidneyday.com. Do not put the new domain on the old app project: Netlify would redirect the old address to the new one and strand people's entries before they can back up.
  3. Deploy this branch's app/ to both app projects (the old one then shows the move card).
  4. Deploy the site, then verify the move on a real phone.

## Run locally

No dependencies and no build step for the app.

```sh
node scripts/build.mjs                       # regenerate site/ and app/content/
cd app && python3 -m http.server 8811        # app at http://localhost:8811
cd site && python3 -m http.server 8812       # site at http://localhost:8812
```

## Deploy (Netlify)

Two Netlify projects from this repo:

| Project | Base directory | Build command | Publish directory |
| --- | --- | --- | --- |
| App  | `app`  | none | `app` |
| Site | (repo root) | `node scripts/build.mjs` | `site` |

## Next

- SQLite (WASM, OPFS) storage
- Automatic encrypted backup to storage that cannot read it (agreed Dec 20, 2026)
- Spanish, reminders that back off, caregiver mode
- Clinical review of all content
