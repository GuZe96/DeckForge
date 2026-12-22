// Soundboard: every sound goes to the headphones and to the virtual cable (the "microphone" of Discord), together with your voice.
// Devices are saved by name: Chromium ids change from one PC to another.

// '' = system default; with no choice the cable is VB-CABLE if installed, 'off' = none
function pickDevices(list, s) {
  const real = (kind) => list.filter((d) => d.kind === kind && d.deviceId !== 'default' && d.deviceId !== 'communications');
  const outs = real('audiooutput');
  const hp = outs.find((d) => d.label === s.hpDevice) || null;
  let cable = s.cableDevice === 'off' ? null : outs.find((d) => (s.cableDevice ? d.label === s.cableDevice : /^CABLE Input/i.test(d.label))) || null;
  const def = list.find((d) => d.kind === 'audiooutput' && d.deviceId === 'default');
  // headphones = cable: the sound would come out twice in the same place
  if (cable && (hp ? hp === cable : def && def.label.endsWith(cable.label))) cable = null;
  return { hp, cable, mic: real('audioinput').find((d) => d.label === s.micDevice) || null };
}

if (typeof module !== 'undefined') module.exports = { pickDevices };
else {
  const playing = new Map(); // src → Set of <audio>
  const devices = async () => pickDevices(await navigator.mediaDevices.enumerateDevices(), S.cfg.settings);
  const release = (a) => { a.pause(); a.removeAttribute('src'); a.load(); }; // src='' would raise a false error
  const stopSrc = (src) => { const set = playing.get(src); playing.delete(src); if (set) set.forEach(release); };

  deck.on('audio:play', async ({ src, volume, volumeMic, loop, mode }) => {
    if (mode === 'toggle' && playing.get(src)?.size) return stopSrc(src);
    if (mode === 'restart') stopSrc(src);
    const set = playing.get(src) || new Set(); playing.set(src, set);
    const make = (vol) => {
      const a = new Audio(); a.volume = Math.min(1, Math.max(0, vol)); a.loop = !!loop; set.add(a);
      a.addEventListener('ended', () => set.delete(a));
      return a;
    };
    const here = make(volume), there = make(volumeMic); // registered at once: a second click must already see them
    // one warning only for a broken file; src is set in start(), so a discarded player downloads nothing
    here.addEventListener('error', () => { set.delete(here); toast(tr('Cannot play this audio: {0}', src), true); });
    there.addEventListener('error', () => set.delete(there));
    const { hp, cable } = await devices();
    const start = async (a, dev) => {
      try {
        if (!set.has(a)) return;
        a.src = src;
        if (dev) await a.setSinkId(dev.deviceId);
        if (playing.get(src) === set && set.has(a)) await a.play(); // stopped meanwhile: do not start
      } catch (e) { if (set.delete(a) && playing.get(src) === set) toast('Audio: ' + e.message, true); }
    };
    if (cable && volumeMic > 0) start(there, cable); else set.delete(there);
    start(here, hp);
  });
  deck.on('audio:stop', () => [...playing.keys()].forEach(stopSrc));

  // ---------- your voice in the cable ----------
  let route = null, routeSig = '', routeSeq = 0;
  const closeRoute = () => { if (route) { route.stream.getTracks().forEach((t) => t.stop()); route.ctx.close(); route = null; } };
  // the "mute microphone" key turns off the Windows default one: the voice in the cable must go silent even if you use another
  let muted = false;
  const applyMute = () => { if (route) route.stream.getAudioTracks().forEach((t) => { t.enabled = !muted; }); };
  deck.on('live', (s) => { if (s.mic != null) { muted = s.mic; applyMute(); } }); // null = unknown state: stays as it was
  // to be called when settings or devices change; does nothing if the route is the same
  window.routeMic = async (force) => {
    if (DECK_WIN || !S.cfg) return; // one window only, otherwise the voice arrives twice
    const seq = ++routeSeq;
    const { cable, mic } = await devices();
    const want = cable && !!S.cfg.settings.micPass;
    const sig = want ? cable.deviceId + '|' + (mic ? mic.deviceId : '') : '';
    if (seq !== routeSeq || (!force && sig === routeSig && (route || !want))) return;
    closeRoute(); routeSig = sig; if (!want) return;
    let stream, ctx;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: mic ? { exact: mic.deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const t = stream.getAudioTracks()[0];
      // microphone = output of the cable itself: it would be a howling loop
      if (/CABLE Output/i.test(t.label) || (cable.groupId && t.getSettings().groupId === cable.groupId)) throw new Error(tr('choose your real microphone, not the virtual cable'));
      ctx = new AudioContext({ latencyHint: 'interactive', sinkId: cable.deviceId });
      if (seq !== routeSeq) throw null;
      ctx.createMediaStreamSource(stream).connect(ctx.destination);
      route = { stream, ctx }; applyMute();
    } catch (e) {
      if (stream) stream.getTracks().forEach((t) => t.stop()); if (ctx) ctx.close();
      if (e) toast(tr('Microphone: {0}', e.message), true);
    }
  };
  navigator.mediaDevices.addEventListener('devicechange', () => window.routeMic(true));

  // preview from the Sounds tab: headphones only
  window.previewAudio = (url) => {
    const a = new Audio(url);
    devices().then(async ({ hp }) => { if (hp) await a.setSinkId(hp.deviceId); if (!a.dataset.stopped) await a.play(); }).catch((e) => toast(tr('Cannot play this audio: {0}', e.message), true));
    return { pause: () => { a.dataset.stopped = '1'; a.pause(); } };
  };
}
