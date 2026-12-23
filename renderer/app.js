'use strict';
// ---------- Helpers ----------
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'style') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (['value', 'checked', 'disabled', 'selected', 'draggable'].includes(k)) e[k] = v; // draggable: false must reach the element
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
const THEMES = [['dark', tr('Dark')], ['light', tr('Light')], ['midnight', 'Midnight'], ['nord', 'Nord'], ['forest', tr('Forest')], ['rose', tr('Pink')], ['sand', tr('Sand')], ['mono', tr('Monochrome')], ['dracula', 'Dracula'], ['ocean', tr('Ocean')], ['sunset', tr('Sunset')], ['cyber', 'Cyber'], ['lavender', tr('Lavender')], ['mint', tr('Mint')], ['glass', 'Liquid Glass'], ['glass-light', tr('Light glass')]];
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

// ---------- State ----------
const DECK_WIN = new URLSearchParams(location.search).has('deck'); // second, full-screen window: keys only
const POPUP = new URLSearchParams(location.search).get('deck') === 'popup'; // keys popping up next to the mouse (popup.js)
const PHONE = new URLSearchParams(location.search).get('deck') === 'phone'; // in the browser of a phone (phone.js)
const S = { cfg: null, actions: [], plugins: [], info: {}, dataDir: '', tab: 'deck', mode: 'edit', stack: ['root'], sel: null, st: 0, clip: null };
const actionDef = (id) => S.actions.find((a) => a.id === id);
const profile = () => S.cfg.profiles.find((p) => p.id === S.cfg.activeProfile) || S.cfg.profiles[0];
function page() {
  const p = profile(); const id = S.stack[S.stack.length - 1];
  if (!p.pages[id]) { S.stack = ['root']; }
  return p.pages[S.stack[S.stack.length - 1]];
}
let saveT; function save(ms = 250) { clearTimeout(saveT); saveT = setTimeout(() => { track(); deck.saveConfig(S.cfg).catch((e) => { toast(tr('Changes NOT saved, trying again: {0}', e.message), true); save(4000); }); }, ms); }

// ---------- Undo / Redo: profiles only, not settings ----------
const hist = { now: null, undo: [], redo: [] };
const snap = () => JSON.stringify(S.cfg.profiles);
// what changes by using the keys (switches, stopwatch) or by selecting an empty key is not an edit to undo
const edits = (json) => JSON.stringify(JSON.parse(json), (k, v) => (['state', '_acc', '_t0'].includes(k) || (Array.isArray(v) && !v.length) ? undefined
  : k === 'keys' && v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => !isEmptyKey(x))) : v));
function track() {
  const s = snap(); if (s === hist.now) return;
  if (edits(s) !== edits(hist.now)) { hist.undo.push(hist.now); if (hist.undo.length > 50) hist.undo.shift(); hist.redo = []; }
  hist.now = s;
}
function travel(redo) {
  track(); const [from, to] = redo ? [hist.redo, hist.undo] : [hist.undo, hist.redo];
  if (!from.length) return toast(redo ? tr('Nothing to redo') : tr('Nothing to undo'));
  to.push(hist.now); hist.now = from.pop(); S.cfg.profiles = JSON.parse(hist.now); save(); renderView();
}

function mediaUrl(p) {
  if (!p) return '';
  if (PHONE || /^(https?|file|data):/i.test(p)) return p; // phone: already an address of core/phone.js
  const abs = /^[a-zA-Z]:[\\/]|^\\\\/.test(p) ? p : S.dataDir + '/' + p;
  return 'file:///' + encodeURI(abs.replace(/\\/g, '/')).replace(/[#?]/g, (c) => (c === '#' ? '%23' : '%3F'));
}

// ---------- Tab registry (open to extensions: window.DeckTabs.register) ----------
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
// ---------- Full screen: the keys in a second window, the main one stays usable ----------
S.fs = DECK_WIN; // in the main window: the second one is open
if (DECK_WIN) S.mode = 'run';
const setFullscreen = (on, displayId) => deck.fullscreen(on, displayId);
deck.on('fs', (on) => { if (!DECK_WIN) { S.fs = on; renderDeck(); } });
// shortcut: the last save wins; merge them if editing from two windows at the same moment becomes common
deck.on('cfg', (cfg) => {
  if (!S.cfg) return;
  if (cfg.activeProfile !== S.cfg.activeProfile) { S.stack = ['root']; S.sel = null; }
  S.cfg = cfg; track(); applyTheme(); routeMic(); if (!['stats', 'usage'].includes(S.tab)) renderView();
});
addEventListener('keydown', (e) => {
  if (e.key === 'F11' && S.tab === 'deck' && !PHONE) { e.preventDefault(); setFullscreen(!S.fs); }
  if (DECK_WIN || !S.cfg || e.target.closest('dialog, textarea, input:not([type=checkbox]):not([type=range]):not([type=color])')) return;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey && !e.altKey, key = e.target.closest('.key');
  if (ctrl && (k === 'z' || k === 'y') && ['deck', 'profiles'].includes(S.tab)) { e.preventDefault(); travel(k === 'y' || e.shiftKey); }
  else if (key && (k === 'enter' || k === ' ')) { e.preventDefault(); if (!e.repeat) key.click(); }
  else if (S.tab !== 'deck' || S.mode !== 'edit' || S.sel == null || e.target.closest('select')) return;
  else if (k === 'delete') clearKey(S.sel);
  else if (ctrl && k === 'c') copyKey(S.sel);
  else if (ctrl && k === 'v') pasteKey(S.sel);
});
// redrawing recreates the keys: keyboard users must not lose their place
function keepFocus(draw) {
  const a = document.activeElement, i = a && a.classList.contains('key') ? a.dataset.i : null; draw();
  const el = i != null && $(`.key[data-i="${i}"]`); if (el) el.focus({ preventScroll: true });
}
function renderView() {
  if (POPUP && !S.open) return;
  if (typeof dragCleanup === 'function' && S.tab !== 'deck') dragCleanup();
  const t = TABS.find((x) => x.id === S.tab) || TABS[0];
  document.body.classList.toggle('edit', S.mode === 'edit'); document.body.classList.toggle('run', S.mode === 'run');
  const v = $('#view'); keepFocus(() => { v.replaceChildren(); t.render(v); });
}

// ---------- Dynamic fields (built from the schema of each action) ----------
function fieldInput(f, s, onChange) {
  const set = (v) => { s[f.key] = v; onChange && onChange(); };
  const val = s[f.key] ?? f.default ?? '';
  switch (f.type) {
    case 'hidden': return null;
    case 'checkbox': return h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!val, onchange: (e) => set(e.target.checked) }), f.label);
    case 'textarea': return field(f, h('textarea', { value: val, oninput: (e) => set(e.target.value) }));
    case 'number': return field(f, h('input', { type: 'number', value: val, min: f.min, max: f.max, oninput: (e) => set(Number(e.target.value)) }));
    case 'hotkey': {
      const inp = h('input', { value: val, placeholder: f.placeholder || '', [f.lazy ? 'onchange' : 'oninput']: (e) => set(e.target.value.trim()) }); // lazy: only when typing is finished
      const rec = h('button', { class: 'btn', title: tr('Press the key or combination to assign'), onclick: () => {
        rec.textContent = tr('Press a key…');
        const stop = () => { removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKey, true); rec.removeEventListener('blur', stop); rec.textContent = tr('Record'); };
        // capture phase, so Esc, F11 etc. get assigned instead of acting on the app; PrintScreen only arrives as keyup
        const onKey = (e) => {
          e.preventDefault(); e.stopPropagation();
          if (e.type === 'keyup' && e.keyCode !== 44) return;
          const combo = comboFromEvent(e);
          if (combo) { inp.value = combo; set(combo); stop(); }
        };
        addEventListener('keydown', onKey, true); addEventListener('keyup', onKey, true); rec.addEventListener('blur', stop);
        rec.focus();
      } }, tr('Record'));
      return field(f, h('div', { class: 'row' }, inp, rec));
    }
    case 'range': { const o = h('span', { class: 'hint' }, String(val)); return field(f, h('div', { class: 'row' }, h('input', { type: 'range', min: f.min, max: f.max, value: val, oninput: (e) => { o.textContent = e.target.value; set(Number(e.target.value)); } }), o)); }
    case 'select': return field(f, h('select', { onchange: (e) => set(e.target.value) }, f.options.map(([v, l]) => h('option', { value: v, selected: v === val }, l))));
    case 'profile': return field(f, h('select', { onchange: (e) => set(e.target.value) }, h('option', { value: '' }, tr('— choose —')), S.cfg.profiles.map((p) => h('option', { value: p.id, selected: p.id === val }, p.name))));
    case 'app': {
      const lbl = h('span', { class: 'grow' }, s.appName || tr('No program chosen'));
      return field(f, h('div', { class: 'row' }, lbl, h('button', { class: 'btn', onclick: async () => { const a = await pickApp(); if (a) { s.appId = a.id; s.appName = a.name; lbl.textContent = a.name; onChange && onChange(); } } }, I('layers', 15), tr('Choose…'))));
    }
    case 'file': {
      const yt = f.copyTo === 'sounds';
      const inp = h('input', { value: val, placeholder: f.placeholder || '', oninput: (e) => set(e.target.value),
        onchange: async (e) => { if (yt && YT_RE.test(e.target.value)) { const r = await importYouTube(e.target.value); if (r) { inp.value = r; set(r); } } } });
      const b = h('button', { class: 'btn', title: tr('Browse'), onclick: async () => { const r = await deck.pickFile({ filters: f.filters, copyTo: f.copyTo }); if (r) { inp.value = r; set(r); } } }, I('folderopen', 16));
      const y = yt ? h('button', { class: 'btn', title: tr('Import audio from YouTube'), onclick: async () => { const u = await askText(tr('YouTube video link')); if (!u) return; const r = await importYouTube(u); if (r) { inp.value = r; set(r); } } }, I('download', 16)) : null;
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

// ---------- Keys ----------
const newKey = () => ({ title: '', icon: '', bg: '', fg: '', actions: [] });
const isEmptyKey = (k) => !k || (!k.title && !k.icon && !k.widget && !(k.actions || []).length && !(k.alt && (k.alt.actions || []).length));
const face = (k) => (k.toggle && k.state === 1 && k.alt) ? { ...k, ...Object.fromEntries(Object.entries(k.alt).filter(([a, v]) => a !== 'actions' && v)) } : k;
const target = (k) => (S.st === 1 && k.toggle ? (k.alt = k.alt || { title: '', icon: '', actions: [] }) : k);

const WIDGETS = {
  clock: { label: tr('Clock'), text: () => new Date().toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }) },
  date: { label: tr('Date'), text: () => new Date().toLocaleDateString(LOCALE, { day: '2-digit', month: 'short' }) },
  spotify: { label: tr('Spotify (current song)'), text: () => '' },
  mic: { label: tr('Microphone (live, click: mute)'), text: () => (!S.live || S.live.mic == null ? 'MIC —' : S.live.mic ? 'MIC OFF' : 'MIC ON'), lv: () => (S.live && S.live.mic ? 'crit' : '') },
  vol: { label: tr('System volume (live)'), text: () => (!S.live || S.live.vol == null ? '—' : S.live.muted ? tr('MUTED') : S.live.vol + '%'), lv: () => (S.live && S.live.muted ? 'crit' : '') },
  cpu: { label: 'CPU (live)', text: () => 'CPU ' + (S.live ? S.live.cpu : 0) + '%', lv: () => (S.live ? (S.live.cpu >= 90 ? 'crit' : S.live.cpu >= 70 ? 'warn' : '') : '') },
  ram: { label: 'RAM (live)', text: () => 'RAM ' + (S.live ? S.live.ram : 0) + '%', lv: () => (S.live ? (S.live.ram >= 90 ? 'crit' : S.live.ram >= 75 ? 'warn' : '') : '') },
  gpu: { label: 'GPU (live)', text: () => { needStats(); const v = lastOf('gpu'); return 'GPU ' + (v == null ? '…' : v + '%'); }, lv: () => pctLevel(lastOf('gpu')) },
  net: { label: tr('Network (live)'), text: () => { needStats(); return lastOf('rx') == null ? tr('NET …') : '↓ ' + fmtRate(lastOf('rx')) + '\n↑ ' + fmtRate(lastOf('tx')); } },
  temp: { label: tr('CPU and GPU temperatures (live)'), text: () => { needStats(); return temps().map((t) => `${t.name} ${t.text}`).join('\n'); }, lv: () => tempLevel(Math.max(...temps().map((t) => t.c))) },
  stopwatch: { label: tr('Stopwatch (click: start/stop, double: reset)'), text: (k) => { const ms = k._acc + (k._t0 ? Date.now() - k._t0 : 0); const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; } },
};

