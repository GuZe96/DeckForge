const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, shell, clipboard, globalShortcut, nativeImage, screen, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const Registry = require('./core/registry');
const { Store, readImport } = require('./core/store');
const sys = require('./core/system');
const Stats = require('./core/stats');
const Spotify = require('./core/spotify');
const Live = require('./core/live');
const { runKey } = require('./core/executor');
const { evalCond, autoProfile } = require('./core/cond');
const { pack, unpack, uniqueName } = require('./core/bundle');
const { toAccelerator } = require('./core/accel');
const { makePaste } = require('./core/paste');
const { obsRequest } = require('./core/obs');
const { checkUpdate, downloadUpdate, pendingUpdate, swapScript, cleanLeftovers, RELEASES } = require('./core/update');
const { Usage, identify } = require('./core/usage');
const { Rules } = require('./core/rules');
const { Phone, PORT, newCode, lanIps } = require('./core/phone');
const { qrSvg } = require('./core/qr');
const ps = require('./core/ps');
const { tr, setLang, pickLang } = require('./renderer/i18n');

const SMOKE = process.argv.includes('--smoke');
const ICON = path.join(__dirname, 'assets', 'icon.ico');

// --- Portable: all data next to the exe (or to the project in development) ---
const baseDir = process.env.PORTABLE_EXECUTABLE_DIR || (app.isPackaged ? path.dirname(process.execPath) : __dirname);
const DATA = path.join(baseDir, 'DeckForgeData');
fs.mkdirSync(DATA, { recursive: true });
app.setPath('userData', path.join(DATA, 'electron'));
ps.dir = path.join(DATA, 'tools');

let win = null; let tray = null; let quitting = false;
const store = new Store(path.join(DATA, 'config.json'));
// Interface language: that of Windows until another one is chosen in Settings. Pages read it from their address (renderer/i18n.js)
let lang = 'en';
const applyLang = () => setLang(lang = pickLang(store.cfg?.settings.lang || app.getLocale()));
const loadPage = (w, file, query) => w.loadFile(path.join(__dirname, 'renderer', file), { query: { ...query, lang } });
const registry = new Registry();
let loadedPlugins = [];

const emit = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send('emit', ch, data); };
const resolveMedia = (p) => {
  p = (p || '').trim();
  if (!p) return '';
  if (/^(https?|file|data):/i.test(p)) return p;
  return pathToFileURL(path.isAbsolute(p) ? p : path.join(DATA, p)).href;
};
const emitAll = (ch, data) => { BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('emit', ch, data); }); phone.send(ch, data); };
const live = new Live();
const spotify = new Spotify(DATA);

// Conditions for macros: app in the foreground / running, microphone, time range, CPU load
const isRunning = (name) => new Promise((res) => require('child_process').execFile('tasklist', ['/FI', `IMAGENAME eq ${name.replace(/(\.exe)?$/i, '.exe')}`, '/NH', '/FO', 'CSV'], { windowsHide: true }, (e, out) => res(!e && /\.exe/i.test(out || ''))));
const cond = (s) => evalCond(s, live.state, isRunning);

// Mini stats widget (small always-on-top window; position and state in mini.json)
// mini.json also holds deckFs (the screen that had the full screen open, to reopen at start), what the active rules must put back and the deck on the phone
const MINI_FILE = path.join(DATA, 'mini.json');
let mini = null; const statsUsers = new Set(); let statsRef = null;
const miniCfg = () => { try { return JSON.parse(fs.readFileSync(MINI_FILE, 'utf8')); } catch { return {}; } };
const miniSave = (o) => { try { fs.writeFileSync(MINI_FILE, JSON.stringify({ ...miniCfg(), ...o })); } catch { /* not important */ } };
// 'main' = System tab open; statsTab remembers it while the window is hidden
let statsTab = false;
const statsAcquire = (k) => { statsUsers.add(k); if (statsRef) { statsRef.setProcs(statsUsers.has('main')); statsRef.start(emitAll); } };
const statsRelease = (k) => { statsUsers.delete(k); if (statsRef) { statsRef.setProcs(statsUsers.has('main')); if (!statsUsers.size) statsRef.stop(); } };
function toggleMini(force) {
  const want = force === undefined ? !(mini && !mini.isDestroyed()) : force;
  if (!want) { if (mini && !mini.isDestroyed()) mini.close(); return false; }
  if (mini && !mini.isDestroyed()) return true;
  let c = miniCfg(); const wa = screen.getPrimaryDisplay().workArea;
  // position saved on a screen that is gone: back to the initial one
  if (!screen.getAllDisplays().some(({ workArea: a }) => c.x + 115 >= a.x && c.x + 115 < a.x + a.width && c.y + 64 >= a.y && c.y + 64 < a.y + a.height)) c = {};
  mini = new BrowserWindow({ width: 230, height: 128, x: c.x ?? wa.x + wa.width - 250, y: c.y ?? wa.y + 20, frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true, hasShadow: false, show: false, focusable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } });
  mini.setAlwaysOnTop(true, 'screen-saver');
  loadPage(mini, 'mini.html');
  mini.once('ready-to-show', () => mini.showInactive());
  mini.on('moved', () => { const [x, y] = mini.getPosition(); miniSave({ x, y }); });
  mini.on('closed', () => { statsRelease('mini'); mini = null; if (!quitting) { miniSave({ open: false }); buildTray(); } });
  statsAcquire('mini'); miniSave({ open: true }); buildTray();
  return true;
}
// If the key was pressed from the main window, shortcuts and text must reach the program that was there before
const hotkey = async (combo, times) => {
  if (win && win.isFocused() && !/^\s*(volume|mute|playpause|next|prev|stop|win\b)/i.test(combo)) { win.blur(); await sys.sleep(100); }
  return sys.hotkey(combo, times);
};
const obs = (type, data) => { const s = store.cfg.settings; return obsRequest(type, data, { address: s.obsAddress, password: s.obsPassword }); };
const ctx = { emit, sleep: sys.sleep, sys: { ...sys, hotkey }, paste: makePaste(clipboard, hotkey), obs, resolveMedia, dataDir: DATA, electron: { shell, clipboard }, log: console.log, live, toggleMini, profile: () => store.cfg.activeProfile };

