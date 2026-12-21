// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "obs-scene", name: "OBS: cambia scena", category: "OBS", icon: "i:layers", description: "",
    fields: [{"key": "scene", "label": "Nome della scena", "type": "text", "placeholder": "come scritto in OBS"}],
    async execute(s, ctx) {
    await ctx.obs('SetCurrentProgramScene', { sceneName: s.scene || '' });
    },
  });
  api.registerAction({
    id: "obs-record", name: "OBS: registrazione", category: "OBS", icon: "i:record", description: "",
    fields: [{"key": "op", "label": "Cosa fare", "type": "select", "default": "Toggle", "options": [["Toggle", "Avvia / ferma"], ["Start", "Avvia"], ["Stop", "Ferma"]]}],
    async execute(s, ctx) {
    await ctx.obs((s.op || 'Toggle') + 'Record');
    },
  });
  api.registerAction({
    id: "obs-stream", name: "OBS: diretta", category: "OBS", icon: "i:net", description: "",
    fields: [{"key": "op", "label": "Cosa fare", "type": "select", "default": "Toggle", "options": [["Toggle", "Avvia / ferma"], ["Start", "Avvia"], ["Stop", "Ferma"]]}],
    async execute(s, ctx) {
    await ctx.obs((s.op || 'Toggle') + 'Stream');
    },
  });
  api.registerAction({
    id: "obs-mute", name: "OBS: muta / riattiva sorgente audio", category: "OBS", icon: "i:mic-off", description: "",
    fields: [{"key": "input", "label": "Nome della sorgente", "type": "text", "placeholder": "es. Mic/Aux"}],
    async execute(s, ctx) {
    await ctx.obs('ToggleInputMute', { inputName: s.input || '' });
    },
  });
  api.registerAction({
    id: "obs-replay", name: "OBS: salva replay", category: "OBS", icon: "i:back", description: "",
    fields: [],
    async execute(s, ctx) {
    await ctx.obs('SaveReplayBuffer');
    },
  });
  api.registerAction({
    id: "obs-cam", name: "OBS: camera virtuale", category: "OBS", icon: "i:video", description: "",
    fields: [],
    async execute(s, ctx) {
    await ctx.obs('ToggleVirtualCam');
    },
  });
};
