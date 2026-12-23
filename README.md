# <img src="assets/logo.svg" width="40" align="top" alt=""> DeckForge

**English** · [Italiano](README.it.md)

A Stream Deck without the hardware: a free, portable control deck for Windows, with Discord, OBS and audio controls built in.

[**Download the latest version**](https://github.com/GuZe96/DeckForge/releases/latest) · one exe, nothing to install · in English, French, German, Italian, Portuguese and Spanish

![The deck in Edit mode](docs/en/edit-mode.png)

If you find it useful, you can buy me a coffee:

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-Ko--fi-ff5e5b?logo=ko-fi&logoColor=white)](https://ko-fi.com/guze96)

## What it does

- **Keys with pages, folders and profiles.** Each key runs one action or a whole sequence. A profile can turn on by itself when its program comes to the foreground.
- **Pop-up deck.** A shortcut opens the keys next to the mouse, on top of the game. Press one with a click or with the numbers 1-9 and it disappears. It never takes the focus away from the game.
- **Deck on the phone.** Scan a QR code and the keys of the active profile appear in the browser of your phone, on the same Wi-Fi. Nothing to install, and the game keeps the focus.
- **Automatic rules.** When a game or program opens, DeckForge does what you choose: switch profile, set Discord to 60%, turn on the OBS replay. When it closes, everything goes back as it was.
- **Statistics.** How long you use each program and game: by hour, day and month, sessions, comparison with the previous period. The data never leaves your PC.
- **Soundboard.** Sounds go to your headphones and to Discord together with your voice (needs a virtual audio cable such as VB-CABLE). Files, direct links or audio imported from YouTube.
- **OBS Studio.** Scenes, recording, stream, replay (turn on, off and save), virtual camera, mute of a source.
- **Discord and audio.** Microphone mute, Discord shortcuts, volume of a single program.
- **Live widgets.** Clock, CPU, GPU, RAM, network, temperatures, Spotify; full-screen deck on a second monitor; small always-on-top stats window.
- **Global shortcuts** for every key, 16 themes, automatic backups, export with sounds and icons.
- **Updates itself** from this page, after checking the SHA-256 fingerprint: a bar at the top asks whether to update now or later. It can be turned off in Settings, where you can also check by hand.

| Pop-up deck | Statistics (sample data) |
| --- | --- |
| ![Pop-up deck](docs/en/popup.png) | ![Statistics](docs/en/app-time.png) |

## Install

1. Download `DeckForge-portable.exe` from the [latest release](https://github.com/GuZe96/DeckForge/releases/latest) and put it in a folder of your own.
2. Start it. Profiles, sounds and settings are saved in `DeckForgeData/`, next to the exe.
3. If you want an icon on the desktop, press Settings → General → Desktop shortcut.

The exe is not signed, so Windows SmartScreen may show a warning. To check the file, compare its fingerprint with the one in `DeckForge-portable.exe.sha256`:

```powershell
Get-FileHash .\DeckForge-portable.exe
```

To use the pop-up deck, choose its shortcut in Settings → General. A mouse button that sends F13 works well. Games in exclusive full screen may cover it: use borderless window mode.

## Use the phone as a deck

1. In Settings → Phone, turn on "Deck on the phone". Windows asks once for the permission of an administrator: it opens port 8787 for the local network only.
2. Scan the QR code with a phone on the same Wi-Fi.

From the phone you can only press the keys and move between pages. Held sideways it shows the same grid as the PC, upright up to 4 columns that scroll.

**Whoever has the code in the address controls the PC**, because keys can start programs. It is off until you turn it on, it answers only the local network, and "New code" disconnects everybody. The connection is not encrypted: use it only on your home network and do not show the QR code in a stream.

Without https a web page cannot ask the phone to keep its screen on. DeckForge plays an invisible video after the first touch, which should have the same effect; if your screen turns off anyway, raise the auto-lock time of the phone.

## Write a plugin

`python tools/new_plugin.py my-plugin --user` creates `DeckForgeData/plugins/my-plugin/index.js`, loaded at the next start. No rebuild needed.

```js
module.exports = (api) => {
  api.registerAction({
    id: 'my-plugin', name: 'My action', category: 'Other', icon: '🧩',
    fields: [{ key: 'text', label: 'Text', type: 'text' }],
    async execute(s, ctx) { await ctx.paste(s.text); },
  });
};
```

Inside `execute(s, ctx)`: `ctx.sys.hotkey(keys)`, `ctx.paste(text)`, `ctx.obs(request, data)`, `ctx.live.appVolume(program, op, value)`, `ctx.emit('toast', { msg })`. Loading errors are shown in the Plugins tab. Plugins run with the same rights as the app: install only the ones you trust.

## Development

Needs Node.js and Python 3 on Windows.

| Command | What it does |
| --- | --- |
| `npm start` | starts the app |
| `python tools/check.py` | unit tests and a smoke start |
| `python tools/build.py` | builds `dist/DeckForge-portable.exe` |
| `python tools/scaffold.py` | regenerates `plugins/` from the `PLUGINS` table |
| `npx electron tools/icon.js` | redraws `assets/icon.ico` from the SVG files |

- Interface texts are written in English inside `tr('…')`; the translations are in `renderer/de.js`, `es.js`, `fr.js`, `it.js` and `pt.js`. A test fails if one is missing.
- Keyboard, audio, stats and Spotify helpers share a single PowerShell process: `core/ps.js`.
- New tab: `window.DeckTabs.register({ id, icon, title, render(container) })` in `renderer/app.js`.
- New version: update `version` in `package.json` and `RELEASE_NOTES.md` (English and Italian), then push a `v` + version tag. GitHub Actions tests, builds and publishes the exe with its SHA-256, and the apps in use update themselves.

## License

ISC, see [LICENSE](LICENSE).
