// "Write text" goes through the clipboard (Ctrl+V): a second later it puts back what was there before.
// shortcut: files copied from File Explorer and special formats (Excel, Photoshop) do not come back; they would need the native Windows clipboard
function makePaste(clipboard, hotkey, delay = 1000) {
  let saved = null, timer = null, last = Promise.resolve();
  const norm = (s) => s.replace(/\r\n/g, '\n');
  const paste = async (text) => {
    clearTimeout(timer);
    // several texts in a row: what matters is what was there before the first
    if (!saved) {
      const img = clipboard.readImage();
      saved = { text: clipboard.readText(), html: clipboard.readHTML(), rtf: clipboard.readRTF(), ...(img.isEmpty() ? {} : { image: img }) };
      for (const k of Object.keys(saved)) if (!saved[k]) delete saved[k];
    }
    try { clipboard.writeText(text); await hotkey('ctrl+v'); }
    finally {
      timer = setTimeout(() => {
        const old = saved; saved = null;
        if (norm(clipboard.readText()) !== norm(text)) return; // if you copied something else meanwhile, that stays
        if (Object.keys(old).length) clipboard.write(old); else clipboard.clear();
      }, delay);
    }
  };
  // one at a time: two keys pressed together would write the same text twice
  return (text) => { const run = last.then(() => paste(text)); last = run.catch(() => {}); return run; };
}

module.exports = { makePaste };
