// Raccolta statistiche del PC (Windows) senza dipendenze native.
// - CPU / RAM / uptime: modulo os (ogni secondo)
// - GPU, disco, rete, zone termiche: PowerShell persistente su classi WMI "Win32_PerfFormattedData_*" (nomi indipendenti dalla lingua)
// - NVIDIA: nvidia-smi se presente (temperatura, potenza, VRAM precise)
// - Temperature reali CPU/GPU: se LibreHardwareMonitor è in esecuzione con il server web (porta 8085) vengono usate quelle
const os = require('os');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execFile } = require('child_process');

const PS_SCRIPT = String.raw`$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$gpus = @(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11cd-bfc1-08002be10318}\0*' | Where-Object { $_.DriverDesc } | ForEach-Object {
  $v = $_.'HardwareInformation.qwMemorySize'; if ($v -is [byte[]]) { $v = [BitConverter]::ToUInt64($v, 0) }
  @{ n = $_.DriverDesc; v = $v } })
$ci = Get-CimInstance Win32_Processor | Select-Object -First 1
$cp0 = @{ name = $ci.Name; clock = $ci.CurrentClockSpeed; max = $ci.MaxClockSpeed; cores = $ci.NumberOfCores; threads = $ci.NumberOfLogicalProcessors }
$vols0 = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { @{ id = $_.DeviceID; label = $_.VolumeName; size = $_.Size; free = $_.FreeSpace; fs = $_.FileSystem } })
[Console]::Out.WriteLine((@{ cpu = $cp0; vols = $vols0; gpus = $gpus } | ConvertTo-Json -Compress -Depth 6)); [Console]::Out.Flush()
$n = 0
$sr = New-Object IO.StreamReader([Console]::OpenStandardInput())
$rd = $sr.ReadLineAsync()
$wantProcs = $false
while ($true) {
  while ($rd.IsCompleted) {
    if ($rd.Result -eq $null) { exit }
    $wantProcs = $rd.Result -eq 'procs 1'; $rd = $sr.ReadLineAsync()
  }
  $o = @{}
  $d = Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name='_Total'"
  if ($d) { $o.io = @{ busy = $d.PercentDiskTime; read = $d.DiskReadBytesPersec; write = $d.DiskWriteBytesPersec } }
  $nets = @(Get-CimInstance Win32_PerfFormattedData_Tcpip_NetworkInterface)
  if ($nets.Count) { $o.net = @{ rx = ($nets | Measure-Object BytesReceivedPersec -Sum).Sum; tx = ($nets | Measure-Object BytesSentPersec -Sum).Sum } }
  $o.gpu = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Where-Object { $_.UtilizationPercentage -gt 0 } | ForEach-Object { @{ n = $_.Name; u = $_.UtilizationPercentage } })
  $o.gmem = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory | ForEach-Object { @{ n = $_.Name; d = $_.DedicatedUsage } })
  $o.temps = @(Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation | ForEach-Object { @{ n = $_.Name; c = [math]::Round($_.HighPrecisionTemperature / 10 - 273.15, 1) } })
  $cp = Get-CimInstance Win32_Processor | Select-Object -First 1
  $o.cpu = @{ name = $ci.Name; clock = $cp.CurrentClockSpeed; max = $ci.MaxClockSpeed; cores = $ci.NumberOfCores; threads = $ci.NumberOfLogicalProcessors }
  if ($wantProcs -and $n % 2 -eq 0) {
    $o.procs = @(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.Name -ne '_Total' -and $_.Name -ne 'Idle' } | Group-Object { $_.Name -replace '#\d+$', '' } | ForEach-Object { @{ n = $_.Name; c = ($_.Group | Measure-Object PercentProcessorTime -Sum).Sum; m = ($_.Group | Measure-Object WorkingSetPrivate -Sum).Sum; k = $_.Count } })
  }
  if ($n % 5 -eq 0) {
    $o.vols = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { @{ id = $_.DeviceID; label = $_.VolumeName; size = $_.Size; free = $_.FreeSpace; fs = $_.FileSystem } })
    $o.gpus = $gpus
  }
  $n++
  [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 6))
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 1000
}
`;

