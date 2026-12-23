// Deck on the phone: a small web server for the home network. The page is the one of the PC (renderer/phone.html), without the editor.
// Safety: it runs only if turned on; it answers only private addresses; the address holds a random code, checked at every request.
// The phone receives how the keys look, never what they do, and sends back only "key 5 of this page": the PC presses it.
const http = require('http');
const fs = require('fs');
const net = require('net');
const os = require('os');
const dgram = require('dgram');
const path = require('path');
const { fileURLToPath } = require('url');
const { randomBytes, timingSafeEqual, createHash } = require('crypto');
const { tr } = require('../renderer/i18n');

const PORT = 8787; // fixed: the address saved on the phone and the firewall rule depend on it
const MAX_WRONG = 20, MAX_PRESSES = 15, MAX_PHONES = 10; // wrong codes a minute per address, presses a second per phone
const UI = path.join(__dirname, '..', 'renderer');
const FILES = { 'icon.svg': path.join(UI, '..', 'assets', 'logo-small.svg') };
for (const f of ['phone.html', 'styles.css', 'de.js', 'es.js', 'fr.js', 'it.js', 'pt.js', 'i18n.js', 'icons.js', 'phone.js', 'app.js', 'spotify.js', 'meters.js']) FILES[f] = path.join(UI, f);
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', bmp: 'image/bmp' };
const HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: http: https:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" };

const lan = new net.BlockList();
for (const [ip, bits] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16], ['127.0.0.0', 8]]) lan.addSubnet(ip, bits);
const isLan = (ip) => net.isIPv4(ip || '') && lan.check(ip);

// Addresses of this PC on the home network, first the one used to go out (it only asks Windows for the route, nothing is sent)
async function lanIps() {
  const all = Object.values(os.networkInterfaces()).flat().filter((a) => !a.internal && isLan(a.address) && !a.address.startsWith('169.254.')).map((a) => a.address);
  const out = await new Promise((res) => {
    const s = dgram.createSocket('udp4'), end = (ip) => { s.close(); res(ip); };
    s.once('error', () => end('')); s.connect(53, '192.0.2.1', () => end(s.address().address));
  });
  return all.sort((a, b) => (b === out) - (a === out));
}

const newCode = () => randomBytes(16).toString('base64url'); // 22 characters
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const LOOK = ['title', 'icon', 'iconAuto', 'bg', 'fg'];
const IMG = /\.(png|jpe?g|gif|webp|svg|ico|bmp)$/i; // the same as in app.js

// What may leave the PC, channel by channel: anything not listed here does not
const OUT = {
  live: (s) => pick(s, ['cpu', 'ram', 'mic', 'muted', 'vol']),
  stats: (s) => ({ cpu: pick(s.cpu, ['temp']), gpu: s.gpu && pick(s.gpu, ['util', 'temp', 'memUsed', 'memTotal']), net: s.net }),
  spotify: (s, phone) => ({ ...pick(s, ['app', 'title', 'artist', 'status', 'pos', 'dur']), cover: phone.coverUrl(s) }),
  toast: (t) => pick(t, ['msg', 'error']),
  nav: (n) => n, hello: (h) => h, cfg: (c) => c,
};

class Phone {
  // on = { press(key), spotify(command), need(set of widgets in use), phones(how many) }
  constructor({ dataDir, version, lang, cfg, on }) {
    Object.assign(this, { dataDir, version, lang, cfg, on, code: '', server: null, port: PORT, clients: new Map(), lastId: 0, wrong: new Map(), media: new Map(), cover: [], seen: '' });
  }

  get running() { return !!this.server; }
  url(ip) { return `http://${ip}:${this.port}/${this.code}/`; }

  start(code, { host = '0.0.0.0', port = PORT } = {}) { // IPv4 only: IPv6 addresses can be reached from the Internet
    if (this.server) return Promise.resolve();
    this.code = code;
    return new Promise((resolve, reject) => {
      const s = this.server = http.createServer((req, res) => this.answer(req, res));
      s.on('connection', (c) => { if (!isLan(c.remoteAddress)) c.destroy(); });
      s.once('error', (e) => { this.server = null; reject(e.code === 'EADDRINUSE' ? new Error(tr('Port {0} is already used by another program', port)) : e); });
      s.listen(port, host, () => { this.port = s.address().port; resolve(); });
    });
  }
  stop() { const s = this.server; this.server = null; this.drop(); if (s) { s.close(); s.closeAllConnections(); } }
  renew(code) { this.code = code; this.drop(); }
  drop() { for (const c of this.clients.values()) c.res.destroy(); this.clients.clear(); }

  answer(req, res) {
    const end = (status, headers, text) => { res.writeHead(status, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8', ...headers }); res.end(text); };
    const [, code, file] = /^\/([\w-]{22})\/([\w./-]*)(?:\?.*)?$/.exec(req.url) || []; if (!code) return end(404); // icons that browsers ask for on their own
    const ip = req.socket.remoteAddress, now = Date.now(); let w = this.wrong.get(ip);
    if (!w || now - w.from > 60000) w = { from: now, n: 0 };
    if (w.n >= MAX_WRONG) return end(429);
    if (!timingSafeEqual(Buffer.from(code), Buffer.from(this.code))) { w.n++; if (this.wrong.size > 1000) this.wrong.clear(); this.wrong.set(ip, w); return end(403, {}, tr('This code is no longer valid: scan the QR again (DeckForge on the PC, Settings, Phone)')); }
    if (req.method === 'POST') return file === 'press' ? this.receive(req, end) : end(404);
    if (req.method !== 'GET') return end(405);
    if (!file) return end(302, { Location: `phone.html?deck=phone&lang=${this.lang()}` });
    if (file === 'ping') return end(204);
    if (file === 'events') return this.connect(res, end);
    const media = file.startsWith('media/') && (this.media.get(file) || (this.cover[0] === file && this.cover[1]));
    const from = media || (Object.hasOwn(FILES, file) && FILES[file]); if (!from) return end(404);
    fs.readFile(from, (e, data) => {
      if (e) return end(404);
      res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[path.extname(from).slice(1).toLowerCase()] || 'image/jpeg', ...(media && { 'Cache-Control': 'private, max-age=86400' }) }); // jpeg: covers have no extension, browsers look inside
      res.end(data);
    });
  }

