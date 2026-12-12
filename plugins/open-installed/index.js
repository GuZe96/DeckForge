// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "open-installed", name: "Apri programma installato", category: "Sistema", icon: "i:layers", description: "Sceglie tra i programmi installati nel PC (Start menu e app di Windows)",
    fields: [{"key": "appId", "label": "Programma", "type": "app"}, {"key": "appName", "label": "", "type": "hidden"}],
    async execute(s, ctx) {
    if (!s.appId) throw new Error('Nessun programma scelto');
    await ctx.sys.launch('explorer.exe', ['shell:AppsFolder\\' + s.appId]);
    },
  });
};
