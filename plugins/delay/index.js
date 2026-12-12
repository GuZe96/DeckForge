// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "delay", name: "Pausa", category: "Flusso", icon: "i:clock", description: "",
    fields: [{"key": "ms", "label": "Millisecondi", "type": "number", "default": 500, "min": 0, "max": 600000}],
    async execute(s, ctx) {
    await ctx.sleep(Number(s.ms) || 0);
    },
  });
};
