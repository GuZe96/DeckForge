const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const Registry = require('../core/registry');
const { runKey } = require('../core/executor');
const sys = require('../core/system');
const { tr } = require('../renderer/i18n');

const reg = new Registry();
reg.loadDir(path.join(__dirname, '..', 'plugins'), { sys });

test('standard plugins are loaded', () => {
  for (const id of ['open-app', 'open-url', 'play-sound', 'hotkey', 'delay', 'folder', 'vol-up']) assert.ok(reg.get(id), id);
  assert.ok(reg.describe().every((a) => !('execute' in a)));
});
test('multi-action in order + toggle', async () => {
  const log = [];
  reg.register({ id: 't', name: 't', execute: async (s) => log.push(s.n) });
  const ctx = { emit: () => {}, sleep: sys.sleep };
  await runKey({ actions: [{ type: 't', settings: { n: 1 } }, { type: 't', settings: { n: 2 } }] }, reg, ctx);
  await runKey({ toggle: true, state: 1, actions: [{ type: 't', settings: { n: 9 } }], alt: { actions: [{ type: 't', settings: { n: 3 } }] } }, reg, ctx);
  assert.deepStrictEqual(log, [1, 2, 3]);
});
test('shortcut conversion', () => {
  assert.deepStrictEqual(sys.toVKs('ctrl+shift+s'), [0x11, 0x10, 0x53]);
  assert.deepStrictEqual(sys.toVKs('win+d'), [0x5b, 0x44]);
  assert.throws(() => sys.toVKs('ctrl+foo'));
});
test('backup: at most one every 10 minutes even if the original file is old', (t) => {
  const fs = require('fs');
  const { Store, defaultConfig } = require('../core/store');
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'dk-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = new Store(path.join(dir, 'config.json'));
  s.save(defaultConfig());
  const old = new Date(Date.now() - 3600000); fs.utimesSync(s.file, old, old);
  s.save(defaultConfig());
  const [first] = s.listBackups();
  assert.ok(Date.now() - fs.statSync(path.join(dir, 'backups', first)).mtimeMs < 60000);
});
test('conditions: range past midnight, CPU threshold 0, exact app name', async () => {
  const { evalCond } = require('../core/cond');
  const at = (h) => new Date(2026, 0, 1, h, 0);
  const night = { cond: 'time', value: '22:00-06:00' };
  assert.deepStrictEqual(await Promise.all([23, 5, 6, 12].map((h) => evalCond(night, {}, null, at(h)))), [true, true, false, false]);
  assert.strictEqual(await evalCond({ cond: 'cpu', value: '0' }, { cpu: 5 }), true);
  assert.strictEqual(await evalCond({ cond: 'cpu', value: '' }, { cpu: 50 }), false);
  assert.strictEqual(await evalCond({ cond: 'fg', value: 'code' }, { fg: 'vscode' }), false);
  assert.strictEqual(await evalCond({ cond: 'fg', value: 'chrome, Code.exe' }, { fg: 'Code' }), true);
});
test('key recording: every name produced is pressed as the same key', () => {
  const { KEY_NAMES, comboFromEvent } = require('../renderer/keys');
  for (const code of Object.keys(KEY_NAMES).map(Number)) assert.deepStrictEqual(sys.toVKs(comboFromEvent({ keyCode: code })), [code], KEY_NAMES[code]);
  assert.strictEqual(comboFromEvent({ keyCode: 34, ctrlKey: true, shiftKey: true }), 'ctrl+shift+pagedown');
  assert.strictEqual(comboFromEvent({ keyCode: 17, ctrlKey: true }), null);
  assert.deepStrictEqual(sys.toVKs('PgDn'), [0x22]);
});

test('soundboard: choice of the devices', () => {
  const { pickDevices } = require('../renderer/sound.js');
  const d = (kind, deviceId, label) => ({ kind, deviceId, label });
  const list = [d('audiooutput', 'default', 'Default - Phones'), d('audiooutput', 'h', 'Phones'),
    d('audiooutput', 'x', 'CABLE In 16ch (VB-Audio Virtual Cable)'), d('audiooutput', 'c', 'CABLE Input (VB-Audio Virtual Cable)'), d('audioinput', 'm', 'Mic')];
  const auto = pickDevices(list, {});
  assert.deepStrictEqual([auto.hp, auto.cable.deviceId, auto.mic], [null, 'c', null]);
  assert.strictEqual(pickDevices(list, { cableDevice: 'off' }).cable, null);
  assert.strictEqual(pickDevices(list, { hpDevice: 'Unplugged' }).hp, null);
  assert.strictEqual(pickDevices(list, { micDevice: 'Mic' }).mic.deviceId, 'm');
  // if the headphones (chosen or default) are the cable, no duplicate
  assert.strictEqual(pickDevices(list, { hpDevice: list[3].label }).cable, null);
  assert.strictEqual(pickDevices([d('audiooutput', 'default', 'Default - ' + list[3].label), list[3]], {}).cable, null);
});

test('soundboard: play, stop, one warning only, mute and loop', async () => {
  const handlers = {}, audios = [], toasts = [], tracks = [];
  const cable = { kind: 'audiooutput', deviceId: 'c', label: 'CABLE Input (VB)' };
  let micLabel = 'Mic';
  class Audio {
    constructor() { this.on = {}; this.playing = false; audios.push(this); }
    addEventListener(e, f) { this.on[e] = f; }
    async setSinkId() {} async play() { this.playing = true; } pause() { this.playing = false; }
    removeAttribute() { delete this.src; } load() {}
  }
  const track = () => { const t = { label: micLabel, enabled: true, stopped: false, getSettings: () => ({}), stop() { this.stopped = true; } }; tracks.push(t); return t; };
  const settings = { micPass: false };
  const sandbox = {
    Audio, AudioContext: class { createMediaStreamSource() { return { connect() {} }; } close() {} },
    navigator: { mediaDevices: { addEventListener() {}, enumerateDevices: async () => [cable],
      getUserMedia: async () => { const t = track(); return { getTracks: () => [t], getAudioTracks: () => [t] }; } } },
    deck: { on: (ch, f) => { handlers[ch] = f; } }, S: { cfg: { settings } }, DECK_WIN: false, tr, toast: (m) => toasts.push(m), window: {},
  };
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../renderer/sound.js'), 'utf8'), sandbox);
  const tick = () => new Promise((r) => setImmediate(r));
  const play = async (o) => { handlers['audio:play']({ src: 'a.mp3', volume: 1, volumeMic: 1, mode: 'toggle', ...o }); await tick(); };
  const on = () => audios.filter((a) => a.playing).length;

  await play(); assert.strictEqual(on(), 2);
  await play(); assert.strictEqual(on(), 0); // second click = stop
  await play({ mode: 'restart' }); await play({ mode: 'restart' }); assert.strictEqual(on(), 2);
  handlers['audio:stop'](); assert.strictEqual(on(), 0);
  await play({ volumeMic: 0 }); assert.strictEqual(on(), 1);
  assert.strictEqual(audios.at(-1).src, undefined); // the player of the cable downloads nothing
  audios.slice(-2).forEach((a) => a.on.error()); assert.strictEqual(toasts.length, 1);

  settings.micPass = true;
  handlers.live({ mic: true }); await sandbox.window.routeMic();
  assert.strictEqual(tracks[0].enabled, false); // already muted when it opens
  handlers.live({ mic: null }); assert.strictEqual(tracks[0].enabled, false);
  handlers.live({ mic: false }); assert.strictEqual(tracks[0].enabled, true);
  micLabel = 'CABLE Output (VB)'; await sandbox.window.routeMic(true);
  assert.strictEqual(tracks[1].stopped, true); assert.match(toasts.at(-1), /real microphone/);
});

