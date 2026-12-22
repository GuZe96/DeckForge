#!/usr/bin/env python3
"""Creates the skeleton of a new plugin.
  python tools/new_plugin.py my-plugin            -> plugins/my-plugin (in the project)
  python tools/new_plugin.py my-plugin --user     -> DeckForgeData/plugins/my-plugin (next to the exe, no rebuild)"""
import sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
args = [a for a in sys.argv[1:] if not a.startswith('--')]
if not args:
    sys.exit(__doc__)
pid = args[0]
base = ROOT / 'DeckForgeData' / 'plugins' if '--user' in sys.argv else ROOT / 'plugins'
d = base / pid
d.mkdir(parents=True, exist_ok=True)
(d / 'index.js').write_text(f"""module.exports = (api) => {{
  api.registerAction({{
    id: '{pid}', name: '{pid}', category: 'Other', icon: '🧩', description: '',
    fields: [{{ key: 'text', label: 'Text', type: 'text' }}],
    // s = settings of the key, ctx = {{ emit, sleep, sys, paste, obs, live, resolveMedia, electron, dataDir }}
    async execute(s, ctx) {{
      ctx.emit('toast', {{ msg: 'Hello from {pid}: ' + (s.text || '') }});
    }},
  }});
}};
""", encoding='utf-8')
print('created', d)
