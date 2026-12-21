#!/usr/bin/env python3
"""Genera i plugin standard (da una tabella dichiarativa) e le icone.
Uso: python tools/scaffold.py   (idempotente: rigenera i file)"""
import json, struct, zlib, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent

F = lambda key, label, type='text', **kw: {'key': key, 'label': label, 'type': type, **kw}
AUDIO = [{'name': 'Audio', 'extensions': ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus']}]

# id plugin -> lista azioni. 'body' è il corpo JS di execute(s, ctx).
PLUGINS = {
  'open-app': [dict(id='open-app', name='Apri programma / file', category='Sistema', icon='i:rocket',
    description='Avvia un programma, file o cartella',
    fields=[F('path', 'Programma / file / cartella', 'file', placeholder='C:\\Programmi\\app.exe'),
            F('args', 'Argomenti (opzionale)'), F('cwd', 'Cartella di lavoro (opzionale)')],
    body="""const p = (s.path || '').trim().replace(/^"(.*)"$/, '$1');
    if (!p) throw new Error('Percorso mancante');
    const args = ctx.sys.parseArgs(s.args);
    const cwd = (s.cwd || '').trim() || undefined;
    // la cartella di lavoro serve ai programmi: documenti e cartelle li apre comunque Windows
    if (!args.length && !(cwd && /\\.(exe|com|bat|cmd)$/i.test(p))) { const r = await ctx.electron.shell.openPath(p); if (r) throw new Error(r); }
    else await ctx.sys.launch(p, args, { cwd });""")],
  'open-url': [dict(id='open-url', name='Apri sito web', category='Sistema', icon='i:globe',
    fields=[F('url', 'URL', placeholder='https://...')],
    body="""let u = (s.url || '').trim();
    if (!u) throw new Error('URL mancante');
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    await ctx.electron.shell.openExternal(u);""")],
  'play-sound': [
    dict(id='play-sound', name='Riproduci suono', category='Audio', icon='i:bell',
      description='File locale (copiato in DeckForgeData/sounds) o link diretto a un file audio',
      fields=[F('source', 'File o link', 'file', filters=AUDIO, copyTo='sounds', placeholder='https://.../suono.mp3'),
              F('volume', 'Volume cuffie %', 'range', default=100, min=0, max=100),
              F('volumeMic', 'Volume microfono (Discord) %', 'range', default=100, min=0, max=100),
              F('loop', 'Ripeti in loop', 'checkbox', default=False),
              F('mode', 'Se già in riproduzione', 'select', default='overlap',
                options=[['overlap', 'Sovrapponi'], ['restart', 'Riavvia'], ['toggle', 'Play / Stop']])],
      body="""if (/^https?:\\/\\/(www\\.|m\\.|music\\.)?(youtube\\.com|youtu\\.be)\\//i.test(s.source || '')) throw new Error('Link YouTube: importalo prima (scheda Suoni) e usa il file locale');
    const src = ctx.resolveMedia(s.source);
    if (!src) throw new Error('Sorgente audio mancante');
    ctx.emit('audio:play', { src, volume: (s.volume ?? 100) / 100, volumeMic: (s.volumeMic ?? 100) / 100, loop: !!s.loop, mode: s.mode || 'overlap' });"""),
    dict(id='stop-sound', name='Ferma tutti i suoni', category='Audio', icon='i:bell-off', fields=[],
      body="ctx.emit('audio:stop', {});")],
  'run-command': [dict(id='run-command', name='Esegui comando', category='Sistema', icon='i:keyboard',
    fields=[F('command', 'Comando', 'textarea'),
            F('shell', 'Shell', 'select', default='cmd', options=[['cmd', 'CMD'], ['powershell', 'PowerShell']]),
            F('hidden', 'Finestra nascosta', 'checkbox', default=True),
            F('wait', 'Attendi la fine (poi prosegue la sequenza)', 'checkbox', default=False)],
    body="""if (!(s.command || '').trim()) throw new Error('Comando mancante');
    await ctx.sys.run(s.command, { hidden: s.hidden !== false, wait: !!s.wait, shell: s.shell || 'cmd' });""")],
  'hotkey': [
    dict(id='hotkey', name='Scorciatoia da tastiera', category='Tastiera', icon='i:keyboard',
      description='Es. ctrl+shift+s, win+d, alt+f4, f5',
      fields=[F('keys', 'Combinazione', 'hotkey', placeholder='ctrl+shift+s'), F('times', 'Ripetizioni', 'number', default=1, min=1, max=50)],
      body="await ctx.sys.hotkey(s.keys, Math.max(1, Number(s.times) || 1));"),
    dict(id='write-text', name='Scrivi testo', category='Tastiera', icon='i:type',
      fields=[F('text', 'Testo', 'textarea'), F('enter', 'Premi Invio dopo', 'checkbox', default=False)],
      body="""await ctx.paste(s.text || '');
    if (s.enter) { await ctx.sleep(80); await ctx.sys.hotkey('enter'); }""")],
  'delay': [dict(id='delay', name='Pausa', category='Flusso', icon='i:clock',
    fields=[F('ms', 'Millisecondi', 'number', default=500, min=0, max=600000)],
    body="await ctx.sleep(Number(s.ms) || 0);")],
  'navigation': [
    dict(id='folder', name='Cartella', category='Navigazione', icon='i:folder', description='Apre una sotto-pagina di tasti',
      fields=[F('name', 'Nome cartella', default='Cartella'), F('folderId', '', 'hidden', default='@id')],
      body="ctx.emit('nav', { type: 'folder', id: s.folderId, name: s.name });"),
    dict(id='back', name='Indietro', category='Navigazione', icon='i:back', fields=[], body="ctx.emit('nav', { type: 'back' });"),
    dict(id='home', name='Home', category='Navigazione', icon='i:home', fields=[], body="ctx.emit('nav', { type: 'home' });"),
    dict(id='profile', name='Cambia profilo', category='Navigazione', icon='i:user',
      fields=[F('profileId', 'Profilo', 'profile')], body="ctx.emit('nav', { type: 'profile', id: s.profileId });")],
}

PLUGINS['open-installed'] = [dict(id='open-installed', name='Apri programma installato', category='Sistema', icon='i:layers',
    description='Sceglie tra i programmi installati nel PC (Start menu e app di Windows)',
    fields=[F('appId', 'Programma', 'app'), F('appName', '', 'hidden')],
    body="""if (!s.appId) throw new Error('Nessun programma scelto');
    await ctx.sys.launch('explorer.exe', ['shell:AppsFolder\\\\' + s.appId]);""")]

# Media / volume: generati in ciclo da una tabella (id, nome, icona, VK, passi di default)
MEDIA = [('vol-up', 'Volume +', 'i:vol-up', 0xAF, 5), ('vol-down', 'Volume −', 'i:vol-down', 0xAE, 5), ('mute', 'Muto', 'i:mute', 0xAD, 0),
         ('play-pause', 'Play / Pausa', 'i:play-pause', 0xB3, 0), ('next-track', 'Traccia successiva', 'i:next', 0xB0, 0),
         ('prev-track', 'Traccia precedente', 'i:prev', 0xB1, 0)]
PLUGINS['system-media'] = [dict(id=i, name=n, category='Media', icon=ic,
    fields=[F('steps', 'Passi', 'number', default=d, min=1, max=50)] if d else [],
    body=f"await ctx.sys.hotkey('{ {0xAF:'volumeup',0xAE:'volumedown',0xAD:'mute',0xB3:'playpause',0xB0:'next',0xB1:'prev'}[vk] }', Math.max(1, Number(s.steps) || 1));")
    for i, n, ic, vk, d in MEDIA]

# Scorciatoie rapide di sistema
PLUGINS['system-quick'] = [
  dict(id='lock-pc', name='Blocca PC', category='Sistema', icon='i:lock', fields=[], body="await ctx.sys.run('rundll32.exe user32.dll,LockWorkStation');"),
  dict(id='show-desktop', name='Mostra desktop', category='Sistema', icon='i:monitor', fields=[], body="await ctx.sys.hotkey('win+d');"),
  dict(id='screenshot', name='Cattura schermo', category='Sistema', icon='i:camera', fields=[], body="await ctx.sys.hotkey('win+shift+s');"),
]

# Discord: le app non offrono API globali senza login OAuth, quindi si inviano le scorciatoie di Discord.
# In Discord > Impostazioni > Scorciatoie imposta lo stesso tasto come GLOBALE (funziona anche a Discord in background).
DISC = [('d-mute', 'Muta microfono', 'i:mic-off', 'ctrl+shift+m', 'Attiva/disattiva il microfono'),
        ('d-deafen', 'Audio off (sordo)', 'i:headphones', 'ctrl+shift+d', 'Attiva/disattiva l\'audio in uscita'),
        ('d-video', 'Videocamera', 'i:video', 'ctrl+shift+v', 'Attiva/disattiva la videocamera'),
        ('d-ptt', 'Push-to-talk (toggle)', 'i:mic', 'ctrl+shift+p', 'Scorciatoia a scelta per il push-to-talk'),
        ('d-answer', 'Rispondi alla chiamata', 'i:phone', 'ctrl+enter', 'Accetta la chiamata in arrivo'),
        ('d-hangup', 'Chiudi chiamata', 'i:phone', 'ctrl+shift+h', 'Termina/rifiuta la chiamata'),
        ('d-overlay', 'Overlay on/off', 'i:monitor', 'ctrl+shift+o', 'Mostra/nasconde l\'overlay (scorciatoia a scelta)')]
PLUGINS['discord'] = [dict(id=i, name=n, category='Discord', icon=ic,
    description=d + '. Imposta in Discord la stessa scorciatoia come globale.',
    fields=[F('keys', 'Scorciatoia impostata in Discord', 'hotkey', default=k)],
    body="await ctx.sys.hotkey(s.keys);") for i, n, ic, k, d in DISC]
PLUGINS['discord'].append(dict(id='d-open', name='Apri Discord', category='Discord', icon='i:message', fields=[],
    body="await ctx.electron.shell.openExternal('discord://');"))

# --- Stato live, condizioni, mini-widget ---
PLUGINS['live'] = [
  dict(id='mic-toggle', name='Microfono: muta / riattiva (Windows)', category='Audio', icon='i:mic-off', fields=[],
    description='Muta il microfono predefinito di Windows (vale per tutte le app, Discord incluso se usa quel dispositivo)',
    body="ctx.live.cmd('mic-toggle');"),
  dict(id='mic-mute', name='Microfono: muta (Windows)', category='Audio', icon='i:mic-off', fields=[], body="ctx.live.cmd('mic-mute');"),
  dict(id='mic-unmute', name='Microfono: riattiva (Windows)', category='Audio', icon='i:mic', fields=[], body="ctx.live.cmd('mic-unmute');"),
  dict(id='app-volume', name='Volume di un programma', category='Audio', icon='i:vol-up',
    description='Alza, abbassa o muta un solo programma, senza toccare il volume generale',
    fields=[F('app', 'Programma (vuoto = quello che stai usando)', placeholder='es. spotify, chrome, discord'),
            F('op', 'Cosa fare', 'select', default='up', options=[['up', 'Alza'], ['down', 'Abbassa'], ['set', 'Imposta a'], ['mute', 'Muto sì / no']]),
            F('value', 'Quanto (%)', 'number', default=10, min=0, max=100)],
    body="""const v = Number(s.value) || 0, op = s.op || 'up';
    await ctx.live.appVolume(s.app, op === 'set' || op === 'mute' ? op : 'add', op === 'down' ? -v : v);"""),
  dict(id='cond', name='Condizione (se… salta le azioni successive)', category='Flusso', icon='i:layers',
    description="Se la condizione NON è vera, salta le N azioni seguenti. Con 'Inverti' = sì salta quando è vera (come un 'altrimenti').",
    fields=[F('cond', 'Condizione', 'select', default='fg', options=[['fg', "App in primo piano (nome processo)"], ['running', 'Programma in esecuzione (nome.exe)'], ['mic-muted', 'Microfono mutato'], ['time', 'Fascia oraria (22:00-06:00)'], ['cpu', 'CPU sopra % (valore)']]),
            F('value', 'Valore', placeholder='es. chrome / 22:00-06:00 / 80'),
            F('negate', 'Inverti', 'select', default='no', options=[['no', 'No'], ['yes', 'Sì']]),
            F('skip', 'Azioni da saltare se falsa', 'number', default=1)],
    body="/* valutata dall'esecutore */"),
  dict(id='mini-stats', name='Mini statistiche: mostra / nascondi', category='Sistema', icon='i:pulse', fields=[],
    description='Finestrella sempre in primo piano con CPU, GPU, RAM e rete',
    body="ctx.toggleMini();"),
]

# OBS Studio (obs-websocket, indirizzo e password in Impostazioni)
SWITCH = [F('op', 'Cosa fare', 'select', default='Toggle', options=[['Toggle', 'Avvia / ferma'], ['Start', 'Avvia'], ['Stop', 'Ferma']])]
PLUGINS['obs'] = [
  dict(id='obs-scene', name='OBS: cambia scena', category='OBS', icon='i:layers', fields=[F('scene', 'Nome della scena', placeholder='come scritto in OBS')],
    body="await ctx.obs('SetCurrentProgramScene', { sceneName: s.scene || '' });"),
  dict(id='obs-record', name='OBS: registrazione', category='OBS', icon='i:record', fields=SWITCH, body="await ctx.obs((s.op || 'Toggle') + 'Record');"),
  dict(id='obs-stream', name='OBS: diretta', category='OBS', icon='i:net', fields=SWITCH, body="await ctx.obs((s.op || 'Toggle') + 'Stream');"),
  dict(id='obs-mute', name='OBS: muta / riattiva sorgente audio', category='OBS', icon='i:mic-off', fields=[F('input', 'Nome della sorgente', placeholder='es. Mic/Aux')],
    body="await ctx.obs('ToggleInputMute', { inputName: s.input || '' });"),
  dict(id='obs-replay', name='OBS: salva replay', category='OBS', icon='i:back', fields=[], body="await ctx.obs('SaveReplayBuffer');"),
  dict(id='obs-cam', name='OBS: camera virtuale', category='OBS', icon='i:video', fields=[], body="await ctx.obs('ToggleVirtualCam');"),
]

TEMPLATE = """// Generato da tools/scaffold.py — puoi modificarlo liberamente (non verrà sovrascritto se rimuovi il plugin dalla tabella).
module.exports = (api) => {
%s};
"""
ACTION = """  api.registerAction({
    id: %s, name: %s, category: %s, icon: %s, description: %s,
    fields: %s,
    async execute(s, ctx) {
    %s
    },
  });
"""
j = lambda v: json.dumps(v, ensure_ascii=False)


def write_plugins():
    for pid, actions in PLUGINS.items():
        d = ROOT / 'plugins' / pid
        d.mkdir(parents=True, exist_ok=True)
        body = ''.join(ACTION % (j(a['id']), j(a['name']), j(a['category']), j(a['icon']), j(a.get('description', '')),
                                 j(a['fields']), a['body']) for a in actions)
        (d / 'index.js').write_text(TEMPLATE % body, encoding='utf-8')
    print(f'plugin: {len(PLUGINS)} cartelle, {sum(len(a) for a in PLUGINS.values())} azioni')


# --- Icone (PNG/ICO puri, senza dipendenze) ---
def render(size):
    S = 2  # supersampling
    n = size * S
    cols = [(124, 92, 255), (45, 200, 160), (255, 140, 66), (80, 160, 255), (255, 90, 120), (240, 200, 60)]
    px = bytearray(n * n * 4)

    def inside(x, y, x0, y0, x1, y1, r):
        if x < x0 or x > x1 or y < y0 or y > y1: return False
        cx = min(max(x, x0 + r), x1 - r); cy = min(max(y, y0 + r), y1 - r)
        return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
    for y in range(n):
        for x in range(n):
            fx, fy = x / n, y / n
            c = None
            if inside(fx, fy, 0.03, 0.03, 0.97, 0.97, 0.2):
                c = (24, 24, 30)
                for k in range(6):
                    cx, cy = k % 3, k // 3
                    x0, y0 = 0.14 + cx * 0.265, 0.2 + cy * 0.33
                    if inside(fx, fy, x0, y0, x0 + 0.22, y0 + 0.27, 0.06): c = cols[k]
            if c: i = (y * n + x) * 4; px[i:i + 4] = bytes(c) + b'\xff'
    out = bytearray()
    for y in range(size):
        out.append(0)
        for x in range(size):
            acc = [0, 0, 0, 0]
            for dy in range(S):
                for dx in range(S):
                    i = ((y * S + dy) * n + x * S + dx) * 4
                    a = px[i + 3]
                    acc[0] += px[i] * a; acc[1] += px[i + 1] * a; acc[2] += px[i + 2] * a; acc[3] += a
            a = acc[3]
            out += bytes((acc[0] // a, acc[1] // a, acc[2] // a, a // (S * S)) if a else (0, 0, 0, 0))
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)) + ch(b'IDAT', zlib.compress(bytes(out), 9)) + ch(b'IEND', b'')


def write_icons():
    a = ROOT / 'assets'; a.mkdir(exist_ok=True)
    big, tray = render(256), render(32)
    (a / 'icon.png').write_bytes(big); (a / 'tray.png').write_bytes(tray)
    (a / 'icon.ico').write_bytes(struct.pack('<HHH', 0, 1, 1) + struct.pack('<BBBBHHII', 0, 0, 0, 0, 1, 32, len(big), 22) + big)
    print('icone generate')


if __name__ == '__main__':
    write_plugins(); write_icons()