const fs = require('fs');
const os = require('os');
const tmpDir = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dk test-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('damaged config: set aside, never a crash', (t) => {
  const { Store, defaultConfig } = require('../core/store');
  const broken = (d) => fs.readdirSync(d).filter((f) => f.startsWith('config.broken-'));
  for (const text of ['{broken', '', 'null', '{}', '{"profiles":[]}', '{"profiles":[{"name":"x"}]}']) {
    const d = tmpDir(t), file = path.join(d, 'config.json'); fs.writeFileSync(file, text);
    assert.strictEqual(new Store(file).load().profiles[0].id, 'p1', text);
    assert.strictEqual(fs.readFileSync(path.join(d, broken(d)[0]), 'utf8'), text);
  }
  const d = tmpDir(t), file = path.join(d, 'config.json'), good = defaultConfig(); good.profiles[0].name = 'Mine';
  fs.writeFileSync(file, '﻿' + JSON.stringify(good)); // saved with Notepad
  assert.strictEqual(new Store(file).load().profiles[0].name, 'Mine');
  assert.deepStrictEqual(broken(d), []);
  good.profiles.push({ name: 'badly imported' }); fs.writeFileSync(file, JSON.stringify(good));
  assert.strictEqual(new Store(file).load().profiles.length, 1);
  assert.strictEqual(broken(d).length, 1);
});

test('backup: no identical copies', (t) => {
  const { Store, defaultConfig } = require('../core/store');
  const s = new Store(path.join(tmpDir(t), 'config.json'));
  s.save(defaultConfig()); s.backup(true); s.backup(true);
  assert.strictEqual(s.listBackups().length, 1);
});

test('profile import', () => {
  const { readImport, defaultConfig } = require('../core/store');
  const cfg = defaultConfig(), p = cfg.profiles[0];
  assert.strictEqual(readImport(p).profiles.length, 1);
  assert.strictEqual(readImport({ name: 'All', profiles: [p, p], settings: {} }).profiles.length, 2);
  assert.ok(readImport(p).risky.some((r) => r === 'open-app: notepad.exe'));
  for (const bad of [null, {}, [], { name: 'x', profiles: [] }, { ...p, pages: {} }]) assert.throws(() => readImport(bad), /Invalid file/);
  for (const source of ['\\\\server\\a.mp3', '//server/a.mp3', 'file://server/a.mp3', 'file:////server/a.mp3']) {
    const q = defaultConfig().profiles[0];
    q.pages.root.keys[1].alt = { actions: [{ type: 'play-sound', settings: { source } }] };
    assert.throws(() => readImport(q), /network path/, source);
  }
});

test('commands and programs with spaces and quotes', async (t) => {
  const d = tmpDir(t), out = path.join(d, 'out.txt');
  await sys.run(`echo hello> "${out}"`, { wait: true });
  assert.strictEqual(fs.readFileSync(out, 'utf8').trim(), 'hello');
  const bat = path.join(d, 'a b.bat'); fs.writeFileSync(bat, '@echo %~1> "%~dp0bat.txt"\r\n');
  await sys.launch(`"${bat}"`, ['two words'], { hidden: true });
  const res = path.join(d, 'bat.txt');
  for (let i = 0; i < 100 && !(fs.existsSync(res) && fs.statSync(res).size); i++) await sys.sleep(100);
  assert.strictEqual(fs.readFileSync(res, 'utf8').trim(), 'two words');
});

