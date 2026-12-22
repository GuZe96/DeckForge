// Conditions for macros and app names: used by main.js (macros and automatic profile).
const { tr } = require('../renderer/i18n');
const appList = (s) => String(s || '').toLowerCase().split(/[,;]/).map((a) => a.trim().replace(/\.exe$/, '')).filter(Boolean);

async function evalCond(s, st, isRunning, now = new Date()) {
  const v = String(s.value || '').trim().toLowerCase(); let r = true;
  if (s.cond === 'fg') r = appList(v).includes(String(st.fg || '').toLowerCase());
  else if (s.cond === 'running') r = !!v && await isRunning(v);
  else if (s.cond === 'mic-muted') r = st.mic === true;
  else if (s.cond === 'cpu') { const max = parseFloat(v); r = st.cpu > (Number.isFinite(max) ? max : 80); }
  else if (s.cond === 'time') {
    const m = v.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/); if (!m) throw new Error(tr('Invalid time range (e.g. 22:00-06:00)'));
    const t = now.getHours() * 60 + now.getMinutes(), a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
    r = a <= b ? t >= a && t < b : t >= a || t < b;
  }
  return s.negate === 'yes' ? !r : r;
}

// Automatic profile: with a linked app in the foreground it switches to its profile, when the app leaves it goes back to the previous one.
// auto = { to, back } while the active profile was chosen by the app; go = profile to activate now (or null)
function autoProfile(profiles, active, fg, auto) {
  const p = profiles.find((x) => appList(x.autoApp).includes(String(fg).toLowerCase()));
  const ours = auto && auto.to === active; // changed by hand meanwhile: the choice of the user stays
  if (p) return p.id === active ? { go: null, auto: ours ? auto : null } : { go: p.id, auto: { to: p.id, back: ours ? auto.back : active } };
  return { go: ours && profiles.some((x) => x.id === auto.back) ? auto.back : null, auto: null };
}

module.exports = { evalCond, appList, autoProfile };
