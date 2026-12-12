# DeckForge 1.0.0

Prima versione stabile: un software in stile Stream Deck per Windows, in un unico eseguibile portable.

## Cosa fa
- Griglia di tasti con pagine, cartelle, profili (anche automatici in base al programma in primo piano) e trascinamento.
- Azioni: programmi, siti, comandi, scorciatoie, testo, volume, microfono, multimedia, macro con condizioni.
- Soundboard: suoni in cuffia e verso il microfono (serve un cavo audio virtuale, es. VB-Cable), volumi separati per tasto, importazione da file, link o YouTube (yt-dlp, scaricato solo dopo conferma).
- Finestra a schermo intero su un secondo monitor, mini statistiche, scheda Sistema, widget Spotify.
- Temi, sfondo personalizzato, avvio con Windows, icona nella tray, scorciatoia globale.
- Plugin dell'utente, backup automatici, importazione ed esportazione dei profili.

## Installazione
Scarica `DeckForge-portable.exe`, mettilo in una cartella tua e avvialo. I dati restano in `DeckForgeData/` accanto all'exe.
L'eseguibile non è firmato: Windows SmartScreen può mostrare un avviso.

## Sicurezza e affidabilità
- I profili importati vengono controllati: percorsi di rete rifiutati, conferma prima di azioni che aprono o eseguono qualcosa.
- Una configurazione rovinata viene messa da parte invece di essere sovrascritta.

## Limiti noti
- Solo Windows.
- Microfono in Discord: seleziona "CABLE Output" come ingresso e disattiva la soppressione rumore (Krisp).
- I widget GPU, rete e Spotify continuano a leggere dati anche con la finestra nascosta.
