// Esegue le azioni di un tasto in sequenza (multi-action). Con toggle attivo usa lo stato corrente.
async function runKey(key, registry, ctx) {
  let list = key.actions || [];
  if (key.toggle && key.state === 1) list = (key.alt && key.alt.actions) || [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.type === 'cond') { // se la condizione non è vera salta le N azioni successive
      try { if (!(await ctx.cond(a.settings || {}))) i += Math.max(0, Number((a.settings || {}).skip) || 1); }
      catch (err) { ctx.emit('toast', { msg: `Condizione: ${err.message}`, error: true }); break; }
      continue;
    }
    const def = registry.get(a.type);
    if (!def) { ctx.emit('toast', { msg: `Azione sconosciuta: ${a.type}`, error: true }); continue; }
    try {
      await def.execute(a.settings || {}, ctx);
    } catch (e) {
      ctx.emit('toast', { msg: `${def.name}: ${e.message}`, error: true });
      break; // errore → interrompe la sequenza
    }
  }
}

module.exports = { runKey };
