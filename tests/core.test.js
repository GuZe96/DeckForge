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
  assert.throws(() => new Live('.').cmd('mic-mute'), /non disponibile/);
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
