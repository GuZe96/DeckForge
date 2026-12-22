# DeckForge 1.3.2

*Testo in italiano più in basso.*

## What changes
- New icon: four keys that form a D, without glows or reflections.
- Menus: the app now draws their lists itself, so the selected row follows the theme too. It was light blue in every theme.

What is new in 1.3.0, automatic rules above all, is described in [its notes](https://github.com/GuZe96/DeckForge/releases/tag/v1.3.0).

## Updating
From 1.2.0 on, the app updates itself. From 1.1.0 or earlier, replace the exe once and keep the `DeckForgeData` folder next to it.

## Install
Download `DeckForge-portable.exe`, put it in a folder of your own and start it. Your data stays in `DeckForgeData/` next to the exe.
The exe is not signed: Windows SmartScreen may show a warning. To check the file, compare its fingerprint with the one in `DeckForge-portable.exe.sha256`:

```powershell
Get-FileHash .\DeckForge-portable.exe
```

## Known limits
- Windows only.
- Games in exclusive full screen may cover the pop-up deck: use borderless window mode.
- A game left open in full screen keeps counting time, even if you walk away.
- Microphone in Discord: choose "CABLE Output" as input and turn off noise suppression (Krisp).
- "Write text" cannot put back files copied from File Explorer.
- OBS commands need OBS 28 or later, with the WebSocket server enabled.

---

# DeckForge 1.3.2 (italiano)

## Cosa cambia
- Nuova icona: quattro tasti che formano una D, senza bagliori né riflessi.
- Menu a tendina: ora l'elenco lo disegna l'app, quindi anche la riga selezionata segue il tema. Prima era azzurra in tutti i temi.

Le novità della 1.3.0, prima di tutto le regole automatiche, sono nelle [sue note](https://github.com/GuZe96/DeckForge/releases/tag/v1.3.0).

## Aggiornare
Dalla 1.2.0 in poi l'app si aggiorna da sola. Dalla 1.1.0 o precedenti sostituisci l'exe una volta e tieni accanto la cartella `DeckForgeData`.

## Installazione
Scarica `DeckForge-portable.exe`, mettilo in una cartella tua e avvialo. I dati restano in `DeckForgeData/` accanto all'exe.
L'exe non è firmato: Windows SmartScreen può mostrare un avviso. Per controllare il file, confronta la sua impronta con quella in `DeckForge-portable.exe.sha256`:

```powershell
Get-FileHash .\DeckForge-portable.exe
```

## Limiti noti
- Solo Windows.
- I giochi a schermo intero esclusivo possono coprire il deck a comparsa: usa la modalità finestra senza bordi.
- Un gioco lasciato aperto a schermo intero continua a contare tempo, anche se ti allontani.
- Microfono in Discord: seleziona "CABLE Output" come ingresso e disattiva la soppressione rumore (Krisp).
- "Scrivi testo" non può rimettere negli appunti i file copiati da Esplora file.
- I comandi OBS richiedono OBS 28 o successivo, con il server WebSocket attivo.
