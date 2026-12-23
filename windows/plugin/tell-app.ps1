# The Windows version of claude-plugin/hooks/tell-app.sh: tells the 3D Viewainius app on this computer (127.0.0.1 only)
# what Claude Code is doing. Passes on ONLY the fields named below and the id of the Claude Code process.
# Your messages, and what tools read or wrote, are never sent.
#   tell-app.ps1 hook  [port]   a message was sent: prints the marks, napkin and dropped files the app holds for Claude
#   tell-app.ps1 event [port]   session started or ended, a tool finished, Claude finished, failed or is waiting
param([string]$route, [int]$port = 7733)
try {
  $utf8 = New-Object System.Text.UTF8Encoding $false
  $in = (New-Object System.IO.StreamReader ([Console]::OpenStandardInput()), $utf8).ReadToEnd() | ConvertFrom-Json
  $body = @{}
  foreach ($k in 'session_id', 'cwd', 'hook_event_name', 'model', 'tool_name') { if ($in.$k -is [string]) { $body[$k] = $in.$k } }
  if ($in.hook_event_name -eq 'StopFailure' -and $in.error -is [string]) { $body['error'] = $in.error }   # a failed tool's error text can hold file contents
  # the Claude Code process this hook runs under, so the app can tell when a session is gone without saying so
  $p = $PID
  for ($i = 0; $i -lt 8 -and $p; $i++) {
    $w = Get-CimInstance Win32_Process -Filter "ProcessId=$p" -Property Name, ParentProcessId; if (-not $w) { break }
    if ($w.Name -eq 'claude.exe') { $body['pid'] = "$p"; break }
    $p = $w.ParentProcessId
  }
  $path = if ($route -eq 'hook') { 'api/hook?v=2' } else { 'api/claude/event' }
  $r = [System.Net.HttpWebRequest]::Create("http://127.0.0.1:$port/$path"); $r.Method = 'POST'; $r.Proxy = $null; $r.Timeout = 2000; $r.ServicePoint.Expect100Continue = $false
  $bytes = $utf8.GetBytes((ConvertTo-Json -Compress $body)); $r.ContentLength = $bytes.Length
  $s = $r.GetRequestStream(); $s.Write($bytes, 0, $bytes.Length); $s.Close()
  $answer = $r.GetResponse(); if ($route -eq 'hook') { $answer.GetResponseStream().CopyTo([Console]::OpenStandardOutput()) }; $answer.Close()
} catch { }   # the app is closed: nothing to tell
exit 0
