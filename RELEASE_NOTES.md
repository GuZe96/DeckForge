# DeckForge 1.2.0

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