const NVIDIA = [
  'nvidia-smi',
  path.join(process.env.windir || 'C:\\Windows', 'System32', 'nvidia-smi.exe'),
  path.join(process.env.ProgramFiles || 'C:\\Program Files', 'NVIDIA Corporation', 'NVSMI', 'nvidia-smi.exe'),
];

const num = (x) => { const n = parseFloat(x); return Number.isFinite(n) ? n : null; };

class Stats {
  constructor(dataDir) { this.dataDir = dataDir; this.timer = null; this.ps = null; this.data = {}; this.nv = null; this.nvBusy = false; this.lhm = null; this.tickN = 0; this.nvBin = null; this.procs = false; }

  start(emit) {
    if (this.timer) return;
    this.emit = emit; this.prev = os.cpus(); this.tickN = 0;
    this.spawnPS();
    this.timer = setInterval(() => this.tick(), 1000);
    this.tick();
  }

  stop() {
    clearInterval(this.timer); this.timer = null; clearTimeout(this.retry);
    if (this.ps) { try { this.ps.kill(); } catch { /* già chiuso */ } this.ps = null; }
  }

  // l'elenco dei processi è la parte più pesante: si chiede solo con la scheda Sistema aperta
  setProcs(on) {
    this.procs = on;
    if (!on) delete this.data.procs;
    if (this.ps) this.ps.stdin.write(`procs ${on ? 1 : 0}\n`);
  }

