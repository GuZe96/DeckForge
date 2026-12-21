// Scorciatoie dell'app ("ctrl+alt+1") nel formato di Electron, per quelle globali.
const NAMES = { win: 'Super', windows: 'Super', cmd: 'Super', '-': '-', minus: '-', plus: 'Plus', comma: ',', period: '.', del: 'Delete', pgup: 'PageUp', pgdn: 'PageDown',
  nummultiply: 'nummult', numsubtract: 'numsub', numdivide: 'numdiv', numdecimal: 'numdec', playpause: 'MediaPlayPause', next: 'MediaNextTrack', prev: 'MediaPreviousTrack', stop: 'MediaStop', mute: 'VolumeMute' };

// null = da non registrare: una lettera da sola (o con Maiusc) non si potrebbe più scrivere in nessun programma
function toAccelerator(combo) {
  const t = String(combo || '').toLowerCase().split('+').map((x) => x.trim()).filter(Boolean);
  const mods = t.filter((x) => /^(ctrl|control|alt|shift|win|windows|cmd|super|commandorcontrol)$/.test(x)), keys = t.filter((x) => !mods.includes(x));
  if (keys.length !== 1 || (!mods.some((x) => x !== 'shift') && !/^(f\d+|num.+|volume.+|media.+|playpause|next|prev|stop|mute)$/.test(keys[0]))) return null;
  return [...mods, ...keys].map((x) => NAMES[x] || x).join('+');
}

module.exports = { toAccelerator };
