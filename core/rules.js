// Automatic rules: when a program opens a rule runs its actions, when the program closes everything goes back as it was.
// rule = { id, name, on, when: 'game' | 'apps', apps: [ids], start: [actions], end: [actions] }
// Going back: before running, an action with undo() returns the opposite action, kept here until the end.
const { tr } = require('../renderer/i18n');

const GRACE = 10000; // a launcher closes before its game opens, and some games restart by themselves
// Put back even if DeckForge was closed meanwhile. Not the rest: days later it could stop a recording or open the microphone
const LASTING = ['app-volume', 'profile'];
const target = ({ type, settings: s }) => [type, s.app, s.op === 'set'].join('|');
const matches = (r, app) => (r.when === 'apps' ? r.apps.some((x) => x === app.key || x === app.exe) : app.game);

class Rules {
  // list() = the rules; run(actions, { undo, later }) = runs them; alive(pid); save(state) = also shows it in the window
  constructor(deps, { active = [], pending = [] } = {}) {
    Object.assign(this, deps);
    this.active = new Map(active.map(([id, a]) => [id, { undo: a.undo.filter((x) => LASTING.includes(x.type)), later: a.later, pids: new Set(), gone: 0 }]));
    this.pending = pending; // to put back as soon as possible: a program has a volume only while it uses audio
    this.last = 0; this.busy = false; this.saved = '';
  }
  // shortcut: one rule at a time, a long "Pause" delays the others; run them in parallel if someone needs it
  async only(fn) {
    this.busy = true;
    try { await fn(); } finally {
      this.busy = false;
      const state = { active: [...this.active].map(([id, { undo, later, test }]) => [id, { undo, later, test }]), pending: this.pending }, s = JSON.stringify(state);
      if (s !== this.saved) { this.saved = s; this.save(state); }
    }
  }
  // Every few seconds, with the program in the foreground: { pid, exe, key, game } or null
  async tick(app, now = Date.now()) {
    const list = this.list(); if (this.busy || !(list.length || this.active.size || this.pending.length)) return;
    const steady = !!app && app.pid === this.last; this.last = app ? app.pid : 0; // skips splash screens and quick alt+tabs
    await this.only(async () => {
      await this.retry(this.pending);
      for (const r of steady ? list : []) {
        if (!r.on || !matches(r, app)) continue;
        const a = this.active.get(r.id); if (a) a.pids.add(app.pid); else await this.start(r, app.pid);
      }
      for (const [id, a] of [...this.active]) { // in the order they started: see end()
        for (const p of a.pids) if (!this.alive(p)) a.pids.delete(p);
        const r = list.find((x) => x.id === id && (x.on || a.test));
        if (r && (a.pids.size || a.test)) { a.gone = 0; await this.retry(a.later, a.undo); }
        else if (r && !a.gone) a.gone = now;
        else if (!r || now - a.gone >= GRACE) await this.end(id, r);
      }
    });
  }
  // The "Try" button: starts the rule without its program, the second time puts everything back
  async test(id) {
    if (this.busy) throw new Error(tr('Another rule is running, try again shortly'));
    const r = this.list().find((x) => x.id === id); if (!r) return;
    await this.only(() => (this.active.has(id) ? this.end(id, r) : this.start(r)));
  }
  async retry(later, undo) { if (later.length) await this.run(later.splice(0), { undo, later }); }
  async start(r, pid) {
    const a = { undo: [], later: [], pids: new Set(pid ? [pid] : []), gone: 0, test: !pid };
    this.active.set(r.id, a); await this.run(r.start, a);
  }
  async end(id, r) {
    const all = [...this.active], i = all.findIndex(([x]) => x === id), { undo } = all[i][1], back = [];
    this.active.delete(id);
    for (const u of undo) {
      // a rule started later changed the same thing: it stays as that one wants, and goes back to our value when that one ends
      const heir = all.slice(i + 1).map(([, a]) => a.undo.findLast((x) => target(x) === target(u))).find(Boolean);
      if (heir) heir.settings = { ...u.settings, from: heir.settings.from }; else back.push(u);
    }
    await this.run(back, { later: this.pending });
    if (r) await this.run(r.end, { later: this.pending });
  }
}

module.exports = { Rules };
