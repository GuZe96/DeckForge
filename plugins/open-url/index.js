// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "open-url", name: "Apri sito web", category: "Sistema", icon: "i:globe", description: "",
    fields: [{"key": "url", "label": "URL", "type": "text", "placeholder": "https://..."}],
    async execute(s, ctx) {
    let u = (s.url || '').trim();
    if (!u) throw new Error('URL mancante');
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    await ctx.electron.shell.openExternal(u);
    },
  });
};