  // ---------- events to the phones ----------
  connect(res, end) {
    if (this.clients.size >= MAX_PHONES) return end(503);
    const c = { id: ++this.lastId, res, from: 0, n: 0 };
    res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/event-stream' });
    this.clients.set(c.id, c);
    res.on('close', () => { this.clients.delete(c.id); this.used(); });
    const view = this.view(); this.seen = JSON.stringify(view);
    this.hello(c); this.send('cfg', view, c.id); this.used();
  }
  used() { this.on.phones(this.clients.size); this.on.need(this.clients.size ? this.widgets : new Set()); }
  // id = only that phone; without it, all of them
  send(ch, data, id) {
    if (!this.clients.size || !Object.hasOwn(OUT, ch)) return;
    const line = `data: ${JSON.stringify({ ch, data: OUT[ch](data, this), now: Date.now() })}\n\n`;
    for (const c of id ? [this.clients.get(id)] : this.clients.values()) if (c && !c.res.destroyed) { if (c.res.writableLength > 1e6) c.res.destroy(); else c.res.write(line); } // 1 MB waiting: gone without saying so
  }
  // a different language or version makes the page load again
  hello(only) { for (const c of only ? [only] : this.clients.values()) this.send('hello', { id: c.id, sig: `${this.version} ${this.lang()}` }, c.id); }
  // to be called when the configuration changes
  sync() {
    if (!this.clients.size) return;
    const view = this.view(), sig = JSON.stringify(view); if (sig === this.seen) return;
    this.seen = sig; this.send('cfg', view); this.used();
  }

  // ---------- what the phone sees ----------
  profile() { const c = this.cfg(); return c.profiles.find((p) => p.id === c.activeProfile) || c.profiles[0]; }
  // picture → address on this server; only the pictures of the active profile (and the background) can be asked for
  image(v, media) {
    if (typeof v !== 'string' || v.startsWith('i:') || !IMG.test(v) || /^https?:/i.test(v)) return v;
    let file; try { file = /^file:/i.test(v) ? fileURLToPath(v) : path.resolve(this.dataDir, v); } catch { return ''; }
    const id = `media/${createHash('sha1').update(file).digest('hex').slice(0, 16)}${path.extname(file).toLowerCase()}`;
    media.set(id, file); return id;
  }
  coverUrl(s) {
    if (!s.cover) return '';
    const id = `media/${createHash('sha1').update([s.cover, s.title, s.artist].join('|')).digest('hex').slice(0, 16)}`; // the file name repeats at every start
    this.cover = [id, path.resolve(this.dataDir, s.cover)]; return id;
  }
  view() {
    const { settings: s } = this.cfg(), p = this.profile(), media = new Map(); this.widgets = new Set();
    const look = (k) => ({ ...pick(k, LOOK), ...(k.icon && { icon: this.image(k.icon, media) }), actions: (k.actions || []).map(() => 0) }); // how many, not which: an empty key is one without actions
    const key = (k) => { if (k.widget) this.widgets.add(k.widget); return { ...look(k), ...pick(k, ['widget', 'span', 'toggle', 'state', '_acc', '_t0']), ...(k.alt && { alt: look(k.alt) }) }; };
    const pages = Object.fromEntries(Object.entries(p.pages).map(([id, g]) => [id, { name: g.name, keys: Object.fromEntries(Object.entries(g.keys).map(([i, k]) => [i, key(k)])) }]));
    const settings = { ...pick(s, ['theme', 'accent', 'bgOpacity', 'bgBlur', 'brightness']), bgImage: this.image(s.bgImage, media) };
    this.media = media;
    return { activeProfile: p.id, profiles: [{ ...pick(p, ['id', 'name', 'cols', 'rows']), pages }], settings };
  }

  // ---------- presses ----------
  receive(req, end) {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (d) => { body += d; if (body.length > 1000) req.destroy(); });
    req.on('end', () => { let d; try { d = JSON.parse(body); } catch { /* not ours */ } end(d && typeof d === 'object' ? this.press(d) : 400); });
  }
  // HTTP status. The key must be there now, in the profile the phone was looking at: after a change another one would be pressed
  press({ id, profile, page, i, cmd, twice }) {
    const c = this.clients.get(id), now = Date.now(); if (!c) return 409;
    if (now - c.from >= 1000) { c.from = now; c.n = 0; }
    if (++c.n > MAX_PRESSES) return 429;
    const p = this.profile(), keys = p.id === profile && Object.hasOwn(p.pages, page) && p.pages[page].keys;
    if (!keys || !Number.isInteger(i) || !Object.hasOwn(keys, i)) return 409;
    if (cmd === undefined) this.on.press({ page, i, twice: twice === true, phone: id });
    else if (keys[i].widget === 'spotify' && ['toggle', 'next', 'prev'].includes(cmd)) this.on.spotify(cmd);
    else return 400;
    return 204;
  }
}

module.exports = { Phone, PORT, newCode, lanIps, isLan };
