# ClearPath Support Desk

An offline-first app for ClearPath customer support. It runs on Linux and Android from one codebase,
keeps all data on the device, and works with no signal.

## What's in it
- **Today**: open tasks, overdue follow-ups, work not routed yet, open work per owner, today's conversations.
- **Tasks**: request, customer, channel, category, type, priority, owner, follow-up action and due date, status, history log, "asked again" counter.
- **Live call**: one tap starts a timer and a notes form; optional audio recording on the device; saves a conversation and can create a task.
- **Conversations**: log emails, texts and calls; turn any of them into a task.
- **Routing board**: drag boxes for request types, owners and follow-up actions and draw arrows between them. Request type → Owner arrows fill in the owner on new tasks.
- **Feedback for builders**: bugs, feature requests and feedback ranked by how many customers asked.
- **Recordings**: Plaud links, transcripts, attached audio files and in-app voice notes, linked to tasks and conversations.
- **Plaud round trip** (can be turned off in Settings): *Send to Plaud* shares the audio named only with a code and the date (e.g. `CP-7F3K 2026-12-21 1430.wav`, no customer names; WebM is converted to WAV). Bring the transcript or summary back with *Paste from Plaud*, or on Android share it from Plaud to Support Desk; the code matches it to the right recording. The app never contacts Plaud by itself.
- **Customers**, **Reply templates**, **Owner digest** (morning/evening summary to copy or email).
- **Backup, sync & CSV**: automatic backups to a folder (Linux Chrome/Chromium), backup files, laptop ↔ phone sync with conflict choice, CSV import/export for every list.

## Set up from the ClearPath Support Playbook
The app ships with the playbook (Draft v2, Dec 19 2026) built in: Jacob (Sales & Marketing, billing, legal) and
Austin (Operations) plus the Rise contacts, 20 request categories with what to collect for each, a routing board,
and 10 reply templates written in the playbook's style. Tasks warn when text looks like a password, card number,
bank detail or EIN, and reply drafts are checked for the playbook's banned jargon and fluff.

## Install
Downloads are on the [Releases page](https://github.com/crazyyorkie843/clearpath-support-desk/releases/latest).
- **Linux desktop app:** the `.deb` (Ubuntu, Mint, Pop!_OS, Debian) adds *ClearPath Support Desk* to your app menu.
  The `.AppImage` runs on any distro (make it executable, then double-click).
- **Android app:** install the `.apk` on the phone (allow "Install unknown apps" for your browser).
  Backups save to *Documents › ClearPath Support Desk*.
- **Web app:** https://crazyyorkie843.github.io/clearpath-support-desk/ (install from Chrome or Brave).

Each app keeps its own data. Move data between them with *Send sync file* / *Receive sync file*.
The packaged apps show a banner when a newer release is out.

## Building
- Web: the files at the repo root are the app; GitHub Pages serves them.
- Desktop: `cd desktop && npm ci && npm run dist` (Electron, outputs to `desktop/dist`).
- Android: `cd mobile && npm ci && npm run sync`, then `cd android && ./gradlew assembleRelease` (Capacitor; needs Node 24, JDK 21, Android SDK).
- Pushing to main with a new version number builds both on GitHub Actions and publishes a release. The Android job needs the
  `ANDROID_SIGNING_PASSWORD` repository secret to unlock `mobile/signing/release.p12.enc`.
- Bump the version in `platform.js` (APP_VERSION), `desktop/package.json` and `mobile/package.json` together.

## Sync between devices
Tap **Send sync file** on one device and **Receive sync file** on the other. Moving the file is easiest with
Syncthing (free, Linux + Android, works over home Wi-Fi without internet) or any shared cloud-drive folder.
Edits merge item by item; when the same item changed on both devices, the app asks which version to keep.

## Backups
On Linux Chrome/Chromium, choose a backup folder once (for example a Google Drive, Nextcloud or Syncthing folder)
and the app writes `clearpath-latest-<device>.json` plus one file per day every time something changes.
On Android, use "Download a backup file". A banner reminds you if there's been no backup in a day.
Audio files are stored only on the device they were recorded on and aren't inside backups.
