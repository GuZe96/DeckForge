// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
  api.registerAction({
    id: "folder", name: "Cartella", category: "Navigazione", icon: "i:folder", description: "Apre una sotto-pagina di tasti",
    fields: [{"key": "name", "label": "Nome cartella", "type": "text", "default": "Cartella"}, {"key": "folderId", "label": "", "type": "hidden", "default": "@id"}],
    async execute(s, ctx) {
    ctx.emit('nav', { type: 'folder', id: s.folderId, name: s.name });
    },
  });
  api.registerAction({
    id: "back", name: "Indietro", category: "Navigazione", icon: "i:back", description: "",
    fields: [],
    async execute(s, ctx) {
    ctx.emit('nav', { type: 'back' });
    },
  });
  api.registerAction({
    id: "home", name: "Home", category: "Navigazione", icon: "i:home", description: "",
    fields: [],
    async execute(s, ctx) {
    ctx.emit('nav', { type: 'home' });
    },
  });
  api.registerAction({
    id: "profile", name: "Cambia profilo", category: "Navigazione", icon: "i:user", description: "",
    fields: [{"key": "profileId", "label": "Profilo", "type": "profile"}],
    async execute(s, ctx) {
    ctx.emit('nav', { type: 'profile', id: s.profileId });
    },
  });
};