function loadPlugins() {
  const apiBase = { electron: { shell, clipboard, dialog }, sys };
  loadedPlugins = [
    ...registry.loadDir(path.join(__dirname, 'plugins'), apiBase),
    ...registry.loadDir(path.join(DATA, 'plugins'), apiBase), // user plugins
  ];
}

// --- System settings: start with Windows, tray, global shortcuts ---
function applySettings(s) {
  if (process.platform === 'win32' && (app.isPackaged || s.autostart)) {
    const exe = EXE || process.execPath;
    const args = [...(app.isPackaged ? [] : [app.getAppPath()]), ...(s.startHidden ? ['--hidden'] : [])];
    app.setLoginItemSettings({ openAtLogin: !!s.autostart, name: 'DeckForge', path: exe, args });
    // up to 1.1.0 the entry was called "electron.app.Electron": left there, the app would start twice
    for (const i of app.getLoginItemSettings({ path: exe }).launchItems) if (/^electron\.app\./.test(i.name)) app.setLoginItemSettings({ openAtLogin: false, name: i.name, path: exe });
  }
}
// Global shortcuts: show/hide, pop-up deck and those of the keys of the active profile. The main window presses the key, like a click
let hotkeySig = '', refused = [];
function applyHotkeys() {
  const { settings, profiles, activeProfile } = store.cfg, p = profiles.find((x) => x.id === activeProfile) || profiles[0];
  const want = [[settings.showHotkey, 'show'], [settings.popupHotkey, 'popup'], ...Object.entries(p.pages).flatMap(([page, g]) => Object.entries(g.keys).map(([i, k]) => [k.hotkey, { page, i: Number(i) }]))].filter(([c]) => c);
  const sig = JSON.stringify(want); if (sig === hotkeySig) return; hotkeySig = sig;
  globalShortcut.unregisterAll();
  const failed = want.filter(([combo, key]) => { const a = toAccelerator(combo); try { return !a || !globalShortcut.register(a, { show: toggleWin, popup: togglePopup }[key] || (() => emit('press', key))); } catch { return true; } });
  if (popup && popup.isVisible()) popupKeys(true); // unregisterAll removed these too
  const old = refused; refused = failed.map(([c]) => c);
  const fresh = refused.filter((c) => !old.includes(c)); // once per shortcut, not at every edit
  if (fresh.length) emit('toast', { msg: tr('Global shortcut not available: {0}. Another program already uses it, it is there twice, or it lacks Ctrl, Alt or Win.', fresh.join(', ')), error: true });
}

function showWin() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function toggleWin() { win && win.isVisible() && win.isFocused() ? win.hide() : showWin(); }

function buildTray() {
  if (!tray) {
    tray = new Tray(ICON);
    tray.on('click', toggleWin);
  }
  tray.setToolTip('DeckForge');
  const cfg = store.cfg;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: tr('Open DeckForge'), click: showWin },
    { label: tr('Mini stats'), type: 'checkbox', checked: !!(mini && !mini.isDestroyed()), click: (m) => toggleMini(m.checked) },
    { label: tr('Profiles'), submenu: cfg.profiles.map((p) => ({ label: p.name, type: 'radio', checked: p.id === cfg.activeProfile, click: () => emit('nav', { type: 'profile', id: p.id }) })) },
    { type: 'separator' },
    { label: tr('Exit'), click: () => { quitting = true; app.quit(); } },
  ]));
}

const balloon = ({ msg, error }) => tray.displayBalloon({ iconType: error ? 'error' : 'info', title: 'DeckForge', content: msg });