function keyEl(k, i, virtual) {
  const f = k ? face(k) : {};
  const el = h('div', { class: 'key' + (isEmptyKey(k) ? ' empty' : '') + (S.mode === 'edit' && S.sel === i && S.tab === 'deck' ? ' sel' : ''), 'data-i': i, role: 'button', 'aria-label': tr('{0}, key {1}', f.title || (WIDGETS[f.widget] || {}).label || (isEmptyKey(k) ? tr('Empty') : tr('Untitled')), i + 1) });
  if (isEmptyKey(k) && S.mode === 'run') return el;
  el.tabIndex = 0;
  if (isEmptyKey(k)) return el;
  if (k.span === 2) el.classList.add('span2');
  if (f.bg) el.style.background = f.bg; if (f.fg) el.style.color = f.fg;
  if (k.span === 2 && METERS[k.widget]) { el.append(meterEl(k)); if (k.toggle) el.append(h('div', { class: 'badge' }, '⇄')); return el; }
  if (f.icon) el.append(h('div', { class: 'ico' }, iconEl(f.icon, 30)));
  // a picture chosen by hand fills the key; icons taken from programs (iconAuto) stay small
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
  g.style.gridTemplateRows = fit ? `repeat(${p.rows},minmax(0,1fr))` : ''; g.style.setProperty('--cols', Math.min(4, p.cols)); // --cols: phone held upright
  setDim(); if (!g._ro) { g._ro = new ResizeObserver(() => { const el = [...g.children].find((x) => x.offsetWidth), r = el && el.getBoundingClientRect(); if (r) g.style.setProperty('--k', Math.min(r.width, r.height) + 'px'); }); g._ro.observe(g); }
  const covered = new Set(); const spanOk = (i) => i % p.cols + 1 < p.cols && Math.floor(i / p.cols) + 1 < p.rows;
  const els = [];
  for (let i = 0; i < p.cols * p.rows; i++) {
    const k = pg.keys[i]; if (k && k.span === 2 && !isEmptyKey(k) && spanOk(i)) [i + 1, i + p.cols, i + p.cols + 1].forEach((c) => covered.add(c));
  }
  for (let i = 0; i < p.cols * p.rows; i++) {
    if (covered.has(i)) continue;
    let k = pg.keys[i]; let virtual = false;
    if (isEmptyKey(k) && S.stack.length > 1 && i === 0) { k = { title: tr('Back'), icon: 'i:back', actions: [] }; virtual = true; }
    const el = keyEl(k, i, virtual); if (virtual) el.dataset.virtual = '1';
    if (el.classList.contains('span2') && !spanOk(i)) el.classList.remove('span2');
    els.push(el);
  }
  keepFocus(() => g.replaceChildren(...els));
  if (POPUP) popupLayout(g);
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

async function pressKey(i, pg = page(), phone) { // phone = id of the phone it was pressed from
  const k = pg.keys[i]; if (isEmptyKey(k)) return;
  if (k.widget === 'spotify') deck.spotifyCmd('toggle');
  if (k.widget === 'mic' && !(k.actions || []).length) { deck.runKey({ actions: [{ type: 'mic-toggle', settings: {} }] }, phone); }
  const el = pg === page() && document.querySelector(`.key[data-i="${i}"]`); if (el) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 120); }
  if (k.widget === 'stopwatch') { k._acc = k._acc || 0; if (k._t0) { k._acc += Date.now() - k._t0; k._t0 = 0; } else k._t0 = Date.now(); }
  const toRun = { actions: k.actions, toggle: k.toggle, state: k.state, alt: k.alt };
  const flip = k.toggle;
  if (flip) { k.state = k.state === 1 ? 0 : 1; renderGrid(); }
  if (flip || k.widget === 'stopwatch') save();
  await deck.runKey(toRun, phone);
}

