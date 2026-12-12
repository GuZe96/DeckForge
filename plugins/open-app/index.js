// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "open-app", name: "Apri programma / file", category: "Sistema", icon: "i:rocket", description: "Avvia un programma, file o cartella",
    fields: [{"key": "path", "label": "Programma / file / cartella", "type": "file", "placeholder": "C:\\Programmi\\app.exe"}, {"key": "args", "label": "Argomenti (opzionale)", "type": "text"}, {"key": "cwd", "label": "Cartella di lavoro (opzionale)", "type": "text"}],
    async execute(s, ctx) {
    const p = (s.path || '').trim().replace(/^"(.*)"$/, '$1');
    if (!p) throw new Error('Percorso mancante');
    const args = ctx.sys.parseArgs(s.args);
    const cwd = (s.cwd || '').trim() || undefined;
    // la cartella di lavoro serve ai programmi: documenti e cartelle li apre comunque Windows
    if (!args.length && !(cwd && /\.(exe|com|bat|cmd)$/i.test(p))) { const r = await ctx.electron.shell.openPath(p); if (r) throw new Error(r); }
    else await ctx.sys.launch(p, args, { cwd });
    },
  });
};
