#!/bin/sh
# Connects Claude Code to the 3D Viewainius app on this Mac (127.0.0.1 only).
# Claude Code starts this script and writes one JSON-RPC message per line; each line goes to the app unchanged,
# and the app's answer comes back as one line. The tools themselves are in the app (app/mcp.mjs), not here.
#   bridge.sh [port]
port="${1:-7733}"
while IFS= read -r line || [ -n "$line" ]; do
  [ -n "$line" ] || continue
  # no short time limit: "open" waits for a build, and an import can take minutes
  if answer=$(printf '%s' "$line" | curl -sf --noproxy '*' --connect-timeout 2 -m 600 -H 'content-type: application/json' --data-binary @- "http://127.0.0.1:$port/mcp" 2>/dev/null); then
    [ -n "$answer" ] && printf '%s\n' "$answer"   # a notification has no answer
    continue
  fi
  # The app did not answer. A request gets an error with its own id (the last "id" in the line); a notification gets nothing.
  id=$(printf '%s' "$line" | grep -oE '"id" *: *("([^"\\]|\\.)*"|-?[0-9]+)' | tail -1 | sed -E 's/^"id" *: *//')
  [ -n "$id" ] && printf '{"jsonrpc":"2.0","id":%s,"error":{"code":-32000,"message":"%s"}}\n' "$id" \
    "The 3D Viewainius app does not answer. Ask the user to open it (free, for Mac: https://viewainius.com), then try again. If the tools are missing, run /mcp to reconnect."
done
exit 0
