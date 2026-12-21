'use strict';
// ---------- Utilità ----------
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'style') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (['value', 'checked', 'disabled', 'selected', 'draggable'].includes(k)) e[k] = v; // draggable: false deve arrivare all'elemento
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(c)); }
  return e;
}
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const clone = (o) => JSON.parse(JSON.stringify(o));
const IMG = /\.(png|jpe?g|gif|webp|svg|ico|bmp)$/i;
function iconEl(v, size) {
  if (!v) return document.createTextNode('');
  if (v.startsWith('i:')) return I(v.slice(2), size);
  if (IMG.test(v)) return h('img', { src: mediaUrl(v), draggable: false });
  return h('span', { class: 'emo' }, v);
}
const themeVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#000000';
const THEMES = [['dark', 'Scuro'], ['light', 'Chiaro'], ['midnight', 'Midnight'], ['nord', 'Nord'], ['forest', 'Foresta'], ['rose', 'Rosa'], ['sand', 'Sabbia'], ['mono', 'Monocromo'], ['dracula', 'Dracula'], ['ocean', 'Oceano'], ['sunset', 'Tramonto'], ['cyber', 'Cyber'], ['lavender', 'Lavanda'], ['mint', 'Menta'], ['glass', 'Liquid Glass'], ['glass-light', 'Glass chiaro']];
function applyTheme() {
  const s = S.cfg.settings; document.documentElement.dataset.theme = s.theme || 'dark';
  const th = s.theme || 'dark', root = document.documentElement, bgEl = document.getElementById('bg');
  document.body.classList.toggle('glass', th.startsWith('glass')); document.body.classList.toggle('glass-light', th === 'glass-light');
  const img = s.bgImage && mediaUrl(s.bgImage);
  document.body.classList.toggle('has-bg', !!img);
  if (img) root.style.setProperty('--bgimg', `url("${img}")`); else root.style.removeProperty('--bgimg');
  root.style.setProperty('--bgop', (s.bgOpacity ?? 100) / 100); root.style.setProperty('--bgblur', (s.bgBlur || 0) + 'px');
  if (s.accent) { document.documentElement.style.setProperty('--accent', s.accent); document.documentElement.style.setProperty('--accentfg', '#ffffff'); }
  else { document.documentElement.style.removeProperty('--accent'); document.documentElement.style.removeProperty('--accentfg'); }
}

function toast(msg, error) {
  const t = h('div', { class: 'toast' + (error ? ' err' : '') }, msg);
  $('#toast').append(t); setTimeout(() => t.remove(), Math.max(3500, msg.length * 70));
}
function askText(label, def = '') {
  const d = $('#ask'); $('#ask-label').textContent = label; const i = $('#ask-input'); i.value = def;
  return new Promise((res) => { d.onclose = () => res(d.returnValue === 'ok' ? i.value.trim() : null); d.showModal(); i.focus(); i.select(); });
}

// ---------- Stato ----------
const DECK_WIN = new URLSearchParams(location.search).has('deck'); // seconda finestra a schermo intero: solo tasti
const S = { cfg: null, actions: [], plugins: [], info: {}, dataDir: '', tab: 'deck', mode: 'edit', stack: ['root'], sel: null, st: 0, clip: null };
const actionDef = (id) => S.actions.find((a) => a.id === id);
const profile = () => S.cfg.profiles.find((p) => p.id === S.cfg.activeProfile) || S.cfg.profiles[0];
function page() {
  const p = profile(); const id = S.stack[S.stack.length - 1];
  if (!p.pages[id]) { S.stack = ['root']; }
  return p.pages[S.stack[S.stack.length - 1]];
}
let saveT; function save(ms = 250) { clearTimeout(saveT); saveT = setTimeout(() => { track(); deck.saveConfig(S.cfg).catch((e) => { toast('Modifiche NON salvate, riprovo: ' + e.message, true); save(4000); }); }, ms); }

// ---------- Annulla / Ripeti: solo i profili, le impostazioni no ----------
const hist = { now: null, undo: [], redo: [] };
const snap = () => JSON.stringify(S.cfg.profiles);
// ciò che cambia usando i tasti (interruttori, cronometro) o selezionando un tasto vuoto non è una modifica da annullare
const edits = (json) => JSON.stringify(JSON.parse(json), (k, v) => (['state', '_acc', '_t0'].includes(k) || (Array.isArray(v) && !v.length) ? undefined
  : k === 'keys' && v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => !isEmptyKey(x))) : v));
function track() {
  const s = snap(); if (s === hist.now) return;
  if (edits(s) !== edits(hist.now)) { hist.undo.push(hist.now); if (hist.undo.length > 50) hist.undo.shift(); hist.redo = []; }
  hist.now = s;
}
function travel(redo) {
  track(); const [from, to] = redo ? [hist.redo, hist.undo] : [hist.undo, hist.redo];
  if (!from.length) return toast(redo ? 'Niente da ripetere' : 'Niente da annullare');
  to.push(hist.now); hist.now = from.pop(); S.cfg.profiles = JSON.parse(hist.now); save(); renderView();
}

