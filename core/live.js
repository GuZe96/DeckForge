// Stato "live" del PC per tasti dinamici, condizioni e profili automatici:
// microfono (muto?), volume, app in primo piano (PowerShell persistente con Core Audio), CPU e RAM (os).
// Comandi: mic-toggle, mic-mute, mic-unmute (stdin del PowerShell).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const PS = String.raw`$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume { int _0(); int _1(); int _2(); int _3(); int _4(); int _5(); int GetMasterVolumeLevelScalar(out float l); int _7(); int _8(); int _9(); int _10(); int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int _0(); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCom {}
public class Aud {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  static IAudioEndpointVolume Ep(int flow, int role = 1) { var e = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom(); IMMDevice d; e.GetDefaultAudioEndpoint(flow, role, out d); var g = typeof(IAudioEndpointVolume).GUID; object o; d.Activate(ref g, 23, IntPtr.Zero, out o); return (IAudioEndpointVolume)o; }
  public static bool Mute(int flow) { bool m; Ep(flow).GetMute(out m); return m; }
  public static int Vol(int flow) { float v; Ep(flow).GetMasterVolumeLevelScalar(out v); return (int)Math.Round(v * 100); }
  // predefinito e predefinito per le comunicazioni (Discord) possono essere due microfoni diversi
  public static void SetMute(int flow, bool m) { var g = Guid.Empty; Ep(flow, 1).SetMute(m, ref g); Ep(flow, 2).SetMute(m, ref g); }
  public static uint Fg() { uint p; GetWindowThreadProcessId(GetForegroundWindow(), out p); return p; }
}
'@
$sr = New-Object IO.StreamReader([Console]::OpenStandardInput())
$rd = $sr.ReadLineAsync()
$lastPid = 0; $fg = ''
while ($true) {
  while ($rd.IsCompleted) {
    $cmd = $rd.Result; $rd = $sr.ReadLineAsync()
    if ($cmd -eq 'quit') { exit }
    try {
      switch ($cmd) {
        'mic-toggle' { [Aud]::SetMute(1, -not [Aud]::Mute(1)) }
        'mic-mute' { [Aud]::SetMute(1, $true) }
        'mic-unmute' { [Aud]::SetMute(1, $false) }
      }
    } catch {}
  }
  $p = [Aud]::Fg()
  if ($p -ne $lastPid) { $lastPid = $p; $fg = ''; try { $fg = (Get-Process -Id $p).ProcessName } catch {} }
  $o = @{ mic = $null; muted = $null; vol = $null; fg = $fg }
  try { $o.mic = [Aud]::Mute(1) } catch {}
  try { $o.muted = [Aud]::Mute(0); $o.vol = [Aud]::Vol(0) } catch {}
  [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush()
  Start-Sleep -Milliseconds 500
}
`;

class Live {
  constructor(dataDir) { this.dir = dataDir; this.ps = null; this.state = { cpu: 0, ram: 0, mic: null, muted: null, vol: null, fg: '' }; this.prev = os.cpus(); this.fgCbs = []; this.cbs = []; }
  onChange(fn) { this.cbs.push(fn); }
  start(emit) {
    this.emit = emit;
    this.spawnPS();
    this.timer = setInterval(() => { this.cpuTick(); emit('live', this.state); }, 1000);
  }
  spawnPS() {
    const dir = path.join(this.dir, 'tools'); fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'live.ps1'); fs.writeFileSync(file, '﻿' + PS, 'utf8');
    const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    this.ps = c; let buf = '';
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        try { const o = JSON.parse(line); const old = this.state.fg; Object.assign(this.state, o); if (o.fg !== old) this.cbs.forEach((f) => f(this.state)); } catch { /* riga parziale */ }
      }
    });
    const gone = () => {
      if (this.ps !== c) return; // fermato da stop()
      this.ps = null; Object.assign(this.state, { mic: null, muted: null, vol: null, fg: '' });
      this.retry = setTimeout(() => this.spawnPS(), 3000);
    };
    c.on('exit', gone); c.on('error', gone); // senza 'error' un avvio fallito chiude l'app
    c.stdin.on('error', () => {});
  }
  cpuTick() {
    const cur = os.cpus(); let idle = 0, tot = 0;
    cur.forEach((c, i) => { const p = this.prev[i]; if (!p) return; for (const k in c.times) tot += c.times[k] - p.times[k]; idle += c.times.idle - p.times.idle; });
    this.prev = cur; this.state.cpu = tot ? Math.round((1 - idle / tot) * 100) : 0;
    this.state.ram = Math.round((1 - os.freemem() / os.totalmem()) * 100);
  }
  cmd(name) {
    if (!/^mic-(toggle|mute|unmute)$/.test(name)) return;
    if (!this.ps) throw new Error('controllo del microfono non disponibile, riprova tra qualche secondo');
    this.ps.stdin.write(name + '\n');
  }
  stop() { clearInterval(this.timer); clearTimeout(this.retry); if (this.ps) { try { this.ps.stdin.write('quit\n'); this.ps.kill(); } catch { /* già chiuso */ } this.ps = null; } }
}
module.exports = Live;
