# Yearly Scheduler for Tutors — Standalone Desktop App Guide

This project is configured as a fully offline-ready desktop app using **Electron** with bundled **Tailwind CSS** and app icons included.

## Prerequisites
- **Node.js (LTS)** installed from [https://nodejs.org](https://nodejs.org)

---

## Quick Build (One-Click)

### Windows
Double-click **`Build Desktop App.bat`** inside this folder.
When it finishes, the **`dist-electron`** folder opens automatically with:
- **Installer (`.exe`)**: installs the app with a Desktop & Start Menu shortcut.
- **Portable (`.exe`)**: a single file you can run from any folder on your Desktop or USB drive.

### macOS
1. Open **Terminal** inside this folder and run once:
   ```bash
   chmod +x "Build Desktop App.command"
   ```
2. Double-click **`Build Desktop App.command`**.
3. Open **`dist-electron`** to drag the app into Applications (or run it directly).

*(If macOS shows an unsigned app warning the first time, right-click the app icon → **Open** → **Open**.)*

### Linux
Run inside this folder:
```bash
npm install
npm run electron:build:linux
```
The `.AppImage` will be created in **`dist-electron`**.

---

## Data Backup & Google Sheets Note
- All classes, holidays, tags, and academic years work **100% offline** and are stored safely in the desktop app on a consistent local origin (`http://127.0.0.1:45731`).
- Before moving from the web version to the desktop app, click the **Backup (save icon)** button in the web app to save a `.json` file, then click **Restore (upload icon)** inside the desktop app.
- For **Google Sheets two-way sync**, your Firebase project's Authorized Domains only include the web app domain by default. If you want to sign in to Google Sheets from the desktop app, add `127.0.0.1` (and `localhost`) in Firebase Console → Authentication → Settings → Authorized domains.
