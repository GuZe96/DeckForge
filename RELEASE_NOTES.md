# DeckForge 1.3.0

*Testo in italiano più in basso.*

## New
- **Automatic rules**: a new tab. When a game or program opens, DeckForge does what you choose, for example switch profile, set Discord to 60% and turn on the OBS replay. When it closes, everything goes back as it was: profile, volume, microphone, OBS scene, recording and replay. Moving to another window does not end the rule.
- **Try** button, to see what a rule does without opening the game.
- **OBS replay**: the key can also turn it on and off, not only save it.

## Good to know
- If Discord is not using audio yet, its volume is set as soon as you join a call.
- A profile you change by hand during the game stays as you left it.
- The stream is never stopped by itself: a game that crashes must not end it.
- If you close DeckForge during a game, volume and profile go back at its next start.

## Updating
Version 1.2.0 updates itself. From 1.1.0 or earlier, replace the exe once and keep the `DeckForgeData` folder next to it.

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

# DeckForge 1.3.0 (italiano)

## Novità
- **Regole automatiche**: una nuova scheda. Quando si apre un gioco o un programma, DeckForge fa quello che scegli, per esempio cambia profilo, porta Discord al 60% e accende il replay di OBS. Quando si chiude, tutto torna com'era: profilo, volume, microfono, scena, registrazione e replay di OBS. Passare a un'altra finestra non interrompe la regola.
- Pulsante **Prova**, per vedere cosa fa una regola senza aprire il gioco.
- **Replay di OBS**: il tasto può anche accenderlo e spegnerlo, non solo salvarlo.

## Buono a sapersi
- Se Discord non sta ancora usando l'audio, il suo volume viene impostato appena entri in una chiamata.
- Un profilo che cambi a mano durante il gioco resta come l'hai lasciato.
- La diretta non viene mai fermata da sola: un gioco che va in crash non deve interromperla.
- Se chiudi DeckForge durante un gioco, volume e profilo tornano com'erano al suo prossimo avvio.

## Aggiornare
La versione 1.2.0 si aggiorna da sola. Dalla 1.1.0 o precedenti sostituisci l'exe una volta e tieni accanto la cartella `DeckForgeData`.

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
