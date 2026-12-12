// Helper di sistema condivisi dai plugin (Windows).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(s) {
  const out = []; const re = /"([^"]*)"|(\S+)/g; let m;
  while ((m = re.exec(s || ''))) out.push(m[1] !== undefined ? m[1] : m[2]);
  return out;
}

// Avvia un processo staccato; risolve quando parte, rifiuta se non trovato.
function launch(file, args = [], opts = {}) {
  file = file.trim().replace(/^"(.*)"$/, '$1');
  const o = { detached: true, stdio: 'ignore', cwd: opts.cwd || undefined, windowsHide: !!opts.hidden };
  return new Promise((resolve, reject) => {
    // .bat/.cmd passano da cmd.exe (spawn diretto dà EINVAL): tutto tra virgolette
    const c = /\.(bat|cmd)$/i.test(file) ? spawn([file, ...args].map((a) => `"${a}"`).join(' '), { ...o, shell: true }) : spawn(file, args, o);
    c.once('error', reject);
    c.once('spawn', () => { c.unref(); resolve(); });
  });
}

function run(command, { hidden = true, wait = false, shell = 'cmd' } = {}) {
  const o = { detached: !wait, stdio: 'ignore', windowsHide: hidden };
  return new Promise((resolve, reject) => {
    // cmd: shell:true lascia intatte le virgolette del comando (passarlo come argomento le rovina)
    const c = shell === 'powershell' ? spawn('powershell.exe', ['-NoProfile', '-Command', command], o) : spawn(command, { ...o, shell: true });
    c.once('error', reject);
    if (wait) c.once('exit', (code) => (code ? reject(new Error(`uscita con codice ${code}`)) : resolve()));
    else c.once('spawn', () => { c.unref(); resolve(); });
  });
}

// --- Tastiera: un PowerShell persistente con keybd_event (veloce, supporta il tasto Win) ---
const VK = { ctrl: 0x11, control: 0x11, shift: 0x10, alt: 0x12, win: 0x5b, windows: 0x5b, cmd: 0x5b,
  enter: 0x0d, return: 0x0d, esc: 0x1b, escape: 0x1b, tab: 0x09, space: 0x20, backspace: 0x08, delete: 0x2e, del: 0x2e,
  insert: 0x2d, home: 0x24, end: 0x23, pageup: 0x21, pagedown: 0x22, left: 0x25, up: 0x26, right: 0x27, down: 0x28,
  printscreen: 0x2c, volumeup: 0xaf, volumedown: 0xae, mute: 0xad, playpause: 0xb3, next: 0xb0, prev: 0xb1, stop: 0xb2,
  '+': 0xbb, '-': 0xbd, ',': 0xbc, '.': 0xbe };
for (let i = 1; i <= 24; i++) VK['f' + i] = 0x6f + i;
for (let i = 0; i <= 9; i++) VK['num' + i] = 0x60 + i;
Object.assign(VK, { pgup: 0x21, pgdn: 0x22, plus: 0xbb, minus: 0xbd, comma: 0xbc, period: 0xbe,
  nummultiply: 0x6a, numadd: 0x6b, numsubtract: 0x6d, numdecimal: 0x6e, numdivide: 0x6f });

const INIT = "Add-Type -Namespace W -Name K -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte b, byte s, int f, int e);'; " +
  'function K($a){ foreach($x in $a){[W.K]::keybd_event($x,0,0,0)}; [array]::Reverse($a); foreach($x in $a){[W.K]::keybd_event($x,0,2,0)} }';
let ps = null;
function psProc() {
  if (ps && ps.exitCode === null) return ps;
  ps = spawn('powershell.exe', ['-NoProfile', '-NoLogo', '-NonInteractive', '-Command', '-'], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
  ps.stdin.on('error', () => {});
  const c = ps; c.on('error', () => { if (ps === c) ps = null; });
  ps.stdin.write(INIT + '\n');
  return ps;
}

function toVKs(combo) {
  return String(combo || '').split('+').map((t) => t.trim().toLowerCase()).filter(Boolean).map((t) => {
    if (VK[t]) return VK[t];
    if (/^[a-z0-9]$/.test(t)) return t.toUpperCase().charCodeAt(0);
    throw new Error(`Tasto sconosciuto: "${t}"`);
  });
}

// "ctrl+shift+s" → pressione combinata
async function hotkey(combo, times = 1) {
  const vks = toVKs(combo);
  if (!vks.length) throw new Error('Scorciatoia vuota');
  const p = psProc();
  if (!p.pid) throw new Error('PowerShell non disponibile'); // altrimenti i tasti si perdono in silenzio
  for (let i = 0; i < times; i++) p.stdin.write(`K @(${vks.join(',')})\n`);
  await sleep(40);
}

// Scarica un file (con redirect): arriva in .part e diventa definitivo solo se completo
function download(url, dest, onProg, redirects = 5, { get = require('https').get, timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    let stop = reject; // a risposta iniziata deve anche togliere il .part
    const req = get(url, { headers: { 'User-Agent': 'DeckForge' } }, (r) => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location) {
        r.resume();
        if (!redirects) return reject(new Error('troppi reindirizzamenti'));
        return download(new URL(r.headers.location, url).href, dest, onProg, redirects - 1, { get, timeout }).then(resolve, reject);
      }
      if (r.statusCode !== 200) { r.resume(); return reject(new Error('HTTP ' + r.statusCode)); }
      const total = +r.headers['content-length'] || 0; let got = 0; const tmp = dest + '.part';
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const f = fs.createWriteStream(tmp);
      let failed = false;
      const fail = stop = (e) => { if (failed) return; failed = true; f.once('close', () => fs.rm(tmp, { force: true }, () => reject(e))); f.destroy(); };
      r.on('data', (c) => { got += c.length; if (onProg) onProg(got, total); });
      r.on('error', fail);
      r.pipe(f);
      f.on('finish', () => {
        if (total && got !== total) return fail(new Error('download incompleto'));
        f.close(() => { try { fs.renameSync(tmp, dest); resolve(); } catch (e) { reject(e); } });
      });
      f.on('error', fail);
    });
    req.on('error', (e) => stop(e));
    req.setTimeout(timeout, () => req.destroy(new Error('tempo scaduto')));
  });
}

function dispose() { if (ps && ps.exitCode === null) ps.kill(); }

module.exports = { sleep, parseArgs, launch, run, download, hotkey, toVKs, dispose };