function createWindow() {
  const hidden = process.argv.includes('--hidden') || store.cfg.settings.startHidden;
  win = new BrowserWindow({
    width: 1280, height: 780, minWidth: 900, minHeight: 560, show: false, backgroundColor: '#0e0e11', title: 'DeckForge',
    icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  });
  win.removeMenu();
  loadPage(win, 'index.html');
  win.once('ready-to-show', () => { if (!hidden || SMOKE) win.show(); });
  // Without "Close to tray" the X really quits: the window is never destroyed while the app is alive
  win.on('close', (e) => { if (quitting) return; e.preventDefault(); if (store.cfg.settings.closeToTray) win.hide(); else app.quit(); });
  // hidden in the tray or minimized: nobody is looking at the System tab
  const seen = (on) => { emit('visible', on); if (!on) statsRelease('main'); else if (statsTab) statsAcquire('main'); };
  for (const ev of ['hide', 'minimize']) win.on(ev, () => seen(false));
  for (const ev of ['show', 'restore']) win.on(ev, () => seen(true));
  win.webContents.on('did-finish-load', () => { hotkeySig = ''; refused = []; applyHotkeys(); }); // here, so the warning reaches a page that is ready
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('console-message', ({ level, message }) => { if (SMOKE || level === 'warning' || level === 'error') console.log(`[renderer:${level}]`, message); });
  if (SMOKE) {
    win.webContents.once('did-finish-load', async () => {
      await sys.sleep(1200);
      const r = await win.webContents.executeJavaScript('JSON.stringify({keys:document.querySelectorAll(".key").length,tabs:document.querySelectorAll(".tabbtn").length})');
      const ev = (process.argv.find((x) => x.startsWith('--eval=')) || '').slice(7);
      if (ev) console.log('EVAL', await win.webContents.executeJavaScript(fs.readFileSync(ev, 'utf8')));
      const shot = (process.argv.find((x) => x.startsWith('--shot=')) || '').slice(7);
      if (shot) {
        for (const [name, js] of [['deck', 'void 0'], ['settings', 'openTab("settings")'], ['light', 'S.cfg.settings.theme="light";applyTheme();openTab("deck")'], ['apps', 'openTab("apps")'], ['stats', 'openTab("stats")']]) {
          await win.webContents.executeJavaScript(js); await sys.sleep(name === 'apps' ? 6000 : name === 'stats' ? 5000 : 500);
          fs.writeFileSync(shot + '-' + name + '.png', (await win.webContents.capturePage()).toPNG());
        }
      }
      console.log('SMOKE OK', r, 'plugins=' + loadedPlugins.length, 'actions=' + registry.actions.size);
      quitting = true; app.quit();
    });
  }
}

// Full screen = second window with the keys only: the main one stays usable
let deckWin = null;
function setDeckWindow(on, displayId) {
  if (!on) { if (deckWin) deckWin.close(); return false; }
  if (deckWin) return true;
  const all = screen.getAllDisplays(), cur = screen.getDisplayMatching(win.getBounds()).id;
  const d = all.find((x) => x.id === displayId) || all.find((x) => x.id !== cur) || all[0];
  deckWin = new BrowserWindow({
    ...d.bounds, backgroundColor: '#0e0e11', title: 'DeckForge Deck', icon: ICON, autoHideMenuBar: true,
    focusable: false, // a click on the deck does not steal the focus: shortcuts and text reach the program in use
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  deckWin.removeMenu();
  deckWin.setBounds(d.bounds); deckWin.setFullScreen(true);
  loadPage(deckWin, 'index.html', { deck: '1' });
  deckWin.on('closed', () => { deckWin = null; if (!quitting) miniSave({ deckFs: null }); emit('fs', false); });
  miniSave({ deckFs: d.id });
  emit('fs', true);
  return true;
}
// Pop-up deck: transparent window as big as the screen of the mouse, kept ready after the first opening (renderer/popup.js)
let popup = null, popupReady = false;
// Without focus the keyboard stays with the game: numbers and Esc are read as global shortcuts, only while it is open
function popupKeys(on) {
  for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Escape']) {
    globalShortcut.unregister(k);
    if (on) globalShortcut.register(k, () => popup.webContents.send('emit', 'popup:key', k));
  }
}
function showPopup() {
  const at = screen.getCursorScreenPoint(), { bounds: b, workArea: a } = screen.getDisplayNearestPoint(at);
  popup.setBounds(b); popup.setBounds(b); // moving to a screen with a different zoom, the first time gets the size wrong
  popup.webContents.send('emit', 'popup:open', { at: { x: at.x - b.x, y: at.y - b.y }, area: { x: a.x - b.x, y: a.y - b.y, width: a.width, height: a.height } });
  popup.showInactive(); popup.moveTop(); popupKeys(true);
}
function togglePopup() {
  if (popup) { if (popup.isVisible()) popup.webContents.send('emit', 'popup:close'); else if (popupReady) showPopup(); return; }
  popup = new BrowserWindow({ show: false, frame: false, transparent: true, resizable: false, hasShadow: false, skipTaskbar: true, focusable: false, title: 'DeckForge pop-up',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
  popup.setAlwaysOnTop(true, 'screen-saver');
  loadPage(popup, 'index.html', { deck: 'popup' });
  popup.webContents.on('render-process-gone', () => popup.destroy()); // invisible and stuck, it would cover the screen
  popup.on('closed', () => { popup = null; popupReady = false; if (!quitting) popupKeys(false); });
}
// Windows show only our interface: a file or link dropped on them does not replace it
app.on('web-contents-created', (_e, wc) => wc.on('will-navigate', (e) => e.preventDefault()));

// every window has its own copy of the configuration: whoever saves updates the others
const syncCfg = (from) => { BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed() && w.webContents !== from) w.webContents.send('emit', 'cfg', store.cfg); }); phone.sync(); };

