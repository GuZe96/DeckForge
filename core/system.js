// System helpers shared by the plugins (Windows).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ps = require('./ps');
const { tr } = require('../renderer/i18n');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// "a b" and --name="a b" stay a single argument
const parseArgs = (s) => (String(s || '').match(/(?:[^\s"]|"[^"]*")+/g) || []).map((a) => a.replace(/"/g, ''));

// Everything goes through "start" of cmd: it gives the program a real console (/b = hidden) and keeps it alive if the app closes.
// With a detached spawn PowerShell does not start and cmd opens windows. DK_RUN keeps cmd from interpreting quotes and & twice.
function start(line, flags, cwd) {
  return new Promise((resolve, reject) => {
    const c = spawn('cmd.exe', [`/d /v:on /s /c "start "DeckForge" ${flags} !DK_RUN! & exit !errorlevel!"`],
      { cwd, stdio: 'ignore', windowsVerbatimArguments: true, env: { ...process.env, DK_RUN: line } }); // no windowsHide: it would also hide the Windows warning "cannot find…"; Electron already hides the consoles
    c.once('error', reject);
    c.once('exit', (code) => (code ? reject(new Error(tr('exited with code {0}', code))) : resolve()));
  });
}

async function launch(file, args = [], { cwd, hidden } = {}) {
  file = file.trim().replace(/^"(.*)"$/, '$1');
  if (path.isAbsolute(file) && !fs.existsSync(file)) throw new Error(tr('File not found: {0}', file)); // otherwise Windows says it with a window of its own
  const line = [file, ...args].map((a) => (/^[\w.:\\/=-]+$/.test(a) ? a : `"${a}"`)).join(' ');
  return start(/\.(bat|cmd)$/i.test(file) ? `cmd /d /s /c "${line}"` : line, hidden ? '/b' : '', cwd);
}

function run(command, { hidden = true, wait = false, shell = 'cmd' } = {}) {
  const line = shell === 'powershell' ? `powershell -NoProfile -EncodedCommand ${Buffer.from(command, 'utf16le').toString('base64')}`
    : `cmd /d /s /c "${command.trim().split(/\s*\r?\n\s*/).join(' & ')}"`; // cmd stops at the first line
  return start(line, `${hidden ? '/b' : ''} ${wait ? '/wait' : ''}`);
}

// --- Keyboard: keybd_event from PowerShell (fast, supports the Win key) ---
const VK = { ctrl: 0x11, control: 0x11, shift: 0x10, alt: 0x12, win: 0x5b, windows: 0x5b, cmd: 0x5b,
  enter: 0x0d, return: 0x0d, esc: 0x1b, escape: 0x1b, tab: 0x09, space: 0x20, backspace: 0x08, delete: 0x2e, del: 0x2e,
  insert: 0x2d, home: 0x24, end: 0x23, pageup: 0x21, pagedown: 0x22, left: 0x25, up: 0x26, right: 0x27, down: 0x28,
  printscreen: 0x2c, volumeup: 0xaf, volumedown: 0xae, mute: 0xad, playpause: 0xb3, next: 0xb0, prev: 0xb1, stop: 0xb2,
  '+': 0xbb, '-': 0xbd, ',': 0xbc, '.': 0xbe };
for (let i = 1; i <= 24; i++) VK['f' + i] = 0x6f + i;
for (let i = 0; i <= 9; i++) VK['num' + i] = 0x60 + i;
Object.assign(VK, { pgup: 0x21, pgdn: 0x22, plus: 0xbb, minus: 0xbd, comma: 0xbc, period: 0xbe,
  nummultiply: 0x6a, numadd: 0x6b, numsubtract: 0x6d, numdecimal: 0x6e, numdivide: 0x6f });

const KEYS = String.raw`Add-Type -Namespace W -Name K -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte b, byte s, int f, int e); [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k);'
# "extended" keys: without flag 1, with Num Lock on Shift+arrows does not select
$ext = @(0x21..0x28) + 0x2d,0x2e,0x5b,0x6f
function Press($k, $up) { [W.K]::keybd_event($k, 0, $up + [int]($ext -contains $k), 0) }
foreach ($c in $q.GetConsumingEnumerable()) {
  $n, $list = $c -split ' ', 2; [int[]]$keys = $list -split ','
  # with a global shortcut the user is still holding Ctrl/Alt: they would add up to our keys
  foreach ($m in 0x10,0x11,0x12,0x5b,0x5c) { if ([W.K]::GetAsyncKeyState($m) -lt 0) { Press $m 2 } }
  for ($i = 0; $i -lt [int]$n; $i++) { foreach ($k in $keys) { Press $k 0 }; foreach ($k in $keys[-1..-$keys.Count]) { Press $k 2 } }
  Send 'ok'
}
`;
let acks = null; // who is waiting for confirmation, in order; null = helper not started yet
function keyboard() {
  if (acks) return; acks = [];
  ps.open('keys', () => KEYS, () => acks.shift()?.(), () => { acks.splice(0).forEach((f) => f(new Error(tr('PowerShell closed')))); });
}

function toVKs(combo) {
  return String(combo || '').split('+').map((t) => t.trim().toLowerCase()).filter(Boolean).map((t) => {
    if (VK[t]) return VK[t];
    if (/^vk\d{2,3}$/.test(t)) return Number(t.slice(2)); // keys that depend on the layout: ò à è ù < …
    if (/^[a-z0-9]$/.test(t)) return t.toUpperCase().charCodeAt(0);
    throw new Error(tr('Unknown key: "{0}"', t));
  });
}

// "ctrl+shift+s" → pressed together
async function hotkey(combo, times = 1) {
  const vks = toVKs(combo);
  if (!vks.length) throw new Error(tr('Empty shortcut'));
  keyboard();
  // waits for confirmation: the first start is slow and what follows (clipboard, pauses) must really come after
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(tr('PowerShell does not answer'))), 15000);
    const end = (e) => { clearTimeout(t); if (e) reject(e); else resolve(); };
    if (ps.send('keys', `${times} ${vks.join(',')}`)) acks.push(end); else end(new Error(tr('PowerShell not available, try again in a few seconds')));
  });
  await sleep(40);
}

// Downloads a file (with redirects): it arrives as .part and becomes final only if complete
function download(url, dest, onProg, redirects = 5, { get = require('https').get, timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    let stop = reject; // once the answer has started it must also remove the .part
    const req = get(url, { headers: { 'User-Agent': 'DeckForge' } }, (r) => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location) {
        r.resume();
        if (!redirects) return reject(new Error(tr('too many redirects')));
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
        if (total && got !== total) return fail(new Error(tr('incomplete download')));
        f.close(() => { try { fs.renameSync(tmp, dest); resolve(); } catch (e) { reject(e); } });
      });
      f.on('error', fail);
    });
    req.on('error', (e) => stop(e));
    req.setTimeout(timeout, () => req.destroy(new Error(tr('timed out'))));
  });
}

module.exports = { sleep, parseArgs, launch, run, download, hotkey, toVKs, keyboard };
