// Spotify (app desktop): brano in riproduzione e controlli tramite le sessioni multimediali di Windows (SMTC).
// Nessun login né API key: legge la sessione "Spotify" già attiva nel sistema.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PS = String.raw`$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + "`" + String.raw`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $null = $t.Wait(-1); $t.Result }
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$cacheDir = $args[0]; New-Item -ItemType Directory -Force $cacheDir | Out-Null
$sr = New-Object IO.StreamReader([Console]::OpenStandardInput())
$rd = $sr.ReadLineAsync()
$lastKey = ''; $cover = ''; $n = 0
function Find-Session { foreach ($s in $mgr.GetSessions()) { if ($s.SourceAppUserModelId -match 'spotify') { return $s } } return $null }
while ($true) {
  $s = Find-Session
  while ($rd.IsCompleted) {
    $cmd = $rd.Result; $rd = $sr.ReadLineAsync()
    if ($cmd -eq 'quit') { exit }
    if ($s) {
      switch ($cmd) {
        'toggle' { $null = Await ($s.TryTogglePlayPauseAsync()) ([bool]) }
        'next' { $null = Await ($s.TrySkipNextAsync()) ([bool]) }
        'prev' { $null = Await ($s.TrySkipPreviousAsync()) ([bool]) }
      }
    }
  }
  if (-not $s) { [Console]::Out.WriteLine('{"app":false}') }
  else {
    $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $pb = $s.GetPlaybackInfo(); $tl = $s.GetTimelineProperties()
    $key = $p.Title + '|' + $p.Artist
    if ($key -ne $lastKey) {
      $lastKey = $key; $cover = ''
      if ($p.Thumbnail) {
        $st = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($st) {
          $n++; $f = Join-Path $cacheDir ('spotify-' + $n + '.img')
          $m = [IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq "AsStreamForRead" -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1; $in = $m.Invoke($null, @($st)); $out = [IO.File]::Create($f); $in.CopyTo($out); $out.Close(); $in.Close()
          $cover = 'cache/spotify-' + $n + '.img'
          Get-ChildItem $cacheDir -Filter 'spotify-*.img' | Where-Object { $_.Name -ne ('spotify-' + $n + '.img') } | Remove-Item -Force
        }
      }
    }
    $o = @{ app = $true; title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle; status = [string]$pb.PlaybackStatus; pos = [math]::Round($tl.Position.TotalSeconds); dur = [math]::Round($tl.EndTime.TotalSeconds); cover = $cover }
    [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress))
  }
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 700
}
`;

class Spotify {
  constructor(dataDir) { this.dir = dataDir; this.ps = null; this.last = { app: false }; }
  start(emit) {
    if (this.ps) { emit('spotify', this.last); return; }
    const dir = path.join(this.dir, 'tools'); fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'spotify.ps1'); fs.writeFileSync(file, '﻿' + PS, 'utf8');
    const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file, path.join(this.dir, 'cache')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    this.ps = c; let buf = '';
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        try { this.last = JSON.parse(line); emit('spotify', this.last); } catch { /* riga parziale */ }
      }
    });
    const gone = () => {
      if (this.ps !== c) return; // fermato da stop()
      this.ps = null; this.last = { app: false }; emit('spotify', this.last);
      this.retry = setTimeout(() => this.start(emit), 3000);
    };
    c.on('exit', gone); c.on('error', gone);
    c.stdin.on('error', () => {});
  }
  cmd(name) { if (this.ps && ['toggle', 'next', 'prev'].includes(name)) this.ps.stdin.write(name + '\n'); }
  stop() { clearTimeout(this.retry); if (this.ps) { try { this.ps.stdin.write('quit\n'); this.ps.kill(); } catch { /* già chiuso */ } this.ps = null; } }
}
module.exports = Spotify;
