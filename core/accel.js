// App shortcuts ("ctrl+alt+1") in the format of Electron, for the global ones.
const NAMES = { win: 'Super', windows: 'Super', cmd: 'Super', '-': '-', minus: '-', plus: 'Plus', comma: ',', period: '.', del: 'Delete', pgup: 'PageUp', pgdn: 'PageDown',
  nummultiply: 'nummult', numsubtract: 'numsub', numdivide: 'numdiv', numdecimal: 'numdec', playpause: 'MediaPlayPause', next: 'MediaNextTrack', prev: 'MediaPreviousTrack', stop: 'MediaStop', mute: 'VolumeMute' };

// null = not to be registered: a letter alone (or with Shift) could no longer be typed in any program
function toAccelerator(combo) {
  const t = String(combo || '').toLowerCase().split('+').map((x) => x.trim()).filter(Boolean);
  const mods = t.filter((x) => /^(ctrl|control|alt|shift|win|windows|cmd|super|commandorcontrol)$/.test(x)), keys = t.filter((x) => !mods.includes(x));
  if (keys.length !== 1 || (!mods.some((x) => x !== 'shift') && !/^(f\d+|num.+|volume.+|media.+|playpause|next|prev|stop|mute)$/.test(keys[0]))) return null;
  return [...mods, ...keys].map((x) => NAMES[x] || x).join('+');
}

module.exports = { toAccelerator };