function mediaUrl(p) {
  if (!p) return '';
  if (/^(https?|file|data):/i.test(p)) return p;
  const abs = /^[a-zA-Z]:[\\/]|^\\\\/.test(p) ? p : S.dataDir + '/' + p;
  return 'file:///' + encodeURI(abs.replace(/\\/g, '/')).replace(/[#?]/g, (c) => (c === '#' ? '%23' : '%3F'));
}

// ---------- Registro delle schede (estendibile: window.DeckTabs.register) ----------
const TABS = [];
window.DeckTabs = { register: (t) => { TABS.push(t); renderRail(); } };
function renderRail() {
  const mk = (t) => h('button', { class: 'tabbtn' + (S.tab === t.id ? ' active' : ''), 'data-title': t.title, 'aria-label': t.title, onclick: () => openTab(t.id) }, I(t.icon, 20));
  $('#rail-tabs').replaceChildren(...TABS.filter((t) => !t.bottom).map(mk));
  $('#rail-bottom').replaceChildren(...TABS.filter((t) => t.bottom).map(mk));
}
function openTab(id) {
  const prev = S.tab; S.tab = id;
  if (window.onTabChange) window.onTabChange(id, prev);
  renderRail(); renderView();
}
// ---------- Schermo intero: i tasti in una seconda finestra, la principale resta usabile ----------
S.fs = DECK_WIN; // nella principale: la seconda finestra è aperta
if (DECK_WIN) S.mode = 'run';
const setFullscreen = (on, displayId) => deck.fullscreen(on, displayId);
deck.on('fs', (on) => { if (!DECK_WIN) { S.fs = on; renderDeck(); } });
// shortcut: vince l'ultimo salvataggio; serve un merge solo se si modifica da due finestre nello stesso momento
deck.on('cfg', (cfg) => {
  if (!S.cfg) return;
  if (cfg.activeProfile !== S.cfg.activeProfile) { S.stack = ['root']; S.sel = null; }
  S.cfg = cfg; track(); applyTheme(); routeMic(); if (S.tab !== 'stats') renderView();
});
addEventListener('keydown', (e) => {
  if (e.key === 'F11' && S.tab === 'deck') { e.preventDefault(); setFullscreen(!S.fs); }
  if (DECK_WIN || !S.cfg || e.target.closest('dialog, textarea, input:not([type=checkbox]):not([type=range]):not([type=color])')) return;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey && !e.altKey, key = e.target.closest('.key');
  if (ctrl && (k === 'z' || k === 'y') && ['deck', 'profiles'].includes(S.tab)) { e.preventDefault(); travel(k === 'y' || e.shiftKey); }
  else if (key && (k === 'enter' || k === ' ')) { e.preventDefault(); if (!e.repeat) key.click(); }
  else if (S.tab !== 'deck' || S.mode !== 'edit' || S.sel == null || e.target.closest('select')) return;
  else if (k === 'delete') clearKey(S.sel);
  else if (ctrl && k === 'c') copyKey(S.sel);
  else if (ctrl && k === 'v') pasteKey(S.sel);
});
// ridisegnare ricrea i tasti: chi usa la tastiera non deve perdere il posto
function keepFocus(draw) {
  const a = document.activeElement, i = a && a.classList.contains('key') ? a.dataset.i : null; draw();
  const el = i != null && $(`.key[data-i="${i}"]`); if (el) el.focus({ preventScroll: true });
}
function renderView() {
  if (typeof dragCleanup === 'function' && S.tab !== 'deck') dragCleanup();
  const t = TABS.find((x) => x.id === S.tab) || TABS[0];
  document.body.classList.toggle('edit', S.mode === 'edit'); document.body.classList.toggle('run', S.mode === 'run');
  const v = $('#view'); keepFocus(() => { v.replaceChildren(); t.render(v); });
}

// ---------- Campi dinamici (generati dallo schema delle azioni) ----------
function fieldInput(f, s, onChange) {
  const set = (v) => { s[f.key] = v; onChange && onChange(); };
  const val = s[f.key] ?? f.default ?? '';
  switch (f.type) {
    case 'hidden': return null;
    case 'checkbox': return h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!val, onchange: (e) => set(e.target.checked) }), f.label);
    case 'textarea': return field(f, h('textarea', { value: val, oninput: (e) => set(e.target.value) }));
    case 'number': return field(f, h('input', { type: 'number', value: val, min: f.min, max: f.max, oninput: (e) => set(Number(e.target.value)) }));
    case 'hotkey': {
      const inp = h('input', { value: val, placeholder: f.placeholder || '', [f.lazy ? 'onchange' : 'oninput']: (e) => set(e.target.value.trim()) }); // lazy: solo a scrittura finita
      const rec = h('button', { class: 'btn', title: 'Premi il tasto o la combinazione da assegnare', onclick: () => {
        rec.textContent = 'Premi un tasto…';
        const stop = () => { removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKey, true); rec.removeEventListener('blur', stop); rec.textContent = 'Registra'; };
        // in cattura, così Esc, F11 ecc. vengono assegnati invece di agire sull'app; Stamp arriva solo come keyup
        const onKey = (e) => {
          e.preventDefault(); e.stopPropagation();
          if (e.type === 'keyup' && e.keyCode !== 44) return;
          const combo = comboFromEvent(e);
          if (combo) { inp.value = combo; set(combo); stop(); }
        };
        addEventListener('keydown', onKey, true); addEventListener('keyup', onKey, true); rec.addEventListener('blur', stop);
        rec.focus();
      } }, 'Registra');
      return field(f, h('div', { class: 'row' }, inp, rec));
    }
    case 'range': { const o = h('span', { class: 'hint' }, String(val)); return field(f, h('div', { class: 'row' }, h('input', { type: 'range', min: f.min, max: f.max, value: val, oninput: (e) => { o.textContent = e.target.value; set(Number(e.target.value)); } }), o)); }
    case 'select': return field(f, h('select', { onchange: (e) => set(e.target.value) }, f.options.map(([v, l]) => h('option', { value: v, selected: v === val }, l))));
    case 'profile': return field(f, h('select', { onchange: (e) => set(e.target.value) }, h('option', { value: '' }, '— scegli —'), S.cfg.profiles.map((p) => h('option', { value: p.id, selected: p.id === val }, p.name))));
    case 'app': {
      const lbl = h('span', { class: 'grow' }, s.appName || 'Nessun programma scelto');
      return field(f, h('div', { class: 'row' }, lbl, h('button', { class: 'btn', onclick: async () => { const a = await pickApp(); if (a) { s.appId = a.id; s.appName = a.name; lbl.textContent = a.name; onChange && onChange(); } } }, I('layers', 15), 'Scegli…')));
    }
    case 'file': {
      const yt = f.copyTo === 'sounds';
      const inp = h('input', { value: val, placeholder: f.placeholder || '', oninput: (e) => set(e.target.value),
        onchange: async (e) => { if (yt && YT_RE.test(e.target.value)) { const r = await importYouTube(e.target.value); if (r) { inp.value = r; set(r); } } } });
      const b = h('button', { class: 'btn', title: 'Sfoglia', onclick: async () => { const r = await deck.pickFile({ filters: f.filters, copyTo: f.copyTo }); if (r) { inp.value = r; set(r); } } }, I('folderopen', 16));
      const y = yt ? h('button', { class: 'btn', title: 'Importa audio da YouTube', onclick: async () => { const u = await askText('Link del video YouTube'); if (!u) return; const r = await importYouTube(u); if (r) { inp.value = r; set(r); } } }, I('download', 16)) : null;
      return field(f, h('div', { class: 'row' }, inp, b, y));
    }
    default: return field(f, h('input', { value: val, placeholder: f.placeholder || '', oninput: (e) => set(e.target.value) }));
  }
}
function field(f, input) { return h('div', { class: 'field' }, h('label', null, f.label), input); }
function newSettings(def) {
  const s = {}; for (const f of def.fields) if (f.default !== undefined) s[f.key] = f.default === '@id' ? uid() : f.default;
  return s;
}

// ---------- Tasti ----------
const newKey = () => ({ title: '', icon: '', bg: '', fg: '', actions: [] });
const isEmptyKey = (k) => !k || (!k.title && !k.icon && !k.widget && !(k.actions || []).length && !(k.alt && (k.alt.actions || []).length));
const face = (k) => (k.toggle && k.state === 1 && k.alt) ? { ...k, ...Object.fromEntries(Object.entries(k.alt).filter(([a, v]) => a !== 'actions' && v)) } : k;
const target = (k) => (S.st === 1 && k.toggle ? (k.alt = k.alt || { title: '', icon: '', actions: [] }) : k);

const WIDGETS = {
  clock: { label: 'Orologio', text: () => new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) },
  date: { label: 'Data', text: () => new Date().toLocaleDateString('it-IT', { day: '2-digit', month: 'short' }) },
  spotify: { label: 'Spotify (brano in riproduzione)', text: () => '' },
  mic: { label: 'Microfono (stato live, click: muta)', text: () => (!S.live || S.live.mic == null ? 'MIC —' : S.live.mic ? 'MIC OFF' : 'MIC ON'), lv: () => (S.live && S.live.mic ? 'crit' : '') },
  vol: { label: 'Volume di sistema (live)', text: () => (!S.live || S.live.vol == null ? '—' : S.live.muted ? 'MUTO' : S.live.vol + '%'), lv: () => (S.live && S.live.muted ? 'crit' : '') },
  cpu: { label: 'CPU (live)', text: () => 'CPU ' + (S.live ? S.live.cpu : 0) + '%', lv: () => (S.live ? (S.live.cpu >= 90 ? 'crit' : S.live.cpu >= 70 ? 'warn' : '') : '') },
  ram: { label: 'RAM (live)', text: () => 'RAM ' + (S.live ? S.live.ram : 0) + '%', lv: () => (S.live ? (S.live.ram >= 90 ? 'crit' : S.live.ram >= 75 ? 'warn' : '') : '') },
  gpu: { label: 'GPU (live)', text: () => { needStats(); const v = lastOf('gpu'); return 'GPU ' + (v == null ? '…' : v + '%'); }, lv: () => pctLevel(lastOf('gpu')) },
  net: { label: 'Rete (live)', text: () => { needStats(); return lastOf('rx') == null ? 'RETE …' : '↓ ' + fmtRate(lastOf('rx')) + '\n↑ ' + fmtRate(lastOf('tx')); } },
  temp: { label: 'Temperature CPU e GPU (live)', text: () => { needStats(); return temps().map((t) => `${t.name} ${t.text}`).join('\n'); }, lv: () => tempLevel(Math.max(...temps().map((t) => t.c))) },
  stopwatch: { label: 'Cronometro (click: avvia/ferma, doppio: reset)', text: (k) => { const ms = k._acc + (k._t0 ? Date.now() - k._t0 : 0); const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; } },
};

function keyEl(k, i, virtual) {
  const f = k ? face(k) : {};
  const el = h('div', { class: 'key' + (isEmptyKey(k) ? ' empty' : '') + (S.mode === 'edit' && S.sel === i && S.tab === 'deck' ? ' sel' : ''), 'data-i': i, role: 'button', 'aria-label': (f.title || (WIDGETS[f.widget] || {}).label || (isEmptyKey(k) ? 'Vuoto' : 'Senza titolo')) + ', tasto ' + (i + 1) });
  if (isEmptyKey(k) && S.mode === 'run') return el;
  el.tabIndex = 0;
  if (isEmptyKey(k)) return el;
  if (k.span === 2) el.classList.add('span2');
  if (f.bg) el.style.background = f.bg; if (f.fg) el.style.color = f.fg;
  if (k.span === 2 && METERS[k.widget]) { el.append(meterEl(k)); if (k.toggle) el.append(h('div', { class: 'badge' }, '⇄')); return el; }
  if (f.icon) el.append(h('div', { class: 'ico' }, iconEl(f.icon, 30)));
  // un'immagine scelta a mano riempie il tasto; le icone prese dai programmi (iconAuto) restano piccole
  const src = k.toggle && k.state === 1 && k.alt && k.alt.icon ? k.alt : k;
  if (IMG.test(f.icon) && !src.iconAuto && !k.widget) el.classList.add('cover');
  if (k.widget === 'spotify') el.append(spotifyEl(k));
  else if (k.widget && WIDGETS[k.widget]) { k._acc = k._acc || 0; el.append(h('div', { class: 'wid', 'data-w': k.widget, 'data-i': i }, WIDGETS[k.widget].text(k))); }
  if (f.title && k.widget !== 'spotify') el.append(h('div', { class: 'ttl' }, f.title));
  if (k.toggle) el.append(h('div', { class: 'badge' }, '⇄'));
  return el;
}

