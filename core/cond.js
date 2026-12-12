// Condizioni per le macro e nomi delle app: usati da main.js (macro e profilo automatico).
const appList = (s) => String(s || '').toLowerCase().split(/[,;]/).map((a) => a.trim().replace(/\.exe$/, '')).filter(Boolean);

async function evalCond(s, st, isRunning, now = new Date()) {
  const v = String(s.value || '').trim().toLowerCase(); let r = true;
  if (s.cond === 'fg') r = appList(v).includes(String(st.fg || '').toLowerCase());
  else if (s.cond === 'running') r = !!v && await isRunning(v);
  else if (s.cond === 'mic-muted') r = st.mic === true;
  else if (s.cond === 'cpu') { const max = parseFloat(v); r = st.cpu > (Number.isFinite(max) ? max : 80); }
  else if (s.cond === 'time') {
    const m = v.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/); if (!m) throw new Error('Fascia oraria non valida (es. 22:00-06:00)');
    const t = now.getHours() * 60 + now.getMinutes(), a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
    r = a <= b ? t >= a && t < b : t >= a || t < b;
  }
  return s.negate === 'yes' ? !r : r;
}

module.exports = { evalCond, appList };