// After a change of language or of the whole configuration every window starts again from scratch
function reloadWindows() {
  if (popup) popup.destroy(); // it opens as soon as it is loaded: the next time it is needed
  applyLang(); applySettings(store.cfg.settings); applyHotkeys(); buildTray();
  for (const w of BrowserWindow.getAllWindows()) { const u = new URL(w.webContents.getURL()); u.searchParams.set('lang', lang); w.loadURL(u.href); }
  phone.hello(); phone.sync();
}

function importFile(src, sub) {
  const dir = path.join(DATA, sub);
  fs.mkdirSync(dir, { recursive: true });
  if (path.dirname(path.resolve(src)) === dir) return `${sub}/${path.basename(src)}`;
  const name = uniqueName(dir, path.basename(src));
  fs.copyFileSync(src, path.join(dir, name));
  return `${sub}/${name}`;
}


// --- Statistics tab: every 5 seconds it notes the app in the foreground ---
const usage = new Usage(path.join(DATA, 'usage.json'));
let usageAt = 0;
function usageTick() {
  const now = Date.now(), sec = Math.round((now - usageAt) / 1000), { app: fg, full } = live.state; usageAt = now;
  if (!store.cfg.settings.usage || !fg || sec > 30) return; // high sec: the PC was asleep
  const idle = powerMonitor.getSystemIdleState(300);
  // with a controller or a movie Windows thinks nobody is there: full screen counts anyway
  if (idle === 'locked' || (idle === 'idle' && !full)) return;
  const a = usage.tick(identify(fg), sec); if (!a || a.icon !== undefined || !fg.path) return;
  a.icon = ''; iconFromFile(fg.path).then((icon) => { a.icon = icon || ''; usage.dirty = true; }).catch(() => {});
}
const usageSave = () => { try { usage.save(); } catch { /* file busy: tries again at the next round */ } };
function usageStart() {
  usageAt = Date.now(); setInterval(usageTick, 5000); setInterval(usageSave, 60000);
  powerMonitor.on('suspend', usageSave); app.on('before-quit', usageSave);
}

// --- Automatic rules: every 3 seconds they look at the program in the foreground ---
let rules = null;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } }; // signal 0 only asks; "access denied" = it is there
function rulesStart() {
  rules = new Rules({ alive, list: () => store.cfg.rules, save: (state) => { miniSave({ rules: state }); emit('rules', rulesOn()); },
    run: (actions, rule) => {
      const told = new Set(); // OBS closed: one message, not one per action
      return runKey({ actions }, registry, { ...ctx, emit: (ch, data) => {
        if (ch !== 'toast' || win.isFocused()) emit(ch, data);
        else if (!told.has(data.msg)) { told.add(data.msg); balloon(data); }
      } }, rule);
    } }, miniCfg().rules);
  setInterval(() => {
    const fg = live.state.app, who = fg && identify(fg);
    rules.tick(who && { pid: fg.pid, exe: fg.exe.toLowerCase(), key: who.id.replace(/^game:/, ''), game: usage.isGame(who) }).catch((e) => console.error('[rules]', e));
  }, 3000);
}
// { id: true if on trial }: the active ones
const rulesOn = () => Object.fromEntries(rules ? [...rules.active].map(([id, a]) => [id, !!a.test]) : []);

