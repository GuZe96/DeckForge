'use strict';
// Widget Spotify: copertina, titolo e controlli del brano in riproduzione (Spotify desktop, via sessioni multimediali di Windows).
let SP = { app: false };
let spStarted = false;
const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function spFill(el) {
  const big = el.classList.contains('big');
  // ricostruire il widget durante una pressione fa perdere il clic: si rifà solo se cambia qualcosa oltre alla posizione
  const pct = SP.dur ? Math.min(100, (SP.pos / SP.dur) * 100) : 0, sig = JSON.stringify({ ...SP, pos: 0 });
  if (el.dataset.sig === sig) { if (big && SP.app) { el.querySelector('.sp-prog div').style.width = pct + '%'; el.querySelector('.sp-time span').textContent = fmtT(SP.pos || 0); } return; }
  el.dataset.sig = sig;
  if (!SP.app) { el.replaceChildren(I('music', big ? 36 : 22), h('div', { class: 'sp-t' }, 'Apri Spotify')); el.style.backgroundImage = ''; return; }
  const playing = SP.status === 'Playing';
  el.style.backgroundImage = SP.cover ? `url("${mediaUrl(SP.cover)}")` : '';
  el.classList.toggle('nocover', !SP.cover);
  const btn = (cmd, icon, sz) => h('button', { class: 'sp-b', 'data-cmd': cmd }, I(icon, sz));
  const kids = [h('div', { class: 'sp-shade' })];
  const info = h('div', { class: 'sp-info' }, h('div', { class: 'sp-t' }, SP.title || '—'), h('div', { class: 'sp-a' }, SP.artist || ''));
  if (big) {
    kids.push(info,
      h('div', { class: 'sp-prog' }, h('div', { style: { width: pct + '%' } })),
      h('div', { class: 'sp-time' }, h('span', null, fmtT(SP.pos || 0)), h('span', null, fmtT(SP.dur || 0))),
      h('div', { class: 'sp-ctl' }, btn('prev', 'prev', 22), btn('toggle', playing ? 'pause' : 'play', 28), btn('next', 'next', 22)));
  } else kids.push(h('div', { class: 'sp-play' }, I(playing ? 'pause' : 'play', 14)), info);
  el.replaceChildren(...kids);
}
function spotifyEl(k) {
  const el = h('div', { class: 'spw' + (k.span === 2 ? ' big' : '') });
  spFill(el);
  if (!spStarted) { spStarted = true; deck.spotifyStart(); }
  return el;
}
deck.on('spotify', (s) => { SP = s; document.querySelectorAll('.spw').forEach(spFill); });
