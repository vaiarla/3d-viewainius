#!/bin/sh
# Tells the 3D Viewainius app on this Mac (127.0.0.1 only) what Claude Code is doing.
# Reads the hook's input and passes on ONLY: session id, folder, event name, model, error type.
# Your messages, and what tools read or wrote, are never sent: everything from the first of those fields on is cut off
# before the five are picked (Claude Code puts its own fields first; checked against 2.1.352).
#   tell-app.sh hook  [port]   a message was sent: prints the marks, napkin and dropped files the app holds for Claude
#   tell-app.sh event [port]   session started or ended, a tool finished, Claude finished, failed or is waiting
route="$1"; port="${2:-7733}"
body=$(sed -E 's/"(tool_input|tool_response|last_assistant_message|prompt|message|error_details)":.*//' \
  | grep -oE '"(session_id|cwd|hook_event_name|model|error)":"([^"\\]|\\.)*"' | awk -F: '!seen[$1]++' | paste -sd, -)
if [ "$route" = hook ]; then
  curl -s -m 2 --data-binary "{$body}" "http://127.0.0.1:$port/api/hook?v=2" 2>/dev/null
else
  curl -s -m 2 -o /dev/null --data-binary "{$body}" "http://127.0.0.1:$port/api/claude/event" 2>/dev/null
fi
exit 0
