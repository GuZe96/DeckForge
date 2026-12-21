// Configurazione JSON persistente (scrittura atomica).
const fs = require('fs');
const path = require('path');

const key = (title, icon, type, settings, extra = {}) => ({ title, icon, bg: '', fg: '', actions: [{ type, settings }], ...extra });

function defaultConfig() {
  return {
    version: 1,
    settings: { autostart: false, startHidden: false, closeToTray: true, restoreFs: true, brightness: 100, showHotkey: '', theme: 'dark', accent: '', updates: true },
    activeProfile: 'p1',
    profiles: [{
      id: 'p1', name: 'Principale', cols: 8, rows: 4,
      pages: {
        root: { name: 'Home', keys: {
          0: { title: '', icon: '', bg: '', fg: '', widget: 'clock', actions: [] },
          1: key('Blocco note', 'i:note', 'open-app', { path: 'notepad.exe' }),
          2: key('Calcolatrice', 'i:calc', 'open-app', { path: 'calc.exe' }),
          3: key('Google', 'i:globe', 'open-url', { url: 'https://www.google.com' }),
          4: key('Utility', 'i:folder', 'folder', { name: 'Utility', folderId: 'util' }),
          6: key('Vol −', 'i:vol-down', 'vol-down', { steps: 5 }),
          7: key('Vol +', 'i:vol-up', 'vol-up', { steps: 5 }),
          14: key('Muto', 'i:mute', 'mute', {}),
          15: key('Play/Pausa', 'i:play-pause', 'play-pause', {}),
        } },
        util: { name: 'Utility', keys: {
          1: key('Task Manager', 'i:chart', 'open-app', { path: 'taskmgr.exe' }),
          2: key('Blocca PC', 'i:lock', 'lock-pc', {}),
          3: key('Screenshot', 'i:camera', 'hotkey', { keys: 'win+shift+s' }),
        } },
      },
    }],
  };
}

// Un profilo senza queste parti rompe l'interfaccia (griglia e menu della tray)
const obj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const validProfile = (p) => obj(p) && typeof p.name === 'string' && p.cols > 0 && p.rows > 0 && obj(p.pages) && obj(p.pages.root)
  && Object.values(p.pages).every((g) => obj(g) && obj(g.keys) && Object.values(g.keys).every((k) => obj(k) && (k.actions === undefined || Array.isArray(k.actions))));

// Percorsi di rete in un file di altri: aprirli manda le credenziali Windows al server
const isNetworkPath = (v) => /^\s*"?[\\/]{2}/.test(v) || (/^\s*file:/i.test(v) && !/^\s*file:\/\/\/[a-z]:/i.test(v));
const PATH_KEYS = ['icon', 'source', 'path', 'cwd'];
// Campi che aprono, eseguono o digitano qualcosa: win+r + testo + Invio vale quanto un comando
const RISKY_KEYS = ['command', 'path', 'url', 'appId', 'keys', 'text', 'args'];

// File di un profilo o di "Esporta tutto" → profili controllati + elenco delle azioni che aprono/eseguono qualcosa
function readImport(data) {
  const profiles = obj(data) && Array.isArray(data.profiles) ? data.profiles : [data];
  if (!profiles.length || !profiles.every((p) => validProfile(p) && p.cols <= 20 && p.rows <= 12)) throw new Error('File non valido: non è un profilo DeckForge');
  const risky = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    const does = typeof o.type === 'string' && obj(o.settings) ? RISKY_KEYS.map((k) => o.settings[k]).filter(Boolean) : [];
    if (does.length || /^obs-/.test(o.type)) risky.push(`${o.type}: ${does.join(' ')}`); // OBS: potrebbe avviare una diretta
    for (const [k, v] of Object.entries(o)) {
      if (PATH_KEYS.includes(k) && typeof v === 'string' && isNetworkPath(v)) throw new Error(`Profilo rifiutato: contiene un percorso di rete (${v})`);
      walk(v);
    }
  };
  walk(profiles);
  return { profiles, risky };
}

