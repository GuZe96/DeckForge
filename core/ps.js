// One PowerShell for all helpers (keyboard, audio, stats, Spotify): a process each used to cost ~110 MB.
// Every helper runs in its own runspace, so a slow one does not stop the others.
// Lines to PowerShell: "id text" (command), "id !base64" (start the script), "id -" (stop it). From PowerShell: "id text".
// Inside a script: $q is the command queue (the helper ends with $q.IsCompleted), Send sends a line.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const HOST = String.raw`$ErrorActionPreference = 'SilentlyContinue'
$utf = New-Object Text.UTF8Encoding $false
[Console]::OutputEncoding = $utf
$in = New-Object IO.StreamReader([Console]::OpenStandardInput(), $utf)
$run = @{}; $old = New-Object Collections.ArrayList
while ($null -ne ($line = $in.ReadLine())) {
  $id, $text = $line -split ' ', 2
  $starts = $text.StartsWith('!')
  if (($starts -or $text -eq '-') -and $run[$id]) { $run[$id].q.CompleteAdding(); $null = $old.Add($run[$id]); $run.Remove($id) }
  if ($starts) {
    foreach ($o in @($old)) { if ($o.p.InvocationStateInfo.State -ne 'Running') { $o.p.Runspace.Dispose(); $o.p.Dispose(); $old.Remove($o) } }
    $q = New-Object 'Collections.Concurrent.BlockingCollection[string]'
    $p = [powershell]::Create()
    $p.Runspace.SessionStateProxy.SetVariable('q', $q)
    $null = $p.AddScript($utf.GetString([Convert]::FromBase64String($text.Substring(1))))
    $null = $p.BeginInvoke()
    $run[$id] = @{ p = $p; q = $q }
  } elseif ($run[$id]) { $run[$id].q.Add($text) }
}
[Environment]::Exit(0)
`;

let proc = null, retry = null;
const helpers = new Map(); // id -> { script(), onLine, onGone }
const api = { dir: path.join(os.tmpdir(), 'DeckForge'), open, send, close, dispose };

const write = (line) => { proc.stdin.write(line + '\n'); };
function begin(id) {
  const code = `$ErrorActionPreference = 'SilentlyContinue'\nfunction Send($s) { [Console]::Out.WriteLine("${id} $s") }\n${helpers.get(id).script()}`;
  write(`${id} !${Buffer.from(code).toString('base64')}`);
}

function connect() {
  clearTimeout(retry);
  fs.mkdirSync(api.dir, { recursive: true });
  const file = path.join(api.dir, 'helper.ps1'); fs.writeFileSync(file, '\ufeff' + HOST);
  const c = proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '';
  c.stdout.setEncoding('utf8');
  c.stdout.on('data', (d) => {
    const lines = (buf + d).split('\n'); buf = lines.pop();
    for (const line of lines) {
      const at = line.indexOf(' '), h = helpers.get(line.slice(0, at));
      if (h) h.onLine(line.slice(at + 1).trim());
    }
  });
  const gone = () => {
    if (proc !== c) return; // stopped by dispose()
    proc = null;
    if (helpers.size) retry = setTimeout(connect, 3000);
    for (const h of [...helpers.values()]) if (h.onGone) h.onGone();
  };
  c.on('exit', gone); c.on('error', gone); // without 'error' a failed start closes the app
  c.stdin.on('error', () => {});
  for (const id of helpers.keys()) begin(id);
}

// script: function that returns the text, called again when PowerShell has to be restarted
function open(id, script, onLine, onGone) {
  helpers.set(id, { script, onLine, onGone });
  if (proc) begin(id); else connect();
}
// false = PowerShell not available right now
function send(id, text) {
  if (!proc || !helpers.has(id)) return false;
  write(`${id} ${String(text).replace(/[\r\n]+/g, ' ')}`);
  return true;
}
function close(id) { if (helpers.delete(id) && proc) write(`${id} -`); }
function dispose() { clearTimeout(retry); helpers.clear(); const c = proc; proc = null; if (c) c.kill(); }

module.exports = api;
