'use strict';
// Scheda "Sistema": statistiche live. I dati arrivano ~1 volta al secondo dal main (core/stats.js),
// ma l'interfaccia è disegnata a 30 fps: ogni valore viene interpolato verso il target e i grafici
// scorrono in modo continuo, così non ci sono scatti tra un campione e l'altro.
(() => {
  const SPAN = 60000;       // finestra dei grafici (ms)
  const DELAY = 1100;       // i grafici sono disegnati con ~1 s di ritardo per poter interpolare tra due campioni
  let ui = null, last = null, raf = 0, prevT = 0, hidden = false;
  let anims = [];
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); kids.forEach((c) => e.append(c)); return e; };

  const fmtB = (n) => { if (n == null) return '—'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return (n >= 100 || i === 0 ? n.toFixed(0) : n.toFixed(1)) + ' ' + u[i]; };
  const fmtRate = (n) => fmtB(n || 0) + '/s';
  const fmtUp = (s) => { const d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return (d ? d + 'g ' : '') + hh + 'h ' + m + 'm'; };
  const level = (v, warn = 70, crit = 90) => (v >= crit ? 'crit' : v >= warn ? 'warn' : 'ok');

  // Valore animato: c insegue t con decadimento esponenziale (indipendente dal frame rate)
  const sm = (init = 0, speed = 7) => ({ t: init, c: init, speed, step(dt) { this.c += (this.t - this.c) * (1 - Math.exp(-this.speed * dt)); return this.c; } });
  const reg = (fn) => anims.push(fn);

  function ring(size = 124, stroke = 10) {
    const r = (size - stroke) / 2, circ = 2 * Math.PI * r, v = sm(0, 5);
    const arc = sv('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', 'stroke-width': stroke, 'stroke-linecap': 'round', class: 'ring-arc', 'stroke-dasharray': circ, 'stroke-dashoffset': circ, transform: `rotate(-90 ${size / 2} ${size / 2})` });
    const val = h('div', { class: 'ring-val' }, '0%');
    const el = h('div', { class: 'ring', style: { width: size + 'px', height: size + 'px' } }, sv('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}` }, sv('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', 'stroke-width': stroke, class: 'ring-bg' }), arc), val);
    let txt = null;
    reg((dt) => { const c = v.step(dt); arc.setAttribute('stroke-dashoffset', circ * (1 - Math.max(0, Math.min(100, c)) / 100)); val.textContent = txt ?? Math.round(c) + '%'; const lv = level(c); if (el.dataset.lv !== lv) el.dataset.lv = lv; });
    return { el, set(p, text) { v.t = p || 0; txt = text ?? null; } };
  }

  // Barra orizzontale animata
  function bar() {
    const f = h('div', { class: 'bar-fill' }), v = sm(0, 6);
    reg((dt) => { const c = v.step(dt); f.style.transform = `scaleX(${Math.max(0, Math.min(100, c)) / 100})`; const lv = level(c); if (f.dataset.lv !== lv) f.dataset.lv = lv; });
    return { el: h('div', { class: 'bar' }, f), set(p) { v.t = p || 0; } };
  }

  // Numero con tween (es. velocità di rete)
  function num(label, fmt) {
    const b = h('b', null, '—'), v = sm(0, 6); let init = false;
    reg((dt) => { if (init) b.textContent = fmt(v.step(dt)); });
    return { el: h('div', { class: 'kv' }, h('span', null, label), b), set(x) { if (x == null) return; if (!init) { v.c = x; init = true; } v.t = x; } };
  }
  const kv = (label) => { const b = h('b', null, '—'); return { el: h('div', { class: 'kv' }, h('span', null, label), b), set(t) { if (b.textContent !== t) b.textContent = t; } }; };

  // Grafico a scorrimento continuo con interpolazione tra campioni e scala animata
  function spark(w = 280, hgt = 52, fixedMax) {
    const line = sv('path', { class: 'sp-line', fill: 'none', 'stroke-width': 1.8, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
    const area = sv('path', { class: 'sp-area' });
    const dot = sv('circle', { class: 'sp-dot', r: 2.6 });
    const svg = sv('svg', { class: 'spark', viewBox: `0 0 ${w} ${hgt}`, preserveAspectRatio: 'none' }, area, line, dot);
    const s = []; const mx = sm(1, 3);
    reg((dt, now) => {
      if (s.length < 2) return;
      const T = now - DELAY; let i = s.length - 1; while (i > 0 && s[i].t > T) i--;
      const a = s[i], b = s[Math.min(i + 1, s.length - 1)]; const k = b.t > a.t ? Math.max(0, Math.min(1, (T - a.t) / (b.t - a.t))) : 1;
      const head = a.v + (b.v - a.v) * k;
      const vis = s.filter((q) => q.t <= T && q.t > T - SPAN - 5000); const pts = vis.map((q) => [w - ((T - q.t) / SPAN) * w, q.v]); pts.push([w, head]);
      mx.t = fixedMax || Math.max(1, ...pts.map((q) => q[1])) * 1.2; const m = mx.step(dt);
      const P = pts.map(([x, v]) => [x, hgt - 3 - (v / m) * (hgt - 8)]);
      let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
      for (let j = 1; j < P.length - 1; j++) { const cx = (P[j][0] + P[j + 1][0]) / 2, cy = (P[j][1] + P[j + 1][1]) / 2; d += ` Q${P[j][0].toFixed(1)},${P[j][1].toFixed(1)} ${cx.toFixed(1)},${cy.toFixed(1)}`; }
      const e = P[P.length - 1]; d += ` L${e[0].toFixed(1)},${e[1].toFixed(1)}`;
      line.setAttribute('d', d); area.setAttribute('d', `${d} L${w},${hgt} L${P[0][0].toFixed(1)},${hgt} Z`); dot.setAttribute('cx', w); dot.setAttribute('cy', e[1].toFixed(1));
    });
    return { el: svg, push(v) { const now = performance.now(); if (!s.length) s.push({ t: now - SPAN, v: v ?? 0 }); s.push({ t: now, v: v ?? 0 }); while (s.length > 2 && s[1].t < now - SPAN - 6000) s.shift(); } };
  }

  const card = (icon, title, ...kids) => h('section', { class: 'scard' }, h('header', null, I(icon, 16), h('span', null, title)), ...kids);

  function build(v) {
    anims = []; ui = {};
    ui.cpuRing = ring(); ui.cpuSp = spark(); ui.cpuName = h('div', { class: 'sub' }, '—');
    ui.cpuClock = kv('Frequenza'); ui.cpuTemp = kv('Temperatura'); ui.cpuTh = kv('Core / Thread'); ui.cores = h('div', { class: 'cores' }); ui.coreV = [];
    ui.gpuRing = ring(); ui.gpuSp = spark(); ui.gpuName = h('div', { class: 'sub' }, '—');
    ui.gpuTemp = kv('Temperatura'); ui.gpuPow = kv('Potenza'); ui.gpuFan = kv('Ventola'); ui.gpuClk = kv('Clock');
    ui.vram = bar(); ui.vramT = h('div', { class: 'sub' }, '—');
    ui.ramRing = ring(); ui.ramSp = spark(); ui.ramBig = h('div', { class: 'big' }, '—'); ui.ramT = h('div', { class: 'sub' }, '—'); ui.ramV = sm(0, 4);
    reg((dt) => { if (ui.ramV.t) ui.ramBig.textContent = fmtB(ui.ramV.step(dt)); });
    ui.volBox = h('div', { class: 'vols' }); ui.vols = {};
    ui.ioBusy = bar(); ui.dr = num('Lettura', fmtRate); ui.dw = num('Scrittura', fmtRate); ui.ioSp = spark(280, 44);
    ui.rx = num('↓ Download', fmtRate); ui.tx = num('↑ Upload', fmtRate); ui.rxSp = spark(280, 44); ui.txSp = spark(280, 44);
    ui.zones = h('div', { class: 'zones' });
    ui.procs = h('div', { class: 'procs' }); ui.procRows = [];
    ui.sysT = h('div', { class: 'sysinfo' }); ui.note = h('div', { class: 'hint note' });

    const cards = [
      card('cpu', 'CPU', h('div', { class: 'ringrow' }, ui.cpuRing.el, h('div', { class: 'grow' }, ui.cpuName, ui.cpuClock.el, ui.cpuTh.el, ui.cpuTemp.el)), ui.cpuSp.el, ui.cores),
      card('gpu', 'GPU', h('div', { class: 'ringrow' }, ui.gpuRing.el, h('div', { class: 'grow' }, ui.gpuName, ui.gpuTemp.el, ui.gpuPow.el, ui.gpuClk.el, ui.gpuFan.el)), ui.gpuSp.el, h('div', { class: 'lbl' }, 'Memoria video'), ui.vram.el, ui.vramT),
      card('ram', 'Memoria RAM', h('div', { class: 'ringrow' }, ui.ramRing.el, h('div', { class: 'grow' }, ui.ramBig, ui.ramT)), ui.ramSp.el),
      card('disk', 'Dischi', ui.volBox, h('div', { class: 'lbl' }, 'Attività disco'), ui.ioBusy.el, h('div', { class: 'two' }, ui.dr.el, ui.dw.el), ui.ioSp.el),
      card('net', 'Rete', h('div', { class: 'two' }, ui.rx.el, ui.tx.el), ui.rxSp.el, ui.txSp.el),
      card('thermo', 'Temperature', ui.zones),
      card('layers', 'Processi più pesanti', ui.procs),
    ];
    cards.forEach((c, i) => { c.style.animationDelay = i * 55 + 'ms'; });
    v.append(h('div', { class: 'stats' }, h('div', { class: 'stats-head' }, h('div', null, h('h2', null, 'Sistema'), ui.sysT), ui.note), h('div', { class: 'sgrid' }, cards)));
    cancelAnimationFrame(raf); prevT = 0; raf = requestAnimationFrame(frame);
  }

  function frame(now) {
    if (hidden || !ui || !ui.sysT.isConnected) { raf = 0; return; }
    raf = requestAnimationFrame(frame);
    if (now - prevT < 30) return; // su uno schermo a 175 Hz ridisegnare sempre costa il 65% di un core
    const dt = Math.min(0.1, prevT ? (now - prevT) / 1000 : 0.033); prevT = now;
    for (const a of anims) a(dt, now);
  }

  const tempEl = (c, label) => h('div', { class: 'tchip', 'data-lv': level(c, 70, 85) }, h('span', null, label), h('b', null, c.toFixed(0) + '°C'));
  const clean = (n) => (n || '').replace(/\(R\)|\(TM\)/g, '').replace(/\s+/g, ' ').trim();

  // Elenco processi: righe riutilizzate (niente ricostruzione => niente sfarfallio), barre animate
  function updProcs(list, threads) {
    if (!list) { ui.procs.textContent = 'Dati in arrivo…'; return; }
    const topC = [...list].sort((a, b) => b.c - a.c).slice(0, 4), topM = [...list].sort((a, b) => b.m - a.m).slice(0, 4);
    const rows = [...topC.map((p) => ({ p, kind: 'cpu' })), ...topM.map((p) => ({ p, kind: 'ram' }))];
    if (!ui.procRows.length) {
      ui.procRows = rows.map(() => { const bb = bar(), name = h('span', { class: 'pn' }), val = h('b'); return { bb, name, val, el: h('div', { class: 'prow' }, h('div', { class: 'ptop' }, name, val), bb.el) }; });
      ui.procs.replaceChildren(h('div', { class: 'lbl' }, 'CPU'), ...ui.procRows.slice(0, 4).map((r) => r.el), h('div', { class: 'lbl', style: { marginTop: '8px' } }, 'Memoria'), ...ui.procRows.slice(4).map((r) => r.el));
    }
    const maxM = Math.max(1, ...topM.map((x) => x.m));
    rows.forEach(({ p, kind }, i) => {
      const r = ui.procRows[i]; const nm = p.n + (p.k > 1 ? ` ×${p.k}` : '');
      if (r.name.textContent !== nm) r.name.textContent = nm;
      if (kind === 'cpu') { const pc = Math.min(100, p.c / (threads || 1)); r.bb.set(pc); r.val.textContent = pc.toFixed(1) + '%'; }
      else { r.bb.set((p.m / maxM) * 100); r.val.textContent = fmtB(p.m); }
    });
  }

  function update(s) {
    last = s; if (!ui || !ui.sysT.isConnected) return;
    ui.cpuSp.push(s.cpu.total); ui.ramSp.push((s.mem.used / s.mem.total) * 100);
    if (s.gpu) ui.gpuSp.push(s.gpu.util || 0);
    if (s.net) { ui.rxSp.push(s.net.rx); ui.txSp.push(s.net.tx); }
    if (s.io) ui.ioSp.push((s.io.read || 0) + (s.io.write || 0));

    ui.sysT.textContent = `${s.sys.host} · ${s.sys.os} ${s.sys.arch} · acceso da ${fmtUp(s.sys.uptime)}`;
    const c = s.cpu; ui.cpuRing.set(c.total); ui.cpuName.textContent = clean(c.name);
    ui.cpuClock.set(c.clock ? (c.clock / 1000).toFixed(2) + ' GHz' + (c.max ? ' / ' + (c.max / 1000).toFixed(2) : '') : '—');
    ui.cpuTh.set(`${c.cores_n || '?'} / ${c.threads}`); ui.cpuTemp.set(c.temp != null ? c.temp.toFixed(0) + ' °C' : 'non disponibile');
    if (ui.coreV.length !== c.cores.length) {
      ui.coreV = c.cores.map(() => sm(0, 7));
      const els = c.cores.map(() => h('div', { class: 'core' }, h('div', { class: 'core-fill' })));
      ui.cores.replaceChildren(...els);
      reg((dt) => ui.coreV.forEach((v, i) => { const f = els[i].firstChild; const x = v.step(dt); f.style.transform = `scaleY(${Math.max(0.03, x / 100)})`; const lv = level(x); if (f.dataset.lv !== lv) f.dataset.lv = lv; }));
    }
    c.cores.forEach((p, i) => { ui.coreV[i].t = p; });

    const g = s.gpu;
    if (g) {
      ui.gpuRing.set(g.util || 0); ui.gpuName.textContent = clean(g.name || 'GPU');
      ui.gpuTemp.set(g.temp != null ? g.temp.toFixed(0) + ' °C' : 'non disponibile'); ui.gpuPow.set(g.power != null ? g.power.toFixed(0) + ' W' : '—');
      ui.gpuFan.set(g.fan != null ? g.fan.toFixed(0) + ' %' : '—'); ui.gpuClk.set(g.clock != null ? g.clock + ' MHz' : '—');
      ui.vram.set(g.memTotal ? (g.memUsed / g.memTotal) * 100 : 0);
      ui.vramT.textContent = g.memUsed != null ? `${fmtB(g.memUsed)}${g.memTotal ? ' / ' + fmtB(g.memTotal) : ''}` : '—';
    } else { ui.gpuName.textContent = 'Nessuna GPU rilevata'; ui.gpuRing.set(0, '—'); }

    ui.ramRing.set((s.mem.used / s.mem.total) * 100); if (!ui.ramV.c) ui.ramV.c = s.mem.used; ui.ramV.t = s.mem.used;
    ui.ramT.textContent = `di ${fmtB(s.mem.total)} · liberi ${fmtB(s.mem.total - s.mem.used)}`;

    (s.vols || []).forEach((d) => {
      let r = ui.vols[d.id]; const used = d.size - d.free, p = (used / d.size) * 100;
      if (!r) { const b = bar(), top = h('span'), name = h('b', null, d.id + (d.label ? ' ' + d.label : '')); r = ui.vols[d.id] = { b, top, el: h('div', { class: 'vol' }, h('div', { class: 'vol-top' }, name, top), b.el) }; ui.volBox.append(r.el); }
      r.top.textContent = `${fmtB(used)} / ${fmtB(d.size)} · ${p.toFixed(0)}%`; r.b.set(p);
    });
    if (s.io) { ui.ioBusy.set(s.io.busy); ui.dr.set(s.io.read); ui.dw.set(s.io.write); }
    if (s.net) { ui.rx.set(s.net.rx); ui.tx.set(s.net.tx); }

    const chips = [];
    if (c.temp != null) chips.push(tempEl(c.temp, 'CPU'));
    if (g && g.temp != null) chips.push(tempEl(g.temp, 'GPU'));
    (s.zones || []).forEach((z, i) => chips.push(tempEl(z.c, 'ACPI ' + (z.n || i + 1).toString().replace(/^.*\\/, ''))));
    const key = chips.map((x) => x.firstChild.textContent).join('|');
    if (ui.zonesKey !== key) { ui.zonesKey = key; ui.zones.replaceChildren(...(chips.length ? chips : [h('div', { class: 'sub' }, 'Nessun sensore di temperatura esposto da Windows su questo PC.')])); }
    else chips.forEach((n, i) => { const cur = ui.zones.children[i]; if (cur) { cur.lastChild.textContent = n.lastChild.textContent; cur.dataset.lv = n.dataset.lv; } });
    updProcs(s.procs, c.threads);
    ui.note.textContent = s.lhm ? 'Sensori: LibreHardwareMonitor' : (c.temp == null || (g && g.temp == null) ? 'Per le temperature precise di CPU/GPU avvia LibreHardwareMonitor con il server web (porta 8085); le NVIDIA usano nvidia-smi.' : '');
  }

  // nella tray o ridotta a icona non si disegna (backgroundThrottling è spento, Chromium non lo fa da solo)
  deck.on('visible', (on) => { hidden = !on; if (on && !raf) { prevT = 0; raf = requestAnimationFrame(frame); } });
  deck.on('stats', update);
  window.onTabChange = (id, prev) => { if (id === 'stats') deck.statsStart(); else if (prev === 'stats') deck.statsStop(); };
  const render = (v) => { build(v); if (last) update(last); };
  const wait = () => (typeof TABS !== 'undefined' && TABS.length ? (TABS.splice(TABS.length - 1, 0, { id: 'stats', icon: 'pulse', title: 'Sistema', render }), renderRail()) : setTimeout(wait, 50));
  wait();
})();