// --- Deck on the phone (core/phone.js). On/off and code are in mini.json: exports and backups must not carry them, nor bring back an old code ---
const phone = new Phone({ dataDir: DATA, version: app.getVersion(), lang: () => lang, cfg: () => store.cfg, on: {
  press: (key) => emit('press', key), // the main window presses it, like a global shortcut: no window comes to the foreground
  spotify: (cmd) => spotify.cmd(cmd),
  phones: (n) => emit('phones', n),
  need: (widgets) => {
    if (['gpu', 'net', 'temp'].some((w) => widgets.has(w))) statsAcquire('phone'); else statsRelease('phone');
    if (widgets.has('spotify')) spotify.start(emitAll);
  },
} });
async function phoneSet(on) {
  const code = miniCfg().phone?.code || newCode();
  if (on) await phone.start(code); else phone.stop();
  miniSave({ phone: { on, code } });
}
// Windows remembers the permission by program, and the portable exe unpacks into a new folder at every version: the rule is about the port
const FW = 'DeckForge-phone';
const firewallOpen = () => new Promise((res) => require('child_process').execFile('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\FirewallRules', '/v', FW], { windowsHide: true }, (e, out) => res(!e && /\|Active=TRUE\|/i.test(out) && out.includes(`|LPort=${PORT}|`))));
async function openFirewall() {
  const exe = process.execPath.replace(/'/g, "''"); // refusing the Windows prompt leaves "block" rules for this exe, which win over ours
  const rule = `Get-NetFirewallApplicationFilter -Program '${exe}' -ErrorAction SilentlyContinue | Get-NetFirewallRule | Where-Object Action -eq Block | Remove-NetFirewallRule; Remove-NetFirewallRule -Name ${FW} -ErrorAction SilentlyContinue; New-NetFirewallRule -Name ${FW} -DisplayName 'DeckForge (phone)' -Direction Inbound -Action Allow -Protocol TCP -LocalPort ${PORT} -RemoteAddress LocalSubnet`;
  const admin = `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-EncodedCommand','${Buffer.from(rule, 'utf16le').toString('base64')}'`;
  await new Promise((res) => require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', admin], { windowsHide: true }, res));
  if (!await firewallOpen()) throw new Error(tr('The firewall was not changed'));
}
async function phoneInfo(ip) {
  const [ips, firewall] = await Promise.all([lanIps(), firewallOpen()]), on = phone.running; if (!on || !ips.length) return { on, firewall };
  const url = phone.url(ip = ips.includes(ip) ? ip : ips[0]);
  return { on, firewall, ips, ip, url, qr: 'data:image/svg+xml,' + encodeURIComponent(qrSvg(url)), phones: phone.clients.size };
}

// --- New versions: the portable exe updates itself, a development copy only tells ---
const EXE = process.env.PORTABLE_EXECUTABLE_FILE;
let update = null, updating = false, restart = false; // { version, ready, error }
// byHand = the button in Settings: works with the setting off or in full screen too, and tries a failed download again.
// Returns the version found, or null; its download goes on alone and ends with the "update" event
async function lookForUpdate(byHand) {
  if (update && update.ready) { if (byHand) emit('update', update); return update; }
  if (!byHand && (!store.cfg.settings.updates || live.state.full)) return null; // full screen: no downloads during a game
  const u = await checkUpdate(app.getVersion());
  if (u && !updating && (byHand || !update || update.version !== u.version)) fetchUpdate(u);
  return u;
}
async function fetchUpdate(u) {
  updating = true; let ready = false, error;
  if (EXE && u.url) try { await downloadUpdate(u, EXE, sys.download); ready = true; } catch (e) { error = e.message; }
  updating = false; update = { version: u.version, ready, error }; emit('update', update);
}
app.on('will-quit', (e) => {
  if (!update || !update.ready || !(restart || store.cfg.settings.updates)) return;
  e.preventDefault(); const args = ['--updated', ...(!win && process.argv.includes('--hidden') ? ['--hidden'] : [])]; // no window yet: it was starting with Windows;
  sys.run(swapScript(EXE, update.version, restart && args), { shell: 'powershell', hidden: true }).catch(() => {}).finally(() => app.exit());
});

// --- yt-dlp: audio from YouTube into the sound library ---
const YT = path.join(DATA, 'tools', 'yt-dlp.exe');
const YT_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';
const hasFfmpeg = () => new Promise((res) => require('child_process').execFile('where', ['ffmpeg'], { windowsHide: true }, (e) => res(!e)));
async function ytImport(url) {
  if (!/^https?:\/\//i.test(url)) throw new Error(tr('Invalid link'));
  if (!fs.existsSync(YT)) throw new Error(tr('yt-dlp is not installed'));
  const dir = path.join(DATA, 'sounds'); fs.mkdirSync(dir, { recursive: true });
  const before = new Set(fs.readdirSync(dir));
  const fmt = (await hasFfmpeg()) ? ['-x', '--audio-format', 'mp3', '-f', 'bestaudio/best'] : ['-f', 'bestaudio[ext=m4a]/bestaudio'];
  const args = ['--no-playlist', '--no-warnings', '--windows-filenames', ...fmt, '-o', path.join(dir, '%(title).80s.%(ext)s'), '--print', 'after_move:filepath', '--no-simulate', '--', url];
  return new Promise((resolve, reject) => {
    const c = require('child_process').spawn(YT, args, { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    let out = ''; let err = '';
    c.stdout.setEncoding('utf8'); c.stderr.setEncoding('utf8');
    c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
    c.on('error', reject);
    c.on('close', (code) => {
      if (code !== 0) return reject(new Error((err.trim().split('\n').pop() || tr('unknown error')).replace(/^ERROR:\s*/, '')));
      let file = out.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop();
      if (!file || !fs.existsSync(file)) {
        const added = fs.readdirSync(dir).filter((f) => !before.has(f) && !f.endsWith('.part'));
        file = added.length ? path.join(dir, added[0]) : null;
      }
      if (!file) return reject(new Error(tr('audio file not found')));
      resolve('sounds/' + path.basename(file));
    });
  });
}

// --- Original icons of the programs ---
const KNOWN = {
  '{6D809377-6AF0-444B-8957-A3773F02200E}': process.env.ProgramW6432 || 'C:\\Program Files',
  '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}': process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
  '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}': path.join(process.env.windir || 'C:\\Windows', 'System32'),
  '{D65231B0-B2F1-4857-A4CE-A8E7C6EA7D27}': path.join(process.env.windir || 'C:\\Windows', 'SysWOW64'),
  '{F38BF404-1D43-42F2-9305-67DE0B28FC23}': process.env.windir || 'C:\\Windows',
  '{F1B32785-6FBA-4FCF-9D55-7B8E7F157091}': process.env.LOCALAPPDATA || '',
  '{3EB685DB-65F9-4CF6-A03A-E3EF65729F3D}': process.env.APPDATA || '',
};
function resolveExe(p) {
  p = (p || '').trim().replace(/^"|"$/g, '');
  if (!p) return null;
  if (path.isAbsolute(p)) return fs.existsSync(p) ? p : null;
  const names = path.extname(p) ? [p] : [p + '.exe', p];
  const dirs = [...(process.env.PATH || '').split(';'), path.join(process.env.windir || 'C:\\Windows', 'System32'), process.env.windir || ''];
  for (const d of dirs) for (const n of names) { const f = path.join(d, n); if (d && fs.existsSync(f)) return f; }
  return null;
}
async function iconFromFile(file) {
  const f = resolveExe(file); if (!f) return null;
  const rel = 'icons/app-' + require('crypto').createHash('sha1').update(f.toLowerCase()).digest('hex').slice(0, 12) + '.png';
  const out = path.join(DATA, rel);
  if (fs.existsSync(out)) return rel;
  let img = null;
  try { img = await nativeImage.createThumbnailFromPath(f, { width: 128, height: 128 }); } catch { /* use getFileIcon */ }
  if (!img || img.isEmpty()) { try { img = await app.getFileIcon(f, { size: 'large' }); } catch { img = null; } }
  if (!img || img.isEmpty()) return null;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, img.toPNG());
  return rel;
}
let lnkIndex = null;
function findLnk(name) {
  if (!lnkIndex) {
    lnkIndex = new Map();
    const roots = [path.join(process.env.ProgramData || '', 'Microsoft\\Windows\\Start Menu\\Programs'), path.join(process.env.APPDATA || '', 'Microsoft\\Windows\\Start Menu\\Programs')];
    const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.lnk$/i.test(e.name)) lnkIndex.set(e.name.slice(0, -4).toLowerCase(), f); } };
    roots.forEach(walk);
  }
  return lnkIndex.get((name || '').toLowerCase());
}
function uwpLogo(family) {
  return new Promise((resolve) => {
    if (!/^[A-Za-z0-9._-]+$/.test(family)) return resolve(null);
    const ps = `$p = Get-AppxPackage | Where-Object { $_.PackageFamilyName -eq '${family}' } | Select-Object -First 1; if ($p) { $m = [xml](Get-Content (Join-Path $p.InstallLocation 'AppxManifest.xml')); $a = @($m.Package.Applications.Application)[0]; $l = $a.VisualElements.Square44x44Logo; if (-not $l) { $l = $a.VisualElements.Logo }; $b = Join-Path $p.InstallLocation $l; $d = Split-Path $b; $s = [IO.Path]::GetFileNameWithoutExtension($b); $f = Get-ChildItem $d -Filter ($s + '*.png') -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch 'contrast|altform-lightunplated' } | Sort-Object Length -Descending | Select-Object -First 1; if ($f) { $f.FullName } }`;
    require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, encoding: 'utf8' }, (e, out) => resolve(e ? null : (out.trim().split(/\r?\n/)[0] || null)));
  });
}
async function iconForApp({ id, name }) {
  id = id || '';
  const known = id.replace(/^\{[0-9A-Fa-f-]+\}/, (g) => KNOWN[g.toUpperCase()] || g);
  let r = await iconFromFile(known); if (r) return r;
  const lnk = findLnk(name);
  if (lnk) {
    try {
      const l = shell.readShortcutLink(lnk);
      for (const c of [l.icon, l.target]) { r = await iconFromFile(c); if (r) return r; }
    } catch { /* unreadable lnk */ }
    r = await iconFromFile(lnk); if (r) return r;
  }
  if (id.includes('!')) {
    const png = await uwpLogo(id.split('!')[0]);
    if (png && fs.existsSync(png)) {
      const rel = 'icons/uwp-' + require('crypto').createHash('sha1').update(png).digest('hex').slice(0, 12) + '.png';
      fs.mkdirSync(path.join(DATA, 'icons'), { recursive: true }); fs.copyFileSync(png, path.join(DATA, rel)); return rel;
    }
  }
  return null;
}

