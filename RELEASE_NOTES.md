# DeckForge 1.4.3

*Testo in italiano più in basso.*

## What changes
- **A bar at the top when a new version is ready**, with two buttons: "Update now" restarts DeckForge, "Later" closes the bar and the version is installed when you quit. It replaces the message that disappeared by itself.
- **Check for updates by hand.** Settings → Info has a button that checks right away, even with "Update by itself" off. In that case the version is installed only when you press "Update now".

You will see the bar from the next version on: the one that brings you here still uses the old message.

Coming from 1.4.1 or earlier? See also the [notes of 1.4.2](https://github.com/GuZe96/DeckForge/releases/tag/v1.4.2) (Statistics tab) and the [notes of 1.4.1](https://github.com/GuZe96/DeckForge/releases/tag/v1.4.1) (deck on the phone, desktop shortcut).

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

# DeckForge 1.4.3 (italiano)

## Cosa cambia
- **Una barra in alto quando una versione nuova è pronta**, con due tasti: "Aggiorna ora" riavvia DeckForge, "Più tardi" chiude la barra e la versione si installa quando esci. Sostituisce il messaggio che spariva da solo.
- **Controllo degli aggiornamenti a mano.** In Impostazioni → Info c'è un tasto che controlla subito, anche con "Aggiorna da solo" spento. In quel caso la versione si installa solo quando premi "Aggiorna ora".

La barra la vedrai dalla prossima versione: quella che ti porta qui usa ancora il vecchio messaggio.

Arrivi dalla 1.4.1 o da una versione precedente? Vedi anche le [note della 1.4.2](https://github.com/GuZe96/DeckForge/releases/tag/v1.4.2) (scheda Statistiche) e le [note della 1.4.1](https://github.com/GuZe96/DeckForge/releases/tag/v1.4.1) (deck sul telefono, collegamento sul desktop).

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
