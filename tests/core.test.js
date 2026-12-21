const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const Registry = require('../core/registry');
const { runKey } = require('../core/executor');
const sys = require('../core/system');

const reg = new Registry();
reg.loadDir(path.join(__dirname, '..', 'plugins'), { sys });

test('plugin standard caricati', () => {
  for (const id of ['open-app', 'open-url', 'play-sound', 'hotkey', 'delay', 'folder', 'vol-up']) assert.ok(reg.get(id), id);
  assert.ok(reg.describe().every((a) => !('execute' in a)));
});
test('multi-action in sequenza + toggle', async () => {
  const log = [];
  reg.register({ id: 't', name: 't', execute: async (s) => log.push(s.n) });
  const ctx = { emit: () => {}, sleep: sys.sleep };
  await runKey({ actions: [{ type: 't', settings: { n: 1 } }, { type: 't', settings: { n: 2 } }] }, reg, ctx);
  await runKey({ toggle: true, state: 1, actions: [{ type: 't', settings: { n: 9 } }], alt: { actions: [{ type: 't', settings: { n: 3 } }] } }, reg, ctx);
  assert.deepStrictEqual(log, [1, 2, 3]);
});
test('conversione scorciatoie', () => {
  assert.deepStrictEqual(sys.toVKs('ctrl+shift+s'), [0x11, 0x10, 0x53]);
  assert.deepStrictEqual(sys.toVKs('win+d'), [0x5b, 0x44]);
  assert.throws(() => sys.toVKs('ctrl+pippo'));
});
test('backup: al massimo uno ogni 10 minuti anche se il file originale è vecchio', (t) => {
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
test('condizioni: fascia oltre mezzanotte, soglia CPU 0, nome app esatto', async () => {
  const { evalCond } = require('../core/cond');
  const at = (h) => new Date(2026, 0, 1, h, 0);
  const night = { cond: 'time', value: '22:00-06:00' };
  assert.deepStrictEqual(await Promise.all([23, 5, 6, 12].map((h) => evalCond(night, {}, null, at(h)))), [true, true, false, false]);
  assert.strictEqual(await evalCond({ cond: 'cpu', value: '0' }, { cpu: 5 }), true);
  assert.strictEqual(await evalCond({ cond: 'cpu', value: '' }, { cpu: 50 }), false);
  assert.strictEqual(await evalCond({ cond: 'fg', value: 'code' }, { fg: 'vscode' }), false);
  assert.strictEqual(await evalCond({ cond: 'fg', value: 'chrome, Code.exe' }, { fg: 'Code' }), true);
});
test('registrazione tasti: ogni nome prodotto viene premuto come lo stesso tasto', () => {
  const { KEY_NAMES, comboFromEvent } = require('../renderer/keys');
  for (const code of Object.keys(KEY_NAMES).map(Number)) assert.deepStrictEqual(sys.toVKs(comboFromEvent({ keyCode: code })), [code], KEY_NAMES[code]);
  assert.strictEqual(comboFromEvent({ keyCode: 34, ctrlKey: true, shiftKey: true }), 'ctrl+shift+pagedown');
  assert.strictEqual(comboFromEvent({ keyCode: 17, ctrlKey: true }), null);
  assert.deepStrictEqual(sys.toVKs('PgDn'), [0x22]);
});

test('soundboard: scelta dei dispositivi', () => {
  const { pickDevices } = require('../renderer/sound.js');
  const d = (kind, deviceId, label) => ({ kind, deviceId, label });
  const list = [d('audiooutput', 'default', 'Default - Cuffie'), d('audiooutput', 'h', 'Cuffie'),
    d('audiooutput', 'x', 'CABLE In 16ch (VB-Audio Virtual Cable)'), d('audiooutput', 'c', 'CABLE Input (VB-Audio Virtual Cable)'), d('audioinput', 'm', 'Microfono')];
  const auto = pickDevices(list, {});
  assert.deepStrictEqual([auto.hp, auto.cable.deviceId, auto.mic], [null, 'c', null]);
  assert.strictEqual(pickDevices(list, { cableDevice: 'off' }).cable, null);
  assert.strictEqual(pickDevices(list, { hpDevice: 'Scollegato' }).hp, null);
  assert.strictEqual(pickDevices(list, { micDevice: 'Microfono' }).mic.deviceId, 'm');
  // se le cuffie (scelte o predefinite) sono il cavo, niente doppione
  assert.strictEqual(pickDevices(list, { hpDevice: list[3].label }).cable, null);
  assert.strictEqual(pickDevices([d('audiooutput', 'default', 'Default - ' + list[3].label), list[3]], {}).cable, null);
});

test('soundboard: play, stop, un solo avviso, muto e anello', async () => {
  const handlers = {}, audios = [], toasts = [], tracks = [];
  const cable = { kind: 'audiooutput', deviceId: 'c', label: 'CABLE Input (VB)' };
  let micLabel = 'Microfono';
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
    deck: { on: (ch, f) => { handlers[ch] = f; } }, S: { cfg: { settings } }, DECK_WIN: false, toast: (m) => toasts.push(m), window: {},
  };
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../renderer/sound.js'), 'utf8'), sandbox);
  const tick = () => new Promise((r) => setImmediate(r));
  const play = async (o) => { handlers['audio:play']({ src: 'a.mp3', volume: 1, volumeMic: 1, mode: 'toggle', ...o }); await tick(); };
  const on = () => audios.filter((a) => a.playing).length;

  await play(); assert.strictEqual(on(), 2);
  await play(); assert.strictEqual(on(), 0); // secondo click = stop
  await play({ mode: 'restart' }); await play({ mode: 'restart' }); assert.strictEqual(on(), 2);
  handlers['audio:stop'](); assert.strictEqual(on(), 0);
  await play({ volumeMic: 0 }); assert.strictEqual(on(), 1);
  assert.strictEqual(audios.at(-1).src, undefined); // il lettore del cavo non scarica
  audios.slice(-2).forEach((a) => a.on.error()); assert.strictEqual(toasts.length, 1);

  settings.micPass = true;
  handlers.live({ mic: true }); await sandbox.window.routeMic();
  assert.strictEqual(tracks[0].enabled, false); // già muto quando si apre
  handlers.live({ mic: null }); assert.strictEqual(tracks[0].enabled, false);
  handlers.live({ mic: false }); assert.strictEqual(tracks[0].enabled, true);
  micLabel = 'CABLE Output (VB)'; await sandbox.window.routeMic(true);
  assert.strictEqual(tracks[1].stopped, true); assert.match(toasts.at(-1), /microfono vero/);
});

const fs = require('fs');
const os = require('os');
const tmpDir = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dk prova-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('config rovinata: copia da parte, mai un crash', (t) => {
  const { Store, defaultConfig } = require('../core/store');
  const broken = (d) => fs.readdirSync(d).filter((f) => f.startsWith('config.broken-'));
  for (const text of ['{rotto', '', 'null', '{}', '{"profiles":[]}', '{"profiles":[{"name":"x"}]}']) {
    const d = tmpDir(t), file = path.join(d, 'config.json'); fs.writeFileSync(file, text);
    assert.strictEqual(new Store(file).load().profiles[0].id, 'p1', text);
    assert.strictEqual(fs.readFileSync(path.join(d, broken(d)[0]), 'utf8'), text);
  }
  const d = tmpDir(t), file = path.join(d, 'config.json'), good = defaultConfig(); good.profiles[0].name = 'Mio';
  fs.writeFileSync(file, '﻿' + JSON.stringify(good)); // salvato con il Blocco note
  assert.strictEqual(new Store(file).load().profiles[0].name, 'Mio');
  assert.deepStrictEqual(broken(d), []);
  good.profiles.push({ name: 'importato male' }); fs.writeFileSync(file, JSON.stringify(good));
  assert.strictEqual(new Store(file).load().profiles.length, 1);
  assert.strictEqual(broken(d).length, 1);
});

test('backup: niente copie identiche', (t) => {
  const { Store, defaultConfig } = require('../core/store');
  const s = new Store(path.join(tmpDir(t), 'config.json'));
  s.save(defaultConfig()); s.backup(true); s.backup(true);
  assert.strictEqual(s.listBackups().length, 1);
});

test('importazione profili', () => {
  const { readImport, defaultConfig } = require('../core/store');
  const cfg = defaultConfig(), p = cfg.profiles[0];
  assert.strictEqual(readImport(p).profiles.length, 1);
  assert.strictEqual(readImport({ name: 'Tutto', profiles: [p, p], settings: {} }).profiles.length, 2);
  assert.ok(readImport(p).risky.some((r) => r === 'open-app: notepad.exe'));
  for (const bad of [null, {}, [], { name: 'x', profiles: [] }, { ...p, pages: {} }]) assert.throws(() => readImport(bad), /non valido/);
  for (const source of ['\\\\server\\a.mp3', '//server/a.mp3', 'file://server/a.mp3', 'file:////server/a.mp3']) {
    const q = defaultConfig().profiles[0];
    q.pages.root.keys[1].alt = { actions: [{ type: 'play-sound', settings: { source } }] };
    assert.throws(() => readImport(q), /percorso di rete/, source);
  }
});

test('comandi e programmi con spazi e virgolette', async (t) => {
  const d = tmpDir(t), out = path.join(d, 'out.txt');
  await sys.run(`echo ciao> "${out}"`, { wait: true });
  assert.strictEqual(fs.readFileSync(out, 'utf8').trim(), 'ciao');
  const bat = path.join(d, 'a b.bat'); fs.writeFileSync(bat, '@echo %~1> "%~dp0bat.txt"\r\n');
  await sys.launch(`"${bat}"`, ['due parole'], { hidden: true });
  const res = path.join(d, 'bat.txt');
  for (let i = 0; i < 100 && !(fs.existsSync(res) && fs.statSync(res).size); i++) await sys.sleep(100);
  assert.strictEqual(fs.readFileSync(res, 'utf8').trim(), 'due parole');
});

test('download: completo, troncato, fermo', async (t) => {
  const http = require('http');
  const srv = http.createServer((q, r) => {
    r.writeHead(200, { 'Content-Length': 10 });
    if (q.url === '/ok') r.end('0123456789');
    else if (q.url === '/cut') { r.write('012'); setTimeout(() => r.destroy(), 50); }
    else r.write('012'); // non finisce mai
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  const d = tmpDir(t), url = (p) => `http://127.0.0.1:${srv.address().port}${p}`, opts = { get: http.get, timeout: 500 };
  await sys.download(url('/ok'), path.join(d, 'ok'), null, 5, opts);
  for (const p of ['/cut', '/stall']) await assert.rejects(sys.download(url(p), path.join(d, 'x'), null, 5, opts), p);
  assert.deepStrictEqual(fs.readdirSync(d), ['ok']);
});

test('microfono senza PowerShell: errore visibile; plugin con funzioni in più: inviabile', () => {
  const Live = require('../core/live');
  assert.throws(() => new Live().cmd('mic-mute'), /non disponibile/);
  const r = new Registry(); r.register({ id: 'x', execute() {}, extra() {} });
  assert.doesNotThrow(() => structuredClone(r.describe()));
});

test('tasto temperature: attesa, sensore assente, valori e soglie', () => {
  const handlers = {};
  const sandbox = { deck: { on: (ch, f) => { handlers[ch] = f; }, statsStart() {} }, document: { querySelectorAll: () => [] } };
  require('node:vm').runInNewContext(fs.readFileSync(require.resolve('../renderer/meters.js'), 'utf8') + ';this.t = { temps, tempLevel, HIST };', sandbox);
  const { temps, tempLevel, HIST } = sandbox.t;
  const shown = () => temps().map((t) => `${t.name} ${t.text}`).join(' ');
  assert.strictEqual(shown(), 'CPU … GPU …');
  handlers.stats({ cpu: { temp: null }, gpu: null }); assert.strictEqual(shown(), 'CPU — GPU —');
  handlers.stats({ cpu: { temp: 71.6 }, gpu: { temp: 0 } }); assert.strictEqual(shown(), 'CPU 72°C GPU 0°C');
  handlers.stats({ cpu: { temp: null }, gpu: { temp: 40 } }); assert.strictEqual(shown(), 'CPU — GPU 40°C'); // sensore sparito: niente valore vecchio
  assert.deepStrictEqual([[...HIST.tcpu], [...HIST.tgpu]], [[71.6], [0, 40]]);
  assert.deepStrictEqual([null, 69, 70, 85].map(tempLevel), ['', '', 'warn', 'crit']);
});

test('argomenti: --nome="a b" resta intero', () => {
  assert.deepStrictEqual(sys.parseArgs('--profile-directory="Profile 1" "C:\\a b\\c.txt" -x'), ['--profile-directory=Profile 1', 'C:\\a b\\c.txt', '-x']);
  assert.deepStrictEqual(sys.parseArgs(undefined), []);
});

test('comandi: PowerShell senza attesa, più righe, codice di uscita, programmi con argomenti', async (t) => {
  const d = tmpDir(t), f = (n) => path.join(d, n), ready = async (n) => { for (let i = 0; i < 100 && !(fs.existsSync(f(n)) && fs.statSync(f(n)).size); i++) await sys.sleep(100); return fs.readFileSync(f(n), 'utf8').trim(); };
  await sys.run(`Set-Content '${f('ps.txt')}' "a & b"`, { shell: 'powershell' });
  assert.strictEqual(await ready('ps.txt'), 'a & b');
  await sys.run(`echo uno> "${f('1.txt')}"\necho "due & tre"> "${f('2.txt')}"`, { wait: true });
  assert.strictEqual(await ready('2.txt'), '"due & tre"');
  await assert.rejects(sys.run('exit 3', { wait: true }), /codice 3/);
  await assert.rejects(sys.run('exit 3', { wait: true, shell: 'powershell' }), /codice 3/);
  await sys.launch('powershell.exe', ['-NoProfile', '-Command', `Set-Content '${f('l.txt')}' ciao`], { hidden: true });
  assert.strictEqual(await ready('l.txt'), 'ciao');
});

test('importazione: scorciatoie, testo e programmi installati chiedono conferma; griglie enormi rifiutate', () => {
  const { readImport, defaultConfig } = require('../core/store');
  const p = defaultConfig().profiles[0], one = (type, settings) => { const q = structuredClone(p); q.pages = { root: { name: 'Home', keys: { 0: { actions: [{ type, settings }] } } } }; return readImport(q).risky; };
  for (const [type, s] of [['hotkey', { keys: 'win+r' }], ['write-text', { text: 'calc' }], ['d-mute', { keys: 'win+r' }], ['open-installed', { appId: 'X' }], ['obs-stream', { op: 'Start' }]]) assert.strictEqual(one(type, s).length, 1, type);
  for (const [type, s] of [['delay', { ms: 5 }], ['vol-up', { steps: 5 }], ['folder', { name: 'x', folderId: 'y' }]]) assert.strictEqual(one(type, s).length, 0, type);
  assert.throws(() => readImport({ ...p, cols: 1e6 }), /non valido/);
});

test('backup: gli interruttori non cancellano la storia; un file rovinato non diventa un backup', (t) => {
  const { Store, defaultConfig } = require('../core/store');
  const d = tmpDir(t), s = new Store(path.join(d, 'config.json')), RealDate = Date; let now = new RealDate(2026, 11, 18, 9).getTime();
  t.after(() => { global.Date = RealDate; });
  global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
  const cfg = defaultConfig(); cfg.profiles[0].name = 'IERI'; s.save(cfg);
  for (let i = 0; i < 300; i++) { now += 15 * 60000; if (i === 60) cfg.profiles[0].name = 'OGGI'; cfg.profiles[0].pages.root.keys[1].state = i % 2; s.save(cfg); }
  const list = s.listBackups(), text = (f) => fs.readFileSync(path.join(d, 'backups', f), 'utf8');
  assert.ok(list.length <= 26, String(list.length)); assert.ok(list.some((f) => text(f).includes('IERI')));
  fs.writeFileSync(s.file, Buffer.alloc(3000)); now += 15 * 60000; s.load();
  assert.ok(s.listBackups().every((f) => JSON.parse(text(f)))); // nessuna copia del file di zeri
});

test('ripristino: scarta i profili rovinati e completa le impostazioni', (t) => {
  const { Store, defaultConfig } = require('../core/store');
  const d = tmpDir(t), s = new Store(path.join(d, 'config.json')); s.save(defaultConfig()); s.backup(true);
  const old = defaultConfig(); old.profiles.push({ name: 'rotto' }); delete old.settings;
  fs.writeFileSync(path.join(d, 'backups', 'config-20200101-000000.json'), JSON.stringify(old)); s.restore('config-20200101-000000.json');
  assert.strictEqual(s.cfg.profiles.length, 1); assert.strictEqual(s.cfg.settings.brightness, 100);
});

test('config illeggibile per un errore del disco: non viene sostituita con quella di fabbrica', (t) => {
  const { Store, defaultConfig } = require('../core/store'); const s = new Store(path.join(tmpDir(t), 'config.json')), cfg = defaultConfig(), read = fs.readFileSync;
  cfg.profiles[0].name = 'MIO'; s.save(cfg);
  fs.readFileSync = () => { throw Object.assign(new Error('occupato'), { code: 'EBUSY' }); };
  try { assert.throws(() => new Store(s.file).load(), /occupato/); } finally { fs.readFileSync = read; }
  assert.match(read(s.file, 'utf8'), /MIO/);
});

test('registrazione tasti che dipendono dal layout (ò à è ù)', () => {
  const { comboFromEvent } = require('../renderer/keys');
  const c = comboFromEvent({ keyCode: 192, ctrlKey: true }); assert.strictEqual(c, 'ctrl+vk192'); assert.deepStrictEqual(sys.toVKs(c), [0x11, 192]);
});

test('config rovinata: riparte dall\'ultimo backup valido e lo dice', (t) => {
  const { Store, defaultConfig } = require('../core/store');
  const d = tmpDir(t), s = new Store(path.join(d, 'config.json')), cfg = defaultConfig(); cfg.profiles[0].name = 'MIO'; s.save(cfg); s.backup(true);
  fs.writeFileSync(path.join(d, 'backups', 'config-29990101-000000.json'), Buffer.alloc(50)); // il più recente è rovinato anche lui
  fs.writeFileSync(s.file, Buffer.alloc(3000));
  const n = new Store(s.file); assert.strictEqual(n.load().profiles[0].name, 'MIO'); assert.match(n.notice, /ho ripreso il backup del \d\d\/\d\d\/\d{4}/);
  assert.match(fs.readFileSync(s.file, 'utf8'), /MIO/);
  assert.strictEqual(new Store(s.file).load() && n.notice !== '' && new Store(s.file).notice, '');
});

test('esportazione completa: suoni e icone tornano al loro posto senza sostituire file diversi', (t) => {
  const { pack, unpack } = require('../core/bundle');
  const a = tmpDir(t), b = tmpDir(t); for (const x of ['sounds', 'icons']) fs.mkdirSync(path.join(a, x)); fs.mkdirSync(path.join(b, 'sounds'));
  fs.writeFileSync(path.join(a, 'sounds', 'ciao.mp3'), 'AAA'); fs.writeFileSync(path.join(a, 'icons', 'x.png'), 'PNG'); fs.writeFileSync(path.join(a, 'sounds', 'altro.mp3'), 'NO');
  const profiles = [{ icon: 'icons/x.png', actions: [{ settings: { source: 'sounds/ciao.mp3' } }, { settings: { source: 'sounds/manca.mp3' } }] }];
  const out = JSON.parse(JSON.stringify(pack({ name: 'x', profiles }, a)));
  assert.deepStrictEqual(Object.keys(out.files).sort(), ['icons/x.png', 'sounds/ciao.mp3']); // solo quelli usati
  fs.writeFileSync(path.join(b, 'sounds', 'ciao.mp3'), 'DIVERSO');
  const got = unpack(out.profiles, out.files, b);
  assert.deepStrictEqual(got[0].actions.map((x) => x.settings.source), ['sounds/ciao-1.mp3', 'sounds/manca.mp3']); assert.strictEqual(got[0].icon, 'icons/x.png');
  assert.strictEqual(fs.readFileSync(path.join(b, 'sounds', 'ciao.mp3'), 'utf8'), 'DIVERSO'); assert.strictEqual(fs.readFileSync(path.join(b, 'sounds', 'ciao-1.mp3'), 'utf8'), 'AAA');
  unpack(out.profiles, { 'sounds/ciao.mp3': Buffer.from('DIVERSO').toString('base64') }, b); assert.strictEqual(fs.readdirSync(path.join(b, 'sounds')).length, 2); // identico: niente doppioni
  // nomi ostili: niente file fuori dalle due cartelle, niente programmi
  for (const n of ['sounds/../fuori.mp3', 'sounds\\..\\fuori.mp3', '../fuori.mp3', 'plugins/x/index.js', 'sounds/x.exe', 'sounds/a/b.mp3', 'C:/x.mp3']) unpack([{ s: n }], { [n]: 'QUFB' }, b);
  assert.deepStrictEqual(fs.readdirSync(b).sort(), ['icons', 'sounds']); assert.strictEqual(fs.readdirSync(path.join(b, 'sounds')).length, 2); assert.ok(!fs.existsSync(path.join(b, '..', 'fuori.mp3')));
  assert.deepStrictEqual(unpack(profiles, undefined, b), profiles); // esportazioni vecchie, senza file
});

test('scorciatoie globali: formato di Electron, mai una lettera da sola', () => {
  const { toAccelerator } = require('../core/accel');
  for (const [a, b] of [['ctrl+alt+1', 'ctrl+alt+1'], ['Ctrl+Alt+D', 'ctrl+alt+d'], ['win+shift+pagedown', 'Super+shift+pagedown'], ['f13', 'f13'], ['num5', 'num5'], ['ctrl+nummultiply', 'ctrl+nummult'], ['', null], ['a', null], ['shift+a', null], ['ctrl+alt', null], ['ctrl+a+b', null], ['enter', null]]) assert.strictEqual(toAccelerator(a), b, a);
});

test('scrivi testo: gli appunti tornano come prima', async () => {
  const { makePaste } = require('../core/paste'); let clip = { text: 'MIO', html: '<b>MIO</b>' }; const pasted = [];
  const cb = { readText: () => clip.text || '', readHTML: () => clip.html || '', readRTF: () => '', readImage: () => ({ isEmpty: () => true }), writeText: (x) => { clip = { text: x }; }, write: (x) => { clip = { ...x }; }, clear: () => { clip = {}; } };
  const paste = makePaste(cb, async () => { await sys.sleep(20); pasted.push(clip.text); }, 60);
  await paste('uno\ndue'); await paste('tre'); assert.deepStrictEqual(pasted, ['uno\ndue', 'tre']);
  await sys.sleep(150); assert.deepStrictEqual(clip, { text: 'MIO', html: '<b>MIO</b>' });
  await Promise.all([paste('A'), paste('B')]); assert.deepStrictEqual(pasted.slice(2), ['A', 'B']); await sys.sleep(150); assert.strictEqual(clip.text, 'MIO'); // premuti insieme
  clip = {}; await paste('segreto'); await sys.sleep(150); assert.deepStrictEqual(clip, {}); // erano vuoti
  await paste('x'); clip = { text: 'copiato ora' }; await sys.sleep(150); assert.strictEqual(clip.text, 'copiato ora');
  clip = { text: 'MIO' }; await assert.rejects(makePaste(cb, async () => { throw new Error('no'); }, 60)('y')); await sys.sleep(150); assert.strictEqual(clip.text, 'MIO');
});

test('nuova versione: confronto e silenzio se GitHub non risponde', async () => {
  const { newer, checkUpdate } = require('../core/update');
  assert.deepStrictEqual([['1.10.0', '1.9.9'], ['v2.0', '1.9'], ['1.0.0', '1.0.0'], ['1.0.0', '1.1.0'], ['boh', '1.0.0']].map(([a, b]) => newer(a, b)), [true, true, false, false, false]);
  const reply = (ok, tag) => async () => ({ ok, json: async () => ({ tag_name: tag }) });
  assert.strictEqual(await checkUpdate('1.0.0', reply(true, 'v1.2.0')), '1.2.0');
  assert.strictEqual(await checkUpdate('1.2.0', reply(true, 'v1.2.0')), null); assert.strictEqual(await checkUpdate('1.0.0', reply(false)), null);
  assert.strictEqual(await checkUpdate('1.0.0', async () => { throw new Error('rete'); }), null);
});

test('profilo automatico: va, torna a quello di prima, rispetta un cambio a mano', () => {
  const { autoProfile } = require('../core/cond'); const P = [{ id: 'casa' }, { id: 'ps', autoApp: 'photoshop' }, { id: 'code', autoApp: 'Code.exe, vim' }];
  let active = 'casa', auto = null; const fg = (app) => { const r = autoProfile(P, active, app, auto); auto = r.auto; if (r.go) active = r.go; return active; };
  assert.deepStrictEqual(['Photoshop', 'Code', 'explorer', 'chrome'].map(fg), ['ps', 'code', 'casa', 'casa']);
  fg('Photoshop'); active = 'code'; assert.strictEqual(fg('explorer'), 'code'); // scelto a mano: resta
  active = 'ps'; auto = null; fg('Photoshop'); assert.strictEqual(fg('explorer'), 'ps'); // era già attivo
});

test('plugin con errore: gli altri si caricano e il motivo resta leggibile', (t) => {
  const d = tmpDir(t); for (const [n, code] of [['rotto', 'throw new Error("manca X")'], ['buono', 'module.exports = (api) => api.registerAction({ id: "b", execute() {} })']]) { fs.mkdirSync(path.join(d, n)); fs.writeFileSync(path.join(d, n, 'index.js'), code); }
  const r = new Registry(), err = console.error; console.error = () => {}; try { assert.deepStrictEqual(r.loadDir(d, {}), ['buono']); } finally { console.error = err; }
  assert.deepStrictEqual(r.errors, [{ name: 'rotto', message: 'manca X' }]);
});

// OBS finto: server WebSocket minimo con lo stesso scambio di obs-websocket 5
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
      if (m.op === 6) send(7, { requestStatus: m.d.requestData.sceneName === 'Boh' ? { result: false, code: 600, comment: 'No source was found' } : { result: true, code: 100 }, responseData: { obsVersion: '31' } });
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); t.after(() => { socks.forEach((x) => x.destroy()); srv.close(); });
  return { got, address: `127.0.0.1:${srv.address().port}` };
}
test('OBS: comando, password giusta e sbagliata, errori leggibili', async (t) => {
  const { obsRequest } = require('../core/obs'); const open = await fakeObs(t), shut = await fakeObs(t, 'segreta');
  assert.deepStrictEqual(await obsRequest('GetVersion', {}, { address: open.address }), { obsVersion: '31' });
  await obsRequest('SetCurrentProgramScene', { sceneName: 'Gioco' }, { address: shut.address, password: 'segreta' });
  assert.deepStrictEqual(shut.got.at(-1).d, { requestType: 'SetCurrentProgramScene', requestId: '1', requestData: { sceneName: 'Gioco' } }); assert.ok(!JSON.stringify(shut.got).includes('segreta'));
  await assert.rejects(obsRequest('X', {}, { address: shut.address, password: 'no' }), /password di OBS sbagliata/);
  await assert.rejects(obsRequest('SetCurrentProgramScene', { sceneName: 'Boh' }, { address: open.address }), /No source was found/);
  await assert.rejects(obsRequest('X', {}, { address: '127.0.0.1:1' }), /non raggiungibile/);
});
