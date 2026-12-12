// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "run-command", name: "Esegui comando", category: "Sistema", icon: "i:keyboard", description: "",
    fields: [{"key": "command", "label": "Comando", "type": "textarea"}, {"key": "shell", "label": "Shell", "type": "select", "default": "cmd", "options": [["cmd", "CMD"], ["powershell", "PowerShell"]]}, {"key": "hidden", "label": "Finestra nascosta", "type": "checkbox", "default": true}, {"key": "wait", "label": "Attendi la fine (poi prosegue la sequenza)", "type": "checkbox", "default": false}],
    async execute(s, ctx) {
    if (!(s.command || '').trim()) throw new Error('Comando mancante');
    await ctx.sys.run(s.command, { hidden: s.hidden !== false, wait: !!s.wait, shell: s.shell || 'cmd' });
    },
  });
};