const setDim = () => { const d = document.querySelector('.device'); if (d) d.style.setProperty('--dim', 1 - S.cfg.settings.brightness / 100); };
const gridFit = () => profile().fit !== false || DECK_WIN;
function renderGrid() {
  const g = $('#grid'); if (!g) return;
  const p = profile(); const pg = page(); const fit = gridFit();
  g.classList.toggle('fit', fit); const dw = g.closest('.deckwrap'); if (dw) dw.classList.toggle('fit', fit);
  g.style.gridTemplateColumns = fit ? `repeat(${p.cols},minmax(0,1fr))` : `repeat(${p.cols},${p.size || 84}px)`;
  g.style.gridTemplateRows = fit ? `repeat(${p.rows},minmax(0,1fr))` : '';
  setDim(); if (!g._ro) { g._ro = new ResizeObserver(() => { const r = g.firstElementChild && g.firstElementChild.getBoundingClientRect(); if (r) g.style.setProperty('--k', Math.min(r.width, r.height) + 'px'); }); g._ro.observe(g); }
  const covered = new Set(); const spanOk = (i) => i % p.cols + 1 < p.cols && Math.floor(i / p.cols) + 1 < p.rows;
  const els = [];
  for (let i = 0; i < p.cols * p.rows; i++) {
    const k = pg.keys[i]; if (k && k.span === 2 && !isEmptyKey(k) && spanOk(i)) [i + 1, i + p.cols, i + p.cols + 1].forEach((c) => covered.add(c));
  }
  for (let i = 0; i < p.cols * p.rows; i++) {
    if (covered.has(i)) continue;
    let k = pg.keys[i]; let virtual = false;
    if (isEmptyKey(k) && S.stack.length > 1 && i === 0) { k = { title: 'Indietro', icon: 'i:back', actions: [] }; virtual = true; }
    const el = keyEl(k, i, virtual); if (virtual) el.dataset.virtual = '1';
    if (el.classList.contains('span2') && !spanOk(i)) el.classList.remove('span2');
    els.push(el);
  }
  keepFocus(() => g.replaceChildren(...els));
  renderCrumbs();
}
function renderCrumbs() {
  const c = $('#crumbs'); if (!c) return; const p = profile();
  c.replaceChildren(...S.stack.flatMap((id, n) => [n ? h('span', null, '›') : null, h('button', { onclick: () => { S.stack = S.stack.slice(0, n + 1); S.sel = null; renderDeck(); } }, (p.pages[id] && p.pages[id].name) || 'Home')]).filter(Boolean));
}

function updWidgets() {
  const pg = S.cfg && S.tab === 'deck' ? page() : null; if (!pg) return;
  document.querySelectorAll('.wid').forEach((w) => {
    const k = pg.keys[w.dataset.i], d = WIDGETS[w.dataset.w]; if (!k || !d) return;
    const tx = d.text(k); if (w.textContent !== tx) w.textContent = tx;
    const lv = d.lv ? d.lv() : ''; if ((w.dataset.lv || '') !== lv) w.dataset.lv = lv;
  });
}
setInterval(updWidgets, 500);
deck.on('live', (s) => { S.live = s; updWidgets(); });

async function pressKey(i, pg = page()) {
  const k = pg.keys[i]; if (isEmptyKey(k)) return;
  if (k.widget === 'spotify') deck.spotifyCmd('toggle');
  if (k.widget === 'mic' && !(k.actions || []).length) { deck.runKey({ actions: [{ type: 'mic-toggle', settings: {} }] }); }
  const el = pg === page() && document.querySelector(`.key[data-i="${i}"]`); if (el) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 120); }
  if (k.widget === 'stopwatch') { k._acc = k._acc || 0; if (k._t0) { k._acc += Date.now() - k._t0; k._t0 = 0; } else k._t0 = Date.now(); }
  const toRun = { actions: k.actions, toggle: k.toggle, state: k.state, alt: k.alt };
  const flip = k.toggle;
  if (flip) { k.state = k.state === 1 ? 0 : 1; renderGrid(); }
  if (flip || k.widget === 'stopwatch') save();
  await deck.runKey(toRun);
}

// Scorciatoia globale di un tasto
deck.on('press', ({ page: id, i }) => { const pg = S.cfg && profile().pages[id]; if (pg) pressKey(i, pg); });
deck.on('update', (v) => { S.update = v; toast(`È uscito DeckForge ${v}: lo trovi in Impostazioni, sezione Info`); if (S.tab === 'settings') renderView(); });

// Navigazione richiesta dalle azioni
deck.on('nav', (n) => {
  const p = profile();
  if (n.type === 'folder') { if (!p.pages[n.id]) p.pages[n.id] = { name: n.name || 'Cartella', keys: {} }; S.stack.push(n.id); }
  else if (n.type === 'back') { if (S.stack.length > 1) S.stack.pop(); }
  else if (n.type === 'home') S.stack = ['root'];
  else if (n.type === 'profile' && S.cfg.profiles.some((x) => x.id === n.id)) { S.cfg.activeProfile = n.id; S.stack = ['root']; save(); }
  S.sel = null; if (S.tab === 'deck') renderDeck();
});
deck.on('toast', (t) => toast(t.msg, t.error));

// ---------- Scheda: Deck ----------
function renderDeck() { if (S.tab === 'deck') renderView(); }

function profileSelect() {
  return h('select', { onchange: (e) => { S.cfg.activeProfile = e.target.value; S.stack = ['root']; S.sel = null; save(); renderView(); } },
    S.cfg.profiles.map((p) => h('option', { value: p.id, selected: p.id === S.cfg.activeProfile }, p.name)));
}

function addAction(k, type) {
  const def = actionDef(type); if (!def) return;
  const t = target(k); t.actions = t.actions || []; t.actions.push({ type, settings: newSettings(def) }); save();
}

const copyKey = (i) => { S.clip = clone(page().keys[i] || newKey()); delete S.clip.hotkey; }; // una scorciatoia globale vale per un tasto solo
const pasteKey = (i) => { if (!S.clip) return; page().keys[i] = clone(S.clip); save(); renderView(); };
const clearKey = (i) => { delete page().keys[i]; save(); renderView(); };

