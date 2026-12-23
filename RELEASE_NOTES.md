# DeckForge 1.4.2

*Testo in italiano più in basso.*

## What changes
- **The App time tab is now called Statistics** and fits the window: charts on the left, programs on the right, larger or smaller with the window. No more long page to scroll. You see the programs that fit; "Show all" opens the full list.

Coming from 1.3.3 or earlier? You also get the deck on the phone and the desktop shortcut: see the [notes of 1.4.1](https://github.com/GuZe96/DeckForge/releases/tag/v1.4.1).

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
- Deck on the phone: Windows asks once for the permission of an administrator, to let the phones through the firewall.
- Deck on the phone: some phones may turn their screen off anyway. In that case raise their auto-lock time.
- Deck on the phone: if the router gives the PC a new address, scan the QR code again.
- A game left open in full screen keeps counting time, even if you walk away.
- Microphone in Discord: choose "CABLE Output" as input and turn off noise suppression (Krisp).
- "Write text" cannot put back files copied from File Explorer.
- OBS commands need OBS 28 or later, with the WebSocket server enabled.

---

# DeckForge 1.4.2 (italiano)

## Cosa cambia
- **La scheda Tempo ora si chiama Statistiche** e si adatta alla finestra: grafici a sinistra, programmi a destra, più grandi o più piccoli insieme alla finestra. Niente più pagina lunga da scorrere. Vedi i programmi che ci stanno; "Mostra tutti" apre l'elenco completo.

Arrivi dalla 1.3.3 o da una versione precedente? Trovi anche il deck sul telefono e il collegamento sul desktop: vedi le [note della 1.4.1](https://github.com/GuZe96/DeckForge/releases/tag/v1.4.1).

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
- Deck sul telefono: Windows chiede una volta sola il permesso di un amministratore, per far passare i telefoni dal firewall.
- Deck sul telefono: alcuni telefoni possono spegnere lo schermo comunque. In quel caso allunga il loro blocco automatico.
- Deck sul telefono: se il router dà al PC un indirizzo nuovo, inquadra di nuovo il QR.
- Un gioco lasciato aperto a schermo intero continua a contare tempo, anche se ti allontani.
- Microfono in Discord: seleziona "CABLE Output" come ingresso e disattiva la soppressione rumore (Krisp).
- "Scrivi testo" non può rimettere negli appunti i file copiati da Esplora file.
- I comandi OBS richiedono OBS 28 o successivo, con il server WebSocket attivo.