test('download: complete, cut, stalled', async (t) => {
  const http = require('http');
  const srv = http.createServer((q, r) => {
    r.writeHead(200, { 'Content-Length': 10 });
    if (q.url === '/ok') r.end('0123456789');
    else if (q.url === '/cut') { r.write('012'); setTimeout(() => r.destroy(), 50); }
    else r.write('012'); // never ends
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  const d = tmpDir(t), url = (p) => `http://127.0.0.1:${srv.address().port}${p}`, opts = { get: http.get, timeout: 500 };
  await sys.download(url('/ok'), path.join(d, 'ok'), null, 5, opts);
  for (const p of ['/cut', '/stall']) await assert.rejects(sys.download(url(p), path.join(d, 'x'), null, 5, opts), p);
  assert.deepStrictEqual(fs.readdirSync(d), ['ok']);
});

test('microphone without PowerShell: visible error; plugin with extra functions: can be sent', () => {
  const Live = require('../core/live');
  assert.throws(() => new Live().cmd('mic-mute'), /not available/);
  const r = new Registry(); r.register({ id: 'x', execute() {}, extra() {} });
  assert.doesNotThrow(() => structuredClone(r.describe()));
});

test('temperature key: waiting, missing sensor, values and thresholds', () => {
  const handlers = {};
  const sandbox = { tr, deck: { on: (ch, f) => { handlers[ch] = f; }, statsStart() {} }, document: { querySelectorAll: () => [] } };
  require('node:vm').runInNewContext(fs.readFileSync(require.resolve('../renderer/meters.js'), 'utf8') + ';this.t = { temps, tempLevel, HIST };', sandbox);
  const { temps, tempLevel, HIST } = sandbox.t;
  const shown = () => temps().map((t) => `${t.name} ${t.text}`).join(' ');
  assert.strictEqual(shown(), 'CPU … GPU …');
  handlers.stats({ cpu: { temp: null }, gpu: null }); assert.strictEqual(shown(), 'CPU — GPU —');
  handlers.stats({ cpu: { temp: 71.6 }, gpu: { temp: 0 } }); assert.strictEqual(shown(), 'CPU 72°C GPU 0°C');
  handlers.stats({ cpu: { temp: null }, gpu: { temp: 40 } }); assert.strictEqual(shown(), 'CPU — GPU 40°C'); // sensor gone: no old value
  assert.deepStrictEqual([[...HIST.tcpu], [...HIST.tgpu]], [[71.6], [0, 40]]);
  assert.deepStrictEqual([null, 69, 70, 85].map(tempLevel), ['', '', 'warn', 'crit']);
});

test('arguments: --name="a b" stays whole', () => {
  assert.deepStrictEqual(sys.parseArgs('--profile-directory="Profile 1" "C:\\a b\\c.txt" -x'), ['--profile-directory=Profile 1', 'C:\\a b\\c.txt', '-x']);
  assert.deepStrictEqual(sys.parseArgs(undefined), []);
});

test('commands: PowerShell without waiting, several lines, exit code, programs with arguments', async (t) => {
  const d = tmpDir(t), f = (n) => path.join(d, n), ready = async (n) => { for (let i = 0; i < 100 && !(fs.existsSync(f(n)) && fs.statSync(f(n)).size); i++) await sys.sleep(100); return fs.readFileSync(f(n), 'utf8').trim(); };
  await sys.run(`Set-Content '${f('ps.txt')}' "a & b"`, { shell: 'powershell' });
  assert.strictEqual(await ready('ps.txt'), 'a & b');
  await sys.run(`echo one> "${f('1.txt')}"\necho "two & three"> "${f('2.txt')}"`, { wait: true });
  assert.strictEqual(await ready('2.txt'), '"two & three"');
  await assert.rejects(sys.run('exit 3', { wait: true }), /code 3/);
  await assert.rejects(sys.run('exit 3', { wait: true, shell: 'powershell' }), /code 3/);
  await sys.launch('powershell.exe', ['-NoProfile', '-Command', `Set-Content '${f('l.txt')}' hello`], { hidden: true });
  assert.strictEqual(await ready('l.txt'), 'hello');
});

test('import: shortcuts, text and installed programs ask for confirmation; huge grids refused', () => {
  const { readImport, defaultConfig } = require('../core/store');
  const p = defaultConfig().profiles[0], one = (type, settings) => { const q = structuredClone(p); q.pages = { root: { name: 'Home', keys: { 0: { actions: [{ type, settings }] } } } }; return readImport(q).risky; };
  for (const [type, s] of [['hotkey', { keys: 'win+r' }], ['write-text', { text: 'calc' }], ['d-mute', { keys: 'win+r' }], ['open-installed', { appId: 'X' }], ['obs-stream', { op: 'Start' }]]) assert.strictEqual(one(type, s).length, 1, type);
  for (const [type, s] of [['delay', { ms: 5 }], ['vol-up', { steps: 5 }], ['folder', { name: 'x', folderId: 'y' }]]) assert.strictEqual(one(type, s).length, 0, type);
  assert.throws(() => readImport({ ...p, cols: 1e6 }), /Invalid file/);
});

test('backup: switches do not erase the history; a damaged file does not become a backup', (t) => {
  const { Store, defaultConfig } = require('../core/store');
  const d = tmpDir(t), s = new Store(path.join(d, 'config.json')), RealDate = Date; let now = new RealDate(2026, 11, 18, 9).getTime();
  t.after(() => { global.Date = RealDate; });
  global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
  const cfg = defaultConfig(); cfg.profiles[0].name = 'YESTERDAY'; s.save(cfg);
  for (let i = 0; i < 300; i++) { now += 15 * 60000; if (i === 60) cfg.profiles[0].name = 'TODAY'; cfg.profiles[0].pages.root.keys[1].state = i % 2; s.save(cfg); }
  const list = s.listBackups(), text = (f) => fs.readFileSync(path.join(d, 'backups', f), 'utf8');
  assert.ok(list.length <= 26, String(list.length)); assert.ok(list.some((f) => text(f).includes('YESTERDAY')));
  fs.writeFileSync(s.file, Buffer.alloc(3000)); now += 15 * 60000; s.load();
  assert.ok(s.listBackups().every((f) => JSON.parse(text(f)))); // no copy of the file full of zeros
});

test('restore: drops damaged profiles and completes the settings', (t) => {
  const { Store, defaultConfig } = require('../core/store');
  const d = tmpDir(t), s = new Store(path.join(d, 'config.json')); s.save(defaultConfig()); s.backup(true);
  const old = defaultConfig(); old.profiles.push({ name: 'broken' }); delete old.settings;
  fs.writeFileSync(path.join(d, 'backups', 'config-20200101-000000.json'), JSON.stringify(old)); s.restore('config-20200101-000000.json');
  assert.strictEqual(s.cfg.profiles.length, 1); assert.strictEqual(s.cfg.settings.brightness, 100);
});

test('config unreadable for a disk error: not replaced with the default one', (t) => {
  const { Store, defaultConfig } = require('../core/store'); const s = new Store(path.join(tmpDir(t), 'config.json')), cfg = defaultConfig(), read = fs.readFileSync;
  cfg.profiles[0].name = 'MINE'; s.save(cfg);
  fs.readFileSync = () => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }); };
  try { assert.throws(() => new Store(s.file).load(), /busy/); } finally { fs.readFileSync = read; }
  assert.match(read(s.file, 'utf8'), /MINE/);
});

test('recording keys that depend on the layout (ò à è ù)', () => {
  const { comboFromEvent } = require('../renderer/keys');
  const c = comboFromEvent({ keyCode: 192, ctrlKey: true }); assert.strictEqual(c, 'ctrl+vk192'); assert.deepStrictEqual(sys.toVKs(c), [0x11, 192]);
});

test('damaged config: starts from the last valid backup and says so', (t) => {
  const { Store, defaultConfig } = require('../core/store');
  const d = tmpDir(t), s = new Store(path.join(d, 'config.json')), cfg = defaultConfig(); cfg.profiles[0].name = 'MINE'; s.save(cfg); s.backup(true);
  fs.writeFileSync(path.join(d, 'backups', 'config-29990101-000000.json'), Buffer.alloc(50)); // the most recent one is damaged too
  fs.writeFileSync(s.file, Buffer.alloc(3000));
  const n = new Store(s.file); assert.strictEqual(n.load().profiles[0].name, 'MINE'); assert.match(n.notice, /the backup of \d{4}-\d\d-\d\d/);
  assert.match(fs.readFileSync(s.file, 'utf8'), /MINE/);
  assert.strictEqual(new Store(s.file).load() && n.notice !== '' && new Store(s.file).notice, '');
});

test('complete export: sounds and icons go back to their place without replacing different files', (t) => {
  const { pack, unpack } = require('../core/bundle');
  const a = tmpDir(t), b = tmpDir(t); for (const x of ['sounds', 'icons']) fs.mkdirSync(path.join(a, x)); fs.mkdirSync(path.join(b, 'sounds'));
  fs.writeFileSync(path.join(a, 'sounds', 'hello.mp3'), 'AAA'); fs.writeFileSync(path.join(a, 'icons', 'x.png'), 'PNG'); fs.writeFileSync(path.join(a, 'sounds', 'other.mp3'), 'NO');
  const profiles = [{ icon: 'icons/x.png', actions: [{ settings: { source: 'sounds/hello.mp3' } }, { settings: { source: 'sounds/missing.mp3' } }] }];
  const out = JSON.parse(JSON.stringify(pack({ name: 'x', profiles }, a)));
  assert.deepStrictEqual(Object.keys(out.files).sort(), ['icons/x.png', 'sounds/hello.mp3']); // only the ones in use
  fs.writeFileSync(path.join(b, 'sounds', 'hello.mp3'), 'DIFFERENT');
  const got = unpack(out.profiles, out.files, b);
  assert.deepStrictEqual(got[0].actions.map((x) => x.settings.source), ['sounds/hello-1.mp3', 'sounds/missing.mp3']); assert.strictEqual(got[0].icon, 'icons/x.png');
  assert.strictEqual(fs.readFileSync(path.join(b, 'sounds', 'hello.mp3'), 'utf8'), 'DIFFERENT'); assert.strictEqual(fs.readFileSync(path.join(b, 'sounds', 'hello-1.mp3'), 'utf8'), 'AAA');
  unpack(out.profiles, { 'sounds/hello.mp3': Buffer.from('DIFFERENT').toString('base64') }, b); assert.strictEqual(fs.readdirSync(path.join(b, 'sounds')).length, 2); // identical: no duplicates
  // hostile names: no files outside the two folders, no programs
  for (const n of ['sounds/../outside.mp3', 'sounds\\..\\outside.mp3', '../outside.mp3', 'plugins/x/index.js', 'sounds/x.exe', 'sounds/a/b.mp3', 'C:/x.mp3']) unpack([{ s: n }], { [n]: 'QUFB' }, b);
  assert.deepStrictEqual(fs.readdirSync(b).sort(), ['icons', 'sounds']); assert.strictEqual(fs.readdirSync(path.join(b, 'sounds')).length, 2); assert.ok(!fs.existsSync(path.join(b, '..', 'outside.mp3')));
  assert.deepStrictEqual(unpack(profiles, undefined, b), profiles); // old exports, without files
});

