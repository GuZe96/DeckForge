'use strict';
// "Statistics" tab: how long each program stays in the foreground. The numbers arrive already added up by core/usage.js.
// Games wear the accent color, everything else a neutral one: two groups stay readable in every theme.
const U = { range: 'week', all: false };
const fmtDur = (s) => { const m = Math.round(s / 60), hh = Math.floor(m / 60); return s && s < 60 ? '< 1 min' : hh ? `${hh} h ${m % 60} min` : `${m} min`; };

async function usageTab(v) {
  const box = h('div', { class: 'ubody' }), seg = h('div', { class: 'useg' });
  const ranges = [['day', tr('Today')], ['week', tr('7 days')], ['month', tr('30 days')], ['all', tr('All time')]];
  const draw = async () => {
    seg.replaceChildren(...ranges.map(([id, name]) => h('button', { class: 'btn' + (U.range === id ? ' on' : ''), 'aria-pressed': String(U.range === id), onclick: () => { U.range = id; U.all = false; draw(); } }, name)));
    let r; try { r = await deck.usageReport(U.range); } catch (e) { return box.replaceChildren(h('p', { class: 'hint' }, e.message)); }
    if (r.range !== U.range) return; // a slow answer must not cover a newer choice
    const y = $('.ulist', box)?.scrollTop || 0; box.replaceChildren(...usageBody(r, draw)); if (U.all) $('.ulist', box)?.scrollTo(0, y);
  };
  const s = S.cfg.settings;
  v.append(h('div', { class: 'upage' },
    h('div', { class: 'row uhead' }, h('h2', null, I('clock', 20), tr('Statistics')), h('span', { class: 'grow' }), seg, h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!s.usage, onchange: (e) => { s.usage = e.target.checked; save(); } }), tr('Record'))),
    h('p', { class: 'hint' }, tr('Counts the program in the foreground. Pauses when the PC is locked or after 5 minutes without input, except in full screen (games, videos). The data never leaves this PC.')),
    box));
  U.draw = draw; await draw();
}
setInterval(() => { if (S.tab === 'usage' && U.seen !== false) U.draw(); }, 60000);
deck.on('visible', (on) => { U.seen = on; if (on && S.tab === 'usage') U.draw(); });

function usageBody(r, draw) {
  if (!r.total) return [h('div', { class: 'card', style: { padding: '16px' } }, h('p', { class: 'hint' }, r.since ? tr('Nothing recorded in this period.') : tr('No data yet: leave DeckForge open (the tray is enough) and come back later.')))];
  const tile = (label, value, sub) => h('div', { class: 'utile' }, h('span', null, label), h('b', null, value), h('small', null, sub));
  const before = { day: tr('yesterday: {0}'), week: tr('7 days before: {0}'), month: tr('30 days before: {0}') }[r.range];
  return [h('div', { class: 'utiles' },
    tile(tr('Total'), fmtDur(r.total), r.prev != null ? before.replace('{0}', fmtDur(r.prev)) : tr('since {0}', new Date(r.since + 'T12:00').toLocaleDateString(LOCALE))),
    tile(tr('Games'), fmtDur(r.games), tr('{0}% of the total', Math.round((r.games / r.total) * 100))),
    r.range === 'day' ? null : tile(tr('Daily average'), fmtDur(r.total / r.active), tr('over {0} days of use', r.active)),
    tile(tr('Longest session'), fmtDur(r.longest.max), r.longest.name)),
  h('div', { class: 'umain' }, h('div', { class: 'ucharts' }, usageBars(r), r.range === 'day' ? null : usageHeat(r)), usageList(r, draw))];
}

const uCard = (title, legend, ...kids) => h('section', { class: 'card ucard' }, h('header', null, h('b', null, title), legend), ...kids);

function usageBars(r) {
  const STEPS = [5, 10, 15, 30, 60, 120, 240, 360, 600, 1200, 3000, 6000].map((m) => m * 60);
  const top = Math.max(...r.bars.map((b) => b.games + b.other)), step = STEPS.find((s) => top / s <= 4) || STEPS.at(-1), max = Math.max(1, Math.ceil(top / step)) * step;
  const date = (key, opts) => new Date(key + (key.length === 7 ? '-01' : '') + 'T12:00').toLocaleDateString(LOCALE, opts);
  const names = { // [under the bar, in the tooltip]
    day: (k) => [k % 3 ? '' : k + ':00', `${k}:00 – ${+k + 1}:00`],
    week: (k) => [date(k, { weekday: 'short' }), date(k, { weekday: 'long', day: 'numeric', month: 'long' })],
    month: (k, i) => [(r.bars.length - 1 - i) % 5 ? '' : date(k, { day: 'numeric', month: 'short' }), date(k, { weekday: 'long', day: 'numeric', month: 'long' })],
    all: (k) => [date(k, { month: 'short' }), date(k, { month: 'long', year: 'numeric' })],
  }[r.range];
  const tick = (s) => (s < 3600 ? s / 60 + ' min' : s / 3600 + ' h');
  const part = (cls, sec) => (sec ? h('i', { class: cls, style: { height: (sec / max) * 100 + '%' } }) : null);
  const cols = r.bars.map((b, i) => {
    const [short, long] = names(b.key, i), sum = b.games + b.other;
    return h('div', { class: 'ucol', 'data-tip': `${long}\n${fmtDur(sum)}${sum ? `\n${tr('Games')}: ${fmtDur(b.games)}\n${tr('Other')}: ${fmtDur(b.other)}` : ''}` }, h('div', { class: 'ustack' }, part('other', b.other), part('game', b.games)), h('span', null, short));
  });
  const title = { day: tr('Hour by hour'), all: tr('Month by month') }[r.range] || tr('Day by day');
  const legend = h('div', { class: 'uleg' }, h('i', { class: 'game' }), tr('Games'), h('i', { class: 'other' }), tr('Other'));
  return uCard(title, legend, h('div', { class: 'uplot', role: 'img', 'aria-label': `${title}: ${r.bars.map((b, i) => `${names(b.key, i)[1]} ${fmtDur(b.games + b.other)}`).join(', ')}` },
    Array.from({ length: max / step + 1 }, (_, n) => h('div', { class: 'ugrid', style: { bottom: `calc(20px + (100% - 20px) * ${(n * step) / max})` } }, h('span', null, tick(n * step)))), h('div', { class: 'ucols' }, cols)));
}

