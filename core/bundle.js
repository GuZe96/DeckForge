// File esportati completi: suoni e icone usati dai tasti viaggiano dentro il JSON ("files": nome -> base64).
const fs = require('fs');
const path = require('path');

// Unici file accettati in un'importazione: niente sottocartelle né programmi
const SAFE = /^(sounds|icons)\/[^\\/:*?"<>|\x00-\x1f]+\.(mp3|wav|ogg|flac|m4a|aac|opus|webm|png|jpe?g|gif|webp|svg|ico|bmp)$/i;
const MAX = 200 * 1024 * 1024;

const mapStrings = (o, fn) => (typeof o === 'string' ? fn(o) : Array.isArray(o) ? o.map((x) => mapStrings(x, fn))
  : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, mapStrings(v, fn)])) : o);

function uniqueName(dir, name) {
  let n = name; let i = 1; const { name: b, ext } = path.parse(name);
  while (fs.existsSync(path.join(dir, n))) n = `${b}-${i++}${ext}`;
  return n;
}

function pack(data, dataDir) {
  const files = {}; let size = 0;
  mapStrings(data.profiles, (s) => {
    if (!SAFE.test(s) || files[s] || !fs.existsSync(path.join(dataDir, s))) return s;
    const b = fs.readFileSync(path.join(dataDir, s)); size += b.length;
    if (size > MAX) throw new Error('suoni e icone superano 200 MB: per spostare tutto copia la cartella DeckForgeData');
    files[s] = b.toString('base64'); return s;
  });
  return { ...data, files };
}

// Scrive i file usati dai profili e aggiorna i nomi: un file diverso con lo stesso nome non viene mai sostituito
function unpack(profiles, files, dataDir) {
  const names = new Map();
  return mapStrings(profiles, (s) => {
    if (names.has(s)) return names.get(s);
    if (!SAFE.test(s) || !files || !Object.hasOwn(files, s) || typeof files[s] !== 'string') return s;
    const [sub, name] = s.split('/'), dir = path.join(dataDir, sub), b = Buffer.from(files[s], 'base64');
    fs.mkdirSync(dir, { recursive: true });
    const same = fs.existsSync(path.join(dir, name)) && fs.readFileSync(path.join(dir, name)).equals(b);
    const to = same ? name : uniqueName(dir, name);
    if (!same) fs.writeFileSync(path.join(dir, to), b);
    names.set(s, `${sub}/${to}`); return `${sub}/${to}`;
  });
}

module.exports = { pack, unpack, uniqueName };
