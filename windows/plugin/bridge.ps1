# The Windows version of claude-plugin/mcp/bridge.sh: connects Claude Code to the 3D Viewainius app on this computer (127.0.0.1 only).
# Claude Code starts this script and writes one JSON-RPC message per line; each line goes to the app unchanged,
# and the app's answer comes back as one line. The tools themselves are in the app (app/mcp.mjs), not here.
# With the app closed, the first two questions (who are you, which tools) are answered from the two .json files beside
# this script, so the tools are there when the app opens later.
#   bridge.ps1 [port]
param([int]$port = 7733)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http
$utf8 = New-Object System.Text.UTF8Encoding $false
$in = New-Object System.IO.StreamReader ([Console]::OpenStandardInput()), $utf8
$out = [Console]::OpenStandardOutput()
[System.Net.ServicePointManager]::DefaultConnectionLimit = 50   # the default of 2 would let two slow calls hold up all others
[System.Net.ServicePointManager]::Expect100Continue = $false
$handler = New-Object System.Net.Http.HttpClientHandler; $handler.UseProxy = $false
$http = New-Object System.Net.Http.HttpClient $handler
$http.DefaultRequestHeaders.ConnectionClose = $true   # a new connection for each call: a kept one can be closed by the app just as a call goes out
$http.Timeout = [TimeSpan]::FromMinutes(10)   # "open" waits for a build, and an import can take minutes

function Say([string]$text) { $b = $utf8.GetBytes($text + "`n"); $out.Write($b, 0, $b.Length); $out.Flush() }
function Offline([string]$line) {
  # A request gets an answer with its own id (written back as it came); a notification gets nothing.
  $m = $line | ConvertFrom-Json
  if (-not ($m.PSObject.Properties.Name -contains 'id')) { return }
  $id = ConvertTo-Json -Compress $m.id
  $file = @{ 'initialize' = 'initialize.json'; 'tools/list' = 'tools.json' }[[string]$m.method]
  if ($file) { Say ('{"jsonrpc":"2.0","id":' + $id + ',"result":' + [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot $file), $utf8).Trim() + '}') }
  else { Say ('{"jsonrpc":"2.0","id":' + $id + ',"error":{"code":-32000,"message":"The 3D Viewainius app does not answer. Ask the user to open it (free: https://viewainius.com), then try again."}}') }
}

$calls = New-Object System.Collections.ArrayList   # calls run side by side; answers are written one at a time, here
$read = $in.ReadLineAsync()
while ($read -or $calls.Count) {
  $tasks = @(); if ($read) { $tasks += $read }; foreach ($c in $calls) { $tasks += $c.task }
  [void][System.Threading.Tasks.Task]::WaitAny([System.Threading.Tasks.Task[]]$tasks)
  if ($read -and $read.IsCompleted) {
    $line = if ($read.IsFaulted) { $null } else { $read.Result }
    if ($null -eq $line) { $read = $null }
    else {
      if ($line.Trim()) {
        $body = New-Object System.Net.Http.StringContent $line, $utf8, 'application/json'
        [void]$calls.Add(@{ line = $line; task = $http.PostAsync("http://127.0.0.1:$port/mcp", $body) })   # done when the whole answer is here
      }
      $read = $in.ReadLineAsync()
    }
  }
  foreach ($c in @($calls | Where-Object { $_.task.IsCompleted })) {
    $calls.Remove($c)
    try {
      if ($c.task.IsFaulted -or $c.task.IsCanceled -or -not $c.task.Result.IsSuccessStatusCode) { Offline $c.line }
      else { $answer = $utf8.GetString($c.task.Result.Content.ReadAsByteArrayAsync().Result).Trim(); if ($answer) { Say $answer } }
    } catch { [Console]::Error.WriteLine($_.Exception.Message) }   # one bad message must not end the connection
  }
}
