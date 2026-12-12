// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "play-sound", name: "Riproduci suono", category: "Audio", icon: "i:bell", description: "File locale (copiato in DeckForgeData/sounds) o link diretto a un file audio",
    fields: [{"key": "source", "label": "File o link", "type": "file", "filters": [{"name": "Audio", "extensions": ["mp3", "wav", "ogg", "flac", "m4a", "aac", "opus"]}], "copyTo": "sounds", "placeholder": "https://.../suono.mp3"}, {"key": "volume", "label": "Volume cuffie %", "type": "range", "default": 100, "min": 0, "max": 100}, {"key": "volumeMic", "label": "Volume microfono (Discord) %", "type": "range", "default": 100, "min": 0, "max": 100}, {"key": "loop", "label": "Ripeti in loop", "type": "checkbox", "default": false}, {"key": "mode", "label": "Se già in riproduzione", "type": "select", "default": "overlap", "options": [["overlap", "Sovrapponi"], ["restart", "Riavvia"], ["toggle", "Play / Stop"]]}],
    async execute(s, ctx) {
    if (/^https?:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(s.source || '')) throw new Error('Link YouTube: importalo prima (scheda Suoni) e usa il file locale');
    const src = ctx.resolveMedia(s.source);
    if (!src) throw new Error('Sorgente audio mancante');
    ctx.emit('audio:play', { src, volume: (s.volume ?? 100) / 100, volumeMic: (s.volumeMic ?? 100) / 100, loop: !!s.loop, mode: s.mode || 'overlap' });
    },
  });
  api.registerAction({
    id: "stop-sound", name: "Ferma tutti i suoni", category: "Audio", icon: "i:bell-off", description: "",
    fields: [],
    async execute(s, ctx) {
    ctx.emit('audio:stop', {});
    },
  });
};
