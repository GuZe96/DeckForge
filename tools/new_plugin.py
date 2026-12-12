#!/usr/bin/env python3
"""Crea lo scheletro di un nuovo plugin.
  python tools/new_plugin.py mio-plugin            -> plugins/mio-plugin (nel progetto)
  python tools/new_plugin.py mio-plugin --user     -> DeckForgeData/plugins/mio-plugin (accanto all'exe, senza rebuild)"""
import sys, json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
args = [a for a in sys.argv[1:] if not a.startswith('--')]
if not args:
    sys.exit(__doc__)
pid = args[0]
base = ROOT / 'DeckForgeData' / 'plugins' if '--user' in sys.argv else ROOT / 'plugins'
d = base / pid
d.mkdir(parents=True, exist_ok=True)
(d / 'manifest.json').write_text(json.dumps({'id': pid, 'name': pid, 'version': '1.0.0'}), encoding='utf-8')
(d / 'index.js').write_text(f"""module.exports = (api) => {{
  api.registerAction({{
    id: '{pid}', name: '{pid}', category: 'Altro', icon: '🧩', description: '',
    fields: [{{ key: 'text', label: 'Testo', type: 'text' }}],
    // s = impostazioni del tasto, ctx = {{ emit, sleep, sys, resolveMedia, electron, dataDir }}
    async execute(s, ctx) {{
      ctx.emit('toast', {{ msg: 'Ciao da {pid}: ' + (s.text || '') }});
    }},
  }});
}};
""", encoding='utf-8')
print('creato', d)
