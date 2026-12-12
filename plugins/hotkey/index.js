// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "hotkey", name: "Scorciatoia da tastiera", category: "Tastiera", icon: "i:keyboard", description: "Es. ctrl+shift+s, win+d, alt+f4, f5",
    fields: [{"key": "keys", "label": "Combinazione", "type": "hotkey", "placeholder": "ctrl+shift+s"}, {"key": "times", "label": "Ripetizioni", "type": "number", "default": 1, "min": 1, "max": 50}],
    async execute(s, ctx) {
    await ctx.sys.hotkey(s.keys, Math.max(1, Number(s.times) || 1));
    },
  });
  api.registerAction({
    id: "write-text", name: "Scrivi testo", category: "Tastiera", icon: "i:type", description: "",
    fields: [{"key": "text", "label": "Testo", "type": "textarea"}, {"key": "enter", "label": "Premi Invio dopo", "type": "checkbox", "default": false}],
    async execute(s, ctx) {
    ctx.electron.clipboard.writeText(s.text || '');
    await ctx.sys.hotkey('ctrl+v');
    if (s.enter) { await ctx.sleep(80); await ctx.sys.hotkey('enter'); }
    },
  });
};