function setupIpc() {
  ipcMain.handle('init', () => ({
    config: store.cfg, deckOpen: !!deckWin, update, rulesOn: rulesOn(), actions: registry.describe(), dataDir: DATA, plugins: loadedPlugins, pluginErrors: registry.errors,
    info: { version: app.getVersion(), portable: !!process.env.PORTABLE_EXECUTABLE_DIR, exe: EXE || process.execPath },
  }));
  const changed = (e) => { applyHotkeys(); buildTray(); syncCfg(e.sender); };
  ipcMain.handle('cfg:save', (e, cfg) => { store.save(cfg); changed(e); });
  ipcMain.handle('cfg:reset', () => { store.backup(true); setLang(pickLang(app.getLocale())); store.save(require('./core/store').defaultConfig()); phone.stop(); miniSave({ phone: undefined }); reloadWindows(); });
  ipcMain.handle('lang:apply', reloadWindows);
  ipcMain.handle('rules:test', (_e, id) => rules.test(id));
  ipcMain.handle('settings:apply', (_e, s) => applySettings(s));
  // navigation and messages go to the window that pressed the key; audio stays on the main one
  ipcMain.handle('key:run', async (e, key, phoneId) => { // phoneId: pressed from that phone
    const fromPopup = !!popup && e.sender === popup.webContents;
    if (fromPopup) popupKeys(false); // a key that presses "1" or Esc must reach the program, not us
    await runKey(key, registry, { ...ctx, emit: (ch, data) => {
      if (phoneId && (ch === 'toast' || (ch === 'nav' && data.type !== 'profile'))) phone.send(ch, data, phoneId); // the profile changes for everybody
      else if (ch === 'toast' && fromPopup) balloon(data); // the pop-up is already closed
      else if ((ch === 'nav' || ch === 'toast') && !e.sender.isDestroyed()) e.sender.send('emit', ch, data);
      else emit(ch, data);
    } });
    if (fromPopup && popup && popup.isVisible()) popupKeys(true);
  });
  ctx.cond = cond;
  ipcMain.handle('dialog:pick', async (_e, o = {}) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: o.filters });
    if (r.canceled || !r.filePaths[0]) return null;
    return o.copyTo ? importFile(r.filePaths[0], o.copyTo) : r.filePaths[0];
  });
  ipcMain.handle('file:import', (_e, src, sub) => importFile(src, sub));
  ipcMain.handle('data:open', () => shell.openPath(DATA));
  ipcMain.handle('profile:export', async (_e, p) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: `${p.name}.deckprofile.json`, filters: [{ name: tr('Profile'), extensions: ['json'] }] });
    if (!r.canceled) fs.writeFileSync(r.filePath, JSON.stringify(pack(p, DATA), null, 2));
    return !r.canceled;
  });
  ipcMain.handle('profile:import', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: tr('Profile'), extensions: ['json'] }] });
    if (r.canceled) return null;
    const data = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8').replace(/^\uFEFF/, '')), { profiles, risky } = readImport(data);
    if (risky.length) {
      const list = risky.slice(0, 15).map((x) => x.replace(/\s+/g, ' ')).map((x) => (x.length > 200 ? tr('{0}… (continues)', x.slice(0, 200)) : x)).join('\n') + (risky.length > 15 ? '\n' + tr('… and {0} more', risky.length - 15) : '');
      const c = await dialog.showMessageBox(win, { type: 'warning', buttons: [tr('Cancel'), tr('Import')], defaultId: 0, cancelId: 0,
        message: tr('This profile opens programs or sites, runs commands or presses keys for you. Import it only if you trust the person who gave it to you.'), detail: list });
      if (c.response !== 1) return null;
    }
    return unpack(profiles, data.files, DATA);
  });
  ipcMain.handle('yt:status', async () => ({ installed: fs.existsSync(YT), ffmpeg: await hasFfmpeg(),
    version: fs.existsSync(YT) ? await new Promise((res) => require('child_process').execFile(YT, ['--version'], { windowsHide: true, timeout: 15000 }, (e, o) => res(e ? '' : String(o).trim()))) : '' }));
  ipcMain.handle('yt:install', async () => {
    await sys.download(YT_URL, YT, (g, tot) => { if (tot && Math.floor((g / tot) * 10) !== Math.floor(((g - 65536) / tot) * 10)) emit('yt:progress', tr('Downloading yt-dlp {0}%', Math.round((g / tot) * 100))); });
    return true;
  });
  ipcMain.handle('yt:import', (_e, url) => ytImport(url));
  ipcMain.handle('icon:file', (_e, p) => iconFromFile(p));
  ipcMain.handle('icon:app', (_e, a) => iconForApp(a || {}));
  const stats = statsRef = new Stats();
  // shortcut: GPU/network widgets keep the stats running until the app closes; release them if they weigh on the PC
  ipcMain.handle('stats:start', (_e, who) => { if (who !== 'widget') statsTab = true; statsAcquire(who === 'widget' ? 'widget' : 'main'); return true; });
  ipcMain.handle('stats:stop', () => { statsTab = false; statsRelease('main'); return true; });
  ipcMain.handle('mini:toggle', (_e, on) => toggleMini(on));
  ipcMain.handle('mini:close', () => toggleMini(false));
  ipcMain.handle('mini:state', () => !!(mini && !mini.isDestroyed()));
  app.on('before-quit', () => { stats.stop(); live.stop(); });
  // Automatic profile: changes when an app linked to a profile comes to the foreground
  let auto = null;
  live.onChange((st) => {
    if (!st.fg || st.fg !== live.lastApp) return; // DeckForge itself: who is using it does not want the profile to change
    const r = autoProfile(store.cfg.profiles, store.cfg.activeProfile, st.fg, auto); auto = r.auto;
    if (r.go) emit('nav', { type: 'profile', id: r.go });
  });
  ipcMain.handle('backup:list', () => store.listBackups());
  ipcMain.handle('backup:restore', (_e, name) => { store.restore(name); reloadWindows(); });
  ipcMain.handle('yt:update', () => new Promise((res) => require('child_process').execFile(YT, ['-U'], { windowsHide: true, timeout: 120000 }, (e, out, err) => res({ ok: !e, text: String(out || err || (e && e.message) || '').trim().split(/\r?\n/).pop() }))));
  ipcMain.handle('usage:report', (_e, range) => usage.report(range));
  ipcMain.handle('usage:edit', (_e, id, patch) => usage.edit(id, patch));
  ipcMain.handle('usage:clear', async () => { if (fs.existsSync(usage.file)) await shell.trashItem(usage.file); usage.clear(); });
  ipcMain.handle('spotify:start', () => { spotify.start(emitAll); return true; });
  ipcMain.handle('spotify:cmd', (_e, c) => { spotify.cmd(c); return true; });
  ipcMain.handle('phone:info', (_e, ip) => phoneInfo(ip));
  ipcMain.handle('phone:set', (_e, on) => phoneSet(!!on));
  ipcMain.handle('phone:renew', () => { const code = newCode(); phone.renew(code); miniSave({ phone: { on: phone.running, code } }); });
  ipcMain.handle('phone:firewall', openFirewall);
  ipcMain.handle('obs:test', async () => (await obs('GetVersion')).obsVersion);
  ipcMain.handle('update:open', () => shell.openExternal(RELEASES));
  ipcMain.handle('update:check', async () => { const u = await lookForUpdate(true); return u && { version: u.version, downloading: updating }; });
  ipcMain.handle('app:shortcut', () => { // updates keep the name of the exe, so the shortcut stays valid
    const target = EXE || process.execPath, args = app.isPackaged ? '' : `"${__dirname}"`;
    if (!shell.writeShortcutLink(path.join(app.getPath('desktop'), 'DeckForge.lnk'), { target, args, cwd: path.dirname(target), description: 'DeckForge' })) throw new Error(tr('The shortcut was not created'));
  });
  ipcMain.handle('app:restart', () => { restart = true; app.quit(); });
  ipcMain.handle('win:displays', () => {
    const cur = screen.getDisplayMatching(win.getBounds()).id;
    return screen.getAllDisplays().map((d, i) => ({ id: d.id, label: tr('Screen {0} ({1}×{2})', i + 1, d.bounds.width, d.bounds.height), current: d.id === cur }));
  });
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => emit('displays'));
  ipcMain.handle('popup', (_e, what) => {
    if (!popup) return;
    if (what === 'ready') { popupReady = true; showPopup(); } else { popup.hide(); popupKeys(false); }
  });
  ipcMain.handle('win:fullscreen', (_e, on, displayId) => setDeckWindow(on, displayId));
  let appsCache = null;
  ipcMain.handle('apps:list', (_e, refresh) => new Promise((resolve) => {
    if (appsCache && !refresh) return resolve(appsCache);
    require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | Sort-Object Name | ConvertTo-Json -Compress'],
      { windowsHide: true, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' }, (err, out) => {
        if (err) return resolve([]);
        try { const j = JSON.parse(out); appsCache = (Array.isArray(j) ? j : [j]).map((a) => ({ name: a.Name, id: a.AppID })); } catch { appsCache = []; }
        resolve(appsCache);
      });
  }));
  ipcMain.handle('sounds:list', () => {
    const dir = path.join(DATA, 'sounds');
    return fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => `sounds/${f}`) : [];
  });
  ipcMain.handle('sounds:delete', async (_e, rel) => {
    const f = path.join(DATA, rel);
    if (path.dirname(f) === path.join(DATA, 'sounds') && fs.existsSync(f)) await shell.trashItem(f);
  });
}

