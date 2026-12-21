// Small layer over the three ways the app runs:
//  - in a browser (the website / installed web app)
//  - as the Linux desktop app (Electron; preload.js exposes window.desktop)
//  - as the Android app (Capacitor; window.Capacitor with Filesystem and Share plugins)
const APP_VERSION = '1.3.1';
const REPO = 'crazyyorkie843/clearpath-support-desk';
const Platform = (() => {
  const cap = window.Capacitor;
  const android = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const desktop = !!window.desktop;
  const FOLDER = 'ClearPath Support Desk';

  function blobToB64(blob) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  }
  // Android: write into the phone's Documents/ClearPath Support Desk folder. Returns the file's uri.
  // Native plugin calls go straight through Capacitor's bridge, so no bundler is needed.
  const call = (plugin, method, opts = {}) => cap.nativePromise(plugin, method, opts);
  const FS = { requestPermissions: () => call('Filesystem', 'requestPermissions'), writeFile: o => call('Filesystem', 'writeFile', o) };
  async function saveAndroid(name, blob, sub = '') {
    try { await FS.requestPermissions(); } catch {}
    const path = `${FOLDER}/${sub ? sub + '/' : ''}${name}`;
    const data = await blobToB64(blob);
    try {
      return (await FS.writeFile({ path, data, directory: 'DOCUMENTS', recursive: true })).uri;
    } catch {
      // A file left by an earlier install can't be overwritten; save beside it instead.
      const alt = path.replace(/(\.[a-z0-9]+)$/i, `-${Date.now()}$1`);
      return (await FS.writeFile({ path: alt, data, directory: 'DOCUMENTS', recursive: true })).uri;
    }
  }
  async function share(uri, title) {
    try { await call('Share', 'share', { title, files: [uri] }); } catch (e) { if (!/cancel/i.test(e.message || '')) throw e; }
  }
  // Packaged apps don't update themselves from the website, so check for a newer release.
  async function latestRelease() {
    if (!android && !desktop) return null;
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) return null;
      const j = await r.json();
      const v = String(j.tag_name || '').replace(/^v/, '');
      return newer(v, APP_VERSION) ? { version: v, url: j.html_url } : null;
    } catch { return null; }
  }
  function newer(a, b) {
    const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) { if ((pa[i] || 0) > (pb[i] || 0)) return true; if ((pa[i] || 0) < (pb[i] || 0)) return false; }
    return false;
  }
  function openExternal(url) {
    if (desktop) return window.desktop.openExternal(url);
    if (android) return call('Browser', 'open', { url });
    window.open(url, '_blank', 'noopener');
  }
  return { android, desktop, native: android || desktop, FOLDER, saveAndroid, share, latestRelease, openExternal, name: android ? 'Android app' : desktop ? 'Linux desktop app' : 'web app' };
})();
window.Platform = Platform;
