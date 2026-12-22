// New versions: asks GitHub for the latest release and, for the portable exe, puts it in place of the current one.
// Windows does not allow overwriting an exe that is running, but it allows renaming it: the new file takes its name
// and is used from the next start. The old one stays next to it as .old until then.
const fs = require('fs');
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
    const exe = assets.find((a) => a.name === ASSET), sha = exe && /^sha256:([0-9a-f]{64})$/i.exec(exe.digest || '');
    return { version: String(tag).replace(/^v/, ''), ...(sha && { url: exe.browser_download_url, sha256: sha[1].toLowerCase() }) };
  } catch { return null; }
}

const hashOf = (file) => new Promise((resolve, reject) => {
  const h = createHash('sha256'); fs.createReadStream(file).on('error', reject).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex')));
});
// If anything fails the current exe stays where it was
async function installUpdate({ url, sha256 }, exe, download) {
  const fresh = exe + '.new', old = exe + '.old';
  try {
    await download(url, fresh);
    if (await hashOf(fresh) !== sha256) throw new Error(tr('the downloaded file is damaged'));
    fs.rmSync(old, { force: true });
    fs.renameSync(exe, old);
    try { fs.renameSync(fresh, exe); } catch (e) { fs.renameSync(old, exe); throw e; }
  } catch (e) { fs.rmSync(fresh, { force: true }); throw e; }
}

module.exports = { newer, checkUpdate, installUpdate, RELEASES };