// Global shortcut of a key, or a press from the phone (twice = double tap)
deck.on('press', ({ page: id, i, phone, twice }) => {
  const pg = S.cfg && profile().pages[id]; if (!pg) return; pressKey(i, pg, phone);
  const k = pg.keys[i]; if (twice && k && k.widget === 'stopwatch') { k._acc = 0; k._t0 = 0; save(); updWidgets(); }
});
deck.on('update', (u) => { S.update = u; updateBar(); if (S.tab === 'settings') renderView(); });

// Navigation requested by actions
deck.on('nav', (n) => {
  const p = profile();
  if (n.type === 'folder') { if (!p.pages[n.id]) p.pages[n.id] = { name: n.name || tr('Folder'), keys: {} }; S.stack.push(n.id); }
  else if (n.type === 'back') { if (S.stack.length > 1) S.stack.pop(); }
  else if (n.type === 'home') S.stack = ['root'];
  else if (n.type === 'profile' && S.cfg.profiles.some((x) => x.id === n.id)) { S.cfg.activeProfile = n.id; S.stack = ['root']; save(); }
  S.sel = null; if (S.tab === 'deck') renderDeck();
});
deck.on('toast', (t) => toast(t.msg, t.error));

// ---------- Tab: Deck ----------
function renderDeck() { if (S.tab === 'deck') renderView(); }

function profileSelect() {
  return h('select', { onchange: (e) => { S.cfg.activeProfile = e.target.value; S.stack = ['root']; S.sel = null; save(); renderView(); } },
    S.cfg.profiles.map((p) => h('option', { value: p.id, selected: p.id === S.cfg.activeProfile }, p.name)));
}

function addAction(k, type) {
  const def = actionDef(type); if (!def) return;
  const t = target(k); t.actions = t.actions || []; t.actions.push({ type, settings: newSettings(def) }); save();
}

const copyKey = (i) => { S.clip = clone(page().keys[i] || newKey()); delete S.clip.hotkey; }; // a global shortcut belongs to one key only
const pasteKey = (i) => { if (!S.clip) return; page().keys[i] = clone(S.clip); save(); renderView(); };
const clearKey = (i) => { delete page().keys[i]; save(); renderView(); };

// Cards of a list of actions, shared by the keys and by the automatic rules. edited(action) = one of its fields changed
function actionCards(list, edited, note = () => null) {
  const redraw = () => { save(); renderView(); }, swap = (a, b) => { if (!list[b]) return; [list[a], list[b]] = [list[b], list[a]]; redraw(); };
  return list.map((a, n) => {
    const def = actionDef(a.type) || { name: tr('{0} (missing)', a.type), icon: 'i:box', fields: [] }; a.settings = a.settings || {};
    return h('div', { class: 'act' },
      h('div', { class: 'act-h' }, iconEl(def.icon, 16), h('span', { class: 'grow' }, def.name), note(def),
        h('button', { class: 'btn sm', title: tr('Move up'), 'aria-label': tr('Move up'), onclick: () => swap(n, n - 1) }, '↑'),
        h('button', { class: 'btn sm', title: tr('Move down'), 'aria-label': tr('Move down'), onclick: () => swap(n, n + 1) }, '↓'),
        h('button', { class: 'btn sm danger', title: tr('Remove'), 'aria-label': tr('Remove'), onclick: () => { list.splice(n, 1); redraw(); } }, '✕')),
      def.fields.map((f) => fieldInput(f, a.settings, () => { save(); if (edited) edited(a); })));
  });
}

