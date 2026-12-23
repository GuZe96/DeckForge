// Statistics tab: how long each app stays in the foreground, hour by hour. Everything is in usage.json, on this PC only.
// days[day][app] = { n: sessions, max: the longest in seconds, h: { hour: seconds } }
// shortcut: a single file, rewritten whole (about half a MB a year); split it by year if saving becomes slow
const fs = require('fs');
const path = require('path');
const { tr } = require('../renderer/i18n');

const GAP = 5 * 60000; // coming back within 5 minutes (alt+tab to Discord) continues the same session
const SHELL = /^(idle|lockapp|logonui|searchhost|startmenuexperiencehost|shellexperiencehost|textinputhost)$/i;
const STORES = /\\(?:steamapps\\common|XboxGames|Epic Games|Riot Games|GOG Galaxy\\Games|GOG Games|Ubisoft Game Launcher\\games|EA Games|Origin Games|Rockstar Games)\\([^\\]+)\\/i;
const NOT_GAMES = /^(launcher|riot client|epic online services|social club|directxredist|steamvr|wallpaper_engine|obs studio|soundpad)$/i;

const z = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const obj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

// { exe, path, desc } → { id, name, game }. Games go by their folder: a nicer name, and many exes are all called "Client-Win64-Shipping"
function identify({ exe, path: file, desc }) {
  if (!exe || SHELL.test(exe)) return null;
  const m = STORES.exec(file || '');
  if (m && !NOT_GAMES.test(m[1])) return { id: 'game:' + m[1].toLowerCase(), name: m[1], game: true };
  return { id: exe.toLowerCase(), name: String(desc || '').trim() || exe, game: false };
}

class Usage {
  constructor(file) { this.file = file; this.data = null; this.open = new Map(); this.dirty = false; }
  // false = file busy right now: try again later, never start from zero on top of the history
  load() {
    if (this.data) return true;
    try {
      let data = null, text = null;
      try { text = fs.readFileSync(this.file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') return false; }
      if (text !== null) {
        try { data = JSON.parse(text); } catch { /* damaged: set aside */ }
        if (!obj(data) || !obj(data.apps) || !obj(data.days)) { fs.renameSync(this.file, this.file.replace(/\.json$/, `.broken-${Date.now()}.json`)); data = null; }
      }
      this.data = data || { apps: {}, days: {} };
      return true;
    } catch { return false; }
  }
  save() {
    if (!this.dirty) return;
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data), { flush: true });
    fs.renameSync(tmp, this.file); this.dirty = false;
  }
  // "sec" more seconds for the program in the foreground; returns its record
  tick(app, sec, now = new Date()) {
    if (!app || !(sec > 0) || !this.load()) return null;
    const { apps, days } = this.data, a = apps[app.id] = apps[app.id] || { name: app.name, game: app.game };
    if (!a.custom) a.name = app.name;
    const day = days[dayKey(now)] = days[dayKey(now)] || {}, u = day[app.id] = day[app.id] || { n: 0, max: 0, h: {} };
    const last = this.open.get(app.id), same = last && now - last.at < GAP, len = (same ? last.len : 0) + sec;
    if (!same) u.n++;
    u.h[now.getHours()] = (u.h[now.getHours()] || 0) + sec; u.max = Math.max(u.max, len);
    this.open.set(app.id, { at: now, len }); this.dirty = true;
    return a;
  }
  // the choice made in the Statistics tab wins over what identify() thinks
  isGame({ id, game }) { const a = this.load() && this.data.apps[id]; return a ? a.game : game; }
  // empty name = back to the original one (the next time the program is used)
  edit(id, { name, game }) {
    const a = this.load() && this.data.apps[id]; if (!a) return;
    if (typeof game === 'boolean') a.game = game;
    if (typeof name === 'string') { a.custom = !!name.trim(); if (a.custom) a.name = name.trim(); }
    this.dirty = true;
  }
  clear() { this.data = { apps: {}, days: {} }; this.open.clear(); this.dirty = false; }

  // range: day, week (7 days), month (30 days), all
  report(range, now = new Date()) {
    if (!this.load()) throw new Error(tr('The history is in use by another program, try again shortly'));
    const { apps, days } = this.data, all = Object.keys(days).sort(), span = { day: 1, week: 7, month: 30 }[range];
    const back = (from) => Array.from({ length: span }, (_, i) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - from - i))).reverse();
    const keys = span ? back(0) : all;
    let slots = keys;
    if (range === 'day') slots = Array.from({ length: 24 }, (_, i) => String(i));
    else if (!span) { // last 12 months, empty ones included
      slots = Array.from({ length: 12 }, (_, i) => dayKey(new Date(now.getFullYear(), now.getMonth() - i, 1)).slice(0, 7)).reverse();
      slots = slots.filter((m) => all.length && m >= all[0].slice(0, 7));
    }
    const bars = new Map(slots.map((key) => [key, { key, games: 0, other: 0 }]));
    const heat = Array.from({ length: 7 }, () => Array(24).fill(0)), used = new Map();
    let total = 0, games = 0, active = 0;
    for (const day of keys) {
      const list = Object.entries(days[day] || {}); if (!list.length) continue; active++;
      const [y, m, d] = day.split('-'), week = (new Date(y, m - 1, d).getDay() + 6) % 7; // 0 = Monday
      for (const [id, u] of list) {
        const { name = id, game = false, icon = '' } = apps[id] || {};
        const a = used.get(id) || { id, name, game, icon, sec: 0, n: 0, max: 0 }; used.set(id, a);
        for (const [hour, sec] of Object.entries(u.h)) {
          const bar = bars.get(range === 'day' ? hour : span ? day : day.slice(0, 7));
          a.sec += sec; total += sec; if (game) games += sec; heat[week][hour] += sec;
          if (bar) bar[game ? 'games' : 'other'] += sec;
        }
        a.n += u.n; a.max = Math.max(a.max, u.max);
      }
    }
    // previous period: only if the history covers all of it, otherwise the comparison misleads
    const before = span ? back(span) : [], sum = (day) => Object.values(days[day] || {}).reduce((t, u) => t + Object.values(u.h).reduce((x, y) => x + y, 0), 0);
    const list = [...used.values()].sort((a, b) => b.sec - a.sec);
    return { range, total, games, active, prev: before.length && all[0] <= before[0] ? before.reduce((t, d) => t + sum(d), 0) : null,
      longest: list.reduce((best, a) => (!best || a.max > best.max ? a : best), null), bars: [...bars.values()], heat, apps: list, since: all[0] || null };
  }
}
module.exports = { Usage, identify };
