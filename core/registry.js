// Registro delle azioni. Ogni plugin registra una o più azioni tramite api.registerAction().
const fs = require('fs');
const path = require('path');

class Registry {
  constructor() { this.actions = new Map(); this.errors = []; }

  register(a) {
    if (!a || !a.id || typeof a.execute !== 'function') throw new Error('Azione non valida: servono id ed execute()');
    this.actions.set(a.id, { category: 'Altro', icon: '⚙️', description: '', fields: [], ...a });
  }

  get(id) { return this.actions.get(id); }

  // Versione serializzabile (senza execute) da inviare all'interfaccia
  describe() {
    // il giro JSON toglie le funzioni in più dei plugin utente, che bloccherebbero l'IPC (finestra bianca)
    return JSON.parse(JSON.stringify([...this.actions.values()].map(({ execute, ...rest }) => rest)));
  }

  // Carica ogni sottocartella con index.js: module.exports = (api) => { api.registerAction({...}) }
  loadDir(dir, apiBase) {
    if (!fs.existsSync(dir)) return [];
    const loaded = [];
    for (const name of fs.readdirSync(dir)) {
      const entry = path.join(dir, name, 'index.js');
      if (!fs.existsSync(entry)) continue;
      try {
        const api = { ...apiBase, registerAction: (a) => this.register({ ...a, plugin: name }) };
        require(entry)(api);
        loaded.push(name);
      } catch (e) {
        console.error(`[plugin ${name}] errore di caricamento:`, e.message);
        this.errors.push({ name, message: e.message }); // mostrato nella scheda Plugin
      }
    }
    return loaded;
  }
}

module.exports = Registry;