  spawnPS() {
    const dir = path.join(this.dataDir, 'tools'); fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'stats.ps1'); fs.writeFileSync(file, '\ufeff' + PS_SCRIPT, 'utf8');
    const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    this.ps = c; let buf = '';
    c.stdin.on('error', () => {});
    c.stdin.write(`procs ${this.procs ? 1 : 0}\n`);
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        try { this.data = { ...this.data, ...JSON.parse(line) }; } catch { /* riga incompleta */ }
      }
    });
    const gone = () => {
      if (this.ps !== c) return; // fermato da stop()
      this.ps = null; this.data = {};
      this.retry = setTimeout(() => this.spawnPS(), 3000);
    };
    c.on('exit', gone); c.on('error', gone);
  }

  queryNvidia() {
    if (this.nvBusy || this.nvBin === false) return;
    this.nvBusy = true;
    const args = ['--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total,power.draw,fan.speed,clocks.gr', '--format=csv,noheader,nounits'];
    const tryBin = (list) => {
      if (!list.length) { this.nvBin = false; this.nvBusy = false; return; }
      execFile(this.nvBin || list[0], args, { windowsHide: true, timeout: 2500 }, (e, out) => {
        if (e) {
          if (this.nvBin) { this.nvBusy = false; return; } // già trovato: un singolo timeout non lo spegne per sempre
          return tryBin(list.slice(1));
        }
        this.nvBin = this.nvBin || list[0];
        const p = out.trim().split(/\r?\n/)[0].split(',').map((s) => s.trim());
        this.nv = { name: p[0], util: num(p[1]), temp: num(p[2]), memUsed: num(p[3]) * 1048576, memTotal: num(p[4]) * 1048576, power: num(p[5]), fan: num(p[6]), clock: num(p[7]) };
        this.nvBusy = false;
      });
    };
    tryBin(this.nvBin ? [this.nvBin] : NVIDIA);
  }

  queryLhm() {
    const req = http.get({ host: '127.0.0.1', port: 8085, path: '/data.json', timeout: 600 }, (r) => {
      let b = ''; r.setEncoding('utf8'); r.on('data', (d) => { b += d; });
      r.on('end', () => {
        try {
          const temps = [];
          const walk = (n, trail) => {
            const t = trail.concat(n.Text || '');
            if (n.Value && /°C/.test(n.Value)) temps.push({ path: t.join(' / '), text: n.Text, c: num(n.Value.replace(',', '.')) });
            (n.Children || []).forEach((c) => walk(c, t));
          };
          walk(JSON.parse(b), []);
          const pick = (re, pref) => {
            const l = temps.filter((x) => re.test(x.path) && x.c != null);
            return (l.find((x) => pref.test(x.text)) || l.sort((a, b2) => b2.c - a.c)[0] || {}).c ?? null;
          };
          this.lhm = { cpu: pick(/cpu|ryzen|intel core/i, /package|tctl|tdie/i), gpu: pick(/gpu|nvidia|radeon|geforce|arc/i, /gpu core|hot spot/i), at: Date.now() };
        } catch { this.lhm = null; }
      });
    });
    req.on('error', () => { this.lhm = null; });
    req.on('timeout', () => req.destroy());
  }

  gpuFromWindows() {
    const d = this.data; const eng = {};
    for (const e of d.gpu || []) {
      const m = /luid_(0x[0-9a-f]+_0x[0-9a-f]+).*engtype_(\w+)/i.exec(e.n || ''); if (!m) continue;
      const k = m[1]; eng[k] = eng[k] || {}; eng[k][m[2]] = (eng[k][m[2]] || 0) + (e.u || 0);
    }
    const util = {}; for (const [k, v] of Object.entries(eng)) util[k] = Math.min(100, Math.max(...Object.values(v)));
    const mem = {};
    for (const g of d.gmem || []) { const m = /luid_(0x[0-9a-f]+_0x[0-9a-f]+)/i.exec(g.n || ''); if (m) mem[m[1]] = Math.max(mem[m[1]] || 0, g.d || 0); }
    const keys = Object.keys(mem); if (!keys.length && !Object.keys(util).length) return null;
    const best = keys.sort((a, b2) => (mem[b2] || 0) - (mem[a] || 0))[0] || Object.keys(util)[0];
    const adapters = (d.gpus || []).filter((g) => !/basic|remote|virtual/i.test(g.n || '')).sort((a, b2) => (b2.v || 0) - (a.v || 0));
    const a = adapters[0] || {};
    return { name: a.n || 'GPU', util: util[best] ?? 0, temp: null, memUsed: mem[best] ?? null, memTotal: a.v || null, power: null, fan: null, source: 'windows' };
  }

  tick() {
    this.tickN++;
    const cur = os.cpus(); const cores = cur.map((c, i) => {
      const p = this.prev[i] || c; const t = (x) => Object.values(x.times).reduce((s, y) => s + y, 0);
      const dt = t(c) - t(p); const di = c.times.idle - p.times.idle;
      return dt > 0 ? Math.round((1 - di / dt) * 1000) / 10 : 0;
    });
    this.prev = cur;
    const total = cores.length ? Math.round((cores.reduce((s, x) => s + x, 0) / cores.length) * 10) / 10 : 0;
    if (this.tickN % 2 === 0) this.queryNvidia();
    if (this.tickN % 3 === 1) this.queryLhm();
    const d = this.data; const zones = d.temps || [];
    const lhm = this.lhm;
    let gpu = this.gpuFromWindows();
    if (this.nv) gpu = { ...(gpu || {}), ...this.nv, source: 'nvidia-smi' };
    if (gpu && lhm && lhm.gpu != null && gpu.temp == null) gpu.temp = lhm.gpu;
    const cpu = d.cpu || {};
    this.emit('stats', {
      cpu: { total, cores, name: cpu.name || cur[0]?.model, clock: cpu.clock || cur[0]?.speed, max: cpu.max, cores_n: cpu.cores, threads: cpu.threads || cur.length, temp: lhm && lhm.cpu != null ? lhm.cpu : null, tempSource: lhm && lhm.cpu != null ? 'LibreHardwareMonitor' : null },
      mem: { total: os.totalmem(), used: os.totalmem() - os.freemem() },
      gpu, procs: (this.procs && d.procs) || null, io: d.io || null, net: d.net || null, vols: d.vols || [], zones,
      sys: { host: os.hostname(), os: `${os.type()} ${os.release()}`, arch: os.arch(), uptime: os.uptime() },
      lhm: !!lhm,
    });
  }
}

module.exports = Stats;
