#!/usr/bin/env python3
"""Generates the standard plugins from a declarative table.
Usage: python tools/scaffold.py   (idempotent: rewrites the files)
Every text needs its translations in renderer/de.js, es.js, fr.js, it.js and pt.js (checked by the tests)."""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent

F = lambda key, label, type='text', **kw: {'key': key, 'label': label, 'type': type, **kw}
AUDIO = [{'name': 'Audio', 'extensions': ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus']}]

# plugin id -> list of actions. 'body' is the JS body of execute(s, ctx); 'undo' that of undo(s, ctx), run just before:
# it returns the opposite action (or null) and automatic rules use it to put everything back (core/rules.js).
PLUGINS = {
  'open-app': [dict(id='open-app', name='Open program / file', category='System', icon='i:rocket',
    description='Starts a program, a file or a folder',
    fields=[F('path', 'Program / file / folder', 'file', placeholder='C:\\Programs\\app.exe'),
            F('args', 'Arguments (optional)'), F('cwd', 'Working folder (optional)')],
    body="""const p = (s.path || '').trim().replace(/^"(.*)"$/, '$1');
    if (!p) throw new Error('Missing path');
    const args = ctx.sys.parseArgs(s.args);
    const cwd = (s.cwd || '').trim() || undefined;
    // the working folder is for programs: documents and folders are opened by Windows anyway
    if (!args.length && !(cwd && /\\.(exe|com|bat|cmd)$/i.test(p))) { const r = await ctx.electron.shell.openPath(p); if (r) throw new Error(r); }
    else await ctx.sys.launch(p, args, { cwd });""")],
  'open-url': [dict(id='open-url', name='Open website', category='System', icon='i:globe',
    fields=[F('url', 'URL', placeholder='https://...')],
    body="""let u = (s.url || '').trim();
    if (!u) throw new Error('Missing URL');
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    await ctx.electron.shell.openExternal(u);""")],
  'play-sound': [
    dict(id='play-sound', name='Play sound', category='Audio', icon='i:bell',
      description='Local file (copied to DeckForgeData/sounds) or direct link to an audio file',
      fields=[F('source', 'File or link', 'file', filters=AUDIO, copyTo='sounds', placeholder='https://.../sound.mp3'),
              F('volume', 'Headphones volume %', 'range', default=100, min=0, max=100),
              F('volumeMic', 'Microphone volume (Discord) %', 'range', default=100, min=0, max=100),
              F('loop', 'Repeat in a loop', 'checkbox', default=False),
              F('mode', 'If already playing', 'select', default='overlap',
                options=[['overlap', 'Overlap'], ['restart', 'Restart'], ['toggle', 'Play / Stop']])],
      body="""if (/^https?:\\/\\/(www\\.|m\\.|music\\.)?(youtube\\.com|youtu\\.be)\\//i.test(s.source || '')) throw new Error('YouTube link: import it first (Sounds tab) and use the local file');
    const src = ctx.resolveMedia(s.source);
    if (!src) throw new Error('Missing audio source');
    ctx.emit('audio:play', { src, volume: (s.volume ?? 100) / 100, volumeMic: (s.volumeMic ?? 100) / 100, loop: !!s.loop, mode: s.mode || 'overlap' });"""),
    dict(id='stop-sound', name='Stop all sounds', category='Audio', icon='i:bell-off', fields=[],
      body="ctx.emit('audio:stop', {});")],
  'run-command': [dict(id='run-command', name='Run command', category='System', icon='i:keyboard',
    fields=[F('command', 'Command', 'textarea'),
            F('shell', 'Shell', 'select', default='cmd', options=[['cmd', 'CMD'], ['powershell', 'PowerShell']]),
            F('hidden', 'Hidden window', 'checkbox', default=True),
            F('wait', 'Wait for the end (then continue the sequence)', 'checkbox', default=False)],
    body="""if (!(s.command || '').trim()) throw new Error('Missing command');
    await ctx.sys.run(s.command, { hidden: s.hidden !== false, wait: !!s.wait, shell: s.shell || 'cmd' });""")],
  'hotkey': [
    dict(id='hotkey', name='Keyboard shortcut', category='Keyboard', icon='i:keyboard',
      description='E.g. ctrl+shift+s, win+d, alt+f4, f5',
      fields=[F('keys', 'Combination', 'hotkey', placeholder='ctrl+shift+s'), F('times', 'Repetitions', 'number', default=1, min=1, max=50)],
      body="await ctx.sys.hotkey(s.keys, Math.max(1, Number(s.times) || 1));"),
    dict(id='write-text', name='Write text', category='Keyboard', icon='i:type',
      fields=[F('text', 'Text', 'textarea'), F('enter', 'Press Enter afterwards', 'checkbox', default=False)],
      body="""await ctx.paste(s.text || '');
    if (s.enter) { await ctx.sleep(80); await ctx.sys.hotkey('enter'); }""")],
  'delay': [dict(id='delay', name='Pause', category='Flow', icon='i:clock',
    fields=[F('ms', 'Milliseconds', 'number', default=500, min=0, max=600000)],
    body="await ctx.sleep(Number(s.ms) || 0);")],
  'navigation': [
    dict(id='folder', name='Folder', category='Navigation', icon='i:folder', description='Opens a sub-page of keys',
      fields=[F('name', 'Folder name', default='Folder'), F('folderId', '', 'hidden', default='@id')],
      body="ctx.emit('nav', { type: 'folder', id: s.folderId, name: s.name });"),
    dict(id='back', name='Back', category='Navigation', icon='i:back', fields=[], body="ctx.emit('nav', { type: 'back' });"),
    dict(id='home', name='Home', category='Navigation', icon='i:home', fields=[], body="ctx.emit('nav', { type: 'home' });"),
    dict(id='profile', name='Switch profile', category='Navigation', icon='i:user',
      fields=[F('profileId', 'Profile', 'profile')],
      # from: going back, only if the profile was not changed by hand meanwhile
      body="""if (s.from && s.from !== ctx.profile()) return;
    ctx.emit('nav', { type: 'profile', id: s.profileId });""",
      undo="return s.profileId && s.profileId !== ctx.profile() ? { type: 'profile', settings: { profileId: ctx.profile(), from: s.profileId } } : null;")],
}

PLUGINS['open-installed'] = [dict(id='open-installed', name='Open installed program', category='System', icon='i:layers',
    description='Choose from the programs installed on this PC (Start menu and Windows apps)',
    fields=[F('appId', 'Program', 'app'), F('appName', '', 'hidden')],
    body="""if (!s.appId) throw new Error('No program chosen');
    await ctx.sys.launch('explorer.exe', ['shell:AppsFolder\\\\' + s.appId]);""")]

# Media / volume: generated from a table (id, name, icon, VK, default steps)
MEDIA = [('vol-up', 'Volume +', 'i:vol-up', 0xAF, 5), ('vol-down', 'Volume −', 'i:vol-down', 0xAE, 5), ('mute', 'Mute', 'i:mute', 0xAD, 0),
         ('play-pause', 'Play / Pause', 'i:play-pause', 0xB3, 0), ('next-track', 'Next track', 'i:next', 0xB0, 0),
         ('prev-track', 'Previous track', 'i:prev', 0xB1, 0)]
PLUGINS['system-media'] = [dict(id=i, name=n, category='Media', icon=ic,
    fields=[F('steps', 'Steps', 'number', default=d, min=1, max=50)] if d else [],
    body=f"await ctx.sys.hotkey('{ {0xAF:'volumeup',0xAE:'volumedown',0xAD:'mute',0xB3:'playpause',0xB0:'next',0xB1:'prev'}[vk] }', Math.max(1, Number(s.steps) || 1));")
    for i, n, ic, vk, d in MEDIA]

# Quick system shortcuts
PLUGINS['system-quick'] = [
  dict(id='lock-pc', name='Lock PC', category='System', icon='i:lock', fields=[], body="await ctx.sys.run('rundll32.exe user32.dll,LockWorkStation');"),
  dict(id='show-desktop', name='Show desktop', category='System', icon='i:monitor', fields=[], body="await ctx.sys.hotkey('win+d');"),
  dict(id='screenshot', name='Screenshot', category='System', icon='i:camera', fields=[], body="await ctx.sys.hotkey('win+shift+s');"),
]

# Discord: it has no global API without an OAuth login, so we send its shortcuts.
# In Discord > Settings > Keybinds set the same key as GLOBAL (it also works with Discord in the background).
DISC = [('d-mute', 'Mute microphone', 'i:mic-off', 'ctrl+shift+m', 'Turns the microphone on/off'),
        ('d-deafen', 'Deafen', 'i:headphones', 'ctrl+shift+d', 'Turns the incoming audio on/off'),
        ('d-video', 'Camera', 'i:video', 'ctrl+shift+v', 'Turns the camera on/off'),
        ('d-ptt', 'Push-to-talk (toggle)', 'i:mic', 'ctrl+shift+p', 'Shortcut of your choice for push-to-talk'),
        ('d-answer', 'Answer the call', 'i:phone', 'ctrl+enter', 'Accepts the incoming call'),
        ('d-hangup', 'Hang up', 'i:phone', 'ctrl+shift+h', 'Ends or declines the call'),
        ('d-overlay', 'Overlay on/off', 'i:monitor', 'ctrl+shift+o', 'Shows or hides the overlay (shortcut of your choice)')]
PLUGINS['discord'] = [dict(id=i, name=n, category='Discord', icon=ic,
    description=d + '. Set the same shortcut as global in Discord.',
    fields=[F('keys', 'Shortcut set in Discord', 'hotkey', default=k)],
    body="await ctx.sys.hotkey(s.keys);") for i, n, ic, k, d in DISC]
PLUGINS['discord'].append(dict(id='d-open', name='Open Discord', category='Discord', icon='i:message', fields=[],
    body="await ctx.electron.shell.openExternal('discord://');"))

# --- Live state, conditions, mini widget ---
MIC_BACK = "return ctx.live.state.mic == null ? null : { type: ctx.live.state.mic ? 'mic-mute' : 'mic-unmute', settings: {} };"
PLUGINS['live'] = [
  dict(id='mic-toggle', name='Microphone: mute / unmute (Windows)', category='Audio', icon='i:mic-off', fields=[],
    description='Mutes the default Windows microphone (for every app, Discord included if it uses that device)',
    body="ctx.live.cmd('mic-toggle');", undo=MIC_BACK),
  dict(id='mic-mute', name='Microphone: mute (Windows)', category='Audio', icon='i:mic-off', fields=[], body="ctx.live.cmd('mic-mute');", undo=MIC_BACK),
  dict(id='mic-unmute', name='Microphone: unmute (Windows)', category='Audio', icon='i:mic', fields=[], body="ctx.live.cmd('mic-unmute');", undo=MIC_BACK),
  dict(id='app-volume', name='Volume of one program', category='Audio', icon='i:vol-up',
    description='Raises, lowers or mutes a single program, without touching the main volume',
    fields=[F('app', 'Program (empty = the one you are using)', placeholder='e.g. spotify, chrome, discord'),
            F('op', 'What to do', 'select', default='up', options=[['up', 'Raise'], ['down', 'Lower'], ['set', 'Set to'], ['mute', 'Mute on / off']]),
            F('value', 'How much (%)', 'number', default=10, min=0, max=100)],
    body="""const v = Number(s.value) || 0, op = s.op || 'up';
    await ctx.live.appVolume(s.app, op === 'up' || op === 'down' ? 'add' : op, op === 'down' ? -v : v);""",
    undo="""const app = String(s.app || '').trim().toLowerCase().replace(/\\.exe$/, '') || ctx.live.lastApp, n = await ctx.live.appVolume(app, 'get') - 1;
    return { type: 'app-volume', settings: s.op === 'mute' ? { app, op: n >= 1000 ? 'on' : 'off' } : { app, op: 'set', value: n % 1000 } };"""),
  dict(id='cond', name='Condition (if… skip the next actions)', category='Flow', icon='i:layers',
    description='If the condition is NOT true, skips the next N actions. With "Invert" = yes it skips them when it is true (like an "else").',
    fields=[F('cond', 'Condition', 'select', default='fg', options=[['fg', 'App in the foreground (process name)'], ['running', 'Program running (name.exe)'], ['mic-muted', 'Microphone muted'], ['time', 'Time range (22:00-06:00)'], ['cpu', 'CPU above % (value)']]),
            F('value', 'Value', placeholder='e.g. chrome / 22:00-06:00 / 80'),
            F('negate', 'Invert', 'select', default='no', options=[['no', 'No'], ['yes', 'Yes']]),
            F('skip', 'Actions to skip if false', 'number', default=1)],
    body="/* evaluated by the executor */"),
  dict(id='mini-stats', name='Mini stats: show / hide', category='System', icon='i:pulse', fields=[],
    description='Small always-on-top window with CPU, GPU, RAM and network',
    body="ctx.toggleMini();"),
]

# OBS Studio (obs-websocket, address and password in Settings)
# Start / stop of an OBS output. Asking for the state it already has is not an error
def obs_switch(what, op):
    return dict(body=f"""const op = {op};
    if (!['Start', 'Stop'].includes(op) || (await ctx.obs('Get{what}Status')).outputActive !== (op === 'Start')) await ctx.obs(op + '{what}');""",
      undo=f"""const op = {op}, on = (await ctx.obs('Get{what}Status')).outputActive;
    return op === 'Save' || op === (on ? 'Start' : 'Stop') ? null : {{ type: 'obs-{'record' if what == 'Record' else 'replay'}', settings: {{ op: on ? 'Start' : 'Stop' }} }};""")
SWITCH = [F('op', 'What to do', 'select', default='Toggle', options=[['Toggle', 'Start / stop'], ['Start', 'Start'], ['Stop', 'Stop']])]
PLUGINS['obs'] = [
  dict(id='obs-scene', name='OBS: switch scene', category='OBS', icon='i:layers', fields=[F('scene', 'Scene name', placeholder='as written in OBS')],
    body="await ctx.obs('SetCurrentProgramScene', { sceneName: s.scene || '' });",
    undo="return { type: 'obs-scene', settings: { scene: (await ctx.obs('GetCurrentProgramScene')).currentProgramSceneName } };"),
  dict(id='obs-record', name='OBS: recording', category='OBS', icon='i:record', fields=SWITCH, **obs_switch('Record', "s.op || 'Toggle'")),
  # no undo on purpose: a game that crashes must not end the stream
  dict(id='obs-stream', name='OBS: stream', category='OBS', icon='i:net', fields=SWITCH, body="await ctx.obs((s.op || 'Toggle') + 'Stream');"),
  dict(id='obs-mute', name='OBS: mute / unmute audio source', category='OBS', icon='i:mic-off', fields=[F('input', 'Source name', placeholder='e.g. Mic/Aux')],
    body="await ctx.obs('ToggleInputMute', { inputName: s.input || '' });"),
  dict(id='obs-replay', name='OBS: replay', category='OBS', icon='i:back',
    fields=[F('op', 'What to do', 'select', default='Save', options=[['Save', 'Save the last moments'], ['Start', 'Turn on'], ['Stop', 'Turn off']])],
    **obs_switch('ReplayBuffer', "s.op || 'Save'")),
  dict(id='obs-cam', name='OBS: virtual camera', category='OBS', icon='i:video', fields=[], body="await ctx.obs('ToggleVirtualCam');"),
]

TEMPLATE = """// Generated by tools/scaffold.py: change the table there, not this file.
module.exports = (api) => {
%s};
"""
ACTION = """  api.registerAction({
    id: %s, name: %s, category: %s, icon: %s, description: %s,
    fields: %s,
    async execute(s, ctx) {
    %s
    },%s
  });
"""
j = lambda v: json.dumps(v, ensure_ascii=False)


def write_plugins():
    for pid, actions in PLUGINS.items():
        d = ROOT / 'plugins' / pid
        d.mkdir(parents=True, exist_ok=True)
        body = ''.join(ACTION % (j(a['id']), j(a['name']), j(a['category']), j(a['icon']), j(a.get('description', '')),
                                 j(a['fields']), a['body'],
                                 f"\n    async undo(s, ctx) {{\n    {a['undo']}\n    }}," if 'undo' in a else '') for a in actions)
        (d / 'index.js').write_text(TEMPLATE % body, encoding='utf-8')
    print(f'plugins: {len(PLUGINS)} folders, {sum(len(a) for a in PLUGINS.values())} actions')


if __name__ == '__main__':
    write_plugins()