class Store {
  constructor(file) { this.file = file; this.cfg = null; this.notice = ''; } // notice: cosa dire all'utente dopo load()
  load() {
    let cfg = null, found = true; this.notice = '';
    try { cfg = JSON.parse(fs.readFileSync(this.file, 'utf8').replace(/^\uFEFF/, '')); }
    catch (e) { if (e.code && e.code !== 'ENOENT') throw e; found = !e.code; } // illeggibile per ora (bloccato) non vuol dire rovinato
    const all = cfg && Array.isArray(cfg.profiles) ? cfg.profiles : [];
    const good = all.filter(validProfile);
    // File rovinato (tutto o in parte): si mette da parte prima di riscriverlo (spostato, così non finisce tra i backup)
    if (found && (!good.length || good.length < all.length)) {
      const aside = `config.broken-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      fs.renameSync(this.file, path.join(path.dirname(this.file), aside));
      const saved = good.length ? null : this.lastBackup();
      this.notice = (good.length ? `${all.length - good.length} profili erano rovinati e sono stati tolti.` : saved ? `La configurazione era rovinata: ho ripreso il backup del ${saved.when}.` : 'La configurazione era rovinata e non c\'erano backup: si riparte da quella iniziale.')
        + `\n\nIl file originale è in DeckForgeData con il nome ${aside}.`;
      if (saved) { cfg = saved.cfg; good.push(...cfg.profiles.filter(validProfile)); }
    }
    if (good.length) { this.cfg = cfg; const n = cfg.profiles.length; cfg.profiles = good; if (good.length < n || this.notice) this.save(cfg); }
    else { this.cfg = defaultConfig(); this.save(this.cfg); }
    const d = defaultConfig();
    this.cfg.settings = { ...d.settings, ...(this.cfg.settings || {}) };
    return this.cfg;
  }
  // Backup automatici (max 1 ogni 10 minuti: gli ultimi 20, più l'ultimo di ognuno degli ultimi 30 giorni d'uso) in DeckForgeData/backups
  backup(force) {
    try {
      if (!fs.existsSync(this.file)) return;
      const dir = path.join(path.dirname(this.file), 'backups'); fs.mkdirSync(dir, { recursive: true });
      const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
      const last = files.length ? fs.statSync(path.join(dir, files[files.length - 1])).mtimeMs : 0;
      if (!force && Date.now() - last < 600000) return;
      // identico all'ultimo: non sprecare uno dei 20 posti
      if (files.length && fs.readFileSync(path.join(dir, files[files.length - 1])).equals(fs.readFileSync(this.file))) return;
      const d = new Date(), z = (n) => String(n).padStart(2, '0');
      const dest = path.join(dir, `config-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.json`);
      fs.copyFileSync(this.file, dest);
      fs.utimesSync(dest, d, d); // la copia eredita la data dell'originale: serve l'ora del backup
      // gli interruttori salvano a ogni pressione: senza una copia al giorno la storia durerebbe poche ore
      const all = [...files, path.basename(dest)], daily = [...new Map(all.map((f) => [f.slice(7, 15), f])).values()].slice(-30);
      all.slice(0, -20).filter((f) => !daily.includes(f)).forEach((f) => fs.unlinkSync(path.join(dir, f)));
    } catch { /* il backup non deve bloccare il salvataggio */ }
  }
  listBackups() {
    const dir = path.join(path.dirname(this.file), 'backups');
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().reverse() : [];
  }
  // il più recente che si riesce a leggere e ha almeno un profilo valido
  lastBackup() {
    for (const f of this.listBackups()) {
      try {
        const cfg = JSON.parse(fs.readFileSync(path.join(path.dirname(this.file), 'backups', f), 'utf8'));
        if (cfg.profiles.some(validProfile)) return { cfg, when: f.replace(/^config-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d).*$/, '$3/$2/$1 alle $4:$5') };
      } catch { /* rovinato anche questo: si prova il precedente */ }
    }
    return null;
  }
  restore(name) {
    const f = path.join(path.dirname(this.file), 'backups', path.basename(name));
    const cfg = JSON.parse(fs.readFileSync(f, 'utf8')); if (!Array.isArray(cfg.profiles) || !cfg.profiles.some(validProfile)) throw new Error('Backup non valido');
    this.backup(true); this.save(cfg); this.load(); // stessi controlli dell'avvio
  }
  save(cfg) {
    this.backup(false);
    this.cfg = cfg;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), { flush: true }); // flush: niente file di zeri dopo un blackout
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { Store, defaultConfig, readImport };
