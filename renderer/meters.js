'use strict';
// Stats widgets for the keys: CPU, RAM, GPU, network, temperatures. In 2×2 they also show the graph of the last minute.
// CPU and RAM come from the "live" stream (always on); GPU, network and temperatures from "stats", started only if a key uses them.
const HIST = { cpu: [], ram: [], gpu: [], rx: [], tx: [], tcpu: [], tgpu: [] };
let lastStats = null, statsAsked = false;
const METERS = { cpu: 'CPU', ram: 'RAM', gpu: 'GPU', net: tr('Network'), temp: tr('Temperatures') };

function needStats() { if (!statsAsked) { statsAsked = true; deck.statsStart('widget'); } }
const fmtRate = (n) => { const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return (n >= 100 || !i ? n.toFixed(0) : n.toFixed(1)) + ' ' + u[i] + '/s'; };
const lastOf = (id) => HIST[id][HIST[id].length - 1];
const pctLevel = (v, warn = 70) => (v >= 90 ? 'crit' : v >= warn ? 'warn' : '');
const tempLevel = (c) => (c >= 85 ? 'crit' : c >= 70 ? 'warn' : ''); // same thresholds as the System tab
// '…' until data arrives, '—' if the sensor is missing
const temps = () => [['CPU', 'cpu'], ['GPU', 'gpu']].map(([name, id]) => {
  const c = lastStats && lastStats[id] ? lastStats[id].temp : null;
  return { name, c, text: c != null ? Math.round(c) + '°C' : lastStats ? '—' : '…' };
});

// line + area: 60 samples, the most recent on the right
function graph(series, max) {
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, a) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
  const svg = sv('svg', { viewBox: '0 0 59 40', preserveAspectRatio: 'none', class: 'mt-graph' });
  series.forEach((values, n) => {
    if (values.length < 2) return;
    const x0 = 60 - values.length;
    const line = values.map((v, i) => `${i ? 'L' : 'M'}${x0 + i},${(39 - (Math.min(v, max) / max) * 37).toFixed(1)}`).join('');
    svg.append(sv('path', { d: `${line}L59,40L${x0},40Z`, class: 'mt-area s' + n }), sv('path', { d: line, class: 'mt-line s' + n }));
  });
  return svg;
}

function meterFill(el) {
  const id = el.dataset.m, s = lastStats;
  let value = '…', sub = '', series = [HIST[id] || []], max = 100, lv = '';
  if (id === 'cpu' || id === 'ram') {
    const v = lastOf(id);
    if (v != null) { value = v + '%'; sub = tr('peak {0}%', Math.max(...HIST[id])); lv = pctLevel(v, id === 'ram' ? 75 : 70); }
  } else if (id === 'gpu') {
    const g = s && s.gpu;
    if (s && !g) value = '—';
    else if (g) {
      value = Math.round(g.util || 0) + '%'; lv = pctLevel(g.util || 0);
      sub = [g.temp != null && Math.round(g.temp) + ' °C', g.memUsed != null && (g.memUsed / 1073741824).toFixed(1) + (g.memTotal ? ' / ' + (g.memTotal / 1073741824).toFixed(0) : '') + ' GB'].filter(Boolean).join(' · ');
    }
  } else if (id === 'temp') {
    series = [HIST.tcpu, HIST.tgpu];
    value = temps().map((t, n) => h('span', { class: 's' + n, 'data-lv': tempLevel(t.c) }, h('small', null, t.name), t.text));
  } else {
    series = [HIST.rx, HIST.tx]; max = Math.max(10240, ...HIST.rx, ...HIST.tx) * 1.1;
    if (lastOf('rx') != null) { value = '↓ ' + fmtRate(lastOf('rx')); sub = '↑ ' + fmtRate(lastOf('tx')); }
  }
  el.dataset.lv = lv;
  el.replaceChildren(h('div', { class: 'mt-head' }, h('span', null, el.dataset.title), h('small', null, sub)), h('b', { class: 'mt-val' }, value), graph(series, max));
}

function meterEl(k) {
  if (['gpu', 'net', 'temp'].includes(k.widget)) needStats();
  const el = h('div', { class: 'meter', 'data-m': k.widget, 'data-title': k.title || METERS[k.widget] });
  meterFill(el);
  return el;
}

const addSample = (id, v) => { if (v == null) return; HIST[id].push(v); if (HIST[id].length > 60) HIST[id].shift(); };
const redraw = (ids) => document.querySelectorAll('.meter').forEach((el) => { if (ids.includes(el.dataset.m)) meterFill(el); });
deck.on('live', (s) => { addSample('cpu', s.cpu); addSample('ram', s.ram); redraw(['cpu', 'ram']); });
deck.on('stats', (s) => {
  lastStats = s;
  addSample('gpu', s.gpu ? Math.round(s.gpu.util || 0) : null);
  if (s.net) { addSample('rx', s.net.rx); addSample('tx', s.net.tx); }
  addSample('tcpu', s.cpu.temp); addSample('tgpu', s.gpu && s.gpu.temp);
  redraw(['gpu', 'net', 'temp']);
});
