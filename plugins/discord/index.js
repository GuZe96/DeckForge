// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "d-mute", name: "Muta microfono", category: "Discord", icon: "i:mic-off", description: "Attiva/disattiva il microfono. Imposta in Discord la stessa scorciatoia come globale.",
    fields: [{"key": "keys", "label": "Scorciatoia impostata in Discord", "type": "hotkey", "default": "ctrl+shift+m"}],
    async execute(s, ctx) {
    await ctx.sys.hotkey(s.keys);
    },
  });
  api.registerAction({
    id: "d-deafen", name: "Audio off (sordo)", category: "Discord", icon: "i:headphones", description: "Attiva/disattiva l'audio in uscita. Imposta in Discord la stessa scorciatoia come globale.",
    fields: [{"key": "keys", "label": "Scorciatoia impostata in Discord", "type": "hotkey", "default": "ctrl+shift+d"}],
    async execute(s, ctx) {
    await ctx.sys.hotkey(s.keys);
    },
  });
  api.registerAction({
    id: "d-video", name: "Videocamera", category: "Discord", icon: "i:video", description: "Attiva/disattiva la videocamera. Imposta in Discord la stessa scorciatoia come globale.",
    fields: [{"key": "keys", "label": "Scorciatoia impostata in Discord", "type": "hotkey", "default": "ctrl+shift+v"}],
    async execute(s, ctx) {
    await ctx.sys.hotkey(s.keys);
    },
  });
  api.registerAction({
    id: "d-ptt", name: "Push-to-talk (toggle)", category: "Discord", icon: "i:mic", description: "Scorciatoia a scelta per il push-to-talk. Imposta in Discord la stessa scorciatoia come globale.",
    fields: [{"key": "keys", "label": "Scorciatoia impostata in Discord", "type": "hotkey", "default": "ctrl+shift+p"}],
    async execute(s, ctx) {
    await ctx.sys.hotkey(s.keys);
    },
  });
  api.registerAction({
    id: "d-answer", name: "Rispondi alla chiamata", category: "Discord", icon: "i:phone", description: "Accetta la chiamata in arrivo. Imposta in Discord la stessa scorciatoia come globale.",
    fields: [{"key": "keys", "label": "Scorciatoia impostata in Discord", "type": "hotkey", "default": "ctrl+enter"}],
    async execute(s, ctx) {
    await ctx.sys.hotkey(s.keys);
    },
  });
  api.registerAction({
    id: "d-hangup", name: "Chiudi chiamata", category: "Discord", icon: "i:phone", description: "Termina/rifiuta la chiamata. Imposta in Discord la stessa scorciatoia come globale.",
    fields: [{"key": "keys", "label": "Scorciatoia impostata in Discord", "type": "hotkey", "default": "ctrl+shift+h"}],
    async execute(s, ctx) {
    await ctx.sys.hotkey(s.keys);
    },
  });
  api.registerAction({
    id: "d-overlay", name: "Overlay on/off", category: "Discord", icon: "i:monitor", description: "Mostra/nasconde l'overlay (scorciatoia a scelta). Imposta in Discord la stessa scorciatoia come globale.",
    fields: [{"key": "keys", "label": "Scorciatoia impostata in Discord", "type": "hotkey", "default": "ctrl+shift+o"}],
    async execute(s, ctx) {
    await ctx.sys.hotkey(s.keys);
    },
  });
  api.registerAction({
    id: "d-open", name: "Apri Discord", category: "Discord", icon: "i:message", description: "",
    fields: [],
    async execute(s, ctx) {
    await ctx.electron.shell.openExternal('discord://');
    },
  });
};