function editor() {
  const wrap = h('div', { id: 'editor', class: 'sec' });
  if (S.sel == null) { wrap.append(h('p', { class: 'hint' }, 'Seleziona un tasto per modificarlo. Trascina azioni dalla libreria, oppure trascina un programma / suono / immagine dal tuo PC direttamente sul tasto.')); return wrap; }
  const pg = page(); const k = pg.keys[S.sel] || (pg.keys[S.sel] = newKey());
  const t = target(k); const refresh = () => { save(); renderGrid(); };
  wrap.append(h('div', { class: 'row' }, h('b', { class: 'grow' }, `Tasto ${S.sel + 1}`), h('button', { class: 'btn sm', onclick: () => pressKey(S.sel) }, [I('play', 13), 'Prova']), h('button', { class: 'btn sm danger', title: 'Canc', onclick: () => { const i = S.sel; S.sel = null; clearKey(i); } }, 'Svuota')));
  wrap.append(h('label', { class: 'row', style: { margin: '8px 0' } }, h('input', { type: 'checkbox', checked: !!k.toggle, onchange: (e) => { k.toggle = e.target.checked; k.alt = k.alt || { title: '', icon: '', actions: [] }; S.st = 0; save(); renderView(); } }), 'Interruttore (2 stati)'));
  if (k.toggle) wrap.append(h('div', { class: 'seg' }, [0, 1].map((n) => h('button', { class: 'btn' + (S.st === n ? ' on' : ''), onclick: () => { S.st = n; renderView(); } }, `Stato ${n + 1}`))));
  const txt = (key, label, ph) => h('div', { class: 'field' }, h('label', null, label), h('input', { value: t[key] || '', placeholder: ph || '', oninput: (e) => { t[key] = e.target.value; refresh(); } }));
  wrap.append(txt('title', 'Titolo'));
  const icon = h('input', { value: t.icon || '', placeholder: 'Emoji o immagine', oninput: (e) => { t.icon = e.target.value; t.iconAuto = false; refresh(); } });
  wrap.append(h('div', { class: 'field' }, h('label', null, 'Icona'), h('div', { class: 'row' }, icon, h('button', { class: 'btn', title: 'Scegli immagine', onclick: async () => { const r = await deck.pickFile({ filters: [{ name: 'Immagini', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico'] }], copyTo: 'icons' }); if (r) { t.icon = r; t.iconAuto = false; refresh(); renderView(); } } }, I('image', 16)))));
  const names = Object.keys(ICONS);
  wrap.append(h('details', null, h('summary', null, 'Libreria icone monocolore'), h('div', { class: 'iconpick' }, names.map((n) => h('button', { title: n, onclick: () => { t.icon = 'i:' + n; t.iconAuto = false; refresh(); renderView(); } }, I(n, 18))))));
  const col = (key, label, def) => h('div', { class: 'field' }, h('label', null, label), h('input', { type: 'color', value: t[key] || k[key] || def, oninput: (e) => { t[key] = e.target.value; refresh(); } }));
  wrap.append(h('div', { class: 'row' }, col('bg', 'Sfondo', themeVar('--key')), col('fg', 'Icona / testo', themeVar('--keyfg')), h('button', { class: 'btn sm', title: 'Colori del tema', onclick: () => { t.bg = ''; t.fg = ''; refresh(); renderView(); } }, 'Reimposta')));
  wrap.append(h('div', { class: 'field' }, h('label', null, 'Widget dinamico'), h('select', { onchange: (e) => { k.widget = e.target.value || undefined; if (k.widget !== 'spotify' && !METERS[k.widget]) delete k.span; refresh(); renderView(); } }, h('option', { value: '' }, 'Nessuno'), Object.entries(WIDGETS).map(([id, w]) => h('option', { value: id, selected: k.widget === id }, w.label)))));
  if (k.widget === 'spotify' || METERS[k.widget]) wrap.append(h('div', { class: 'field' }, h('label', null, 'Dimensione widget'), h('select', { onchange: (e) => { k.span = Number(e.target.value) === 2 ? 2 : undefined; save(); renderView(); } }, h('option', { value: 1, selected: k.span !== 2 }, 'Standard (1×1)'), h('option', { value: 2, selected: k.span === 2 }, 'Grande (2×2)'))), h('div', { class: 'hint' }, k.widget === 'spotify' ? 'Mostra il brano di Spotify (app desktop aperta). Click sul widget: play/pausa.' : 'In formato grande mostra anche il grafico dell\'ultimo minuto.' + (k.widget === 'temp' ? ' La temperatura della CPU (e delle GPU non NVIDIA) richiede LibreHardwareMonitor avviato con il server web (porta 8085).' : '')));
  wrap.append(fieldInput({ key: 'hotkey', type: 'hotkey', lazy: true, label: 'Scorciatoia globale: preme questo tasto da qualsiasi programma', placeholder: 'es. ctrl+alt+1' }, k, save));
  wrap.append(h('h3', null, `Azioni${k.toggle ? ` (stato ${S.st + 1})` : ''} — eseguite in sequenza`));
  const list = t.actions = t.actions || [];
  if (!list.length) wrap.append(h('p', { class: 'hint' }, 'Nessuna azione. Cliccane una dalla libreria o trascinala sul tasto.'));
  list.forEach((a, n) => {
    const def = actionDef(a.type) || { name: a.type + ' (mancante)', icon: 'i:box', fields: [] }; a.settings = a.settings || {};
    wrap.append(h('div', { class: 'act' },
      h('div', { class: 'act-h' }, iconEl(def.icon, 16), h('span', { class: 'grow' }, def.name),
        h('button', { class: 'btn sm', onclick: () => { if (n) { [list[n - 1], list[n]] = [list[n], list[n - 1]]; save(); renderView(); } } }, '↑'),
        h('button', { class: 'btn sm', onclick: () => { if (n < list.length - 1) { [list[n + 1], list[n]] = [list[n], list[n + 1]]; save(); renderView(); } } }, '↓'),
        h('button', { class: 'btn sm danger', onclick: () => { list.splice(n, 1); save(); renderView(); } }, '✕')),
      def.fields.map((f) => fieldInput(f, a.settings, () => { save(); autoIcon(t, a); }))));
  });
  return wrap;
}

function library() {
  const wrap = h('div', { id: 'library', class: 'sec' });
  const q = h('input', { placeholder: 'Cerca azione…' });
  const box = h('div');
  const draw = () => {
    const term = q.value.toLowerCase(); const cats = {};
    S.actions.filter((a) => !term || (a.name + a.category).toLowerCase().includes(term)).forEach((a) => (cats[a.category] = cats[a.category] || []).push(a));
    box.replaceChildren(...Object.entries(cats).flatMap(([c, items]) => [h('div', { class: 'lib-cat' }, c), ...items.map((a) => h('div', { class: 'lib-item', draggable: 'true', title: a.description || '', ondragstart: (e) => e.dataTransfer.setData('text/deck-action', a.id), onclick: () => { if (S.sel == null) return toast('Seleziona prima un tasto'); const k = page().keys[S.sel] || (page().keys[S.sel] = newKey()); addAction(k, a.id); renderView(); } }, iconEl(a.icon, 16), a.name))]));
  };
  q.oninput = draw; draw(); wrap.append(q, box); return wrap;
}

// menu contestuale
function showCtx(x, y, items) {
  const c = $('#ctx'); c.replaceChildren(...items.map(([l, fn]) => h('div', { onclick: () => { c.style.display = 'none'; fn(); } }, l)));
  c.style.left = Math.min(x, innerWidth - 160) + 'px'; c.style.top = Math.min(y, innerHeight - 140) + 'px'; c.style.display = 'block';
}
addEventListener('click', () => { $('#ctx').style.display = 'none'; });

async function dropFile(i, path) {
  const ext = (path.split('.').pop() || '').toLowerCase(); const name = path.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  const pg = page(); const k = pg.keys[i] || (pg.keys[i] = newKey());
  if (['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus'].includes(ext)) { const rel = await deck.importFile(path, 'sounds'); k.title = k.title || name; k.icon = k.icon || 'i:bell'; k.actions.push({ type: 'play-sound', settings: { ...newSettings(actionDef('play-sound')), source: rel } }); }
  else if (IMG.test(path)) { k.icon = await deck.importFile(path, 'icons'); k.iconAuto = false; }
  else { k.title = k.title || name; k.actions.push({ type: 'open-app', settings: { path } }); if (!k.icon) { const ic = await deck.iconFile(path).catch(() => null); if (ic) { k.icon = ic; k.iconAuto = true; } } }
  S.sel = i; save(); renderView();
}

function fsControls() {
  const wrap = h('div', { class: 'row fsbox' });
  const sel = h('select', { class: 'fssel', title: 'Schermo di destinazione', style: { display: 'none' } });
  const btn = h('button', { class: 'btn', title: S.fs ? 'Chiudi lo schermo intero' : 'Apri i tasti a schermo intero in una seconda finestra (F11)', onclick: () => setFullscreen(!S.fs, Number(sel.value) || undefined) }, I(S.fs ? 'shrink' : 'expand', 15), DECK_WIN ? 'Esci' : S.fs ? 'Chiudi schermo intero' : 'Schermo intero');
  wrap.append(sel, btn);
  if (!S.fs) fillDisplays(sel);
  return wrap;
}
async function fillDisplays(sel) {
  const d = await deck.displays();
  const pick = d.find((x) => String(x.id) === sel.value) || d.find((x) => !x.current); // tiene lo schermo già scelto, se c'è ancora
  sel.replaceChildren(...(d.length > 1 ? d : []).map((x) => h('option', { value: x.id, selected: x === pick }, x.label)));
  sel.style.display = d.length > 1 ? '' : 'none';
}
// solo il menu: ridisegnare la vista farebbe perdere il testo che si sta scrivendo
deck.on('displays', () => { const sel = $('.fssel'); if (sel && !S.fs) fillDisplays(sel); });
let dragCleanup = null; let suppressClick = false;
function deckTab(v) {
  const p = profile();
  const top = h('div', { class: 'topbar' },
    profileSelect(),
    DECK_WIN ? null : h('button', { class: 'btn', onclick: () => openTab('profiles') }, I('user', 15), 'Gestisci'),
    h('span', { class: 'grow' }),
    h('span', { class: 'hint' }, I('sun', 15)), h('input', { type: 'range', min: 20, max: 100, value: S.cfg.settings.brightness, style: { width: '110px' }, oninput: (e) => { S.cfg.settings.brightness = +e.target.value; setDim(); save(); } }),
    fsControls(),
    DECK_WIN ? null : h('button', { class: 'btn primary', onclick: () => { S.mode = S.cfg.settings.mode = S.mode === 'edit' ? 'run' : 'edit'; save(); renderView(); } }, S.mode === 'edit' ? [I('play', 14), 'Esegui'] : [I('edit', 14), 'Modifica']));
  const grid = h('div', { id: 'grid', class: 'grid' });
  const history = [['undo', 'Annulla (Ctrl+Z)', false], ['redo', 'Ripeti (Ctrl+Y)', true]].map(([ic, title, redo]) => h('button', { title, 'aria-label': title, onclick: () => travel(redo) }, I(ic, 16)));
  const stage = h('div', { class: 'stage' }, top, h('div', { class: 'row' }, h('div', { id: 'crumbs', class: 'crumbs grow' }), S.mode === 'edit' && !DECK_WIN ? h('div', { class: 'crumbs' }, history) : null), h('div', { class: 'deckwrap' }, h('div', { class: 'device' }, grid)));
  v.append(h('div', { class: 'deckview' }, stage, S.mode === 'edit' && !DECK_WIN ? h('aside', { class: 'side' }, editor(), library()) : null));
  renderGrid();

  const idx = (e) => { const el = e.target.closest('.key'); return el ? Number(el.dataset.i) : null; };
  grid.onclick = (e) => {
    if (suppressClick) return;
    const cb = e.target.closest('[data-cmd]'); if (cb && S.mode === 'run') { deck.spotifyCmd(cb.dataset.cmd); return; }
    const i = idx(e); if (i == null) return; const el = e.target.closest('.key');
    if (el.dataset.virtual) { S.stack.pop(); S.sel = null; return renderView(); }
    if (S.mode === 'run') return pressKey(i);
    S.sel = i; S.st = 0; renderView();
  };
  grid.ondblclick = (e) => {
    const i = idx(e); if (i == null) return; const k = page().keys[i];
    if (S.mode === 'run') { if (k && k.widget === 'stopwatch') { k._acc = 0; k._t0 = 0; save(); updWidgets(); } return; }
    const f = k && [...(k.actions || []), ...((k.alt && k.alt.actions) || [])].find((a) => a.type === 'folder');
    if (f) deck_emitNav({ type: 'folder', id: f.settings.folderId, name: f.settings.name });
  };
  grid.oncontextmenu = (e) => {
    e.preventDefault(); const i = idx(e); if (i == null || S.mode === 'run') return; // su touch la pressione lunga aprirebbe "Svuota"
    showCtx(e.clientX, e.clientY, [['Esegui', () => pressKey(i)], ['Copia', () => copyKey(i)], ['Incolla', () => pasteKey(i)], ['Svuota', () => clearKey(i)]]);
  };
  // Trascinamento tasti: attivo solo in modalità Modifica; Ctrl/Alt = copia invece di scambia
  if (dragCleanup) dragCleanup();
  let drag = null;
  const keyAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('#grid .key') : null; };
  const endDrag = () => { if (drag && drag.ghost) { drag.ghost.remove(); drag.el.classList.remove('dragging'); } document.querySelectorAll('.key.over').forEach((x) => x.classList.remove('over')); drag = null; };
  grid.onpointerdown = (e) => {
    if (S.mode !== 'edit' || e.button !== 0) return;
    const el = e.target.closest('.key'); if (!el || el.classList.contains('empty') || el.dataset.virtual) return;
    drag = { from: Number(el.dataset.i), x: e.clientX, y: e.clientY, el, ghost: null };
  };
  const onMove = (e) => {
    if (!drag || S.mode !== 'edit') return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      const g = drag.el.cloneNode(true); const r0 = drag.el.getBoundingClientRect();
      g.classList.add('ghost'); Object.assign(g.style, { width: r0.width + 'px', height: r0.height + 'px' }); document.body.append(g);
      drag.ghost = g; drag.el.classList.add('dragging'); S.sel = null;
    }
    drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
    document.querySelectorAll('.key.over').forEach((x) => x.classList.remove('over'));
    const tEl = keyAt(e.clientX, e.clientY); if (tEl && tEl !== drag.el) tEl.classList.add('over');
  };
  const onUp = (e) => {
    if (!drag) return; const moved = !!drag.ghost; const from = drag.from;
    const tEl = moved ? keyAt(e.clientX, e.clientY) : null; endDrag();
    if (!moved) return;
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 0);
    if (!tEl) return renderGrid();
    const to = Number(tEl.dataset.i); if (to === from) return renderGrid();
    const pg = page();
    if (e.ctrlKey || e.altKey) { pg.keys[to] = clone(pg.keys[from]); delete pg.keys[to].hotkey; }
    else { const tmp = pg.keys[to]; pg.keys[to] = pg.keys[from]; if (tmp && !isEmptyKey(tmp)) pg.keys[from] = tmp; else delete pg.keys[from]; }
    S.sel = to; save(); renderView();
  };
  const onKey = (e) => { if (e.key === 'Escape' && drag) { endDrag(); renderGrid(); } };
  document.addEventListener('pointermove', onMove); document.addEventListener('pointerup', onUp); document.addEventListener('keydown', onKey);
  dragCleanup = () => { document.removeEventListener('pointermove', onMove); document.removeEventListener('pointerup', onUp); document.removeEventListener('keydown', onKey); endDrag(); dragCleanup = null; };
  grid.ondragover = (e) => { e.preventDefault(); document.querySelectorAll('.key.over').forEach((x) => x.classList.remove('over')); const el = e.target.closest('.key'); if (el) el.classList.add('over'); };
  grid.ondrop = async (e) => {
    e.preventDefault(); const i = idx(e); if (i == null) return; const pg = page(); const dt = e.dataTransfer;
    const act = dt.getData('text/deck-action');
    if (act) { const k = pg.keys[i] || (pg.keys[i] = newKey()); S.sel = i; S.st = 0; addAction(k, act); renderView(); }
    else if (dt.files.length) await dropFile(i, deck.pathFor(dt.files[0]));
  };
}
const deck_emitNav = (n) => { const p = profile(); if (!p.pages[n.id]) p.pages[n.id] = { name: n.name || 'Cartella', keys: {} }; S.stack.push(n.id); S.sel = null; renderView(); };

// ---------- YouTube (yt-dlp) ----------
const YT_RE = /^https?:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i;
deck.on('yt:progress', (m) => toast(m));
async function ensureYtDlp() {
  const st = await deck.ytStatus(); if (st.installed) return true;
  if (!confirm('Per importare l\'audio da YouTube serve yt-dlp (circa 18 MB).\nVerrà scaricato da github.com/yt-dlp/yt-dlp nella cartella dati del programma.\n\nScaricarlo ora?')) return false;
  try { await deck.ytInstall(); toast('yt-dlp installato'); return true; } catch (e) { toast('Download non riuscito: ' + e.message, true); return false; }
}
async function importYouTube(url) {
  url = (url || '').trim(); if (!/^https?:\/\//i.test(url)) { toast('Link non valido', true); return null; }
  if (!(await ensureYtDlp())) return null;
  toast('Download audio in corso…');
  try { const rel = await deck.ytImport(url); toast('Audio importato: ' + rel.replace('sounds/', '')); return rel; } catch (e) { toast('YouTube: ' + e.message, true); return null; }
}
// Icona originale del programma assegnato (solo se il tasto non ha un'icona scelta a mano)
let iconTimer;
function autoIcon(t, a) {
  if (!['open-app', 'open-installed'].includes(a.type) || (t.icon && !t.iconAuto)) return;
  clearTimeout(iconTimer);
  iconTimer = setTimeout(async () => {
    let rel = null;
    try { rel = a.type === 'open-app' ? (a.settings.path && await deck.iconFile(a.settings.path)) : await deck.iconApp({ id: a.settings.appId, name: a.settings.appName }); } catch { /* nessuna icona */ }
    if (rel && (!t.icon || t.iconAuto)) { t.icon = rel; t.iconAuto = true; save(); if (a.type === 'open-installed') renderView(); else renderGrid(); }
  }, 500);
}

const row = (title, sub, ctl) => h('div', { class: 'setting' }, h('div', null, title, h('small', null, sub)), h('div', { class: 'ctl' }, ctl));
// Cambia colonne/righe mantenendo la posizione (riga, colonna) dei tasti; quelli fuori griglia sono conservati
function resizeProfile(p, nc, nr) {
  const oc = p.cols;
  Object.values(p.pages).forEach((pg) => {
    const all = { ...(pg.hidden || {}) };
    Object.entries(pg.keys).forEach(([i, k]) => { all[`${Math.floor(i / oc)},${i % oc}`] = k; });
    pg.keys = {}; pg.hidden = {};
    Object.entries(all).forEach(([rc, k]) => { const [r, c] = rc.split(',').map(Number); if (r < nr && c < nc) pg.keys[r * nc + c] = k; else pg.hidden[rc] = k; });
  });
  p.cols = nc; p.rows = nr; S.sel = null;
}

// ---------- Programmi installati ----------
let appsList = null;
async function loadApps(refresh) { if (!appsList || refresh) appsList = await deck.listApps(refresh); return appsList; }
function appRows(apps, term, onPick, extra) {
  const q = term.toLowerCase(); const shown = apps.filter((a) => !q || a.name.toLowerCase().includes(q));
  if (!shown.length) return [h('p', { class: 'hint' }, 'Nessun programma trovato.')];
  return shown.map((a) => h('div', { class: 'list-item', style: { cursor: 'pointer' }, onclick: () => onPick && onPick(a) }, I('layers', 16), h('span', { class: 'grow' }, a.name), extra ? extra(a) : null));
}
async function pickApp() {
  const d = h('dialog', { class: 'wide' }); const q = h('input', { placeholder: 'Cerca programma…' }); const box = h('div', { class: 'applist' }, h('p', { class: 'hint' }, 'Caricamento…'));
  d.append(h('b', null, 'Programmi installati'), h('div', { style: { marginTop: '8px' } }, q), box, h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => d.close() }, 'Annulla')));
  document.body.append(d); let result = null;
  const draw = (apps) => box.replaceChildren(...appRows(apps, q.value, (a) => { result = a; d.close(); }));
  loadApps().then((a) => { draw(a); q.oninput = () => draw(a); }); d.showModal(); q.focus();
  return new Promise((res) => { d.onclose = () => { d.remove(); res(result); }; });
}
async function appsTab(v) {
  const q = h('input', { placeholder: 'Cerca programma…' }); const box = h('div', null, h('p', { class: 'hint' }, 'Caricamento…'));
  const assign = (a) => h('button', { class: 'btn sm', onclick: async (e) => { e.stopPropagation(); if (S.sel == null) return toast('Vai in Deck e seleziona un tasto'); const k = page().keys[S.sel] || (page().keys[S.sel] = newKey()); k.title = k.title || a.name; if (!k.icon) { const ic = await deck.iconApp({ id: a.id, name: a.name }).catch(() => null); k.icon = ic || 'i:layers'; k.iconAuto = !!ic; } k.actions.push({ type: 'open-installed', settings: { appId: a.id, appName: a.name } }); save(); toast('Aggiunto al tasto ' + (S.sel + 1)); } }, I('plus', 13), 'Tasto');
  const launch = (a) => deck.runKey({ actions: [{ type: 'open-installed', settings: { appId: a.id, appName: a.name } }] });
  v.append(h('div', { class: 'page' }, h('h2', null, I('layers', 20), 'Programmi installati'), h('p', { class: 'hint' }, 'Tutti i programmi del PC (menu Start e app di Windows). Clic per avviare, "Tasto" per assegnarli al tasto selezionato nel Deck.'),
    h('div', { class: 'row', style: { margin: '12px 0' } }, q, h('button', { class: 'btn', onclick: async () => { box.replaceChildren(h('p', { class: 'hint' }, 'Aggiornamento…')); draw(await loadApps(true)); } }, 'Aggiorna')), box));
  const draw = (apps) => box.replaceChildren(...appRows(apps, q.value, launch, assign));
  const apps = await loadApps(); draw(apps); q.oninput = () => draw(appsList);
}

// ---------- Scheda: Suoni ----------
async function soundsTab(view) {
  const v = h('div'); view.append(v); // se intanto si cambia scheda, il risultato finisce in un contenitore già tolto
  const files = await deck.listSounds(); let current = null;
  const listEl = h('div');
  const stop = () => { if (current) { current.pause(); current = null; } };
  const draw = (arr) => listEl.replaceChildren(...(arr.length ? arr.map((f) => h('div', { class: 'list-item' }, I('music', 16), h('span', { class: 'grow' }, f.replace('sounds/', '')),
    h('button', { class: 'btn sm', onclick: () => { stop(); current = previewAudio(mediaUrl(f)); } }, I('play', 13)), h('button', { class: 'btn sm', onclick: stop }, I('stop', 13)),
    h('button', { class: 'btn sm', title: 'Assegna al tasto selezionato', onclick: () => { if (S.sel == null) return toast('Vai in Deck e seleziona un tasto'); const k = page().keys[S.sel] || (page().keys[S.sel] = newKey()); k.title = k.title || f.replace('sounds/', '').replace(/\.[^.]+$/, ''); k.icon = k.icon || 'i:bell'; k.actions.push({ type: 'play-sound', settings: { ...newSettings(actionDef('play-sound')), source: f } }); save(); toast('Aggiunto al tasto ' + (S.sel + 1)); } }, [I('plus', 13), 'Tasto']),
    h('button', { class: 'btn sm danger', onclick: async () => { if (!confirm(`Spostare "${f.replace('sounds/', '')}" nel Cestino?`)) return; stop(); try { await deck.deleteSound(f); draw(arr.filter((x) => x !== f)); } catch { toast('Non riesco a eliminarlo', true); } } }, I('trash', 14)))) : [h('p', { class: 'hint' }, 'Nessun suono nella libreria.')]));
  draw(files);
  const link = h('input', { placeholder: 'https://sito.com/suono.mp3' });
  const yt = h('input', { placeholder: 'https://www.youtube.com/watch?v=…' });
  const ytBtn = h('button', { class: 'btn primary', onclick: async () => { ytBtn.disabled = true; const rel = await importYouTube(yt.value); ytBtn.disabled = false; if (rel) renderView(); } }, I('download', 15), 'Importa audio');
  v.append(h('div', { class: 'page' }, h('h2', null, [I('music', 20), 'Suoni']), h('p', { class: 'hint' }, 'Libreria locale (cartella DeckForgeData/sounds, viaggia con il programma portable). I link diretti si assegnano dal campo "File o link" dell\'azione "Riproduci suono".'),
    h('div', { class: 'row', style: { margin: '12px 0' } }, h('button', { class: 'btn primary', onclick: async () => { const r = await deck.pickFile({ filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus'] }], copyTo: 'sounds' }); if (r) renderView(); } }, [I('plus', 15), 'Aggiungi file'])),
    h('h3', null, 'Da YouTube'), h('div', { class: 'row', style: { marginBottom: '6px' } }, yt, ytBtn), h('p', { class: 'hint', style: { marginBottom: '12px' } }, 'Scarica solo l\'audio del video nella libreria (usa yt-dlp, scaricato al primo utilizzo). Rispetta i diritti d\'autore: usa solo contenuti che puoi riutilizzare.'), h('h3', null, 'Link diretto'), h('div', { class: 'row', style: { marginBottom: '12px' } }, link, h('button', { class: 'btn', onclick: () => { if (!link.value) return; stop(); current = previewAudio(link.value); } }, [I('play', 13), 'Prova link']), h('button', { class: 'btn', onclick: () => { if (S.sel == null) return toast('Vai in Deck e seleziona un tasto'); if (!link.value) return; const k = page().keys[S.sel] || (page().keys[S.sel] = newKey()); k.icon = k.icon || 'i:bell'; k.actions.push({ type: 'play-sound', settings: { ...newSettings(actionDef('play-sound')), source: link.value } }); save(); toast('Aggiunto al tasto ' + (S.sel + 1)); } }, [I('plus', 13), 'Tasto'])), listEl));
}

// ---------- Scheda: Profili ----------
// Le cartelle svuotate restano nel profilo (si possono ancora incollare) ma non devono finire in un file da condividere
function withoutOrphans(p) {
  const c = clone(p), used = new Set(['root']);
  const walk = (o) => { if (!o || typeof o !== 'object') return; const id = o.type === 'folder' && o.settings && o.settings.folderId; if (id && !used.has(id)) { used.add(id); walk(c.pages[id]); } Object.values(o).forEach(walk); };
  walk(c.pages.root); Object.keys(c.pages).forEach((id) => { if (!used.has(id)) delete c.pages[id]; });
  return c;
}
// I profili importati cambiano id: i tasti "Cambia profilo" devono seguirli
const exportFile = (name, profiles, extra) => deck.exportProfile({ name, profiles: profiles.map(withoutOrphans), ...extra }).then((ok) => ok && toast('Esportato, con i suoni e le icone usati')).catch((e) => toast('Esportazione non riuscita: ' + e.message, true));
function addImported(list) {
  const ids = new Map(); for (const p of list) { const old = p.id; p.id = uid(); ids.set(old, p.id); }
  const relink = (o) => { if (!o || typeof o !== 'object') return; if (o.type === 'profile' && o.settings && ids.has(o.settings.profileId)) o.settings.profileId = ids.get(o.settings.profileId); Object.values(o).forEach(relink); };
  for (const p of list) { relink(p.pages); S.cfg.profiles.push(p); }
}
function profilesTab(v) {
  const page_ = h('div', { class: 'page' }, h('h2', null, [I('user', 20), 'Profili']), h('p', { class: 'hint' }, 'Ogni profilo ha le sue pagine di tasti. Puoi cambiare profilo anche da un tasto o dall\'icona nella tray.'));
  const act = (label, fn, cls = '') => h('button', { class: 'btn sm ' + cls, onclick: fn }, label);
  S.cfg.profiles.forEach((p) => page_.append(h('div', { class: 'list-item' + (p.id === S.cfg.activeProfile ? ' on' : '') },
    h('b', { class: 'grow' }, p.name), h('input', { class: 'autoapp', placeholder: 'App → profilo (es. photoshop, code)', title: 'Nomi dei processi (senza .exe, separati da virgola): quando una di queste app va in primo piano, questo profilo si attiva da solo', value: p.autoApp || '', onchange: (e) => { p.autoApp = e.target.value.trim() || undefined; save(); } }), h('span', { class: 'hint' }, `${p.cols}×${p.rows}`),
    act('Usa', () => { S.cfg.activeProfile = p.id; S.stack = ['root']; save(); renderView(); }),
    act('Rinomina', async () => { const n = await askText('Nome profilo', p.name); if (n) { p.name = n; save(); renderView(); } }),
    act('Duplica', () => { const c = clone(p); c.id = uid(); c.name = p.name + ' (copia)'; S.cfg.profiles.push(c); save(); renderView(); }),
    act('Esporta', () => exportFile(p.name, [p])),
    act('Elimina', () => { if (S.cfg.profiles.length < 2) return toast('Serve almeno un profilo', true); if (!confirm(`Eliminare "${p.name}"?`)) return; S.cfg.profiles = S.cfg.profiles.filter((x) => x !== p); if (S.cfg.activeProfile === p.id) S.cfg.activeProfile = S.cfg.profiles[0].id; save(); renderView(); }, 'danger'))));
  const sizes = [['Mini 3×2', 3, 2], ['Standard 5×3', 5, 3], ['Plus 4×2', 4, 2], ['XL 8×4', 8, 4]];
  const cur = profile();
  const resize = (c, r) => { c = Math.max(1, Math.min(20, Math.round(c) || cur.cols)); r = Math.max(1, Math.min(12, Math.round(r) || cur.rows)); resizeProfile(cur, c, r); save(); renderView(); };
  const num = (label, val, max, on) => h('div', { class: 'field', style: { width: '110px' } }, h('label', null, label), h('input', { type: 'number', min: 1, max, value: val, onchange: (e) => on(Number(e.target.value)) }));
  page_.append(h('h3', null, `Dimensione griglia di "${cur.name}"`),
    h('div', { class: 'row' }, sizes.map(([l, c, r]) => h('button', { class: 'btn' + (cur.cols === c && cur.rows === r ? ' primary' : ''), onclick: () => resize(c, r) }, l))),
    h('div', { class: 'row', style: { marginTop: '10px', alignItems: 'flex-end' } }, num('Colonne', cur.cols, 20, (v) => resize(v, cur.rows)), num('Righe', cur.rows, 12, (v) => resize(cur.cols, v)), h('span', { class: 'hint' }, `${cur.cols * cur.rows} tasti`)),
    h('div', { class: 'card', style: { marginTop: '10px' } },
      row('Adatta i tasti alla finestra', 'La griglia riempie tutto lo spazio: tasti più grandi o piccoli in base alla finestra (sempre attivo a schermo intero)', h('input', { type: 'checkbox', checked: cur.fit !== false, onchange: (e) => { cur.fit = e.target.checked; save(); renderView(); } })),
      cur.fit === false ? row('Grandezza tasto', 'In pixel', h('div', { class: 'row' }, h('input', { type: 'range', min: 48, max: 200, value: cur.size || 84, style: { width: '140px' }, oninput: (e) => { cur.size = +e.target.value; e.target.nextSibling.textContent = e.target.value + ' px'; save(); } }), h('span', { class: 'hint' }, (cur.size || 84) + ' px'))) : null));
  page_.append(h('h3', null, 'Nuovo / importa'), h('div', { class: 'row' },
    h('button', { class: 'btn primary', onclick: async () => { const n = await askText('Nome del nuovo profilo', 'Nuovo profilo'); if (!n) return; S.cfg.profiles.push({ id: uid(), name: n, cols: cur.cols, rows: cur.rows, pages: { root: { name: 'Home', keys: {} } } }); save(); renderView(); } }, [I('plus', 15), 'Nuovo profilo']),
    h('button', { class: 'btn', onclick: async () => { try { const list = await deck.importProfile(); if (!list) return; addImported(list); save(); renderView(); } catch (e) { toast(e.message, true); } } }, [I('download', 15), 'Importa'])));
  v.append(page_);
}

// ---------- Scheda: Plugin ----------
function pluginsTab(v) {
  const groups = {}; S.actions.forEach((a) => (groups[a.plugin || 'core'] = groups[a.plugin || 'core'] || []).push(a));
  v.append(h('div', { class: 'page' }, h('h2', null, [I('box', 20), 'Plugin e azioni']),
    h('p', { class: 'hint' }, `${S.plugins.length} plugin, ${S.actions.length} azioni. Per aggiungere funzioni: python tools/new_plugin.py nome --user crea un plugin in DeckForgeData/plugins (caricato al riavvio, nessuna ricompilazione).`),
    S.pluginErrors.map((x) => h('div', { class: 'card', role: 'alert', style: { padding: '12px 16px', borderColor: 'var(--danger)' } }, h('b', null, `${x.name}: non caricato`), h('div', { class: 'hint', style: { marginTop: '4px' } }, x.message))),
    h('div', { class: 'row', style: { margin: '10px 0' } }, h('button', { class: 'btn', onclick: () => deck.openData() }, [I('folderopen', 15), 'Apri cartella dati'])),
    Object.entries(groups).map(([p, acts]) => h('div', { class: 'card' }, h('b', null, p), h('div', { class: 'hint', style: { marginTop: '4px' } }, acts.map((a) => a.name).join('  ·  '))))));
}

// ---------- Scheda: Impostazioni ----------
function settingsTab(v) {
  const s = S.cfg.settings; const apply = () => { save(); deck.applySettings(s); };
  const chk = (key) => h('input', { type: 'checkbox', checked: !!s[key], onchange: (e) => { s[key] = e.target.checked; apply(); } });
  v.append(h('div', { class: 'page' }, h('h2', null, [I('settings', 20), 'Impostazioni']),
    h('h3', null, 'Avvio'),
    h('div', { class: 'card' },
      row('Avvia con Windows', 'Registra l\'exe (anche portable) nell\'avvio automatico dell\'utente', chk('autostart')),
      row('Avvio ridotto', 'Parte nascosto nella tray, senza aprire la finestra', chk('startHidden')),
      row('Riapri a schermo intero', 'Se alla chiusura lo schermo intero era aperto, lo riapre all\'avvio sullo stesso schermo', chk('restoreFs')),
      row('Chiudi nella tray', 'La X nasconde la finestra; i tasti e l\'audio restano attivi', chk('closeToTray')),
      row('Scorciatoia per mostrare/nascondere', 'Funziona da qualsiasi programma (vuoto = nessuna)', fieldInput({ key: 'showHotkey', type: 'hotkey', lazy: true, placeholder: 'es. ctrl+alt+d' }, s, save).lastChild),
      row('Avvisa delle nuove versioni', 'Una volta al giorno chiede a GitHub qual è l\'ultima versione. Non scarica nulla', chk('updates'))),
    h('h3', null, 'Soundboard'),
    soundCard(s),
    h('h3', null, 'Tema'),
    h('div', { class: 'themes' }, THEMES.map(([id, name]) => h('button', { class: 'theme' + ((s.theme || 'dark') === id ? ' on' : ''), 'data-theme': id, style: { color: 'var(--text)' }, onclick: () => { s.theme = id; applyTheme(); save(); renderView(); } }, h('div', { class: 'sw' }, ['--bg', '--panel2', '--key', '--accent'].map((v2) => h('i', { class: 'sw-' + v2.slice(2) }))), name))),
    h('h3', null, 'Sfondo'),
    h('div', { class: 'card' },
      row('Immagine di sfondo', 'Si adatta da sola alla finestra (riempie lo spazio, anche a schermo intero)', h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: async () => { const r = await deck.pickFile({ filters: [{ name: 'Immagini', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }], copyTo: 'backgrounds' }); if (r) { s.bgImage = r; save(); applyTheme(); renderView(); } } }, [I('folderopen', 15), 'Scegli']),
        s.bgImage ? h('button', { class: 'btn danger', onclick: () => { delete s.bgImage; save(); applyTheme(); renderView(); } }, 'Rimuovi') : null)),
      row('Visibilità sfondo', 'Trasparenza dell\'immagine: più bassa = più discreta sopra il colore del tema', h('input', { type: 'range', min: 5, max: 100, value: s.bgOpacity ?? 100, oninput: (e) => { s.bgOpacity = +e.target.value; applyTheme(); }, onchange: () => save() })),
      row('Sfocatura sfondo', 'Utile con immagini molto dettagliate', h('input', { type: 'range', min: 0, max: 30, value: s.bgBlur || 0, oninput: (e) => { s.bgBlur = +e.target.value; applyTheme(); }, onchange: () => save() }))),
    h('h3', null, 'Aspetto'),
    h('div', { class: 'card' },
      row('Colore accento', 'Sostituisce quello del tema', h('div', { class: 'row' }, h('input', { type: 'color', value: s.accent || themeVar('--accent'), onchange: (e) => { s.accent = e.target.value; applyTheme(); save(); } }), h('button', { class: 'btn sm', onclick: () => { s.accent = ''; applyTheme(); save(); renderView(); } }, 'Tema'))),
      row('Luminosità tasti', 'Si regola anche dalla scheda Deck', h('input', { type: 'range', min: 20, max: 100, value: s.brightness, oninput: (e) => { s.brightness = +e.target.value; save(); } }))),
    h('h3', null, 'YouTube'),
    h('div', { class: 'card' }, row('yt-dlp', 'Necessario per importare l\'audio dai video YouTube', (() => { const lbl = h('span', { class: 'hint' }, '…'); let inst = false; const b = h('button', { class: 'btn', onclick: async () => { if (!confirm(inst ? 'Aggiornare yt-dlp all\'ultima versione? (scarica da github.com/yt-dlp/yt-dlp)' : 'Scaricare yt-dlp (circa 18 MB) da github.com/yt-dlp/yt-dlp?')) return; b.disabled = true; try { if (inst) { const r = await deck.ytUpdate(); toast(r.text || 'yt-dlp aggiornato', !r.ok); } else { await deck.ytInstall(); toast('yt-dlp installato'); } } catch (e) { toast('Operazione non riuscita: ' + e.message, true); } b.disabled = false; renderView(); } }, 'Scarica'); deck.ytStatus().then((st) => { inst = st.installed; lbl.textContent = st.installed ? 'Versione ' + (st.version || '?') : 'Non installato'; b.textContent = st.installed ? 'Aggiorna' : 'Scarica'; }); return h('div', { class: 'row' }, lbl, b); })())),
    h('h3', null, 'OBS'),
    h('div', { class: 'card' },
      row('Indirizzo', 'In OBS: Strumenti → Impostazioni server WebSocket → Abilita', h('input', { value: s.obsAddress || '', placeholder: '127.0.0.1:4455', onchange: (e) => { s.obsAddress = e.target.value.trim(); save(); } })),
      row('Password', 'Resta su questo PC: non finisce nei file esportati', h('div', { class: 'row' }, h('input', { type: 'password', value: s.obsPassword || '', onchange: (e) => { s.obsPassword = e.target.value; save(); } }),
        h('button', { class: 'btn', onclick: async () => { clearTimeout(saveT); try { await deck.saveConfig(S.cfg); toast('Collegato a OBS ' + await deck.obsTest()); } catch (e) { toast(e.message, true); } } }, 'Prova')))),
    h('h3', null, 'Sistema'),
    h('div', { class: 'card' }, row('Mini statistiche', 'Finestrella sempre in primo piano con CPU, GPU, RAM e rete; si trascina dove vuoi e ricorda la posizione (anche dalla tray)', (() => { const b = h('input', { type: 'checkbox', onchange: (e) => deck.miniToggle(e.target.checked) }); deck.miniState().then((on) => { b.checked = on; }); return b; })())),
    h('h3', null, 'Dati'),
    h('div', { class: 'card' },
      row('Cartella dati', S.dataDir, h('button', { class: 'btn', onclick: () => deck.openData() }, [I('folderopen', 15), 'Apri'])),
      row('Backup configurazione', 'Esporta tutti i profili in un file, con i suoni e le icone usati', h('button', { class: 'btn', onclick: () => exportFile('DeckForge-backup', S.cfg.profiles, { settings: { ...s, obsPassword: undefined } }) }, [I('upload', 15), 'Esporta tutto'])),
      row('Backup automatici', 'Prima di ogni salvataggio (max 1 ogni 10 min: gli ultimi 20 e uno al giorno per 30 giorni) in DeckForgeData/backups', (() => { const sel = h('select'); deck.backupList().then((l) => { sel.append(h('option', { value: '' }, l.length ? `${l.length} backup…` : 'Nessun backup')); l.forEach((f) => sel.append(h('option', { value: f }, f.replace(/^config-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)\.json$/, '$3/$2/$1 $4:$5:$6')))); }); return h('div', { class: 'row' }, sel, h('button', { class: 'btn', onclick: async () => { if (!sel.value || !confirm('Ripristinare questo backup? La configurazione attuale verrà salvata a sua volta come backup.')) return; try { await deck.backupRestore(sel.value); location.reload(); } catch (e) { toast('Ripristino non riuscito: ' + e.message, true); } } }, 'Ripristina')); })()),
      row('Ripristina predefiniti', 'Cancella profili e impostazioni', h('button', { class: 'btn danger', onclick: async () => { if (!confirm('Ripristinare tutto?')) return; await deck.resetConfig(); location.reload(); } }, 'Ripristina'))),
    h('h3', null, 'Info'),
    h('div', { class: 'card' }, `DeckForge ${S.info.version} — ${S.info.portable ? 'portable' : 'sviluppo/installato'}`, h('div', { class: 'hint' }, S.info.exe),
      S.update ? h('div', { class: 'row', style: { margin: '8px 0' } }, h('b', { class: 'grow' }, `È disponibile la versione ${S.update}`), h('button', { class: 'btn primary', onclick: () => deck.openUpdate() }, I('download', 15), 'Apri la pagina')) : null)));
}

// I suoni vanno alle cuffie e al cavo virtuale; Discord usa l'altro capo del cavo come microfono.
function soundCard(s) {
  const pick = (key, kind, first) => {
    const sel = h('select', { onchange: (e) => { s[key] = e.target.value; save(); routeMic(); } }, first.map(([v, l]) => h('option', { value: v }, l)));
    navigator.mediaDevices.enumerateDevices().then((list) => {
      const names = list.filter((d) => d.kind === kind && d.label && d.deviceId !== 'default' && d.deviceId !== 'communications').map((d) => d.label);
      if (s[key] && s[key] !== 'off' && !names.includes(s[key])) sel.append(h('option', { value: s[key] }, s[key] + ' (scollegato)'));
      names.forEach((n) => sel.append(h('option', { value: n }, n)));
      sel.value = s[key] || '';
    });
    return sel;
  };
  const hint = h('div', { class: 'hint' });
  navigator.mediaDevices.enumerateDevices().then((list) => {
    hint.textContent = list.some((d) => /^CABLE Input/i.test(d.label))
      ? 'In Discord → Voce e video scegli come microfono "CABLE Output", qui attiva "Invia anche la mia voce" (altrimenti sentono solo i suoni) e disattiva la soppressione del rumore (Krisp), altrimenti taglia i suoni.'
      : 'Per far sentire i suoni su Discord serve un cavo audio virtuale (es. VB-CABLE, vb-audio.com/Cable).';
  });
  return h('div', { class: 'card' },
    row('Cuffie', 'Dove senti tu i suoni', pick('hpDevice', 'audiooutput', [['', 'Predefinito di sistema']])),
    row('Uscita verso il microfono', 'Il cavo virtuale che Discord ascolta', pick('cableDevice', 'audiooutput', [['', 'Automatico (VB-CABLE)'], ['off', 'Nessuna']])),
    row('Il tuo microfono', 'La tua voce, unita ai suoni nel cavo', pick('micDevice', 'audioinput', [['', 'Predefinito di sistema']])),
    row('Invia anche la mia voce', 'Tiene il microfono aperto finché l\'app è attiva', h('input', { type: 'checkbox', checked: !!s.micPass, onchange: (e) => { s.micPass = e.target.checked; save(); routeMic(); } })),
    hint);
}

// ---------- Avvio ----------
window.addEventListener('load', async function boot() {
  const init = await deck.init();
  Object.assign(S, { cfg: init.config, actions: init.actions, plugins: init.plugins, pluginErrors: init.pluginErrors, dataDir: init.dataDir, info: init.info });
  if (init.deckOpen) S.fs = true;
  if (!DECK_WIN) S.mode = S.cfg.settings.mode || 'edit';
  TABS.push({ id: 'deck', icon: 'grid', title: 'Deck', render: deckTab },
    { id: 'apps', icon: 'layers', title: 'Programmi', render: appsTab },
    { id: 'sounds', icon: 'music', title: 'Suoni', render: soundsTab },
    { id: 'profiles', icon: 'user', title: 'Profili', render: profilesTab },
    { id: 'plugins', icon: 'box', title: 'Plugin', render: pluginsTab },
    { id: 'settings', icon: 'settings', title: 'Impostazioni', render: settingsTab, bottom: true });
  document.body.classList.toggle('fs', DECK_WIN);
  hist.now = snap(); migrateIcons();
  applyTheme(); renderRail(); renderView();
  routeMic();
  // Ridisegna al primo frame utile e quando la finestra torna visibile (evita pannelli vuoti al primo paint)
  requestAnimationFrame(() => requestAnimationFrame(() => S.tab === 'deck' && renderGrid()));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.tab === 'deck') renderGrid(); });
});
// Migrazione: vecchie emoji -> icone monocolore
function migrateIcons() {
  const M = { '🚀': 'rocket', '🌐': 'globe', '🔔': 'bell', '🔕': 'bell-off', '⌨️': 'keyboard', '🔤': 'type', '⏱️': 'clock', '📁': 'folder', '↩️': 'back', '🏠': 'home', '👤': 'user', '🔊': 'vol-up', '🔉': 'vol-down', '🔇': 'mute', '⏯️': 'play-pause', '⏭️': 'next', '⏮️': 'prev', '🔒': 'lock', '🖥️': 'monitor', '📸': 'camera', '📝': 'note', '🧮': 'calc', '📊': 'chart' };
  let changed = false;
  const fix = (o) => { if (!o) return; if (M[o.icon]) { o.icon = 'i:' + M[o.icon]; changed = true; } };
  S.cfg.profiles.forEach((p) => Object.values(p.pages).forEach((pg) => Object.values(pg.keys).forEach((k) => { fix(k); fix(k.alt); })));
  if (changed) save();
}