test('global shortcuts: Electron format, never a letter alone', () => {
  const { toAccelerator } = require('../core/accel');
  for (const [a, b] of [['ctrl+alt+1', 'ctrl+alt+1'], ['Ctrl+Alt+D', 'ctrl+alt+d'], ['win+shift+pagedown', 'Super+shift+pagedown'], ['f13', 'f13'], ['num5', 'num5'], ['ctrl+nummultiply', 'ctrl+nummult'], ['', null], ['a', null], ['shift+a', null], ['ctrl+alt', null], ['ctrl+a+b', null], ['enter', null]]) assert.strictEqual(toAccelerator(a), b, a);
});

test('write text: the clipboard goes back to what it was', async () => {
  const { makePaste } = require('../core/paste'); let clip = { text: 'MINE', html: '<b>MINE</b>' }; const pasted = [];
  const cb = { readText: () => clip.text || '', readHTML: () => clip.html || '', readRTF: () => '', readImage: () => ({ isEmpty: () => true }), writeText: (x) => { clip = { text: x }; }, write: (x) => { clip = { ...x }; }, clear: () => { clip = {}; } };
  const paste = makePaste(cb, async () => { await sys.sleep(20); pasted.push(clip.text); }, 60);
  await paste('one\ntwo'); await paste('three'); assert.deepStrictEqual(pasted, ['one\ntwo', 'three']);
  await sys.sleep(150); assert.deepStrictEqual(clip, { text: 'MINE', html: '<b>MINE</b>' });
  await Promise.all([paste('A'), paste('B')]); assert.deepStrictEqual(pasted.slice(2), ['A', 'B']); await sys.sleep(150); assert.strictEqual(clip.text, 'MINE'); // pressed together
  clip = {}; await paste('secret'); await sys.sleep(150); assert.deepStrictEqual(clip, {}); // it was empty
  await paste('x'); clip = { text: 'copied now' }; await sys.sleep(150); assert.strictEqual(clip.text, 'copied now');
  clip = { text: 'MINE' }; await assert.rejects(makePaste(cb, async () => { throw new Error('no'); }, 60)('y')); await sys.sleep(150); assert.strictEqual(clip.text, 'MINE');
});

test('new version: comparison, an error if GitHub does not answer, exe only with its fingerprint', async () => {
  const { newer, checkUpdate } = require('../core/update');
  assert.deepStrictEqual([['1.10.0', '1.9.9'], ['v2.0', '1.9'], ['1.0.0', '1.0.0'], ['1.0.0', '1.1.0'], ['foo', '1.0.0']].map(([a, b]) => newer(a, b)), [true, true, false, false, false]);
  const reply = (ok, tag, assets) => async () => ({ ok, json: async () => ({ tag_name: tag, assets }) }), sha256 = 'a'.repeat(64);
  assert.deepStrictEqual(await checkUpdate('1.0.0', reply(true, 'v1.2.0')), { version: '1.2.0' });
  const exe = (digest) => [{ name: 'DeckForge-portable.exe.sha256', digest: 'sha256:' + 'b'.repeat(64) }, { name: 'DeckForge-portable.exe', browser_download_url: 'https://x/y.exe', digest }];
  assert.deepStrictEqual(await checkUpdate('1.0.0', reply(true, 'v1.2.0', exe('sha256:' + sha256))), { version: '1.2.0', url: 'https://x/y.exe', sha256 });
  assert.deepStrictEqual(await checkUpdate('1.0.0', reply(true, 'v1.2.0', exe(null))), { version: '1.2.0' });
  assert.strictEqual(await checkUpdate('1.2.0', reply(true, 'v1.2.0')), null); await assert.rejects(checkUpdate('1.0.0', reply(false)), /GitHub does not answer/);
  await assert.rejects(checkUpdate('1.0.0', async () => { throw new Error('network'); }), /does not answer \(network\)/);
});

test('update: waits until the exe is free, then swaps it; a damaged or cut download changes nothing', async (t) => {
  const { downloadUpdate, pendingUpdate, swapScript } = require('../core/update'), { createHash } = require('crypto'), { spawn } = require('child_process');
  const d = path.join(tmpDir(t), "it's ’here’"), exe = path.join(d, 'app.exe'), sha256 = createHash('sha256').update('NEW').digest('hex'), u = { version: '1.3.0', url: 'u', sha256 };
  fs.mkdirSync(d); fs.writeFileSync(exe, 'OLD');
  await assert.rejects(downloadUpdate(u, exe, async (_u, f) => fs.writeFileSync(f, 'NE')), /damaged/);
  await assert.rejects(downloadUpdate(u, exe, async () => { throw new Error('cut'); }), /cut/);
  assert.deepStrictEqual(fs.readdirSync(d), ['app.exe']); assert.strictEqual(pendingUpdate(exe, '1.2.0'), null);
  await downloadUpdate(u, exe, async (_u, f) => fs.writeFileSync(f, 'NEW')); fs.writeFileSync(exe + '.1.1.0.new', 'OLDER');
  assert.strictEqual(pendingUpdate(exe, '1.2.0'), '1.3.0'); assert.deepStrictEqual(fs.readdirSync(d), ['app.exe', 'app.exe.1.3.0.new']);
  // locked like the launcher of the portable exe does: others can only read it
  const lock = spawn('powershell.exe', ['-NoProfile', '-Command', "$f = [IO.File]::Open($env:DK_F, 'Open', 'Read', 'Read'); 'locked'; Start-Sleep 2; $f.Close()"], { env: { ...process.env, DK_F: exe }, windowsHide: true });
  await new Promise((r) => lock.stdout.once('data', r)); assert.throws(() => fs.renameSync(exe, exe + '.x'));
  await sys.run(swapScript(exe, '1.3.0'), { shell: 'powershell', hidden: true, wait: true });
  assert.strictEqual(fs.readFileSync(exe, 'utf8'), 'NEW'); assert.strictEqual(fs.readFileSync(exe + '.old', 'utf8'), 'OLD'); assert.strictEqual(pendingUpdate(exe, '1.3.0'), null);
});

test('leftovers: deletes old unpacked copies, never recent, running or unrelated folders', async (t) => {
  const { cleanLeftovers } = require('../core/update'), d = tmpDir(t), id = (c) => c.repeat(27), old = new Date(Date.now() - 2 * 3600000);
  const make = (dir, file, time = old) => { const f = path.join(d, dir, file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); fs.utimesSync(path.join(d, dir), time, time); return f; };
  make('nsa1B2.tmp', '7z-out/DeckForge.exe'); make(id('a'), 'DeckForge.exe');
  make('nsc3.tmp', '7z-out/DeckForge.exe', new Date()); make(id('b'), 'DeckForge.exe', new Date()); make('nsd4.tmp', '7z-out/Other.exe'); make(id('c'), 'Other.exe'); make('DeckForge', 'DeckForge.exe');
  const exe = make(id('e'), 'DeckForge.exe'); fs.copyFileSync(process.execPath, exe); const run = require('child_process').spawn(exe, ['-e', 'console.log(1); setTimeout(() => {}, 30000)'], { windowsHide: true }); await new Promise((r) => run.stdout.once('data', r));
  await cleanLeftovers(d); const left = fs.readdirSync(d).sort(); run.kill(); await new Promise((r) => run.once('close', r));
  assert.deepStrictEqual(left, ['DeckForge', id('b'), id('c'), id('e'), 'nsc3.tmp', 'nsd4.tmp'].sort()); assert.ok(fs.existsSync(exe));
});

