// Complete exported files: the sounds and icons used by the keys travel inside the JSON ("files": name → base64).
const fs = require('fs');
const path = require('path');
const { tr } = require('../renderer/i18n');

// The only files accepted in an import: no subfolders, no programs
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
    if (size > MAX) throw new Error(tr('sounds and icons exceed 200 MB: to move everything copy the DeckForgeData folder'));
    files[s] = b.toString('base64'); return s;
  });
  return { ...data, files };
}

// Writes the files used by the profiles and updates the names: a different file with the same name is never replaced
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
