// Persistent JSON configuration (atomic writes).
const fs = require('fs');
const path = require('path');
const { tr } = require('../renderer/i18n');

const key = (title, icon, type, settings, extra = {}) => ({ title, icon, bg: '', fg: '', actions: [{ type, settings }], ...extra });

function defaultConfig() {
  return {
    version: 1,
    settings: { lang: '', autostart: false, startHidden: false, closeToTray: true, restoreFs: true, brightness: 100, showHotkey: '', popupHotkey: '', theme: 'dark', accent: '', updates: true, usage: true },
    activeProfile: 'p1',
    rules: [], // automatic rules: core/rules.js
    profiles: [{
      id: 'p1', name: tr('Main'), cols: 8, rows: 4,
      pages: {
        root: { name: 'Home', keys: {
          0: { title: '', icon: '', bg: '', fg: '', widget: 'clock', actions: [] },
          1: key(tr('Notepad'), 'i:note', 'open-app', { path: 'notepad.exe' }),
          2: key(tr('Calculator'), 'i:calc', 'open-app', { path: 'calc.exe' }),
          3: key('Google', 'i:globe', 'open-url', { url: 'https://www.google.com' }),
          4: key(tr('Utilities'), 'i:folder', 'folder', { name: tr('Utilities'), folderId: 'util' }),
          6: key('Vol −', 'i:vol-down', 'vol-down', { steps: 5 }),
          7: key('Vol +', 'i:vol-up', 'vol-up', { steps: 5 }),
          14: key(tr('Mute'), 'i:mute', 'mute', {}),
          15: key(tr('Play/Pause'), 'i:play-pause', 'play-pause', {}),
        } },
        util: { name: tr('Utilities'), keys: {
          1: key('Task Manager', 'i:chart', 'open-app', { path: 'taskmgr.exe' }),
          2: key(tr('Lock PC'), 'i:lock', 'lock-pc', {}),
          3: key('Screenshot', 'i:camera', 'hotkey', { keys: 'win+shift+s' }),
        } },
      },
    }],
  };
}

// A profile without these parts breaks the interface (grid and tray menu)
const obj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const validProfile = (p) => obj(p) && typeof p.name === 'string' && p.cols > 0 && p.rows > 0 && obj(p.pages) && obj(p.pages.root)
  && Object.values(p.pages).every((g) => obj(g) && obj(g.keys) && Object.values(g.keys).every((k) => obj(k) && (k.actions === undefined || Array.isArray(k.actions))));

// Network paths in a file made by others: opening them sends the Windows credentials to the server
const isNetworkPath = (v) => /^\s*"?[\\/]{2}/.test(v) || (/^\s*file:/i.test(v) && !/^\s*file:\/\/\/[a-z]:/i.test(v));
const PATH_KEYS = ['icon', 'source', 'path', 'cwd'];
// Fields that open, run or type something: win+r + text + Enter is as good as a command
const RISKY_KEYS = ['command', 'path', 'url', 'appId', 'keys', 'text', 'args'];

// File of a profile or of "Export everything" → checked profiles + list of the actions that open/run something
function readImport(data) {
  const profiles = obj(data) && Array.isArray(data.profiles) ? data.profiles : [data];
  if (!profiles.length || !profiles.every((p) => validProfile(p) && p.cols <= 20 && p.rows <= 12)) throw new Error(tr('Invalid file: it is not a DeckForge profile'));
  const risky = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    const does = typeof o.type === 'string' && obj(o.settings) ? RISKY_KEYS.map((k) => o.settings[k]).filter(Boolean) : [];
    if (does.length || /^obs-/.test(o.type)) risky.push(`${o.type}: ${does.join(' ')}`); // OBS: it could start a stream
    for (const [k, v] of Object.entries(o)) {
      if (PATH_KEYS.includes(k) && typeof v === 'string' && isNetworkPath(v)) throw new Error(tr('Profile refused: it contains a network path ({0})', v));
      walk(v);
    }
  };
  walk(profiles);
  return { profiles, risky };
}

