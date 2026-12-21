// Avviso di nuova versione: chiede a GitHub qual è l'ultima release. Non scarica né installa nulla.
const REPO = 'GuZe96/DeckForge';
const RELEASES = `https://github.com/${REPO}/releases/latest`;

function newer(a, b) {
  const n = (v) => String(v).replace(/^v/, '').split(/[.-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0), x = n(a), y = n(b);
  const i = x.findIndex((v, k) => v !== y[k]); return i >= 0 && x[i] > y[i];
}
// null = nessuna novità, o GitHub non raggiungibile: non è un errore da mostrare
async function checkUpdate(current, get = fetch) {
  try {
    const r = await get(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'DeckForge' }, signal: AbortSignal.timeout(10000) });
    const v = r.ok && (await r.json()).tag_name; return v && newer(v, current) ? String(v).replace(/^v/, '') : null;
  } catch { return null; }
}

module.exports = { newer, checkUpdate, RELEASES };
