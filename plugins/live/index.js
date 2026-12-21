// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "mic-toggle", name: "Microfono: muta / riattiva (Windows)", category: "Audio", icon: "i:mic-off", description: "Muta il microfono predefinito di Windows (vale per tutte le app, Discord incluso se usa quel dispositivo)",
    fields: [],
    async execute(s, ctx) {
    ctx.live.cmd('mic-toggle');
    },
  });
  api.registerAction({
    id: "mic-mute", name: "Microfono: muta (Windows)", category: "Audio", icon: "i:mic-off", description: "",
    fields: [],
    async execute(s, ctx) {
    ctx.live.cmd('mic-mute');
    },
  });
  api.registerAction({
    id: "mic-unmute", name: "Microfono: riattiva (Windows)", category: "Audio", icon: "i:mic", description: "",
    fields: [],
    async execute(s, ctx) {
    ctx.live.cmd('mic-unmute');
    },
  });
  api.registerAction({
    id: "app-volume", name: "Volume di un programma", category: "Audio", icon: "i:vol-up", description: "Alza, abbassa o muta un solo programma, senza toccare il volume generale",
    fields: [{"key": "app", "label": "Programma (vuoto = quello che stai usando)", "type": "text", "placeholder": "es. spotify, chrome, discord"}, {"key": "op", "label": "Cosa fare", "type": "select", "default": "up", "options": [["up", "Alza"], ["down", "Abbassa"], ["set", "Imposta a"], ["mute", "Muto sì / no"]]}, {"key": "value", "label": "Quanto (%)", "type": "number", "default": 10, "min": 0, "max": 100}],
    async execute(s, ctx) {
    const v = Number(s.value) || 0, op = s.op || 'up';
    await ctx.live.appVolume(s.app, op === 'set' || op === 'mute' ? op : 'add', op === 'down' ? -v : v);
    },
  });
  api.registerAction({
    id: "cond", name: "Condizione (se… salta le azioni successive)", category: "Flusso", icon: "i:layers", description: "Se la condizione NON è vera, salta le N azioni seguenti. Con 'Inverti' = sì salta quando è vera (come un 'altrimenti').",
    fields: [{"key": "cond", "label": "Condizione", "type": "select", "default": "fg", "options": [["fg", "App in primo piano (nome processo)"], ["running", "Programma in esecuzione (nome.exe)"], ["mic-muted", "Microfono mutato"], ["time", "Fascia oraria (22:00-06:00)"], ["cpu", "CPU sopra % (valore)"]]}, {"key": "value", "label": "Valore", "type": "text", "placeholder": "es. chrome / 22:00-06:00 / 80"}, {"key": "negate", "label": "Inverti", "type": "select", "default": "no", "options": [["no", "No"], ["yes", "Sì"]]}, {"key": "skip", "label": "Azioni da saltare se falsa", "type": "number", "default": 1}],
    async execute(s, ctx) {
    /* valutata dall'esecutore */
    },
  });
  api.registerAction({
    id: "mini-stats", name: "Mini statistiche: mostra / nascondi", category: "Sistema", icon: "i:pulse", description: "Finestrella sempre in primo piano con CPU, GPU, RAM e rete",
    fields: [],
    async execute(s, ctx) {
    ctx.toggleMini();
    },
  });
};