class Store {
  constructor(file) { this.file = file; this.cfg = null; this.notice = ''; } // notice: what to tell the user after load()
  load() {
    let cfg = null, found = true; this.notice = '';
    try { cfg = JSON.parse(fs.readFileSync(this.file, 'utf8').replace(/^\uFEFF/, '')); }
    catch (e) { if (e.code && e.code !== 'ENOENT') throw e; found = !e.code; } // unreadable right now (locked) does not mean damaged
    const all = cfg && Array.isArray(cfg.profiles) ? cfg.profiles : [];
    const good = all.filter(validProfile);
    // Damaged file (all or in part): set aside before rewriting it (moved, so it does not end up among the backups)
    if (found && (!good.length || good.length < all.length)) {
      const aside = `config.broken-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      fs.renameSync(this.file, path.join(path.dirname(this.file), aside));
      const saved = good.length ? null : this.lastBackup();
      this.notice = (good.length ? tr('{0} profiles were damaged and have been removed.', all.length - good.length) : saved ? tr('The configuration was damaged: the backup of {0} has been restored.', saved.when) : tr('The configuration was damaged and there were no backups: starting from the initial one.'))
        + '\n\n' + tr('The original file is in DeckForgeData with the name {0}.', aside);
      if (saved) { cfg = saved.cfg; good.push(...cfg.profiles.filter(validProfile)); }
    }
    if (good.length) { this.cfg = cfg; const n = cfg.profiles.length; cfg.profiles = good; if (good.length < n || this.notice) this.save(cfg); }
    else { this.cfg = defaultConfig(); this.save(this.cfg); }
    const d = defaultConfig();
    this.cfg.settings = { ...d.settings, ...(this.cfg.settings || {}) };
    this.cfg.rules = (Array.isArray(this.cfg.rules) ? this.cfg.rules : []).filter((r) => obj(r) && r.id && [r.apps, r.start, r.end].every(Array.isArray) && [...r.start, ...r.end].every(obj));
    return this.cfg;
  }
  // Automatic backups (at most 1 every 10 minutes: the last 20, plus the last one of each of the last 30 days of use) in DeckForgeData/backups
  backup(force) {
    try {
      if (!fs.existsSync(this.file)) return;
      const dir = path.join(path.dirname(this.file), 'backups'); fs.mkdirSync(dir, { recursive: true });
      const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
      const last = files.length ? fs.statSync(path.join(dir, files[files.length - 1])).mtimeMs : 0;
      if (!force && Date.now() - last < 600000) return;
      // same as the last one: do not waste one of the 20 places
      if (files.length && fs.readFileSync(path.join(dir, files[files.length - 1])).equals(fs.readFileSync(this.file))) return;
      const d = new Date(), z = (n) => String(n).padStart(2, '0');
      const dest = path.join(dir, `config-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.json`);
      fs.copyFileSync(this.file, dest);
      fs.utimesSync(dest, d, d); // the copy inherits the date of the original: the time of the backup is needed
      // switches save at every press: without a copy a day the history would last a few hours
      const all = [...files, path.basename(dest)], daily = [...new Map(all.map((f) => [f.slice(7, 15), f])).values()].slice(-30);
      all.slice(0, -20).filter((f) => !daily.includes(f)).forEach((f) => fs.unlinkSync(path.join(dir, f)));
    } catch { /* the backup must not block saving */ }
  }
  listBackups() {
    const dir = path.join(path.dirname(this.file), 'backups');
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().reverse() : [];
  }
  // the most recent one that can be read and has at least one valid profile
  lastBackup() {
    for (const f of this.listBackups()) {
      try {
        const cfg = JSON.parse(fs.readFileSync(path.join(path.dirname(this.file), 'backups', f), 'utf8'));
        if (cfg.profiles.some(validProfile)) return { cfg, when: f.replace(/^config-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d).*$/, '$1-$2-$3 $4:$5') };
      } catch { /* damaged too: try the previous one */ }
    }
    return null;
  }
  restore(name) {
    const f = path.join(path.dirname(this.file), 'backups', path.basename(name));
    const cfg = JSON.parse(fs.readFileSync(f, 'utf8')); if (!Array.isArray(cfg.profiles) || !cfg.profiles.some(validProfile)) throw new Error(tr('Invalid backup'));
    this.backup(true); this.save(cfg); this.load(); // same checks as at start
  }
  save(cfg) {
    this.backup(false);
    this.cfg = cfg;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), { flush: true }); // flush: no file full of zeros after a power cut
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { Store, defaultConfig, readImport };
