// Action registry. Every plugin registers one or more actions with api.registerAction().
const fs = require('fs');
const path = require('path');
const { tr } = require('../renderer/i18n');

class Registry {
  constructor() { this.actions = new Map(); this.errors = []; }

  register(a) {
    if (!a || !a.id || typeof a.execute !== 'function') throw new Error(tr('Invalid action: id and execute() are required'));
    this.actions.set(a.id, { category: 'Other', icon: '⚙️', description: '', fields: [], ...a });
  }

  get(id) { return this.actions.get(id); }

  // Serializable version (without functions) for the interface, in its language
  describe() {
    // the JSON round trip removes extra functions of user plugins, which would block the IPC (blank window)
    const text = (o, keys) => { for (const k of keys) if (typeof o[k] === 'string') o[k] = tr(o[k]); return o; };
    return JSON.parse(JSON.stringify([...this.actions.values()].map(({ execute, undo, ...rest }) => ({ ...rest, undo: !!undo })))).map((a) => {
      for (const f of a.fields) { text(f, ['label', 'placeholder', ...(f.type === 'text' ? ['default'] : [])]); if (f.options) f.options = f.options.map(([v, l]) => [v, tr(l)]); }
      return text(a, ['name', 'category', 'description']);
    });
  }

  // Loads every subfolder with an index.js: module.exports = (api) => { api.registerAction({...}) }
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
        console.error(`[plugin ${name}] load error:`, e.message);
        this.errors.push({ name, message: e.message }); // shown in the Plugins tab
      }
    }
    return loaded;
  }
}

module.exports = Registry;
