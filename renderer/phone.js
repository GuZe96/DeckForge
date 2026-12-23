'use strict';
// Deck on the phone, page side: app.js is the same as on the PC, here window.deck talks to core/phone.js instead of Electron.
// Events arrive from a single stream, a press leaves as "key i of this page". Nothing else can be asked to the PC.
{
  const handlers = {}, nothing = async () => {};
  let boot, me = null, sig = null, stream = null, heard = 0, tries = 0, ended = false;
  const ready = new Promise((r) => { boot = r; });
  window.routeMic = () => {}; // sounds and microphone stay on the PC
  window.deck = { init: () => ready, saveConfig: nothing, statsStart: nothing, spotifyStart: nothing, on: (ch, fn) => { (handlers[ch] = handlers[ch] || []).push(fn); } };

  // ---------- connection ----------
  const bar = document.getElementById('lost');
  const lost = (msg) => { me = null; bar.textContent = msg; bar.hidden = false; document.body.classList.add('lost'); };
  const get = {
    hello: (d) => {
      if (sig && sig !== d.sig) return location.replace('./'); // another language or version: start again
      sig = d.sig; me = d.id; bar.hidden = true; document.body.classList.remove('lost');
    },
    cfg: (cfg, now) => { // stopwatches started on the clock of the PC, which may differ from ours
      for (const pg of Object.values(cfg.profiles[0].pages)) for (const k of Object.values(pg.keys)) if (k._t0) k._t0 += Date.now() - now;
      boot({ config: cfg, actions: [], plugins: [], pluginErrors: [], rulesOn: {}, info: {}, dataDir: '' });
    },
  };
  async function connect() {
    const n = ++tries; heard = Date.now(); if (stream) stream.close();
    try {
      const r = await fetch('ping', { signal: AbortSignal.timeout(4000) }); if (n !== tries) return;
      if (r.status === 403) { ended = true; return lost(await r.text()); }
    } catch { return; } // not there: the timer below tries again
    if (n !== tries) return;
    stream = new EventSource('events');
    stream.onmessage = (m) => { const { ch, data, now } = JSON.parse(m.data); heard = Date.now(); if (get[ch]) get[ch](data, now); (handlers[ch] || []).forEach((f) => f(data)); };
    stream.onerror = () => { stream.close(); heard = 0; };
  }
  // the PC sends something every second: silence means that the Wi-Fi dropped, even if the browser has not noticed
  const check = (limit) => { if (ended || Date.now() - heard < limit) return; lost(tr('PC not reachable, trying again…')); connect(); };
  setInterval(() => check(5000), 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { check(2000); if (video.srcObject) awake(); } }); // phone picked up again
  connect();

  // ---------- presses: never queued, a late one would be a surprise ----------
  let last = { i: -1, at: 0 };
  window.phonePress = async (i, cmd) => {
    if (!me || isEmptyKey(page().keys[i])) return;
    const el = $(`.key[data-i="${i}"]`); if (el) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 120); }
    const at = Date.now(), twice = !cmd && last.i === i && at - last.at < 350; last = { i, at }; // double tap: Safari has no dblclick
    try {
      const r = await fetch('press', { method: 'POST', body: JSON.stringify({ id: me, profile: profile().id, page: S.stack.at(-1), i, cmd, twice }), signal: AbortSignal.timeout(4000) });
      if (!r.ok) toast(r.status === 429 ? tr('Too many presses, slow down') : tr('The deck has just changed, press again'), true);
    } catch { toast(tr('No answer from the PC'), true); }
  };

  // ---------- screen on ----------
  // The Wake Lock needs https. Browsers also keep the screen on while a video plays: this one is a tiny canvas, invisible and silent.
  const canvas = document.createElement('canvas'), video = document.createElement('video');
  canvas.width = canvas.height = 16; video.muted = true; video.playsInline = true; video.setAttribute('playsinline', ''); video.className = 'awake'; video.setAttribute('aria-hidden', 'true');
  const paint = () => canvas.getContext('2d').fillRect(0, 0, 16, 16); // each one is a new frame
  const awake = () => {
    if (!video.paused || !canvas.captureStream) return;
    if (!video.srcObject) { paint(); video.srcObject = canvas.captureStream(); document.body.append(video); setInterval(paint, 1000); }
    video.play().catch(() => {}); // at the next touch
  };
  addEventListener('click', awake); // browsers want a touch first
}
