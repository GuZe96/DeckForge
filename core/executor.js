// Runs the actions of a key in order (multi-action). With a toggle it uses the current state.
const { tr } = require('../renderer/i18n');
async function runKey(key, registry, ctx) {
  let list = key.actions || [];
  if (key.toggle && key.state === 1) list = (key.alt && key.alt.actions) || [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.type === 'cond') { // if the condition is not true, skip the next N actions
      try { if (!(await ctx.cond(a.settings || {}))) i += Math.max(0, Number((a.settings || {}).skip) || 1); }
      catch (err) { ctx.emit('toast', { msg: tr('Condition: {0}', err.message), error: true }); break; }
      continue;
    }
    const def = registry.get(a.type);
    if (!def) { ctx.emit('toast', { msg: tr('Unknown action: {0}', a.type), error: true }); continue; }
    try {
      await def.execute(a.settings || {}, ctx);
    } catch (e) {
      ctx.emit('toast', { msg: `${tr(def.name)}: ${tr(e.message)}`, error: true });
      break; // error → the sequence stops
    }
  }
}

module.exports = { runKey };