function editor() {
  const wrap = h('div', { id: 'editor', class: 'sec' });
  if (S.sel == null) { wrap.append(h('p', { class: 'hint' }, tr('Select a key to edit it. Drag actions from the library, or drag a program / sound / picture from your PC straight onto the key.'))); return wrap; }
  const pg = page(); const k = pg.keys[S.sel] || (pg.keys[S.sel] = newKey());
  const t = target(k); const refresh = () => { save(); renderGrid(); };
  wrap.append(h('div', { class: 'row' }, h('b', { class: 'grow' }, tr('Key {0}', S.sel + 1)), h('button', { class: 'btn sm', onclick: () => pressKey(S.sel) }, [I('play', 13), tr('Test')]), h('button', { class: 'btn sm danger', title: tr('Del'), onclick: () => { const i = S.sel; S.sel = null; clearKey(i); } }, tr('Clear'))));
  wrap.append(h('label', { class: 'row', style: { margin: '8px 0' } }, h('input', { type: 'checkbox', checked: !!k.toggle, onchange: (e) => { k.toggle = e.target.checked; k.alt = k.alt || { title: '', icon: '', actions: [] }; S.st = 0; save(); renderView(); } }), tr('Switch (2 states)')));
  if (k.toggle) wrap.append(h('div', { class: 'seg' }, [0, 1].map((n) => h('button', { class: 'btn' + (S.st === n ? ' on' : ''), onclick: () => { S.st = n; renderView(); } }, tr('State {0}', n + 1)))));
  const txt = (key, label, ph) => h('div', { class: 'field' }, h('label', null, label), h('input', { value: t[key] || '', placeholder: ph || '', oninput: (e) => { t[key] = e.target.value; refresh(); } }));
  wrap.append(txt('title', tr('Title')));
  const icon = h('input', { value: t.icon || '', placeholder: tr('Emoji or image'), oninput: (e) => { t.icon = e.target.value; t.iconAuto = false; refresh(); } });
  wrap.append(h('div', { class: 'field' }, h('label', null, tr('Icon')), h('div', { class: 'row' }, icon, h('button', { class: 'btn', title: tr('Choose an image'), onclick: async () => { const r = await deck.pickFile({ filters: [{ name: tr('Images'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico'] }], copyTo: 'icons' }); if (r) { t.icon = r; t.iconAuto = false; refresh(); renderView(); } } }, I('image', 16)))));
  const names = Object.keys(ICONS);
  wrap.append(h('details', null, h('summary', null, tr('Single-color icon library')), h('div', { class: 'iconpick' }, names.map((n) => h('button', { title: n, onclick: () => { t.icon = 'i:' + n; t.iconAuto = false; refresh(); renderView(); } }, I(n, 18))))));
  const col = (key, label, def) => h('div', { class: 'field' }, h('label', null, label), h('input', { type: 'color', value: t[key] || k[key] || def, oninput: (e) => { t[key] = e.target.value; refresh(); } }));
  wrap.append(h('div', { class: 'row' }, col('bg', tr('Background'), themeVar('--key')), col('fg', tr('Icon / text'), themeVar('--keyfg')), h('button', { class: 'btn sm', title: tr('Theme colors'), onclick: () => { t.bg = ''; t.fg = ''; refresh(); renderView(); } }, tr('Reset'))));
  wrap.append(h('div', { class: 'field' }, h('label', null, tr('Live widget')), h('select', { onchange: (e) => { k.widget = e.target.value || undefined; if (k.widget !== 'spotify' && !METERS[k.widget]) delete k.span; refresh(); renderView(); } }, h('option', { value: '' }, tr('None')), Object.entries(WIDGETS).map(([id, w]) => h('option', { value: id, selected: k.widget === id }, w.label)))));
  if (k.widget === 'spotify' || METERS[k.widget]) wrap.append(h('div', { class: 'field' }, h('label', null, tr('Widget size')), h('select', { onchange: (e) => { k.span = Number(e.target.value) === 2 ? 2 : undefined; save(); renderView(); } }, h('option', { value: 1, selected: k.span !== 2 }, 'Standard (1×1)'), h('option', { value: 2, selected: k.span === 2 }, tr('Large (2×2)')))), h('div', { class: 'hint' }, k.widget === 'spotify' ? tr('Shows the song playing in Spotify (desktop app open). Click on the widget: play/pause.') : tr('The large size also shows the graph of the last minute.') + (k.widget === 'temp' ? ' ' + tr('The temperature of the CPU (and of non-NVIDIA GPUs) needs LibreHardwareMonitor running with its web server (port 8085).') : '')));
  wrap.append(fieldInput({ key: 'hotkey', type: 'hotkey', lazy: true, label: tr('Global shortcut: presses this key from any program'), placeholder: tr('e.g. ctrl+alt+1') }, k, save));
  wrap.append(h('h3', null, k.toggle ? tr('Actions (state {0}), run in order', S.st + 1) : tr('Actions, run in order')));
  const list = t.actions = t.actions || [];
  if (!list.length) wrap.append(h('p', { class: 'hint' }, tr('No actions. Click one in the library or drag it onto the key.')));
  wrap.append(...actionCards(list, (a) => autoIcon(t, a)));
  return wrap;
}

function library() {
  const wrap = h('div', { id: 'library', class: 'sec' });
  const q = h('input', { placeholder: tr('Search actions…') });
  const box = h('div');
  const draw = () => {
    const term = q.value.toLowerCase(); const cats = {};
    S.actions.filter((a) => !term || (a.name + a.category).toLowerCase().includes(term)).forEach((a) => (cats[a.category] = cats[a.category] || []).push(a));
    box.replaceChildren(...Object.entries(cats).flatMap(([c, items]) => [h('div', { class: 'lib-cat' }, c), ...items.map((a) => h('div', { class: 'lib-item', draggable: 'true', title: a.description || '', ondragstart: (e) => e.dataTransfer.setData('text/deck-action', a.id), onclick: () => { if (S.sel == null) return toast(tr('Select a key first')); const k = page().keys[S.sel] || (page().keys[S.sel] = newKey()); addAction(k, a.id); renderView(); } }, iconEl(a.icon, 16), a.name))]));
  };
  q.oninput = draw; draw(); wrap.append(q, box); return wrap;
}

// context menu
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
  const sel = h('select', { class: 'fssel', title: tr('Target screen'), style: { display: 'none' } });
  const btn = h('button', { class: 'btn', title: S.fs ? tr('Close the full screen') : tr('Open the keys full screen in a second window (F11)'), onclick: () => setFullscreen(!S.fs, Number(sel.value) || undefined) }, I(S.fs ? 'shrink' : 'expand', 15), DECK_WIN ? tr('Exit') : S.fs ? tr('Close full screen') : tr('Full screen'));
  wrap.append(sel, btn);
  if (!S.fs) fillDisplays(sel);
  return wrap;
}
async function fillDisplays(sel) {
  const d = await deck.displays();
  const pick = d.find((x) => String(x.id) === sel.value) || d.find((x) => !x.current); // keeps the screen already chosen, if it is still there
  sel.replaceChildren(...(d.length > 1 ? d : []).map((x) => h('option', { value: x.id, selected: x === pick }, x.label)));
  sel.style.display = d.length > 1 ? '' : 'none';
}
// only the menu: redrawing the view would lose the text being typed
deck.on('displays', () => { const sel = $('.fssel'); if (sel && !S.fs) fillDisplays(sel); });
let dragCleanup = null; let suppressClick = false;
function deckTab(v) {
  const p = profile();
  const top = PHONE ? null : h('div', { class: 'topbar' },
    profileSelect(),
    DECK_WIN ? null : h('button', { class: 'btn', onclick: () => openTab('profiles') }, I('user', 15), tr('Manage')),
    h('span', { class: 'grow' }),
    h('span', { class: 'hint' }, I('sun', 15)), h('input', { type: 'range', min: 20, max: 100, value: S.cfg.settings.brightness, style: { width: '110px' }, oninput: (e) => { S.cfg.settings.brightness = +e.target.value; setDim(); save(); } }),
    fsControls(),
    DECK_WIN ? null : h('button', { class: 'btn primary', onclick: () => { S.mode = S.cfg.settings.mode = S.mode === 'edit' ? 'run' : 'edit'; save(); renderView(); } }, S.mode === 'edit' ? [I('play', 14), tr('Run')] : [I('edit', 14), tr('Edit')]));
  const grid = h('div', { id: 'grid', class: 'grid' });
  const history = [['undo', tr('Undo (Ctrl+Z)'), false], ['redo', tr('Redo (Ctrl+Y)'), true]].map(([ic, title, redo]) => h('button', { title, 'aria-label': title, onclick: () => travel(redo) }, I(ic, 16)));
  const stage = h('div', { class: 'stage' }, top, h('div', { class: 'row' }, h('div', { id: 'crumbs', class: 'crumbs grow' }), S.mode === 'edit' && !DECK_WIN ? h('div', { class: 'crumbs' }, history) : null), h('div', { class: 'deckwrap' }, h('div', { class: 'device' }, grid)));
  v.append(h('div', { class: 'deckview' }, stage, S.mode === 'edit' && !DECK_WIN ? h('aside', { class: 'side' }, editor(), library()) : null));
  renderGrid();

  const idx = (e) => { const el = e.target.closest('.key'); return el ? Number(el.dataset.i) : null; };
  grid.onclick = (e) => {
    if (suppressClick) return;
    const cb = e.target.closest('[data-cmd]'); if (cb && S.mode === 'run') return PHONE ? phonePress(idx(e), cb.dataset.cmd) : deck.spotifyCmd(cb.dataset.cmd);
    const i = idx(e); if (i == null) return; const el = e.target.closest('.key');
    if (el.dataset.virtual) { S.stack.pop(); S.sel = null; return renderView(); }
    if (S.mode === 'run') return PHONE ? phonePress(i) : POPUP ? popupPress(i) : pressKey(i);
    S.sel = i; S.st = 0; renderView();
  };
  grid.ondblclick = (e) => {
    const i = idx(e); if (i == null) return; const k = page().keys[i];
    if (S.mode === 'run') { if (k && k.widget === 'stopwatch') { k._acc = 0; k._t0 = 0; save(); updWidgets(); } return; }
    const f = k && [...(k.actions || []), ...((k.alt && k.alt.actions) || [])].find((a) => a.type === 'folder');
    if (f) deck_emitNav({ type: 'folder', id: f.settings.folderId, name: f.settings.name });
  };
  grid.oncontextmenu = (e) => {
    e.preventDefault(); const i = idx(e); if (POPUP && i != null) return popupPress(i, true);
    if (i == null || S.mode === 'run') return; // on touch screens a long press would open "Clear"
    showCtx(e.clientX, e.clientY, [[tr('Run'), () => pressKey(i)], [tr('Copy'), () => copyKey(i)], [tr('Paste'), () => pasteKey(i)], [tr('Clear'), () => clearKey(i)]]);
  };
  // Dragging keys: only in Edit mode; Ctrl/Alt = copy instead of swap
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
const deck_emitNav = (n) => { const p = profile(); if (!p.pages[n.id]) p.pages[n.id] = { name: n.name || tr('Folder'), keys: {} }; S.stack.push(n.id); S.sel = null; renderView(); };

// ---------- YouTube (yt-dlp) ----------
const YT_RE = /^https?:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i;
deck.on('yt:progress', (m) => toast(m));
async function ensureYtDlp() {
  const st = await deck.ytStatus(); if (st.installed) return true;
  if (!confirm(tr('Importing audio from YouTube needs yt-dlp (about 18 MB).\nIt will be downloaded from github.com/yt-dlp/yt-dlp into the program data folder.\n\nDownload it now?'))) return false;
  try { await deck.ytInstall(); toast(tr('yt-dlp installed')); return true; } catch (e) { toast(tr('Download failed: {0}', e.message), true); return false; }
}
async function importYouTube(url) {
  url = (url || '').trim(); if (!/^https?:\/\//i.test(url)) { toast(tr('Invalid link'), true); return null; }
  if (!(await ensureYtDlp())) return null;
  toast(tr('Downloading the audio…'));
  try { const rel = await deck.ytImport(url); toast(tr('Audio imported: {0}', rel.replace('sounds/', ''))); return rel; } catch (e) { toast('YouTube: ' + e.message, true); return null; }
}
// Original icon of the assigned program (only if the key has no icon chosen by hand)
let iconTimer;
function autoIcon(t, a) {
  if (!['open-app', 'open-installed'].includes(a.type) || (t.icon && !t.iconAuto)) return;
  clearTimeout(iconTimer);
  iconTimer = setTimeout(async () => {
    let rel = null;
    try { rel = a.type === 'open-app' ? (a.settings.path && await deck.iconFile(a.settings.path)) : await deck.iconApp({ id: a.settings.appId, name: a.settings.appName }); } catch { /* no icon */ }
    if (rel && (!t.icon || t.iconAuto)) { t.icon = rel; t.iconAuto = true; save(); if (a.type === 'open-installed') renderView(); else renderGrid(); }
  }, 500);
}

const row = (title, sub, ctl) => h('div', { class: 'setting' }, h('div', null, title, h('small', null, sub)), h('div', { class: 'ctl' }, ctl));
// Changes columns/rows keeping the position (row, column) of the keys; those outside the grid are kept aside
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

// ---------- Installed programs ----------
let appsList = null;
async function loadApps(refresh) { if (!appsList || refresh) appsList = await deck.listApps(refresh); return appsList; }
function appRows(apps, term, onPick, extra) {
  const q = term.toLowerCase(); const shown = apps.filter((a) => !q || a.name.toLowerCase().includes(q));
  if (!shown.length) return [h('p', { class: 'hint' }, tr('No program found.'))];
  return shown.map((a) => h('div', { class: 'list-item', style: { cursor: 'pointer' }, onclick: () => onPick && onPick(a) }, I('layers', 16), h('span', { class: 'grow' }, a.name), extra ? extra(a) : null));
}
async function pickApp() {
  const d = h('dialog', { class: 'wide' }); const q = h('input', { placeholder: tr('Search programs…') }); const box = h('div', { class: 'applist' }, h('p', { class: 'hint' }, tr('Loading…')));
  d.append(h('b', null, tr('Installed programs')), h('div', { style: { marginTop: '8px' } }, q), box, h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => d.close() }, tr('Cancel'))));
  document.body.append(d); let result = null;
  const draw = (apps) => box.replaceChildren(...appRows(apps, q.value, (a) => { result = a; d.close(); }));
  loadApps().then((a) => { draw(a); q.oninput = () => draw(a); }); d.showModal(); q.focus();
  return new Promise((res) => { d.onclose = () => { d.remove(); res(result); }; });
}
async function appsTab(v) {
  const q = h('input', { placeholder: tr('Search programs…') }); const box = h('div', null, h('p', { class: 'hint' }, tr('Loading…')));
  const assign = (a) => h('button', { class: 'btn sm', onclick: async (e) => { e.stopPropagation(); if (S.sel == null) return toast(tr('Go to Deck and select a key')); const k = page().keys[S.sel] || (page().keys[S.sel] = newKey()); k.title = k.title || a.name; if (!k.icon) { const ic = await deck.iconApp({ id: a.id, name: a.name }).catch(() => null); k.icon = ic || 'i:layers'; k.iconAuto = !!ic; } k.actions.push({ type: 'open-installed', settings: { appId: a.id, appName: a.name } }); save(); toast(tr('Added to key {0}', S.sel + 1)); } }, I('plus', 13), tr('Key'));
  const launch = (a) => deck.runKey({ actions: [{ type: 'open-installed', settings: { appId: a.id, appName: a.name } }] });
  v.append(h('div', { class: 'page' }, h('h2', null, I('layers', 20), tr('Installed programs')), h('p', { class: 'hint' }, tr('Every program on this PC (Start menu and Windows apps). Click to open it, "Key" to assign it to the key selected in the Deck.')),
    h('div', { class: 'row', style: { margin: '12px 0' } }, q, h('button', { class: 'btn', onclick: async () => { box.replaceChildren(h('p', { class: 'hint' }, tr('Refreshing…'))); draw(await loadApps(true)); } }, tr('Refresh'))), box));
  const draw = (apps) => box.replaceChildren(...appRows(apps, q.value, launch, assign));
  const apps = await loadApps(); draw(apps); q.oninput = () => draw(appsList);
}

// ---------- Tab: Sounds ----------
async function soundsTab(view) {
  const v = h('div'); view.append(v); // if the tab changes meanwhile, the result lands in a container already removed
  const files = await deck.listSounds(); let current = null;
  const listEl = h('div');
  const stop = () => { if (current) { current.pause(); current = null; } };
  const draw = (arr) => listEl.replaceChildren(...(arr.length ? arr.map((f) => h('div', { class: 'list-item' }, I('music', 16), h('span', { class: 'grow' }, f.replace('sounds/', '')),
    h('button', { class: 'btn sm', onclick: () => { stop(); current = previewAudio(mediaUrl(f)); } }, I('play', 13)), h('button', { class: 'btn sm', onclick: stop }, I('stop', 13)),
    h('button', { class: 'btn sm', title: tr('Assign to the selected key'), onclick: () => { if (S.sel == null) return toast(tr('Go to Deck and select a key')); const k = page().keys[S.sel] || (page().keys[S.sel] = newKey()); k.title = k.title || f.replace('sounds/', '').replace(/\.[^.]+$/, ''); k.icon = k.icon || 'i:bell'; k.actions.push({ type: 'play-sound', settings: { ...newSettings(actionDef('play-sound')), source: f } }); save(); toast(tr('Added to key {0}', S.sel + 1)); } }, [I('plus', 13), tr('Key')]),
    h('button', { class: 'btn sm danger', onclick: async () => { if (!confirm(tr('Move "{0}" to the Recycle Bin?', f.replace('sounds/', '')))) return; stop(); try { await deck.deleteSound(f); draw(arr.filter((x) => x !== f)); } catch { toast(tr('Could not delete it'), true); } } }, I('trash', 14)))) : [h('p', { class: 'hint' }, tr('No sounds in the library.'))]));
  draw(files);
  const link = h('input', { placeholder: 'https://example.com/sound.mp3' });
  const yt = h('input', { placeholder: 'https://www.youtube.com/watch?v=…' });
  const ytBtn = h('button', { class: 'btn primary', onclick: async () => { ytBtn.disabled = true; const rel = await importYouTube(yt.value); ytBtn.disabled = false; if (rel) renderView(); } }, I('download', 15), tr('Import audio'));
  v.append(h('div', { class: 'page' }, h('h2', null, [I('music', 20), tr('Sounds')]), h('p', { class: 'hint' }, tr('Local library (DeckForgeData/sounds folder, it travels with the portable program). Direct links go into the "File or link" field of the "Play sound" action.')),
    h('div', { class: 'row', style: { margin: '12px 0' } }, h('button', { class: 'btn primary', onclick: async () => { const r = await deck.pickFile({ filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus'] }], copyTo: 'sounds' }); if (r) renderView(); } }, [I('plus', 15), tr('Add a file')])),
    h('h3', null, tr('From YouTube')), h('div', { class: 'row', style: { marginBottom: '6px' } }, yt, ytBtn), h('p', { class: 'hint', style: { marginBottom: '12px' } }, tr('Downloads only the audio of the video into the library (uses yt-dlp, downloaded on first use). Respect copyright: only use content you are allowed to reuse.')), h('h3', null, tr('Direct link')), h('div', { class: 'row', style: { marginBottom: '12px' } }, link, h('button', { class: 'btn', onclick: () => { if (!link.value) return; stop(); current = previewAudio(link.value); } }, [I('play', 13), tr('Test link')]), h('button', { class: 'btn', onclick: () => { if (S.sel == null) return toast(tr('Go to Deck and select a key')); if (!link.value) return; const k = page().keys[S.sel] || (page().keys[S.sel] = newKey()); k.icon = k.icon || 'i:bell'; k.actions.push({ type: 'play-sound', settings: { ...newSettings(actionDef('play-sound')), source: link.value } }); save(); toast(tr('Added to key {0}', S.sel + 1)); } }, [I('plus', 13), tr('Key')])), listEl));
}

// ---------- Tab: Profiles ----------
// Emptied folders stay in the profile (they can still be pasted) but must not end up in a file to share
function withoutOrphans(p) {
  const c = clone(p), used = new Set(['root']);
  const walk = (o) => { if (!o || typeof o !== 'object') return; const id = o.type === 'folder' && o.settings && o.settings.folderId; if (id && !used.has(id)) { used.add(id); walk(c.pages[id]); } Object.values(o).forEach(walk); };
  walk(c.pages.root); Object.keys(c.pages).forEach((id) => { if (!used.has(id)) delete c.pages[id]; });
  return c;
}
// Imported profiles get a new id: the "Switch profile" keys must follow them
const exportFile = (name, profiles, extra) => deck.exportProfile({ name, profiles: profiles.map(withoutOrphans), ...extra }).then((ok) => ok && toast(tr('Exported, with the sounds and icons in use'))).catch((e) => toast(tr('Export failed: {0}', e.message), true));
function addImported(list) {
  const ids = new Map(); for (const p of list) { const old = p.id; p.id = uid(); ids.set(old, p.id); }
  const relink = (o) => { if (!o || typeof o !== 'object') return; if (o.type === 'profile' && o.settings && ids.has(o.settings.profileId)) o.settings.profileId = ids.get(o.settings.profileId); Object.values(o).forEach(relink); };
  for (const p of list) { relink(p.pages); S.cfg.profiles.push(p); }
}
function profilesTab(v) {
  const page_ = h('div', { class: 'page' }, h('h2', null, [I('user', 20), tr('Profiles')]), h('p', { class: 'hint' }, tr('Each profile has its own pages of keys. You can also switch profile from a key or from the tray icon.')));
  const act = (label, fn, cls = '') => h('button', { class: 'btn sm ' + cls, onclick: fn }, label);
  S.cfg.profiles.forEach((p) => page_.append(h('div', { class: 'list-item' + (p.id === S.cfg.activeProfile ? ' on' : '') },
    h('b', { class: 'grow' }, p.name), h('input', { class: 'autoapp', placeholder: tr('App → profile (e.g. photoshop, code)'), title: tr('Process names (without .exe, separated by commas): when one of these apps comes to the foreground this profile turns on by itself'), value: p.autoApp || '', onchange: (e) => { p.autoApp = e.target.value.trim() || undefined; save(); } }), h('span', { class: 'hint' }, `${p.cols}×${p.rows}`),
    act(tr('Use'), () => { S.cfg.activeProfile = p.id; S.stack = ['root']; save(); renderView(); }),
    act(tr('Rename'), async () => { const n = await askText(tr('Profile name'), p.name); if (n) { p.name = n; save(); renderView(); } }),
    act(tr('Duplicate'), () => { const c = clone(p); c.id = uid(); c.name = tr('{0} (copy)', p.name); S.cfg.profiles.push(c); save(); renderView(); }),
    act(tr('Export'), () => exportFile(p.name, [p])),
    act(tr('Delete'), () => { if (S.cfg.profiles.length < 2) return toast(tr('At least one profile is needed'), true); if (!confirm(tr('Delete "{0}"?', p.name))) return; S.cfg.profiles = S.cfg.profiles.filter((x) => x !== p); if (S.cfg.activeProfile === p.id) S.cfg.activeProfile = S.cfg.profiles[0].id; save(); renderView(); }, 'danger'))));
  const sizes = [['Mini 3×2', 3, 2], ['Standard 5×3', 5, 3], ['Plus 4×2', 4, 2], ['XL 8×4', 8, 4]];
  const cur = profile();
  const resize = (c, r) => { c = Math.max(1, Math.min(20, Math.round(c) || cur.cols)); r = Math.max(1, Math.min(12, Math.round(r) || cur.rows)); resizeProfile(cur, c, r); save(); renderView(); };
  const num = (label, val, max, on) => h('div', { class: 'field', style: { width: '110px' } }, h('label', null, label), h('input', { type: 'number', min: 1, max, value: val, onchange: (e) => on(Number(e.target.value)) }));
  page_.append(h('h3', null, tr('Grid size of "{0}"', cur.name)),
    h('div', { class: 'row' }, sizes.map(([l, c, r]) => h('button', { class: 'btn' + (cur.cols === c && cur.rows === r ? ' primary' : ''), onclick: () => resize(c, r) }, l))),
    h('div', { class: 'row', style: { marginTop: '10px', alignItems: 'flex-end' } }, num(tr('Columns'), cur.cols, 20, (v) => resize(v, cur.rows)), num(tr('Rows'), cur.rows, 12, (v) => resize(cur.cols, v)), h('span', { class: 'hint' }, tr('{0} keys', cur.cols * cur.rows))),
    h('div', { class: 'card', style: { marginTop: '10px' } },
      row(tr('Fit the keys to the window'), tr('The grid fills all the space: keys get bigger or smaller with the window (always on in full screen)'), h('input', { type: 'checkbox', checked: cur.fit !== false, onchange: (e) => { cur.fit = e.target.checked; save(); renderView(); } })),
      cur.fit === false ? row(tr('Key size'), tr('In pixels'), h('div', { class: 'row' }, h('input', { type: 'range', min: 48, max: 200, value: cur.size || 84, style: { width: '140px' }, oninput: (e) => { cur.size = +e.target.value; e.target.nextSibling.textContent = e.target.value + ' px'; save(); } }), h('span', { class: 'hint' }, (cur.size || 84) + ' px'))) : null));
  page_.append(h('h3', null, tr('New / import')), h('div', { class: 'row' },
    h('button', { class: 'btn primary', onclick: async () => { const n = await askText(tr('Name of the new profile'), tr('New profile')); if (!n) return; S.cfg.profiles.push({ id: uid(), name: n, cols: cur.cols, rows: cur.rows, pages: { root: { name: 'Home', keys: {} } } }); save(); renderView(); } }, [I('plus', 15), tr('New profile')]),
    h('button', { class: 'btn', onclick: async () => { try { const list = await deck.importProfile(); if (!list) return; addImported(list); save(); renderView(); } catch (e) { toast(e.message, true); } } }, [I('download', 15), tr('Import')])));
  v.append(page_);
}

// ---------- Tab: Plugins ----------
function pluginsTab(v) {
  const groups = {}; S.actions.forEach((a) => (groups[a.plugin || 'core'] = groups[a.plugin || 'core'] || []).push(a));
  v.append(h('div', { class: 'page' }, h('h2', null, [I('box', 20), tr('Plugins and actions')]),
    h('p', { class: 'hint' }, tr('{0} plugins, {1} actions. To add your own: python tools/new_plugin.py name --user creates a plugin in DeckForgeData/plugins (loaded at the next start, nothing to rebuild).', S.plugins.length, S.actions.length)),
    S.pluginErrors.map((x) => h('div', { class: 'card', role: 'alert', style: { padding: '12px 16px', borderColor: 'var(--danger)' } }, h('b', null, tr('{0}: not loaded', x.name)), h('div', { class: 'hint', style: { marginTop: '4px' } }, x.message))),
    h('div', { class: 'row', style: { margin: '10px 0' } }, h('button', { class: 'btn', onclick: () => deck.openData() }, [I('folderopen', 15), tr('Open the data folder')])),
    Object.entries(groups).map(([p, acts]) => h('div', { class: 'card' }, h('b', null, p), h('div', { class: 'hint', style: { marginTop: '4px' } }, acts.map((a) => a.name).join('  ·  '))))));
}

// ---------- Tab: Settings ----------
function settingsTab(v) {
  const s = S.cfg.settings; const apply = () => { save(); deck.applySettings(s); };
  const chk = (key) => h('input', { type: 'checkbox', checked: !!s[key], onchange: (e) => { s[key] = e.target.checked; apply(); } });
  v.append(h('div', { class: 'page' }, h('h2', null, [I('settings', 20), tr('Settings')]),
    h('h3', null, tr('General')),
    h('div', { class: 'card' },
      row(tr('Language'), tr('Changing it reloads the windows'), h('select', { onchange: async (e) => { s.lang = e.target.value; clearTimeout(saveT); await deck.saveConfig(S.cfg); deck.applyLang(); } }, [['', tr('Like Windows')], ...Object.entries(LANGS)].map(([id, name]) => h('option', { value: id, selected: (s.lang || '') === id }, name)))),
      row(tr('Start with Windows'), tr('Adds the exe (portable too) to the programs that start with your account'), chk('autostart')),
      row(tr('Start minimized'), tr('Starts hidden in the tray, without opening the window'), chk('startHidden')),
      row(tr('Reopen full screen'), tr('If the full screen was open when you quit, it opens again on the same screen'), chk('restoreFs')),
      row(tr('Close to tray'), tr('The X hides the window; keys and audio keep working'), chk('closeToTray')),
      row(tr('Shortcut to show/hide'), tr('Works from any program (empty = none)'), fieldInput({ key: 'showHotkey', type: 'hotkey', lazy: true, placeholder: tr('e.g. ctrl+alt+d') }, s, save).lastChild),
      row(tr('Pop-up deck'), tr('Shortcut that shows the keys next to the mouse, on top of games and programs. Press them with a click or with the numbers 1-9; right click = press and keep it open; Esc or a click outside = close'), fieldInput({ key: 'popupHotkey', type: 'hotkey', lazy: true, placeholder: tr('e.g. ctrl+alt+s, f13') }, s, save).lastChild),
      row(tr('Update by itself'), tr('Downloads new versions from GitHub, checks them and uses them from the next start. Never during a full-screen game. Off = checks only when you ask, in the Info section'), chk('updates')),
      row(tr('Desktop shortcut'), tr('Creates an icon on the desktop that opens DeckForge'), h('button', { class: 'btn', onclick: async () => {
        if (!confirm(tr('Create the DeckForge shortcut on the desktop?\nIt opens {0}\nIf there is already a shortcut with this name, it is replaced.', S.info.exe))) return;
        try { await deck.desktopShortcut(); toast(tr('Shortcut created on the desktop')); } catch (e) { toast(e.message, true); }
      } }, tr('Create')))),
    h('h3', null, tr('Phone')),
    phoneCard(),
    h('h3', null, 'Soundboard'),
    soundCard(s),
    h('h3', null, tr('Theme')),
    h('div', { class: 'themes' }, THEMES.map(([id, name]) => h('button', { class: 'theme' + ((s.theme || 'dark') === id ? ' on' : ''), 'data-theme': id, style: { color: 'var(--text)' }, onclick: () => { s.theme = id; applyTheme(); save(); renderView(); } }, h('div', { class: 'sw' }, ['--bg', '--panel2', '--key', '--accent'].map((v2) => h('i', { class: 'sw-' + v2.slice(2) }))), name))),
    h('h3', null, tr('Background')),
    h('div', { class: 'card' },
      row(tr('Background picture'), tr('Adapts to the window by itself (fills the space, also in full screen)'), h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: async () => { const r = await deck.pickFile({ filters: [{ name: tr('Images'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }], copyTo: 'backgrounds' }); if (r) { s.bgImage = r; save(); applyTheme(); renderView(); } } }, [I('folderopen', 15), tr('Choose')]),
        s.bgImage ? h('button', { class: 'btn danger', onclick: () => { delete s.bgImage; save(); applyTheme(); renderView(); } }, tr('Remove')) : null)),
      row(tr('Background visibility'), tr('Opacity of the picture: lower = more discreet over the theme color'), h('input', { type: 'range', min: 5, max: 100, value: s.bgOpacity ?? 100, oninput: (e) => { s.bgOpacity = +e.target.value; applyTheme(); }, onchange: () => save() })),
      row(tr('Background blur'), tr('Useful with very detailed pictures'), h('input', { type: 'range', min: 0, max: 30, value: s.bgBlur || 0, oninput: (e) => { s.bgBlur = +e.target.value; applyTheme(); }, onchange: () => save() }))),
    h('h3', null, tr('Look')),
    h('div', { class: 'card' },
      row(tr('Accent color'), tr('Replaces the one of the theme'), h('div', { class: 'row' }, h('input', { type: 'color', value: s.accent || themeVar('--accent'), onchange: (e) => { s.accent = e.target.value; applyTheme(); save(); } }), h('button', { class: 'btn sm', onclick: () => { s.accent = ''; applyTheme(); save(); renderView(); } }, tr('Theme')))),
      row(tr('Key brightness'), tr('Also in the Deck tab'), h('input', { type: 'range', min: 20, max: 100, value: s.brightness, oninput: (e) => { s.brightness = +e.target.value; save(); } }))),
    h('h3', null, 'YouTube'),
    h('div', { class: 'card' }, row('yt-dlp', tr('Needed to import audio from YouTube videos'), (() => { const lbl = h('span', { class: 'hint' }, '…'); let inst = false; const b = h('button', { class: 'btn', onclick: async () => { if (!confirm(inst ? tr('Update yt-dlp to the latest version? (downloads from github.com/yt-dlp/yt-dlp)') : tr('Download yt-dlp (about 18 MB) from github.com/yt-dlp/yt-dlp?'))) return; b.disabled = true; try { if (inst) { const r = await deck.ytUpdate(); toast(r.text || tr('yt-dlp updated'), !r.ok); } else { await deck.ytInstall(); toast(tr('yt-dlp installed')); } } catch (e) { toast(tr('It did not work: {0}', e.message), true); } b.disabled = false; renderView(); } }, tr('Download')); deck.ytStatus().then((st) => { inst = st.installed; lbl.textContent = st.installed ? tr('Version {0}', st.version || '?') : tr('Not installed'); b.textContent = st.installed ? tr('Update') : tr('Download'); }); return h('div', { class: 'row' }, lbl, b); })())),
    h('h3', null, 'OBS'),
    h('div', { class: 'card' },
      row(tr('Address'), tr('In OBS: Tools → WebSocket Server Settings → Enable'), h('input', { value: s.obsAddress || '', placeholder: '127.0.0.1:4455', onchange: (e) => { s.obsAddress = e.target.value.trim(); save(); } })),
      row('Password', tr('Stays on this PC: exported files do not contain it'), h('div', { class: 'row' }, h('input', { type: 'password', value: s.obsPassword || '', onchange: (e) => { s.obsPassword = e.target.value; save(); } }),
        h('button', { class: 'btn', onclick: async () => { clearTimeout(saveT); try { await deck.saveConfig(S.cfg); toast(tr('Connected to OBS {0}', await deck.obsTest())); } catch (e) { toast(e.message, true); } } }, tr('Test'))))),
    h('h3', null, tr('System')),
    h('div', { class: 'card' }, row(tr('Mini stats'), tr('Small always-on-top window with CPU, GPU, RAM and network; drag it where you like and it remembers the position (also from the tray)'), (() => { const b = h('input', { type: 'checkbox', onchange: (e) => deck.miniToggle(e.target.checked) }); deck.miniState().then((on) => { b.checked = on; }); return b; })())),
    h('h3', null, tr('Data')),
    h('div', { class: 'card' },
      row(tr('Data folder'), S.dataDir, h('button', { class: 'btn', onclick: () => deck.openData() }, [I('folderopen', 15), tr('Open')])),
      row(tr('Configuration backup'), tr('Exports all profiles to one file, with the sounds and icons in use'), h('button', { class: 'btn', onclick: () => exportFile('DeckForge-backup', S.cfg.profiles, { settings: { ...s, obsPassword: undefined } }) }, [I('upload', 15), tr('Export everything')])),
      row(tr('Automatic backups'), tr('Before every save (at most 1 every 10 min: the last 20 and one a day for 30 days) in DeckForgeData/backups'), (() => { const sel = h('select'); deck.backupList().then((l) => { sel.append(h('option', { value: '' }, l.length ? tr('{0} backups…', l.length) : tr('No backups'))); l.forEach((f) => sel.append(h('option', { value: f }, f.replace(/^config-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)\.json$/, '$1-$2-$3 $4:$5:$6')))); }); return h('div', { class: 'row' }, sel, h('button', { class: 'btn', onclick: async () => { if (!sel.value || !confirm(tr('Restore this backup? The current configuration will be saved as a backup too.'))) return; try { await deck.backupRestore(sel.value); } catch (e) { toast(tr('Restore failed: {0}', e.message), true); } } }, tr('Restore'))); })()),
      row(tr('Restore defaults'), tr('Deletes profiles and settings'), h('button', { class: 'btn danger', onclick: async () => { if (!confirm(tr('Restore everything?'))) return; await deck.resetConfig(); } }, tr('Restore')))),
    h('h3', null, 'Info'),
    h('div', { class: 'card' }, row(`DeckForge ${S.info.version} — ${S.info.portable ? 'portable' : tr('development/installed')}`, S.info.exe, h('button', { class: 'btn', onclick: async (e) => {
      const b = e.target; b.disabled = true;
      try {
        const u = await deck.checkUpdate();
        if (!u) toast(tr('You have the latest version')); else if (u.downloading) toast(tr('Version {0} found: downloading it. A bar at the top tells when it is ready', u.version));
      } catch (x) { toast(x.message, true); }
      b.disabled = false;
    } }, tr('Check for updates'))),
      S.update ? updateRow(S.update) : null)));
}

// New version: a bar at the top of the window until "Later"; the same row stays in Settings, Info section
function updateBar() {
  if (DECK_WIN || !S.update) return;
  const bar = $('#update-bar'); bar.replaceChildren(updateRow(S.update, h('button', { class: 'btn', onclick: () => bar.replaceChildren() }, tr('Later'))));
}
function updateRow({ version, ready, error }, later) {
  const text = ready ? tr('Version {0} is ready. To update, DeckForge restarts', version) : error ? tr('Version {0} is available, but it could not be installed: {1}', version, error) : tr('Version {0} is available', version);
  return h('div', { class: 'row', style: { margin: '8px 0' } }, h('b', { class: 'grow' }, text), ready
    ? h('button', { class: 'btn primary', onclick: async () => { clearTimeout(saveT); try { await deck.saveConfig(S.cfg); await deck.restart(); } catch (e) { toast(e.message, true); } } }, I('redo', 15), tr('Update now'))
    : h('button', { class: 'btn primary', onclick: () => deck.openUpdate() }, I('download', 15), tr('Open the page')), later);
}

// Deck on the phone (core/phone.js): switch, QR, phones connected. The code never enters S.cfg, so exports do not contain it
const phonesText = (n) => tr('Phones connected: {0}', n);
deck.on('phones', (n) => { const el = $('.phones'); if (el) el.textContent = phonesText(n); });
function phoneCard() {
  const card = h('div', { class: 'card' });
  const draw = async (ip) => {
    const p = await deck.phoneInfo(ip);
    const act = (fn) => async (e) => { e.target.disabled = true; try { await fn(e); } catch (x) { toast(x.message, true); } draw(p.ip); };
    const toggle = act(async (e) => {
      const on = e.target.checked;
      if (on && !p.firewall && confirm(tr('Windows Firewall keeps phones out. Open port 8787, for the local network only?\nWindows will ask for the permission of an administrator, once.'))) await deck.phoneFirewall().catch((x) => toast(x.message, true));
      await deck.phoneSet(on);
    });
    card.replaceChildren(
      row(tr('Deck on the phone'), tr('Shows the keys of the active profile in the browser of a phone on the same Wi-Fi. Nothing to install'), h('input', { type: 'checkbox', checked: p.on, onchange: toggle })),
      h('p', { class: 'warn' }, tr('Whoever has this code controls the PC: the keys can start programs and type for you. Do not show the QR in a stream or in a screenshot, and use it only on your home network, because the connection is not encrypted. If somebody else has seen it, press "New code".')),
      ...(p.url ? [h('div', { class: 'phone-qr' }, h('img', { src: p.qr, alt: tr('QR code with the address of the deck') }),
        h('div', { class: 'grow' }, h('p', null, tr('Point the camera of the phone here, or type the address:')), h('code', null, p.url), h('p', { class: 'hint phones' }, phonesText(p.phones)),
          p.ips.length > 1 ? h('label', { class: 'field' }, tr('It does not open? Try another address of this PC'), h('select', { onchange: (e) => draw(e.target.value) }, p.ips.map((x) => h('option', { value: x, selected: x === p.ip }, x)))) : null,
          h('button', { class: 'btn', title: tr('Disconnects every phone: they must scan the new QR'), onclick: act(() => deck.phoneRenew()) }, I('redo', 15), tr('New code'))))] : []),
      ...(p.on && !p.url ? [h('p', { class: 'hint' }, tr('This PC is not connected to a local network.'))] : []),
      ...(p.on && !p.firewall ? [row(tr('Windows Firewall'), tr('It may keep phones out. This opens port 8787 for the local network only, with the permission of an administrator'), h('button', { class: 'btn', onclick: act(() => deck.phoneFirewall()) }, tr('Allow')))] : []));
  };
  draw(); return card;
}

// Sounds go to the headphones and to the virtual cable; Discord uses the other end of the cable as microphone.
function soundCard(s) {
  const pick = (key, kind, first) => {
    const sel = h('select', { onchange: (e) => { s[key] = e.target.value; save(); routeMic(); } }, first.map(([v, l]) => h('option', { value: v }, l)));
    navigator.mediaDevices.enumerateDevices().then((list) => {
      const names = list.filter((d) => d.kind === kind && d.label && d.deviceId !== 'default' && d.deviceId !== 'communications').map((d) => d.label);
      if (s[key] && s[key] !== 'off' && !names.includes(s[key])) sel.append(h('option', { value: s[key] }, tr('{0} (disconnected)', s[key])));
      names.forEach((n) => sel.append(h('option', { value: n }, n)));
      sel.value = s[key] || '';
    });
    return sel;
  };
  const hint = h('div', { class: 'hint' });
  navigator.mediaDevices.enumerateDevices().then((list) => {
    hint.textContent = list.some((d) => /^CABLE Input/i.test(d.label))
      ? tr('In Discord → Voice & Video choose "CABLE Output" as microphone, turn on "Send my voice too" here (otherwise people only hear the sounds) and turn off noise suppression (Krisp), which would cut the sounds.')
      : tr('To let people on Discord hear the sounds you need a virtual audio cable (e.g. VB-CABLE, vb-audio.com/Cable).');
  });
  return h('div', { class: 'card' },
    row(tr('Headphones'), tr('Where you hear the sounds'), pick('hpDevice', 'audiooutput', [['', tr('System default')]])),
    row(tr('Output to the microphone'), tr('The virtual cable Discord listens to'), pick('cableDevice', 'audiooutput', [['', tr('Automatic (VB-CABLE)')], ['off', tr('No output')]])),
    row(tr('Your microphone'), tr('Your voice, mixed with the sounds in the cable'), pick('micDevice', 'audioinput', [['', tr('System default')]])),
    row(tr('Send my voice too'), tr('Keeps the microphone open while the app is running'), h('input', { type: 'checkbox', checked: !!s.micPass, onchange: (e) => { s.micPass = e.target.checked; save(); routeMic(); } })),
    hint);
}

// ---------- Start ----------
window.addEventListener('load', async function boot() {
  const init = await deck.init();
  Object.assign(S, { cfg: init.config, actions: init.actions, update: init.update, rulesOn: init.rulesOn, plugins: init.plugins, pluginErrors: init.pluginErrors, dataDir: init.dataDir, info: init.info });
  if (init.deckOpen) S.fs = true;
  if (!DECK_WIN) S.mode = S.cfg.settings.mode || 'edit';
  TABS.push({ id: 'deck', icon: 'grid', title: 'Deck', render: deckTab });
  if (!DECK_WIN) TABS.push({ id: 'apps', icon: 'layers', title: tr('Programs'), render: appsTab },
    { id: 'sounds', icon: 'music', title: tr('Sounds'), render: soundsTab },
    { id: 'profiles', icon: 'user', title: tr('Profiles'), render: profilesTab },
    { id: 'rules', icon: 'zap', title: tr('Rules'), render: rulesTab },
    { id: 'plugins', icon: 'box', title: tr('Plugins'), render: pluginsTab },
    { id: 'usage', icon: 'clock', title: tr('Statistics'), render: usageTab },
    { id: 'settings', icon: 'settings', title: tr('Settings'), render: settingsTab, bottom: true });
  if (!DECK_WIN) $('#ask button[value=cancel]').textContent = tr('Cancel');
  document.body.classList.toggle('fs', DECK_WIN && !POPUP); document.body.classList.toggle('popup', POPUP); document.body.classList.toggle('phone', PHONE);
  hist.now = snap(); migrateIcons();
  applyTheme(); renderRail(); renderView(); updateBar();
  routeMic();
  if (POPUP) deck.popup('ready');
  // Draws again at the first useful frame and when the window becomes visible (avoids empty panels at first paint)
  requestAnimationFrame(() => requestAnimationFrame(() => S.tab === 'deck' && renderGrid()));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.tab === 'deck') renderGrid(); });
});
// Migration: old emoji → single-color icons
function migrateIcons() {
  const M = { '🚀': 'rocket', '🌐': 'globe', '🔔': 'bell', '🔕': 'bell-off', '⌨️': 'keyboard', '🔤': 'type', '⏱️': 'clock', '📁': 'folder', '↩️': 'back', '🏠': 'home', '👤': 'user', '🔊': 'vol-up', '🔉': 'vol-down', '🔇': 'mute', '⏯️': 'play-pause', '⏭️': 'next', '⏮️': 'prev', '🔒': 'lock', '🖥️': 'monitor', '📸': 'camera', '📝': 'note', '🧮': 'calc', '📊': 'chart' };
  let changed = false;
  const fix = (o) => { if (!o) return; if (M[o.icon]) { o.icon = 'i:' + M[o.icon]; changed = true; } };
  S.cfg.profiles.forEach((p) => Object.values(p.pages).forEach((pg) => Object.values(pg.keys).forEach((k) => { fix(k); fix(k.alt); })));
  if (changed) save();
}