test('pop-up deck: centered on the mouse, always inside the screen, big grids shrink', () => {
  const { popupBox } = require('../renderer/popup'); const area = { x: 0, y: 40, width: 1920, height: 1040 }, g = { cols: 5, rows: 3 };
  const inside = (b) => b.left >= area.x && b.top >= area.y && b.left + b.width <= area.x + area.width && b.top + b.height <= area.y + area.height;
  const mid = popupBox({ x: 960, y: 540 }, g, area); assert.ok(Math.abs(mid.left + mid.width / 2 - 960) <= 1 && Math.abs(mid.top + mid.height / 2 - 540) <= 1);
  for (const at of [{ x: 0, y: 0 }, { x: 1919, y: 1079 }, { x: 0, y: 1079 }]) for (const grid of [g, { cols: 20, rows: 12, size: 200 }]) assert.ok(inside(popupBox(at, grid, area)), JSON.stringify([at, grid]));
});

test('app time: sessions, days, games, comparison, rename, damaged file', (t) => {
  const { Usage, identify } = require('../core/usage'); const file = path.join(tmpDir(t), 'usage.json'), u = new Usage(file);
  const game = identify({ exe: 'Client-Win64-Shipping', path: 'D:\\SteamLibrary\\steamapps\\common\\Big Game\\bin\\Client-Win64-Shipping.exe', desc: 'x' }), chat = identify({ exe: 'Discord', path: 'C:\\a\\Discord.exe', desc: 'Discord' });
  assert.deepStrictEqual([game.name, game.game, chat.name, !!chat.game], ['Big Game', true, 'Discord', false]); assert.strictEqual(identify({ exe: 'LockApp', path: '', desc: '' }), null);
  const run = (app, from, min) => { for (let s = 5; s <= min * 60; s += 5) u.tick(app, 5, new Date(from.getTime() + s * 1000)); };
  run(game, new Date(2026, 5, 9, 21, 30), 60); // past the hour
  run(chat, new Date(2026, 5, 10, 10, 0), 10); run(game, new Date(2026, 5, 10, 10, 10), 2); run(chat, new Date(2026, 5, 10, 10, 12), 10); // alt+tab: still one session
  run(chat, new Date(2026, 5, 10, 15, 0), 5);
  const now = new Date(2026, 5, 10, 16, 0), day = u.report('day', now), of = (r, n) => r.apps.find((a) => a.name === n);
  assert.strictEqual(day.total, 27 * 60); assert.strictEqual(day.games, 120); assert.strictEqual(of(day, 'Discord').n, 2); assert.strictEqual(of(day, 'Discord').max, 20 * 60);
  assert.strictEqual(u.report('week', now).total, 87 * 60); assert.strictEqual(u.report('week', now).heat.flat().reduce((a, b) => a + b, 0), 87 * 60);
  u.edit(chat.id, { name: 'Voice', game: true }); assert.strictEqual(u.report('day', now).games, 27 * 60); assert.ok(of(u.report('day', now), 'Voice'));
  u.save(); assert.strictEqual(new Usage(file).report('all', now).total, 87 * 60);
  fs.writeFileSync(file, '{broken'); const n = new Usage(file); assert.strictEqual(n.report('all', now).total, 0); assert.ok(fs.readdirSync(path.dirname(file)).some((f) => f.startsWith('usage.broken-')));
});

test('translations: every text is in every language, with the same placeholders', () => {
  const { setLang, pickLang, LANGS } = require('../renderer/i18n'), used = new Set(), dir = path.join(__dirname, '..');
  const list = (d) => fs.readdirSync(path.join(dir, d)).map((f) => `${d}/${f}`).filter((f) => f.endsWith('.js') && !/\/(de|es|fr|it|pt|i18n)\.js$/.test(f));
  const STR = "('(?:[^'\\\\]|\\\\.)*')", str = (s) => used.add(new Function('return ' + s)());
  for (const f of ['main.js', ...list('core'), ...list('renderer')]) for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(new RegExp('\\btr\\(' + STR, 'g'))) str(m[1]);
  assert.ok(used.size > 200, String(used.size));
  for (const p of fs.readdirSync(path.join(dir, 'plugins'))) for (const m of fs.readFileSync(path.join(dir, 'plugins', p, 'index.js'), 'utf8').matchAll(new RegExp('new Error\\(' + STR + '\\)', 'g'))) str(m[1]);
  const std = new Registry(); std.loadDir(path.join(dir, 'plugins'), { sys });
  for (const a of std.actions.values()) { for (const x of [a.name, a.category, a.description, ...(a.fields || []).flatMap((f) => [f.label, f.placeholder, f.type === 'text' && f.default, ...(f.options || []).map((o) => o[1])])]) if (x) used.add(x); }
  const marks = (s) => (s.match(/\{\d\}/g) || []).sort().join(), pages = ['index', 'mini', 'phone'].map((f) => fs.readFileSync(path.join(dir, 'renderer', f + '.html'), 'utf8'));
  for (const l of Object.keys(LANGS).filter((x) => x !== 'en')) {
    const D = require('../renderer/' + l);
    assert.deepStrictEqual([...used].filter((x) => !(x in D)), [], l); assert.deepStrictEqual(Object.keys(D).filter((x) => !used.has(x)), [], l);
    assert.deepStrictEqual(Object.entries(D).filter(([a, b]) => !b.trim() || marks(a) !== marks(b) || a.split('\n').length !== b.split('\n').length), [], l);
    assert.ok(pages.every((p) => p.includes(`<script src="${l}.js">`)), l);
  }
  setLang('it'); try { assert.strictEqual(tr('Key {0}', 3), 'Tasto 3'); assert.strictEqual(std.describe().find((a) => a.id === 'delay').name, 'Pausa'); assert.strictEqual(tr('from a user plugin'), 'from a user plugin'); } finally { setLang('en'); }
  assert.deepStrictEqual(['it-IT', 'en-US', 'fr', 'pt-PT', 'ja', undefined].map(pickLang), ['it', 'en', 'fr', 'pt', 'en', 'en']);
});

test('automatic profile: goes, comes back to the previous one, respects a manual change', () => {
  const { autoProfile } = require('../core/cond'); const P = [{ id: 'home' }, { id: 'ps', autoApp: 'photoshop' }, { id: 'code', autoApp: 'Code.exe, vim' }];
  let active = 'home', auto = null; const fg = (app) => { const r = autoProfile(P, active, app, auto); auto = r.auto; if (r.go) active = r.go; return active; };
  assert.deepStrictEqual(['Photoshop', 'Code', 'explorer', 'chrome'].map(fg), ['ps', 'code', 'home', 'home']);
  fg('Photoshop'); active = 'code'; assert.strictEqual(fg('explorer'), 'code'); // chosen by hand: stays
  active = 'ps'; auto = null; fg('Photoshop'); assert.strictEqual(fg('explorer'), 'ps'); // it was already active
});

