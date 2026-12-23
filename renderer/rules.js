'use strict';
// "Rules" tab: what happens by itself when a program opens and when it closes. The rules live in the configuration, core/rules.js runs them.
const ruleUi = { open: null, seen: [], at: 0 }; // seen: the programs known to the Statistics tab, the most used first
const NO_RULE = ['folder', 'back', 'home']; // they move around the keys of the page being looked at
const ruleBadge = (id) => (id in S.rulesOn ? (S.rulesOn[id] ? tr('On trial') : tr('Active now')) : '');
deck.on('rules', (on) => {
  S.rulesOn = on; if (S.tab !== 'rules') return;
  document.querySelectorAll('[data-rule]').forEach((e) => { e.textContent = ruleBadge(e.dataset.rule); }); // not the whole tab: someone may be typing
  document.querySelectorAll('[data-try]').forEach((e) => ruleTry(e, e.dataset.try));
});
function ruleTry(b, id) { b.replaceChildren(I(S.rulesOn[id] ? 'undo' : 'play', 13), S.rulesOn[id] ? tr('Put back') : tr('Try')); b.disabled = S.rulesOn[id] === false; return b; }

function rulesTab(v) {
  if (Date.now() - ruleUi.at > 60000) {
    ruleUi.at = Date.now();
    deck.usageReport('all').then((r) => { ruleUi.seen = r.apps.map((a) => ({ id: a.id.replace(/^game:/, ''), name: a.name })); if (S.tab === 'rules') renderView(); }).catch(() => {}); // without it, names can be written by hand
  }
  const redraw = () => { save(); renderView(); }, rules = S.cfg.rules;
  v.append(h('div', { class: 'page' }, h('h2', null, I('zap', 20), tr('Rules')),
    h('p', { class: 'hint' }, tr('When a program opens, DeckForge does what you choose; when it closes, it puts everything back. A rule starts a few seconds after the program comes to the foreground and ends 10 seconds after it closes: moving to another window does not end it.')),
    h('div', { class: 'row', style: { margin: '12px 0' } }, h('button', { class: 'btn primary', onclick: () => { const r = { id: uid(), name: tr('When I play'), on: true, when: 'game', apps: [], start: [], end: [] }; rules.push(r); ruleUi.open = r.id; redraw(); } }, I('plus', 15), tr('New rule'))),
    rules.length ? rules.map((r) => ruleCard(r, redraw)) : h('p', { class: 'hint' }, tr('No rules yet. Example: when a game opens, switch profile, set Discord to 60% and turn on the OBS replay.'))));
}

function ruleCard(r, redraw) {
  const open = ruleUi.open === r.id, nameOf = (id) => (ruleUi.seen.find((a) => a.id === id) || { name: id }).name;
  const when = r.when === 'apps' ? r.apps.map(nameOf).join(', ') || tr('no program chosen') : tr('any game');
  const head = h('div', { class: 'rule-h' },
    h('input', { type: 'checkbox', checked: r.on, title: tr('Rule on'), 'aria-label': tr('Rule on'), onchange: (e) => { r.on = e.target.checked; save(); } }),
    h('button', { class: 'rule-name grow', 'aria-expanded': String(open), onclick: () => { ruleUi.open = open ? null : r.id; renderView(); } }, h('b', null, r.name), h('small', null, when)),
    h('span', { class: 'rule-on', role: 'status', 'data-rule': r.id }, ruleBadge(r.id)),
    ruleTry(h('button', { class: 'btn sm', 'data-try': r.id, title: tr('Runs the rule now, without opening the program'), onclick: async () => {
      clearTimeout(saveT); try { await deck.saveConfig(S.cfg); await deck.ruleTest(r.id); } catch (e) { toast(e.message, true); }
    } }), r.id),
    h('button', { class: 'btn sm danger', title: tr('Delete'), 'aria-label': tr('Delete'), onclick: () => { if (!confirm(tr('Delete "{0}"?', r.name))) return; S.cfg.rules = S.cfg.rules.filter((x) => x !== r); redraw(); } }, I('trash', 14)));
  if (!open) return h('section', { class: 'card' }, head);
  const addApp = (id) => { if (id && !r.apps.includes(id)) { r.apps.push(id); redraw(); } };
  const apps = r.when !== 'apps' ? null : h('div', { class: 'field' }, h('label', null, tr('Programs')), h('div', { class: 'rule-apps' },
    r.apps.map((id) => h('button', { class: 'btn sm', title: tr('Remove'), onclick: () => { r.apps = r.apps.filter((x) => x !== id); redraw(); } }, nameOf(id), ' ✕')),
    h('select', { 'aria-label': tr('Add a program'), onchange: async (e) => {
      if (e.target.value !== '?') return addApp(e.target.value);
      e.target.value = ''; addApp(((await askText(tr('Process name (e.g. photoshop)'))) || '').toLowerCase().replace(/\.exe$/, ''));
    } }, h('option', { value: '' }, tr('Add a program')), h('option', { value: '?' }, tr('Write its name…')), ruleUi.seen.filter((a) => !r.apps.includes(a.id)).map((a) => h('option', { value: a.id }, a.name)))));
  return h('section', { class: 'card' }, head,
    h('div', { class: 'rule-cols' },
      h('div', { class: 'field' }, h('label', null, tr('Name')), h('input', { value: r.name, onchange: (e) => { r.name = e.target.value.trim() || r.name; redraw(); } })),
      h('div', { class: 'field' }, h('label', null, tr('When it opens')), h('select', { onchange: (e) => { r.when = e.target.value; redraw(); } }, [['game', tr('Any game')], ['apps', tr('These programs')]].map(([id, name]) => h('option', { value: id, selected: r.when === id }, name))),
        r.when === 'game' ? h('div', { class: 'hint' }, tr('Recognized from the folders of Steam, Epic, Riot and other stores. For the others press the controller next to their name in the Statistics tab.')) : null)),
    apps,
    h('div', { class: 'rule-cols' },
      h('div', null, h('h3', null, tr('Do this')), actionCards(r.start, null, (def) => (def.undo ? h('span', { class: 'hint', title: tr('Goes back as it was when the program closes') }, tr('↩ goes back')) : null)), ruleAdd(r.start, redraw)),
      h('div', null, h('h3', null, tr('When it closes, also')), h('p', { class: 'hint' }, tr('What has ↩ goes back by itself. Here goes the rest, for example ending the stream.')), actionCards(r.end), ruleAdd(r.end, redraw))));
}

function ruleAdd(list, redraw) {
  const cats = {}; for (const a of S.actions) if (!NO_RULE.includes(a.id)) (cats[a.category] = cats[a.category] || []).push(a);
  return h('select', { 'aria-label': tr('Add an action'), onchange: (e) => { const def = actionDef(e.target.value); list.push({ type: def.id, settings: newSettings(def) }); redraw(); } },
    h('option', { value: '' }, tr('Add an action')), Object.entries(cats).map(([c, items]) => h('optgroup', { label: c }, items.map((a) => h('option', { value: a.id }, a.name)))));
}
