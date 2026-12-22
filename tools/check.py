#!/usr/bin/env python3
"""One check for everything: unit tests + a smoke start of Electron (window, plugins, grid, tabs)."""
import subprocess, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
def sh(cmd, t=120):
    r = subprocess.run(cmd, cwd=root, shell=True, capture_output=True, text=True, timeout=t)
    return r.returncode, (r.stdout + r.stderr)
rc, out = sh('node --test tests/core.test.js'); print(out[-600:]); ok = rc == 0
rc, out = sh('npx electron . --smoke'); print(out[-1200:])
ok = ok and 'SMOKE OK' in out and '"keys":0' not in out and '[renderer:error]' not in out
print('CHECK', 'OK' if ok else 'FAILED'); sys.exit(0 if ok else 1)
