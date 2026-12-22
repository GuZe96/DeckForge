// "Live" state of the PC for dynamic keys, conditions and automatic profiles:
// microphone (muted?), volume, foreground app (PowerShell with Core Audio), CPU and RAM (os).
// app = { exe, path, desc } and full (full screen) are for the app time (core/usage.js).
// Commands: mic-toggle, mic-mute, mic-unmute; "app id operation value name" = volume of a single program.
const os = require('os');
const path = require('path');
const ps = require('./ps');
const { tr } = require('../renderer/i18n');

const PS = String.raw`Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume { int _0(); int _1(); int _2(); int _3(); int _4(); int _5(); int GetMasterVolumeLevelScalar(out float l); int _7(); int _8(); int _9(); int _10(); int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection { int GetCount(out int n); int Item(int i, out IMMDevice d); }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 { int _0(); int _1(); int GetSessionEnumerator(out IAudioSessionEnumerator e); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator { int GetCount(out int n); int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
[Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 { int _0(); int _1(); int _2(); int _3(); int _4(); int _5(); int _6(); int _7(); int _8(); int _9(); int _10(); int GetProcessId(out uint pid); }
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume { int SetMasterVolume(float l, ref Guid g); int GetMasterVolume(out float l); int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int EnumAudioEndpoints(int flow, int mask, out IMMDeviceCollection c); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCom {}
public class Aud {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  static IAudioEndpointVolume Ep(int flow, int role = 1) { var e = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom(); IMMDevice d; e.GetDefaultAudioEndpoint(flow, role, out d); var g = typeof(IAudioEndpointVolume).GUID; object o; d.Activate(ref g, 23, IntPtr.Zero, out o); return (IAudioEndpointVolume)o; }
  public static bool Mute(int flow) { bool m; Ep(flow).GetMute(out m); return m; }
  public static int Vol(int flow) { float v; Ep(flow).GetMasterVolumeLevelScalar(out v); return (int)Math.Round(v * 100); }
  // default and default for communications (Discord) can be two different microphones
  public static void SetMute(int flow, bool m) { var g = Guid.Empty; Ep(flow, 1).SetMute(m, ref g); Ep(flow, 2).SetMute(m, ref g); }
  // volume of a single program, on all active outputs; returns how many audio sessions it found.
  // "get" returns 1 + volume (0-100), plus 1000 if muted
  public static int App(string name, string op, float v) {
    var pids = new List<uint>(); foreach (var p in Process.GetProcessesByName(name)) pids.Add((uint)p.Id);
    var g = Guid.Empty; int found = 0, devs; bool mute = true; IMMDeviceCollection all;
    ((IMMDeviceEnumerator)new MMDeviceEnumeratorCom()).EnumAudioEndpoints(0, 1, out all); all.GetCount(out devs);
    for (int d = 0; d < devs; d++) {
      IMMDevice dev; object o; IAudioSessionEnumerator list; int n; var id = typeof(IAudioSessionManager2).GUID;
      all.Item(d, out dev); if (dev.Activate(ref id, 23, IntPtr.Zero, out o) != 0) continue;
      ((IAudioSessionManager2)o).GetSessionEnumerator(out list); list.GetCount(out n);
      for (int i = 0; i < n; i++) {
        object s; uint pid; list.GetSession(i, out s); ((IAudioSessionControl2)s).GetProcessId(out pid); if (!pids.Contains(pid)) continue;
        var vol = (ISimpleAudioVolume)s; float now; bool m;
        if (op == "get") { vol.GetMasterVolume(out now); vol.GetMute(out m); return 1 + (int)Math.Round(now * 100) + (m ? 1000 : 0); }
        if (op == "mute") { if (found == 0) { vol.GetMute(out m); mute = !m; } vol.SetMute(mute, ref g); }
        else if (op == "on" || op == "off") vol.SetMute(op == "on", ref g);
        else { vol.GetMasterVolume(out now); vol.SetMasterVolume(Math.Max(0f, Math.Min(1f, op == "set" ? v / 100 : now + v / 100)), ref g); }
        found++;
      }
    }
    return found;
  }
  public static uint Fg() { uint p; GetWindowThreadProcessId(GetForegroundWindow(), out p); return p; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct MONITOR { public int size; public RECT all, work; public int flags; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, int f);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITOR i);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int f, System.Text.StringBuilder s, ref int n);
  // Store apps live in a window of ApplicationFrameHost: the process of the inner one counts
  public static uint FgApp() { uint p; var h = GetForegroundWindow(); if (h == IntPtr.Zero) return 0; var c = FindWindowEx(h, IntPtr.Zero, "Windows.UI.Core.CoreWindow", null); GetWindowThreadProcessId(c == IntPtr.Zero ? h : c, out p); return p; }
  // also works with protected processes (anti-cheat, administrator), where Get-Process gives no path
  public static string FileOf(uint pid) { var h = OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return ""; var s = new System.Text.StringBuilder(1024); int n = 1024; var ok = QueryFullProcessImageName(h, 0, s, ref n); CloseHandle(h); return ok ? s.ToString() : ""; }
  // covers the whole monitor and has no title bar (a maximized window has one)
  public static bool Full() { var h = GetForegroundWindow(); RECT r; var m = new MONITOR { size = 40 }; return (GetWindowLong(h, -16) & 0xC00000) != 0xC00000 && GetWindowRect(h, out r) && GetMonitorInfo(MonitorFromWindow(h, 2), ref m) && r.L <= m.all.L && r.T <= m.all.T && r.R >= m.all.R && r.B >= m.all.B; }
}
'@
$lastPid = 0; $fg = ''; $lastApp = 0; $app = $null; $cmd = ''; $wait = 0
while (-not $q.IsCompleted) {
  while ($q.TryTake([ref]$cmd, $wait)) {
    $wait = 0
    try {
      $a = $cmd -split ' ', 5
      switch ($a[0]) {
        'app' { $n = 0; try { $n = [Aud]::App($a[4], $a[2], [float]$a[3]) } catch {}; Send (@{ ack = $a[1]; n = $n } | ConvertTo-Json -Compress) }
        'mic-toggle' { [Aud]::SetMute(1, -not [Aud]::Mute(1)) }
        'mic-mute' { [Aud]::SetMute(1, $true) }
        'mic-unmute' { [Aud]::SetMute(1, $false) }
      }
    } catch {}
  }
  $p = [Aud]::Fg()
  if ($p -ne $lastPid) { $lastPid = $p; $fg = ''; try { $fg = (Get-Process -Id $p).ProcessName } catch {} }
  $u = [Aud]::FgApp()
  if ($u -ne $lastApp) {
    $lastApp = $u; $app = $null
    try {
      $file = [Aud]::FileOf($u); $exe = if ($file) { [IO.Path]::GetFileNameWithoutExtension($file) } else { (Get-Process -Id $u).ProcessName }
      $app = @{ pid = $u; exe = $exe; path = $file; desc = if ($file) { [Diagnostics.FileVersionInfo]::GetVersionInfo($file).FileDescription } else { '' } }
    } catch {}
  }
  $o = @{ mic = $null; muted = $null; vol = $null; fg = $fg; app = $app; full = $false }
  try { $o.full = $fg -ne 'explorer' -and [Aud]::Full() } catch {}
  try { $o.mic = [Aud]::Mute(1) } catch {}
  try { $o.muted = [Aud]::Mute(0); $o.vol = [Aud]::Vol(0) } catch {}
  Send ($o | ConvertTo-Json -Compress)
  $wait = 500
}
`;

