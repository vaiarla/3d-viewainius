#!/bin/sh
# Tells the 3D Viewainius app on this Mac (127.0.0.1 only) what Claude Code is doing.
# Reads the hook's input and passes on ONLY: session id, folder, event name, model, tool name, the reason for a stop
# (StopFailure only: a failed tool's error text can hold file contents) and the id of the Claude Code process.
# Your messages, and what tools read or wrote, are never sent: everything from the first of those fields on is cut off
# before these are picked (Claude Code puts its own fields first; checked against 2.1.352).
#   tell-app.sh hook  [port]   a message was sent: prints the marks, napkin and dropped files the app holds for Claude
#   tell-app.sh event [port]   session started or ended, a tool finished, Claude finished, failed or is waiting
route="$1"; port="${2:-7733}"
body=$(sed -E 's/"(tool_input|tool_response|last_assistant_message|prompt|message|error_details)":.*//' \
  | grep -oE '"(session_id|cwd|hook_event_name|model|tool_name|error)":"([^"\\]|\\.)*"' | awk -F: '!seen[$1]++' | paste -sd, -)
case "$body" in *'"hook_event_name":"StopFailure"'*) ;; *) body=$(printf '%s' "$body" | sed -E 's/(^|,)"error":"([^"\\]|\\.)*"//; s/^,//') ;; esac
# the Claude Code process this hook runs under, so the app can tell when a session is gone without saying so
p=$PPID; i=0; pid=""
while [ -n "$p" ] && [ "$p" != 1 ] && [ $i -lt 8 ]; do
  case "$(basename "$(ps -o comm= -p "$p" 2>/dev/null)")" in claude) pid=$p; break ;; esac
  p=$(ps -o ppid= -p "$p" 2>/dev/null | tr -d ' '); i=$((i + 1))
done
[ -n "$pid" ] && body="${body:+$body,}\"pid\":\"$pid\""
if [ "$route" = hook ]; then
  curl -s -m 2 --data-binary "{$body}" "http://127.0.0.1:$port/api/hook?v=2" 2>/dev/null
else
  curl -s -m 2 -o /dev/null --data-binary "{$body}" "http://127.0.0.1:$port/api/claude/event" 2>/dev/null
fi
exit 0