if (!SMOKE && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWin);
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); ps.dispose(); });
  app.on('window-all-closed', () => { if (quitting) app.quit(); });
  app.whenReady().then(() => {
    applyLang(); store.load(); applyLang(); // twice: the initial configuration is written in the language of Windows
    // An update left waiting (Windows shut down without quitting the app) is put in place now. --updated = just tried, do not loop
    // With the setting off it was downloaded by hand: only the bar at the top proposes it
    const waiting = EXE && pendingUpdate(EXE, app.getVersion());
    if (waiting) { update = { version: waiting, ready: true }; if (store.cfg.settings.updates && !process.argv.includes('--updated')) { restart = true; return app.quit(); } }
    loadPlugins();
    setupIpc();
    if (!SMOKE) applySettings(store.cfg.settings); // a test must not touch the start with Windows
    buildTray();
    createWindow();
    // reopens the full screen only if that screen is still there: it must not cover the only monitor left
    const fsOn = miniCfg().deckFs;
    if (!SMOKE && store.cfg.settings.restoreFs && screen.getAllDisplays().some((d) => d.id === fsOn)) setDeckWindow(true, fsOn);
    live.start(emitAll);
    sys.keyboard(); // the first key must not wait for the helper to start
    if (SMOKE) return;
    usageStart(); rulesStart();
    if (miniCfg().open) toggleMini(true);
    if (miniCfg().phone?.on) phone.start(miniCfg().phone.code).catch((e) => balloon({ msg: tr('Deck on the phone: {0}', e.message), error: true }));
    if (store.notice) dialog.showMessageBox({ type: 'warning', title: 'DeckForge', message: tr('Configuration recovered'), detail: store.notice });
    if (EXE) setTimeout(() => { fs.rm(EXE + '.old', { force: true }, () => {}); cleanLeftovers().catch(() => {}); }, 15000); // .old = the version replaced by the last update
    const auto = () => lookForUpdate().catch(() => {}); // GitHub not reachable: not an error worth showing
    setTimeout(auto, 5000); setInterval(auto, 3 * 3600 * 1000);
  }).catch((e) => { dialog.showErrorBox(tr('DeckForge cannot start'), e.message); app.exit(1); });
}
