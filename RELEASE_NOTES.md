# DeckForge 1.1.0

## Novità
- **Scorciatoia globale per ogni tasto**: si preme da qualsiasi programma.
- **Volume di un solo programma**: alza, abbassa, imposta o muta, senza toccare il volume generale.
- **OBS Studio**: scena, registrazione, diretta, muto di una sorgente, replay, camera virtuale. Indirizzo e password in Impostazioni.
- **Annulla e Ripeti** (Ctrl+Z, Ctrl+Y) per le modifiche a tasti, pagine e profili.
- **Tastiera**: Ctrl+C, Ctrl+V e Canc sul tasto selezionato; Tab e Invio per usare la griglia senza mouse.
- **Profilo automatico**: quando il programma associato lascia il primo piano, torna il profilo di prima.
- **Esportazione completa**: il file contiene anche i suoni e le icone usati. I file esportati con la 1.0.0 si importano ancora.
- Avviso quando esce una nuova versione (disattivabile). Non scarica nulla da solo.
- L'app riparte nell'ultima modalità usata, Modifica o Esegui.

## Correzioni
- Un salvataggio non riuscito viene segnalato e ritentato.
- Una configurazione rovinata riparte dall'ultimo backup valido, con un avviso.
- "Scrivi testo" rimette negli appunti quello che c'era prima.
- Gli errori dei plugin si leggono nella scheda Plugin.
- Un avviso compare se una scorciatoia globale è già usata da un altro programma.
- Un solo processo PowerShell al posto di quattro; grafici a 30 disegni al secondo.
- Electron 45.8.2.

## Installazione
Scarica `DeckForge-portable.exe`, mettilo in una cartella tua e avvialo. I dati restano in `DeckForgeData/` accanto all'exe: per aggiornare sostituisci solo l'exe.
L'eseguibile non è firmato: Windows SmartScreen può mostrare un avviso. Per controllare il file, confronta l'impronta con quella in `DeckForge-portable.exe.sha256`:

```powershell
Get-FileHash .\DeckForge-portable.exe
```

## Limiti noti
- Solo Windows.
- Microfono in Discord: seleziona "CABLE Output" come ingresso e disattiva la soppressione rumore (Krisp).
- "Scrivi testo" non può rimettere negli appunti i file copiati da Esplora file.
- I comandi OBS richiedono OBS 28 o successivo, con il server WebSocket attivo.