const IDLE = { mic: null, muted: null, vol: null, fg: '', app: null, full: false };
const SELF = path.basename(process.execPath, '.exe').toLowerCase();

class Live {
  constructor() { this.state = { cpu: 0, ram: 0, ...IDLE }; this.prev = os.cpus(); this.cbs = []; this.acks = new Map(); this.n = 0; this.lastApp = ''; }
  onChange(fn) { this.cbs.push(fn); }
  start(emit) {
    ps.open('live', () => PS, (line) => this.read(line), () => Object.assign(this.state, IDLE));
    this.timer = setInterval(() => { this.cpuTick(); emit('live', this.state); }, 1000);
  }
  read(line) {
    let o; try { o = JSON.parse(line); } catch { return; }
    if (o.ack) { const f = this.acks.get(o.ack); if (f) f(o.n); return; }
    const old = this.state.fg; Object.assign(this.state, o);
    if (o.fg && o.fg.toLowerCase() !== SELF) this.lastApp = o.fg;
    if (o.fg !== old) this.cbs.forEach((f) => f(this.state));
  }
  cpuTick() {
    const cur = os.cpus(); let idle = 0, tot = 0;
    cur.forEach((c, i) => { const p = this.prev[i]; if (!p) return; for (const k in c.times) tot += c.times[k] - p.times[k]; idle += c.times.idle - p.times.idle; });
    this.prev = cur; this.state.cpu = tot ? Math.round((1 - idle / tot) * 100) : 0;
    this.state.ram = Math.round((1 - os.freemem() / os.totalmem()) * 100);
  }
  cmd(name) {
    if (!/^mic-(toggle|mute|unmute)$/.test(name)) return;
    if (!ps.send('live', name)) throw new Error(tr('microphone control not available, try again in a few seconds'));
  }
  // op: 'add' (±value), 'set' (value 0-100), 'mute' (toggles), 'on' / 'off' (mute), 'get' (see App). Without a name, the program used last
  appVolume(name, op, value) {
    name = String(name || '').trim().replace(/\.exe$/i, '') || this.lastApp;
    if (!name) throw new Error(tr('no program in the foreground'));
    return new Promise((resolve, reject) => {
      const id = String(++this.n), end = (n) => { clearTimeout(t); this.acks.delete(id); if (n) resolve(n); else reject(Object.assign(new Error(n === 0 ? tr('"{0}" is not using audio', name) : tr('audio control not available')), { later: true })); }; // later: worth trying again
      const t = setTimeout(end, 5000); this.acks.set(id, end);
      if (!ps.send('live', `app ${id} ${op} ${Number(value) || 0} ${name}`)) end();
    });
  }
  stop() { clearInterval(this.timer); ps.close('live'); }
}
module.exports = Live;