// Everything the rules touch, in memory: volumes, active profile, OBS. An app missing from "vol" is not using audio
function rulesBench(list, saved) {
  const { Rules } = require('../core/rules'), w = { vol: { discord: 100 }, profile: 'home', replay: false, record: false, pids: new Set(), told: [], state: saved, on: () => [...w.rules.active.keys()] };
  const obs = async (type) => {
    if (w.replay === null) throw new Error('OBS not reachable');
    const [, op, what] = /^(Get|Start|Stop)(ReplayBuffer|Record)/.exec(type), k = what === 'Record' ? 'record' : 'replay';
    if (op === 'Get') return { outputActive: w[k] }; assert.notStrictEqual(w[k], op === 'Start'); w[k] = op === 'Start';
  };
  const live = { state: {}, lastApp: 'game', appVolume: async (app, op, v) => { app = app.toLowerCase().replace('.exe', ''); if (!(app in w.vol)) throw Object.assign(new Error('no audio'), { later: true }); if (op === 'get') return w.vol[app] + 1; w.vol[app] = op === 'set' ? v : w.vol[app] + v; } };
  const ctx = { obs, live, profile: () => w.profile, emit: (ch, d) => { if (ch === 'nav') w.profile = d.id; else w.told.push(d.msg); } };
  w.rules = new Rules({ list: () => list, alive: (p) => w.pids.has(p), save: (s) => { w.state = JSON.parse(JSON.stringify(s)); }, run: (actions, rule) => runKey({ actions }, reg, ctx, rule) }, saved);
  let now = 1e6; w.go = async (app, sec = 3) => { for (let i = 0; i < sec; i += 3) await w.rules.tick(app, now += 3000); };
  return w;
}
const act = (type, settings) => ({ type, settings }), RULE = (o) => ({ id: 'r', name: 'r', on: true, when: 'game', apps: [], start: [], end: [], ...o });
const GAME = { pid: 7, exe: 'cs2', key: 'counter-strike', game: true }, DESK = { pid: 1, exe: 'explorer', key: 'explorer', game: false };

test('rules: a game opens, alt+tab changes nothing, on closing everything goes back', async () => {
  const w = rulesBench([RULE({ start: [act('profile', { profileId: 'fps' }), act('app-volume', { app: 'Discord.exe', op: 'set', value: 60 }), act('app-volume', { app: 'discord', op: 'down', value: 10 }), act('obs-replay', { op: 'Start' }), act('obs-record', { op: 'Start' })] })]);
  w.record = true; w.pids.add(7); // already recording by hand: not ours to stop, and no error
  await w.go(GAME); assert.strictEqual(w.profile, 'home'); // the first sight may be a splash screen
  await w.go(GAME); const during = { p: w.profile, v: w.vol.discord, r: w.replay };
  assert.deepStrictEqual(during, { p: 'fps', v: 50, r: true });
  await w.go(DESK, 60); assert.deepStrictEqual({ p: w.profile, v: w.vol.discord, r: w.replay }, during);
  w.pids.clear(); await w.go(DESK, 9); assert.strictEqual(w.vol.discord, 50); // it could be a restart
  await w.go(DESK, 9); assert.deepStrictEqual({ p: w.profile, v: w.vol.discord, r: w.replay, rec: w.record, on: w.on(), told: w.told }, { p: 'home', v: 100, r: false, rec: true, on: [], told: [] });
});
test('rules: a profile chosen by hand stays; OBS closed does not stop the other actions; rule turned off', async () => {
  const list = [RULE({ start: [act('obs-replay', { op: 'Start' }), act('profile', { profileId: 'fps' }), act('app-volume', { app: 'discord', op: 'set', value: 60 })] })], w = rulesBench(list);
  w.replay = null; w.pids.add(7); await w.go(GAME, 6); assert.deepStrictEqual([w.profile, w.vol.discord, w.told.length], ['fps', 60, 1]);
  w.profile = 'music'; list[0].on = false; await w.go(GAME); assert.deepStrictEqual([w.profile, w.vol.discord, w.on()], ['music', 100, []]);
});
test('rules: a program silent for now gets its volume later, and gets it back later', async () => {
  const w = rulesBench([RULE({ start: [act('app-volume', { app: 'discord', op: 'set', value: 60 })] })]);
  w.vol = {}; w.pids.add(7); await w.go(GAME, 9); assert.deepStrictEqual(w.told, []);
  w.vol = { discord: 90 }; await w.go(GAME); assert.strictEqual(w.vol.discord, 60);
  w.vol = {}; w.pids.clear(); await w.go(DESK, 18); assert.strictEqual(w.on().length, 0);
  w.vol = { discord: 60 }; await w.go(DESK); assert.strictEqual(w.vol.discord, 90); assert.deepStrictEqual(w.state, { active: [], pending: [] });
});
test('rules: two at once, whichever ends first the original values come back', async () => {
  const mk = () => rulesBench([RULE({ id: 'a', start: [act('app-volume', { app: 'discord', op: 'set', value: 60 }), act('profile', { profileId: 'A' })] }), RULE({ id: 'b', when: 'apps', apps: ['paint'], start: [act('app-volume', { app: 'discord', op: 'set', value: 30 }), act('profile', { profileId: 'B' })] })]);
  const PAINT = { pid: 8, exe: 'paint', key: 'paint', game: false };
  for (const order of [[7, 8], [8, 7]]) {
    const w = mk(); w.pids = new Set([7, 8]); await w.go(GAME, 6); await w.go(PAINT, 6); assert.deepStrictEqual([w.vol.discord, w.profile], [30, 'B']);
    w.pids.delete(order[0]); await w.go(DESK, 18); assert.deepStrictEqual([w.vol.discord, w.profile], order[0] === 7 ? [30, 'B'] : [60, 'A']);
    w.pids.clear(); await w.go(DESK, 18); assert.deepStrictEqual([w.vol.discord, w.profile], [100, 'home']);
  }
});
test('rules: DeckForge closed during the game puts back volume and profile at the next start, never a recording', async () => {
  const list = [RULE({ start: [act('app-volume', { app: 'discord', op: 'set', value: 60 }), act('profile', { profileId: 'fps' }), act('obs-record', { op: 'Start' })] })], w = rulesBench(list);
  w.pids.add(7); await w.go(GAME, 6); assert.strictEqual(w.record, true);
  const n = rulesBench(list, w.state); Object.assign(n, { vol: w.vol, profile: w.profile, record: true }); await n.go(null, 18);
  assert.deepStrictEqual([n.vol.discord, n.profile, n.record, n.on()], [100, 'home', true, []]);
});
test('rules: trial without the program; damaged ones are dropped when loading', async (t) => {
  const w = rulesBench([RULE({ on: false, start: [act('profile', { profileId: 'fps' })], end: [act('app-volume', { app: 'discord', op: 'set', value: 80 })] })]);
  await w.rules.test('r'); await w.go(DESK, 60); assert.strictEqual(w.profile, 'fps'); await w.rules.test('r'); assert.deepStrictEqual([w.profile, w.vol.discord, w.on()], ['home', 80, []]);
  const { Store, defaultConfig } = require('../core/store'), s = new Store(path.join(tmpDir(t), 'config.json')), good = RULE({});
  s.save({ ...defaultConfig(), rules: [good, null, { id: 'x' }, { ...good, start: [null] }] }); assert.deepStrictEqual(s.load().rules, [good]);
  s.save({ ...defaultConfig(), rules: undefined }); assert.deepStrictEqual(s.load().rules, []);
});

