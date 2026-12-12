// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "vol-up", name: "Volume +", category: "Media", icon: "i:vol-up", description: "",
    fields: [{"key": "steps", "label": "Passi", "type": "number", "default": 5, "min": 1, "max": 50}],
    async execute(s, ctx) {
    await ctx.sys.hotkey('volumeup', Math.max(1, Number(s.steps) || 1));
    },
  });
  api.registerAction({
    id: "vol-down", name: "Volume −", category: "Media", icon: "i:vol-down", description: "",
    fields: [{"key": "steps", "label": "Passi", "type": "number", "default": 5, "min": 1, "max": 50}],
    async execute(s, ctx) {
    await ctx.sys.hotkey('volumedown', Math.max(1, Number(s.steps) || 1));
    },
  });
  api.registerAction({
    id: "mute", name: "Muto", category: "Media", icon: "i:mute", description: "",
    fields: [],
    async execute(s, ctx) {
    await ctx.sys.hotkey('mute', Math.max(1, Number(s.steps) || 1));
    },
  });
  api.registerAction({
    id: "play-pause", name: "Play / Pausa", category: "Media", icon: "i:play-pause", description: "",
    fields: [],
    async execute(s, ctx) {
    await ctx.sys.hotkey('playpause', Math.max(1, Number(s.steps) || 1));
    },
  });
  api.registerAction({
    id: "next-track", name: "Traccia successiva", category: "Media", icon: "i:next", description: "",
    fields: [],
    async execute(s, ctx) {
    await ctx.sys.hotkey('next', Math.max(1, Number(s.steps) || 1));
    },
  });
  api.registerAction({
    id: "prev-track", name: "Traccia precedente", category: "Media", icon: "i:prev", description: "",
    fields: [],
    async execute(s, ctx) {
    await ctx.sys.hotkey('prev', Math.max(1, Number(s.steps) || 1));
    },
  });
};
