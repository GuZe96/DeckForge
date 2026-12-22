# DeckForge 1.2.0

*Testo in italiano più in basso.*

## New
- **Pop-up deck**: a shortcut opens the keys next to the mouse, on top of games and programs. Press them with a click or with the numbers 1-9 and it disappears. It never takes the focus. Choose the shortcut in Settings → General.
- **App time**: a new tab with the time spent in each program and game, by hour, day and month, with sessions, longest session and comparison with the previous period. Everything stays on your PC, and recording can be turned off.
- **Automatic updates**: new versions are downloaded from GitHub, checked against their SHA-256 fingerprint and used from the next start. No downloads during a full-screen game. It can be turned off in Settings.
- **English and Italian**: the app follows the language of Windows; you can change it in Settings.
- **New icon**, and the app now appears as DeckForge in Task Manager instead of Electron.

## Updating from 1.1.0
Version 1.1.0 does not update itself: replace the exe once and keep the `DeckForgeData` folder next to it. From now on it happens by itself.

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

# DeckForge 1.2.0 (italiano)

## Novità
- **Deck a comparsa**: una scorciatoia apre i tasti accanto al mouse, sopra giochi e programmi. Li premi con un clic o con i numeri 1-9 e il deck sparisce. Non toglie mai il focus. Scegli la scorciatoia in Impostazioni → Generale.
- **Tempo**: una nuova scheda con il tempo passato in ogni programma e gioco, per ora, giorno e mese, con sessioni, sessione più lunga e confronto con il periodo precedente. Tutto resta sul tuo PC e la registrazione si può disattivare.
- **Aggiornamenti automatici**: le nuove versioni vengono scaricate da GitHub, controllate con la loro impronta SHA-256 e usate dal prossimo avvio. Nessun download durante un gioco a schermo intero. Si può disattivare nelle Impostazioni.
- **Italiano e inglese**: l'app segue la lingua di Windows; puoi cambiarla nelle Impostazioni.
- **Nuova icona**, e in Gestione attività l'app ora appare come DeckForge invece che Electron.

## Aggiornare dalla 1.1.0
La versione 1.1.0 non si aggiorna da sola: sostituisci l'exe una volta e tieni accanto la cartella `DeckForgeData`. Da quel momento avviene da solo.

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
