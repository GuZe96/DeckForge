'use strict';
// Pop-up deck: the window covers the screen but is transparent, only the keys centered on the mouse are visible.
// It closes after a press, a click outside, Esc, the shortcut or 10 idle seconds.
// It never takes the focus: numbers and Esc come from the main process (popupKeys in main.js).

// box of the keys: centered on "at" but always inside "area"; keys shrink if the grid does not fit
function popupBox(at, { cols, rows, size = 84 }, area) {
  const gap = 10, pad = 34; // same as .grid and .device in styles.css
  const k = Math.min(size, (area.width * 0.9 - pad) / cols - gap, (area.height * 0.9 - pad) / rows - gap);
  const width = Math.round(cols * (k + gap) - gap + pad), height = Math.round(rows * (k + gap) - gap + pad);
  const place = (c, len, from, room) => Math.round(Math.max(from, Math.min(c - len / 2, from + room - len)));
  return { left: place(at.x, width, area.x, area.width), top: place(at.y, height, area.y, area.height), width, height };
}

if (typeof module !== 'undefined') module.exports = { popupBox };
else if (POPUP) {
  let where = null, idle;
  const NAV = ['folder', 'back', 'home', 'profile'];
  const stay = () => { clearTimeout(idle); if (S.open) idle = setTimeout(close, 10000); }; // left open by mistake it would take numbers and Esc away from the game
  function close() {
    S.open = false; clearTimeout(idle);
    $('#view').replaceChildren(); // the last frame must be empty: on reopening it would show for a moment in the old place
    setTimeout(() => deck.popup('hide'), 40);
  }
  deck.on('popup:open', (o) => { where = o; S.open = true; S.stack = ['root']; renderView(); stay(); });
  deck.on('popup:close', close);
  deck.on('popup:key', (k) => {
    if (!S.open) return; stay();
    if (k === 'Escape') return close();
    const el = document.querySelectorAll('#grid .key:not(.empty)')[k - 1]; if (el) el.click();
  });
  addEventListener('pointermove', stay);
  addEventListener('pointerdown', (e) => { if (S.open && !e.target.closest('.device')) close(); });

  // keep = right click: presses and stays open (e.g. volume). Folders, profiles and keys without actions never close it
  window.popupPress = (i, keep) => {
    const k = page().keys[i]; if (isEmptyKey(k)) return;
    const acts = [...(k.actions || []), ...((k.alt && k.alt.actions) || [])];
    pressKey(i);
    if (!keep && acts.length && !acts.some((a) => NAV.includes(a.type))) close();
  };
  window.popupLayout = (grid) => {
    const p = profile(), cells = [...grid.querySelectorAll('.key:not(.empty)')].map((el) => ({ el, col: el.dataset.i % p.cols, row: Math.floor(el.dataset.i / p.cols), n: el.classList.contains('span2') ? 2 : 1 }));
    let { cols, rows } = p;
    if (cells.length) { // only the part of the grid in use: it covers as little of the game as possible
      const c0 = Math.min(...cells.map((c) => c.col)), r0 = Math.min(...cells.map((c) => c.row));
      cols = Math.max(...cells.map((c) => c.col + c.n)) - c0; rows = Math.max(...cells.map((c) => c.row + c.n)) - r0;
      cells.forEach(({ el, col, row, n }) => { el.style.gridArea = `${row - r0 + 1} / ${col - c0 + 1} / span ${n} / span ${n}`; });
      grid.replaceChildren(...cells.map((c) => c.el));
      grid.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`; grid.style.gridTemplateRows = `repeat(${rows},minmax(0,1fr))`;
    }
    const box = popupBox(where.at, { cols, rows, size: p.size }, where.area);
    Object.assign(grid.closest('.device').style, Object.fromEntries(Object.entries(box).map(([k, v]) => [k, v + 'px'])));
    cells.slice(0, 9).forEach(({ el }, n) => el.append(h('div', { class: 'num', 'aria-hidden': 'true' }, String(n + 1))));
  };
}
