#!/usr/bin/env python3
"""Rigenera plugin/icone e compila l'exe portable -> dist/DeckForge-portable.exe
Se il percorso del progetto è lungo (NSIS fallisce oltre ~200 caratteri) compila da una copia in una cartella breve."""
import subprocess, pathlib, os, shutil, tempfile
root = pathlib.Path(__file__).resolve().parent.parent
env = {**os.environ, 'CSC_IDENTITY_AUTO_DISCOVERY': 'false'}
run = lambda c, cwd: (print('>>', c), subprocess.run(c, cwd=cwd, shell=True, check=True, env=env))
run('python tools/scaffold.py', root)
work = root
if len(str(root)) > 120:
    work = pathlib.Path(os.environ.get('DK_BUILD', 'C:/dkbuild'))
    for d in ['main.js', 'preload.js', 'package.json', 'package-lock.json', 'core', 'plugins', 'renderer', 'assets']:
        s = root / d; t = work / d
        if s.is_dir(): shutil.rmtree(t, ignore_errors=True); shutil.copytree(s, t)
        elif s.exists(): work.mkdir(parents=True, exist_ok=True); shutil.copy2(s, t)
run('npm install', work)
run('npx electron-builder --win portable', work)
out = root / 'dist'; out.mkdir(exist_ok=True)
if work != root: shutil.copy2(work / 'dist' / 'DeckForge-portable.exe', out / 'DeckForge-portable.exe')
print('Fatto:', out / 'DeckForge-portable.exe')
