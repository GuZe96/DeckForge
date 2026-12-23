# DeckForge 1.4.0

*Testo in italiano più in basso.*

## What changes
- **Deck on the phone.** In Settings → Phone, turn it on and scan the QR code with a phone on the same Wi-Fi: the keys of the active profile appear in its browser. Nothing to install. Pages, folders, icons and live keys work as on the PC, changes arrive by themselves, and a press does not take the focus away from the game.
- **Desktop shortcut.** Settings → General has a button that creates it, after asking you to confirm.

**Whoever has the code of the QR controls the PC**, because keys can start programs. The deck on the phone is off until you turn it on, it answers only the local network, and "New code" disconnects everybody. The connection is not encrypted: use it only on your home network and do not show the QR code in a stream.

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

# DeckForge 1.4.0 (italiano)

## Cosa cambia
- **Deck sul telefono.** In Impostazioni → Telefono accendilo e inquadra il QR con un telefono sullo stesso Wi-Fi: i tasti del profilo attivo compaiono nel suo browser. Non si installa niente. Pagine, cartelle, icone e tasti dal vivo funzionano come sul PC, le modifiche arrivano da sole e una pressione non toglie il focus al gioco.
- **Collegamento sul desktop.** In Impostazioni → Generale c'è un pulsante che lo crea, dopo averti chiesto conferma.

**Chi ha il codice del QR comanda il PC**, perché i tasti possono avviare programmi. Il deck sul telefono è spento finché non lo accendi, risponde solo alla rete locale e "Nuovo codice" scollega tutti. La connessione non è cifrata: usalo solo sulla rete di casa e non mostrare il QR in diretta.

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
