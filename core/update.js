// New versions: asks GitHub for the latest release and downloads the portable exe.
// The exe in use cannot be replaced nor renamed: its launcher keeps it locked until the app is closed. So the new one waits
// next to it as "<exe>.1.3.0.new" (there = already checked) and a small script swaps them as soon as the app quits.
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { tr } = require('../renderer/i18n');

const REPO = 'GuZe96/DeckForge';
const RELEASES = `https://github.com/${REPO}/releases/latest`;
const ASSET = 'DeckForge-portable.exe';

function newer(a, b) {
  const n = (v) => String(v).replace(/^v/, '').split(/[.-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0), x = n(a), y = n(b);
  const i = x.findIndex((v, k) => v !== y[k]); return i >= 0 && x[i] > y[i];
}
// { version, url, sha256 }; url and sha256 are missing if the release has no verifiable exe.
// null = nothing new, or GitHub not reachable: not an error worth showing
async function checkUpdate(current, get = fetch) {
  try {
    const r = await get(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'DeckForge' }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const { tag_name: tag, assets = [] } = await r.json(); if (!tag || !newer(tag, current)) return null;
    const exe = /^v?\d+\.\d+\.\d+$/.test(tag) && assets.find((a) => a.name === ASSET), sha = exe && /^sha256:([0-9a-f]{64})$/i.exec(exe.digest || '');
    return { version: String(tag).replace(/^v/, ''), ...(sha && { url: exe.browser_download_url, sha256: sha[1].toLowerCase() }) };
  } catch { return null; }
}

const hashOf = (file) => new Promise((resolve, reject) => {
  const h = createHash('sha256'); fs.createReadStream(file).on('error', reject).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex')));
});
async function downloadUpdate({ version, url, sha256 }, exe, download) {
  const tmp = exe + '.download', ready = `${exe}.${version}.new`; if (fs.existsSync(ready)) return;
  try {
    await download(url, tmp);
    if (await hashOf(tmp) !== sha256) throw new Error(tr('the downloaded file is damaged'));
    fs.renameSync(tmp, ready);
  } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}
// Version waiting next to the exe, or null. One that is not newer (the exe was replaced by hand) is deleted
function pendingUpdate(exe, current) {
  const base = path.basename(exe) + '.'; let found = null;
  for (const f of fs.readdirSync(path.dirname(exe))) {
    const m = f.startsWith(base) && /^(\d+\.\d+\.\d+)\.new$/.exec(f.slice(base.length)); if (!m) continue;
    if (newer(m[1], found || current)) found = m[1]; else fs.rmSync(path.join(path.dirname(exe), f), { force: true });
  }
  return found;
}
// PowerShell: waits up to a minute for the exe to be free, swaps it, keeps the previous one as .old; args = start it again.
// If the swap fails the exe stays as it was
function swapScript(exe, version, args) {
  const q = (s) => `'${s.replace(/['\u2018-\u201b]/g, '$&$&')}'`; // PowerShell also takes curly quotes as the end of the text
  return `$e = ${q(exe)}; $n = ${q(`${exe}.${version}.new`)}; $o = "$e.old"
for ($i = 0; $i -lt 120 -and [IO.File]::Exists($n); $i++) {
  try { [IO.File]::Replace($n, $e, $o) } catch { if (-not [IO.File]::Exists($e) -and [IO.File]::Exists($o)) { [IO.File]::Move($o, $e) }; Start-Sleep -Milliseconds 500 }
}` + (args ? `\n[void][Diagnostics.Process]::Start($e, ${q(args.join(' '))})` : '');
}

module.exports = { newer, checkUpdate, downloadUpdate, pendingUpdate, swapScript, RELEASES };