// Weekday × hour: when the PC is used the most
function usageHeat(r) {
  const max = Math.max(...r.heat.flat()), day = (i, weekday) => new Date(2024, 0, 1 + i).toLocaleDateString(LOCALE, { weekday }); // 1 January 2024 was a Monday
  const shade = (sec) => (sec ? `color-mix(in srgb, var(--accent) ${15 + Math.ceil((sec / max) * 5) * 17}%, var(--panel2))` : 'var(--panel2)');
  const rows = r.heat.flatMap((hours, d) => [h('span', null, day(d, 'short')), ...hours.map((sec, k) => h('i', { style: { background: shade(sec) }, 'data-tip': `${day(d, 'long')} ${k}:00 – ${k + 1}:00\n${fmtDur(sec)}` }))]);
  const legend = h('div', { class: 'uleg' }, tr('less'), [0, 1, 2, 3, 4, 5].map((n) => h('i', { style: { background: shade((n / 5) * max) } })), tr('more'));
  return uCard(tr('When you use the PC'), legend, h('div', { class: 'uheat' }, rows, h('span'), Array.from({ length: 24 }, (_, k) => h('span', { class: 'uh' }, k % 3 ? '' : String(k)))));
}

function usageList(r, draw) {
  const edit = async (a, patch) => { await deck.usageEdit(a.id, patch); draw(); };
  const row1 = (a) => h('div', { class: 'list-item urow' },
    a.icon ? h('img', { src: mediaUrl(a.icon), alt: '' }) : I(a.game ? 'gamepad' : 'box', 22),
    h('div', { class: 'grow' }, h('div', { class: 'utop' }, h('b', null, a.name), h('span', null, fmtDur(a.sec))),
      h('div', { class: 'bar' }, h('i', { class: a.game ? 'game' : 'other', style: { width: (a.sec / r.apps[0].sec) * 100 + '%' } })),
      h('small', null, `${Math.round((a.sec / r.total) * 100)}% · ${a.n === 1 ? tr('1 session') : tr('{0} sessions', a.n)} · ${tr('longest {0}', fmtDur(a.max))}`)),
    h('button', { class: 'btn sm' + (a.game ? ' on' : ''), title: tr('Count it as a game'), 'aria-label': tr('Count it as a game'), 'aria-pressed': String(a.game), onclick: () => edit(a, { game: !a.game }) }, I('gamepad', 14)),
    h('button', { class: 'btn sm', title: tr('Rename'), 'aria-label': tr('Rename'), onclick: async () => { const n = await askText(tr('Name to show (empty = the original one)'), a.name); if (n !== null) edit(a, { name: n }); } }, I('edit', 14)));
  const rows = r.apps.map(row1), list = h('div', { class: 'ulist' + (U.all ? ' all' : '') }, rows);
  const more = h('button', { class: 'btn', hidden: U.all, onclick: () => { U.all = true; draw(); } }, tr('Show all ({0})', r.apps.length));
  // Only the programs that fit whole; the others wait behind "Show all"
  if (!U.all) new ResizeObserver(() => {
    rows.forEach((x) => { x.hidden = false; });
    const cut = rows.filter((x) => x.offsetTop + x.offsetHeight > list.clientHeight);
    cut.forEach((x) => { x.hidden = true; }); more.hidden = !cut.length;
  }).observe(list);
  return h('section', { class: 'uprog' }, h('h3', null, tr('Programs')), list,
    h('div', { class: 'row' }, more, h('span', { class: 'grow' }),
      h('button', { class: 'btn danger', onclick: async () => { if (!confirm(tr('Move the whole history to the Recycle Bin?'))) return; try { await deck.usageClear(); } catch (e) { toast(e.message, true); } draw(); } }, I('trash', 14), tr('Delete history'))));
}