test('plugin with an error: the others load and the reason stays readable', (t) => {
  const d = tmpDir(t); for (const [n, code] of [['broken', 'throw new Error("X is missing")'], ['good', 'module.exports = (api) => api.registerAction({ id: "b", execute() {} })']]) { fs.mkdirSync(path.join(d, n)); fs.writeFileSync(path.join(d, n, 'index.js'), code); }
  const r = new Registry(), err = console.error; console.error = () => {}; try { assert.deepStrictEqual(r.loadDir(d, {}), ['good']); } finally { console.error = err; }
  assert.deepStrictEqual(r.errors, [{ name: 'broken', message: 'X is missing' }]);
});

// Fake OBS: minimal WebSocket server with the same exchange as obs-websocket 5
async function fakeObs(t, password) {
  const { createHash } = require('crypto'), sha = (s) => createHash('sha256').update(s).digest('base64'), got = [];
  const srv = require('http').createServer(), socks = []; srv.on('upgrade', (q, so) => {
    socks.push(so);
    so.on('error', () => {}); so.write(`HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    const frame = (op, b) => so.write(Buffer.concat([Buffer.from(b.length < 126 ? [0x80 | op, b.length] : [0x80 | op, 126, b.length >> 8, b.length & 255]), b])), send = (o, d) => frame(1, Buffer.from(JSON.stringify({ op: o, d })));
    send(0, { rpcVersion: 1, ...(password && { authentication: { challenge: 'ch', salt: 'sa' } }) });
    so.on('data', (b) => {
      if ((b[0] & 15) === 8) return so.end(Buffer.from([0x88, 0])); if ((b[0] & 15) !== 1) return; let n = b[1] & 127, at = 2; if (n === 126) { n = b.readUInt16BE(2); at = 4; }
      const m = JSON.parse(Buffer.from(b.subarray(at + 4, at + 4 + n).map((x, i) => x ^ b[at + (i & 3)])).toString()); got.push(m);
      if (m.op === 1) { if (password && m.d.authentication !== sha(sha(password + 'sa') + 'ch')) return frame(8, Buffer.from([4009 >> 8, 4009 & 255])); send(2, {}); }
      if (m.op === 6) send(7, { requestStatus: m.d.requestData.sceneName === 'Foo' ? { result: false, code: 600, comment: 'No source was found' } : { result: true, code: 100 }, responseData: { obsVersion: '31' } });
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); t.after(() => { socks.forEach((x) => x.destroy()); srv.close(); });
  return { got, address: `127.0.0.1:${srv.address().port}` };
}
test('OBS: command, right and wrong password, readable errors', async (t) => {
  const { obsRequest } = require('../core/obs'); const open = await fakeObs(t), shut = await fakeObs(t, 'secret');
  assert.deepStrictEqual(await obsRequest('GetVersion', {}, { address: open.address }), { obsVersion: '31' });
  await obsRequest('SetCurrentProgramScene', { sceneName: 'Game' }, { address: shut.address, password: 'secret' });
  assert.deepStrictEqual(shut.got.at(-1).d, { requestType: 'SetCurrentProgramScene', requestId: '1', requestData: { sceneName: 'Game' } }); assert.ok(!JSON.stringify(shut.got).includes('secret'));
  await assert.rejects(obsRequest('X', {}, { address: shut.address, password: 'no' }), /wrong OBS password/);
  await assert.rejects(obsRequest('SetCurrentProgramScene', { sceneName: 'Foo' }, { address: open.address }), /No source was found/);
  await assert.rejects(obsRequest('X', {}, { address: '127.0.0.1:1' }), /not reachable/);
  const sent = [], ctx = { emit() {}, obs: async (type) => { sent.push(type); return { outputActive: false }; } }; // keys made before "op" existed; already off = nothing to do
  await runKey({ actions: [act('obs-replay', {}), act('obs-record', {}), act('obs-replay', { op: 'Stop' })] }, reg, ctx); assert.deepStrictEqual(sent, ['SaveReplayBuffer', 'ToggleRecord', 'GetReplayBufferStatus']);
});

// Deck on the phone: real server on this PC only, with a configuration full of things that must not come out
async function phoneBench(t) {
  const { Phone, newCode } = require('../core/phone'), dir = tmpDir(t), code = newCode(), done = { pressed: [], spotify: [], need: [], phones: 0 };
  fs.mkdirSync(path.join(dir, 'icons')); fs.writeFileSync(path.join(dir, 'icons', 'mine.png'), 'PNG'); fs.writeFileSync(path.join(dir, 'icons', 'other.png'), 'NO'); fs.writeFileSync(path.join(dir, 'config.json'), 'SECRET');
  const cfg = { activeProfile: 'a', settings: { theme: 'nord', brightness: 80, obsPassword: 'SECRET', obsAddress: 'SECRET', bgImage: '' }, rules: [{ id: 'SECRET' }], profiles: [
    { id: 'a', name: 'Games', cols: 5, rows: 3, autoApp: 'SECRET', pages: { root: { name: 'Home', keys: {
      0: { title: 'Run', icon: 'icons/mine.png', hotkey: 'SECRET', toggle: true, state: 1, actions: [{ type: 'run-command', settings: { command: 'SECRET' } }], alt: { title: 'Off', icon: 'i:mute', actions: [{ type: 'open-app', settings: { path: 'SECRET' } }] } },
      1: { widget: 'gpu', actions: [] }, 2: { widget: 'spotify', actions: [] } } } } },
    { id: 'b', name: 'SECRET', cols: 1, rows: 1, pages: { root: { name: 'SECRET', keys: { 0: { title: 'SECRET', icon: 'icons/other.png', actions: [] } } } } }] };
  const phone = new Phone({ dataDir: dir, version: '1', lang: () => 'it', cfg: () => cfg, on: { press: (k) => done.pressed.push(k), spotify: (c) => done.spotify.push(c), need: (w) => { done.need = [...w]; }, phones: (n) => { done.phones = n; } } });
  await phone.start(code, { host: '127.0.0.1', port: 0 }); t.after(() => phone.stop());
  const base = `http://127.0.0.1:${phone.port}/`, get = (file, o, c = phone.code) => fetch(`${base}${c}/${file}`, { redirect: 'manual', ...o });
  const press = async (d) => (await get('press', { method: 'POST', body: JSON.stringify(d) })).status;
  // a phone: got = the messages received so far, until(channel) = the next one of that channel
  const join = async () => {
    const r = await get('events'), got = []; let over = false, wake = () => {};
    (async () => { let buf = ''; try { for await (const b of r.body) { const parts = (buf + Buffer.from(b)).split('\n\n'); buf = parts.pop(); got.push(...parts.map((x) => JSON.parse(x.slice(6)))); wake(); } } catch { /* cut */ } over = true; wake(); })();
    const until = async (ch) => { for (;;) { const at = got.findIndex((m) => m.ch === ch); if (at >= 0) return got.splice(at, 1)[0].data; if (over) return null; await new Promise((res) => { wake = res; }); } };
    return { got, until, id: (await until('hello')).id, cfg: await until('cfg') };
  };
  return { phone, cfg, done, base, get, press, join };
}
test('phone: without the right code nothing comes out; new code and switching off throw everybody out', async (t) => {
  const { newCode } = require('../core/phone'), { phone, base, get, join, press, done } = await phoneBench(t);
  assert.match(phone.code, /^[\w-]{22}$/); assert.notStrictEqual(newCode(), newCode());
  for (const file of ['', 'phone.html', 'app.js', 'ping', 'events', 'media/x.png']) assert.strictEqual((await get(file, {}, newCode())).status, 403, file);
  assert.strictEqual((await get('press', { method: 'POST', body: '{}' }, newCode())).status, 403); assert.strictEqual((await fetch(base)).status, 404); assert.strictEqual((await fetch(base + 'favicon.ico')).status, 404);
  const home = await get(''); assert.deepStrictEqual([home.status, home.headers.get('location')], [302, 'phone.html?deck=phone&lang=it']);
  const page = await get('phone.html'); assert.strictEqual(page.status, 200); assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
  for (const [, file] of (await page.text()).matchAll(/(?:src|href)="([^"]+)"/g)) assert.strictEqual((await get(file)).status, 200, file);
  for (const file of ['main.js', 'index.html', 'config.json', '../main.js', '..%2fmain.js', 'media/../config.json', 'constructor']) assert.strictEqual((await fetch(`${base}${phone.code}/${file}`)).status, 404, file);
  const a = await join(), old = phone.code; phone.renew(newCode()); assert.strictEqual(await a.until('x'), null);
  assert.strictEqual((await get('ping', {}, old)).status, 403); assert.strictEqual((await get('ping')).status, 204); assert.strictEqual(await press({ id: a.id, profile: 'a', page: 'root', i: 0 }), 409); assert.deepStrictEqual(done.pressed, []);
  const b = await join(); phone.stop(); assert.strictEqual(await b.until('x'), null); await assert.rejects(get('ping')); assert.strictEqual(phone.running, false);
  await phone.start(phone.code, { host: '127.0.0.1', port: phone.port }); assert.strictEqual((await get('ping')).status, 204); // same address as before
  const { phone: other } = await phoneBench(t); other.stop(); await assert.rejects(other.start(newCode(), { host: '127.0.0.1', port: phone.port }), /already used/); assert.strictEqual(other.running, false);
});
test('phone: too many wrong codes block that address; only private addresses get in', async (t) => {
  const { newCode, isLan } = require('../core/phone'), { get } = await phoneBench(t), codes = [];
  for (let i = 0; i < 22; i++) codes.push((await get('ping', {}, newCode())).status);
  assert.deepStrictEqual([codes[0], codes[19], codes[20]], [403, 403, 429]); assert.strictEqual((await get('ping')).status, 429);
  assert.deepStrictEqual(['192.168.1.5', '10.1.2.3', '172.20.0.1', '127.0.0.1', '8.8.8.8', '172.32.0.1', '100.64.0.1', '2a01::1', undefined].map(isLan), [true, true, true, true, false, false, false, false, false]);
});
test('phone: sees how the keys look, never what they do nor the rest of the configuration', async (t) => {
  const { phone, cfg, get, join, done } = await phoneBench(t), a = await join();
  assert.ok(!JSON.stringify(a.cfg).includes('SECRET')); assert.strictEqual(a.cfg.profiles.length, 1);
  const k = a.cfg.profiles[0].pages.root.keys[0]; assert.deepStrictEqual([k.title, k.state, k.alt.title, k.alt.icon, k.actions.length], ['Run', 1, 'Off', 'i:mute', 1]);
  const img = await get(k.icon); assert.deepStrictEqual([img.headers.get('content-type'), await img.text()], ['image/png', 'PNG']);
  assert.deepStrictEqual([done.phones, done.need], [1, ['gpu', 'spotify']]);
  phone.send('live', { cpu: 5, vol: 30, fg: 'SECRET', app: { path: 'SECRET' } }); assert.deepStrictEqual(await a.until('live'), { cpu: 5, vol: 30 });
  phone.send('usage', 'SECRET'); phone.sync(); // not for phones; nothing changed
  phone.send('spotify', { app: true, title: 'Song', cover: 'icons/other.png' }); const sp = await a.until('spotify'); assert.strictEqual(await (await get(sp.cover)).text(), 'NO');
  assert.deepStrictEqual(a.got, []);
  cfg.activeProfile = 'b'; phone.sync(); const b = await a.until('cfg'); assert.strictEqual(b.activeProfile, 'b'); assert.deepStrictEqual(done.need, []);
  assert.strictEqual((await get(k.icon)).status, 404); assert.strictEqual((await get(b.profiles[0].pages.root.keys[0].icon)).status, 200); // only the pictures in use
});
test('phone: presses only keys that are there, messages go back to who pressed', async (t) => {
  const { phone, cfg, press, join, get, done } = await phoneBench(t), a = await join(), b = await join(), key = { id: a.id, profile: 'a', page: 'root', i: 0 };
  assert.strictEqual(await press(key), 204); assert.deepStrictEqual(done.pressed, [{ page: 'root', i: 0, twice: false, phone: a.id }]);
  for (const bad of [{ id: 99 }, { profile: 'b' }, { page: 'x' }, { page: '__proto__' }, { i: 9 }, { i: '0' }, { i: 'constructor' }]) assert.strictEqual(await press({ ...key, ...bad }), 409, JSON.stringify(bad));
  assert.strictEqual(await press({ ...key, cmd: 'next' }), 400); assert.strictEqual(await press({ ...key, i: 2, cmd: 'rm' }), 400); assert.strictEqual(await press({ ...key, i: 2, cmd: 'next' }), 204);
  for (const body of ['', 'null', '{', '5', 'x'.repeat(500)]) assert.strictEqual((await get('press', { method: 'POST', body })).status, 400);
  await assert.rejects(get('press', { method: 'POST', body: 'x'.repeat(5000) }));
  assert.deepStrictEqual([done.pressed.length, done.spotify], [1, ['next']]);
  phone.send('nav', { type: 'folder', id: 'f' }, a.id); phone.send('toast', { msg: 'hi' }); assert.deepStrictEqual(await b.until('toast'), { msg: 'hi' }); assert.deepStrictEqual([(await a.until('nav')).id, b.got], ['f', []]);
  const flood = []; for (let i = 0; i < 40; i++) flood.push(await press({ ...key, id: b.id })); assert.ok(flood.includes(429) && flood[0] === 204);
  cfg.activeProfile = 'b'; assert.strictEqual(await press({ ...key, id: b.id }) === 204, false); // the phone was still looking at the other profile
});
test('phone: QR code identical to the one of a known library (python qrcode 8.2)', () => {
  const { qrMatrix, qrSvg } = require('../core/qr'), sha = (s) => require('crypto').createHash('sha256').update(s).digest('hex'), url = 'http://192.168.1.74:8787/AbCdEfGhIjKlMnOpQrStUv/';
  assert.strictEqual(sha(qrMatrix(url).map((r) => r.join('')).join('\n')), '3579ef7d4b4733c27e8f113cbf7ece341d2251e47a8378f0fcca89a6cdff1178');
  assert.match(qrSvg('http://255.255.255.255:65535/' + 'x'.repeat(23)), /^<svg /); assert.throws(() => qrMatrix('x'.repeat(79)));
});
