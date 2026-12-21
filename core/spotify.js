// Spotify (app desktop): brano in riproduzione e controlli tramite le sessioni multimediali di Windows (SMTC).
// Nessun login né API key: legge la sessione "Spotify" già attiva nel sistema.
const path = require('path');
const ps = require('./ps');

const PS = String.raw`Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + "`" + String.raw`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $null = $t.Wait(-1); $t.Result }
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
New-Item -ItemType Directory -Force $cacheDir | Out-Null
$lastKey = ''; $cover = ''; $n = 0; $cmd = ''; $wait = 0
function Find-Session { foreach ($s in $mgr.GetSessions()) { if ($s.SourceAppUserModelId -match 'spotify') { return $s } } return $null }
while (-not $q.IsCompleted) {
  while ($q.TryTake([ref]$cmd, $wait)) {
    $wait = 0; $s = Find-Session
    if ($s) {
      switch ($cmd) {
        'toggle' { $null = Await ($s.TryTogglePlayPauseAsync()) ([bool]) }
        'next' { $null = Await ($s.TrySkipNextAsync()) ([bool]) }
        'prev' { $null = Await ($s.TrySkipPreviousAsync()) ([bool]) }
      }
    }
  }
  $s = Find-Session
  if (-not $s) { Send '{"app":false}' }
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
    Send ($o | ConvertTo-Json -Compress)
  }
  $wait = 700
}
`;

class Spotify {
  constructor(dataDir) { this.cache = path.join(dataDir, 'cache'); this.on = false; this.last = { app: false }; }
  start(emit) {
    const show = (s) => { this.last = s; emit('spotify', s); };
    if (this.on) return show(this.last);
    this.on = true;
    ps.open('spotify', () => `$cacheDir = '${this.cache.replace(/'/g, "''")}'\n${PS}`, (line) => { try { show(JSON.parse(line)); } catch { /* riga incompleta */ } }, () => show({ app: false }));
  }
  cmd(name) { if (['toggle', 'next', 'prev'].includes(name)) ps.send('spotify', name); }
}
module.exports = Spotify;
