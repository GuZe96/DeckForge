// "Scrivi testo" passa dagli appunti (Ctrl+V): dopo un secondo ci rimette quello che c'era prima.
// shortcut: file copiati da Esplora file e formati speciali (Excel, Photoshop) non tornano; per averli serve la clipboard nativa di Windows
function makePaste(clipboard, hotkey, delay = 1000) {
  let saved = null, timer = null, last = Promise.resolve();
  const norm = (s) => s.replace(/\r\n/g, '\n');
  const paste = async (text) => {
    clearTimeout(timer);
    // più testi di fila: conta ciò che c'era prima del primo
    if (!saved) {
      const img = clipboard.readImage();
      saved = { text: clipboard.readText(), html: clipboard.readHTML(), rtf: clipboard.readRTF(), ...(img.isEmpty() ? {} : { image: img }) };
      for (const k of Object.keys(saved)) if (!saved[k]) delete saved[k];
    }
    try { clipboard.writeText(text); await hotkey('ctrl+v'); }
    finally {
      timer = setTimeout(() => {
        const old = saved; saved = null;
        if (norm(clipboard.readText()) !== norm(text)) return; // se intanto hai copiato altro, resta quello
        if (Object.keys(old).length) clipboard.write(old); else clipboard.clear();
      }, delay);
    }
  };
  // uno alla volta: due tasti premuti insieme scriverebbero due volte lo stesso testo
  return (text) => { const run = last.then(() => paste(text)); last = run.catch(() => {}); return run; };
}

module.exports = { makePaste };
