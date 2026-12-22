'use strict';
// Always-on-top mini widget: CPU / GPU / RAM / network. Receives the 'stats' events from the main process.
const $ = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [n, v] of Object.entries(a)) e.setAttribute(n, v); k.forEach((c) => e.append(c)); return e; };
const w = document.getElementById('w');
document.getElementById('x').title = tr('Close');
document.getElementById('x').onclick = () => deck.miniClose();
const rows = {};
const mk = (id, label) => { const b = $('i'), v = $('b', {}, '—'); w.append($('div', { class: 'r' }, $('span', {}, label), $('div', { class: 'bar' }, b), v)); rows[id] = { b, v }; };
mk('cpu', 'CPU'); mk('gpu', 'GPU'); mk('ram', 'RAM');
const rx = $('b', {}, '—'), tx = $('b', {}, '—'), tmp = $('b', {}, '—');
w.append($('div', { class: 'net' }, $('span', {}, '↓ ', rx), $('span', {}, '↑ ', tx), $('span', {}, 'GPU ', tmp)));
const fmt = (n) => { n = n || 0; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return (n >= 100 || !i ? n.toFixed(0) : n.toFixed(1)) + u[i] + '/s'; };
const set = (id, p) => { const r = rows[id]; p = Math.max(0, Math.min(100, p || 0)); r.b.style.transform = `scaleX(${p / 100})`; r.b.className = p >= 90 ? 'crit' : p >= 70 ? 'warn' : ''; r.v.textContent = Math.round(p) + '%'; };
deck.on('stats', (s) => {
  set('cpu', s.cpu.total); set('ram', (s.mem.used / s.mem.total) * 100); set('gpu', s.gpu ? s.gpu.util : 0);
  if (s.net) { rx.textContent = fmt(s.net.rx); tx.textContent = fmt(s.net.tx); }
  tmp.textContent = s.gpu && s.gpu.temp != null ? Math.round(s.gpu.temp) + '°' : '—';
});
