// Soundboard: ogni suono va alle cuffie e al cavo virtuale (il "microfono" di Discord), insieme alla tua voce.
// I dispositivi si salvano per nome: gli id di Chromium cambiano da un PC all'altro.

// '' = predefinito di sistema; il cavo senza scelta è VB-CABLE se installato, 'off' = nessuno
function pickDevices(list, s) {
  const real = (kind) => list.filter((d) => d.kind === kind && d.deviceId !== 'default' && d.deviceId !== 'communications');
  const outs = real('audiooutput');
  const hp = outs.find((d) => d.label === s.hpDevice) || null;
  let cable = s.cableDevice === 'off' ? null : outs.find((d) => (s.cableDevice ? d.label === s.cableDevice : /^CABLE Input/i.test(d.label))) || null;
  const def = list.find((d) => d.kind === 'audiooutput' && d.deviceId === 'default');
  // cuffie = cavo: il suono uscirebbe due volte nello stesso posto
  if (cable && (hp ? hp === cable : def && def.label.endsWith(cable.label))) cable = null;
  return { hp, cable, mic: real('audioinput').find((d) => d.label === s.micDevice) || null };
}

if (typeof module !== 'undefined') module.exports = { pickDevices };
else {
  const playing = new Map(); // src -> Set di <audio>
  const devices = async () => pickDevices(await navigator.mediaDevices.enumerateDevices(), S.cfg.settings);
  const release = (a) => { a.pause(); a.removeAttribute('src'); a.load(); }; // src='' darebbe un falso errore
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
    const here = make(volume), there = make(volumeMic); // registrati subito: un secondo click deve già vederli
    // un solo avviso per un file rotto; il src si assegna in start(), così un lettore scartato non scarica nulla
    here.addEventListener('error', () => { set.delete(here); toast('Audio non riproducibile: ' + src, true); });
    there.addEventListener('error', () => set.delete(there));
    const { hp, cable } = await devices();
    const start = async (a, dev) => {
      try {
        if (!set.has(a)) return;
        a.src = src;
        if (dev) await a.setSinkId(dev.deviceId);
        if (playing.get(src) === set && set.has(a)) await a.play(); // fermato nel frattempo: non partire
      } catch (e) { if (set.delete(a) && playing.get(src) === set) toast('Audio: ' + e.message, true); }
    };
    if (cable && volumeMic > 0) start(there, cable); else set.delete(there);
    start(here, hp);
  });
  deck.on('audio:stop', () => [...playing.keys()].forEach(stopSrc));

  // ---------- la tua voce nel cavo ----------
  let route = null, routeSig = '', routeSeq = 0;
  const closeRoute = () => { if (route) { route.stream.getTracks().forEach((t) => t.stop()); route.ctx.close(); route = null; } };
  // il tasto "muta microfono" spegne il predefinito di Windows: la voce nel cavo deve tacere anche se ne usi un altro
  let muted = false;
  const applyMute = () => { if (route) route.stream.getAudioTracks().forEach((t) => { t.enabled = !muted; }); };
  deck.on('live', (s) => { if (s.mic != null) { muted = s.mic; applyMute(); } }); // null = stato ignoto: resta com'era
  // va richiamata quando cambiano impostazioni o dispositivi; non fa nulla se il percorso è lo stesso
  window.routeMic = async (force) => {
    if (DECK_WIN || !S.cfg) return; // una sola finestra, altrimenti la voce arriva doppia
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
      // microfono = uscita del cavo stesso: sarebbe un anello che fischia
      if (/CABLE Output/i.test(t.label) || (cable.groupId && t.getSettings().groupId === cable.groupId)) throw new Error('scegli il tuo microfono vero, non il cavo virtuale');
      ctx = new AudioContext({ latencyHint: 'interactive', sinkId: cable.deviceId });
      if (seq !== routeSeq) throw null;
      ctx.createMediaStreamSource(stream).connect(ctx.destination);
      route = { stream, ctx }; applyMute();
    } catch (e) {
      if (stream) stream.getTracks().forEach((t) => t.stop()); if (ctx) ctx.close();
      if (e) toast('Microfono: ' + e.message, true);
    }
  };
  navigator.mediaDevices.addEventListener('devicechange', () => window.routeMic(true));

  // anteprima dalla scheda Suoni: solo cuffie
  window.previewAudio = (url) => {
    const a = new Audio(url);
    devices().then(async ({ hp }) => { if (hp) await a.setSinkId(hp.deviceId); if (!a.dataset.stopped) await a.play(); }).catch((e) => toast('Audio non riproducibile: ' + e.message, true));
    return { pause: () => { a.dataset.stopped = '1'; a.pause(); } };
  };
}
