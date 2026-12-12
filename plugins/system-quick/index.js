// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "lock-pc", name: "Blocca PC", category: "Sistema", icon: "i:lock", description: "",
    fields: [],
    async execute(s, ctx) {
    await ctx.sys.run('rundll32.exe user32.dll,LockWorkStation');
    },
  });
  api.registerAction({
    id: "show-desktop", name: "Mostra desktop", category: "Sistema", icon: "i:monitor", description: "",
    fields: [],
    async execute(s, ctx) {
    await ctx.sys.hotkey('win+d');
    },
  });
  api.registerAction({
    id: "screenshot", name: "Cattura schermo", category: "Sistema", icon: "i:camera", description: "",
    fields: [],
    async execute(s, ctx) {
    await ctx.sys.hotkey('win+shift+s');
    },
  });
};
