# DeckForge

Software in stile Stream Deck: portable, a schede, espandibile con plugin.

- Avvio sviluppo: `npm start` — verifica: `python tools/check.py` — exe portable: `python tools/build.py` (→ `dist/DeckForge-portable.exe`)
- Dati (profili, suoni, icone, plugin utente) in `DeckForgeData/` accanto all'exe.
- Schede (barra a sinistra): Deck, Suoni, Profili, Plugin, Impostazioni (avvio con Windows, avvio ridotto, tray, hotkey).
- Nuova funzione: `python tools/new_plugin.py nome --user` → `DeckForgeData/plugins/nome/index.js` (si carica al riavvio).
  Nuova scheda: `window.DeckTabs.register({id, icon, title, render(container)})` in `renderer/app.js`.
- Azioni standard generate da `tools/scaffold.py` (tabella `PLUGINS`).
