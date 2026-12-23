# <img src="assets/logo.svg" width="40" align="top" alt=""> DeckForge

[English](README.md) · **Italiano**

Uno Stream Deck senza l'hardware: un deck di controllo gratuito e portable per Windows, con comandi per Discord, OBS e audio già pronti.

[**Scarica l'ultima versione**](https://github.com/GuZe96/DeckForge/releases/latest) · un solo exe, niente da installare · in italiano, francese, inglese, portoghese, spagnolo e tedesco

![Il deck in modalità Modifica](docs/it/edit-mode.png)

Se ti è utile, puoi offrirmi un caffè:

[![Offrimi un caffè](https://img.shields.io/badge/Offrimi%20un%20caff%C3%A8-Ko--fi-ff5e5b?logo=ko-fi&logoColor=white)](https://ko-fi.com/guze96)

## Cosa fa

- **Tasti con pagine, cartelle e profili.** Ogni tasto esegue un'azione o una sequenza intera. Un profilo può attivarsi da solo quando il suo programma passa in primo piano.
- **Deck a comparsa.** Una scorciatoia apre i tasti accanto al mouse, sopra il gioco. Ne premi uno con un clic o con i numeri 1-9 e il deck sparisce. Non toglie mai il focus al gioco.
- **Deck sul telefono.** Inquadri un QR e i tasti del profilo attivo compaiono nel browser del telefono, sullo stesso Wi-Fi. Non si installa niente e il gioco tiene il focus.
- **Regole automatiche.** Quando si apre un gioco o un programma, DeckForge fa quello che scegli: cambia profilo, porta Discord al 60%, accende il replay di OBS. Quando si chiude, tutto torna com'era.
- **Statistiche.** Quanto usi ogni programma e gioco: per ora, giorno e mese, sessioni, confronto con il periodo precedente. I dati non lasciano mai il tuo PC.
- **Soundboard.** I suoni vanno nelle tue cuffie e su Discord insieme alla tua voce (serve un cavo audio virtuale come VB-CABLE). File, link diretti o audio importato da YouTube.
- **OBS Studio.** Scene, registrazione, diretta, replay (accendi, spegni e salva), camera virtuale, muto di una sorgente.
- **Discord e audio.** Muto del microfono, scorciatoie di Discord, volume di un singolo programma.
- **Widget dal vivo.** Orologio, CPU, GPU, RAM, rete, temperature, Spotify; deck a schermo intero su un secondo monitor; finestrella delle statistiche sempre in primo piano.
- **Scorciatoie globali** per ogni tasto, 16 temi, backup automatici, esportazione con suoni e icone.
- **Si aggiorna da solo** da questa pagina, dopo aver controllato l'impronta SHA-256: una barra in alto chiede se aggiornare ora o più tardi. Puoi disattivarlo nelle Impostazioni, dove puoi anche controllare a mano.

| Deck a comparsa | Statistiche (dati di esempio) |
| --- | --- |
| ![Deck a comparsa](docs/it/popup.png) | ![Statistiche](docs/it/app-time.png) |

## Installazione

1. Scarica `DeckForge-portable.exe` dall'[ultima release](https://github.com/GuZe96/DeckForge/releases/latest) e mettilo in una cartella tua.
2. Avvialo. Profili, suoni e impostazioni vengono salvati in `DeckForgeData/`, accanto all'exe.
3. Se vuoi un'icona sul desktop, premi Impostazioni → Generale → Collegamento sul desktop.

L'exe non è firmato, quindi Windows SmartScreen può mostrare un avviso. Per controllare il file, confronta la sua impronta con quella in `DeckForge-portable.exe.sha256`:

```powershell
Get-FileHash .\DeckForge-portable.exe
```

Per usare il deck a comparsa, scegli la sua scorciatoia in Impostazioni → Generale. Va bene anche un tasto del mouse che invia F13. I giochi a schermo intero esclusivo possono coprirlo: usa la modalità finestra senza bordi.

## Usare il telefono come deck

1. In Impostazioni → Telefono accendi "Deck sul telefono". Windows chiede una volta sola il permesso di un amministratore: apre la porta 8787 solo per la rete locale.
2. Inquadra il QR con un telefono sullo stesso Wi-Fi.

Dal telefono si possono solo premere i tasti e girare tra le pagine. In orizzontale la griglia è la stessa del PC, in verticale diventa di 4 colonne al massimo, a scorrimento.

**Chi ha il codice nell'indirizzo comanda il PC**, perché i tasti possono avviare programmi. È spento finché non lo accendi, risponde solo alla rete locale e "Nuovo codice" scollega tutti. La connessione non è cifrata: usalo solo sulla rete di casa e non mostrare il QR in diretta.

Senza https una pagina web non può chiedere al telefono di tenere acceso lo schermo. DeckForge avvia un video invisibile al primo tocco, che dovrebbe avere lo stesso effetto; se lo schermo si spegne comunque, allunga il blocco automatico del telefono.

## Scrivere un plugin

`python tools/new_plugin.py mio-plugin --user` crea `DeckForgeData/plugins/mio-plugin/index.js`, caricato al prossimo avvio. Non serve ricompilare.

```js
module.exports = (api) => {
  api.registerAction({
    id: 'mio-plugin', name: 'La mia azione', category: 'Altro', icon: '🧩',
    fields: [{ key: 'text', label: 'Testo', type: 'text' }],
    async execute(s, ctx) { await ctx.paste(s.text); },
  });
};
```

Dentro `execute(s, ctx)`: `ctx.sys.hotkey(tasti)`, `ctx.paste(testo)`, `ctx.obs(richiesta, dati)`, `ctx.live.appVolume(programma, op, valore)`, `ctx.emit('toast', { msg })`. Gli errori di caricamento si leggono nella scheda Plugin. I plugin hanno gli stessi permessi dell'app: installa solo quelli di cui ti fidi.

## Sviluppo

Servono Node.js e Python 3 su Windows.

| Comando | Cosa fa |
| --- | --- |
| `npm start` | avvia l'app |
| `python tools/check.py` | test e avvio di prova |
| `python tools/build.py` | crea `dist/DeckForge-portable.exe` |
| `python tools/scaffold.py` | rigenera `plugins/` dalla tabella `PLUGINS` |
| `npx electron tools/icon.js` | ridisegna `assets/icon.ico` dai file SVG |

- I testi dell'interfaccia sono scritti in inglese dentro `tr('…')`; le traduzioni sono in `renderer/de.js`, `es.js`, `fr.js`, `it.js` e `pt.js`. Se ne manca una, un test fallisce.
- Gli aiutanti per tastiera, audio, statistiche e Spotify condividono un solo processo PowerShell: `core/ps.js`.
- Nuova scheda: `window.DeckTabs.register({ id, icon, title, render(container) })` in `renderer/app.js`.
- Nuova versione: aggiorna `version` in `package.json` e `RELEASE_NOTES.md` (inglese e italiano), poi pubblica un tag `v` + versione. GitHub Actions prova, compila e pubblica l'exe con il suo SHA-256, e le app in uso si aggiornano da sole.

## Licenza

ISC, vedi [LICENSE](LICENSE).
