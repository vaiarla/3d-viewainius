#!/bin/sh
# Connects Claude Code to the 3D Viewainius app on this Mac (127.0.0.1 only).
# Claude Code starts this script and writes one JSON-RPC message per line; each line goes to the app unchanged,
# and the app's answer comes back as one line. The tools themselves are in the app (app/mcp.mjs), not here.
# With the app closed, the first two questions (who are you, which tools) are answered from the two .json files beside
# this script, so the tools are there when the app opens later; app/test/plugin.test.mjs keeps them equal to the app's.
#   bridge.sh [port]
port="${1:-7733}"; self="$0"
[ "$OS" = Windows_NT ] && self=$(printf '%s' "$0" | tr '\\' /)   # Git Bash gets a path with backslashes
here="${self%/*}"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/viewainius-bridge.XXXXXX") || exit 1
# stopped by Claude Code: end the calls that still run (each notes its process id in a .call file), leave no files
trap 'calls=$(cat "$tmp"/*.call 2>/dev/null); rm -rf "$tmp"; [ -n "$calls" ] && kill $calls 2>/dev/null; exit 0' TERM INT HUP
trap 'rm -rf "$tmp"' EXIT
trap '' PIPE

say() {   # one answer at a time: calls run side by side, and long answers must not mix
  while ! mkdir "$tmp/lock" 2>/dev/null; do [ -d "$tmp" ] || return; sleep 0.05; done
  printf '%s\n' "$1" 2>/dev/null; rmdir "$tmp/lock" 2>/dev/null
}
pass_on() {
  # no short time limit: "open" waits for a build, and an import can take minutes
  printf '%s' "$1" > "$tmp/$2.in"
  curl -sf --noproxy '*' --connect-timeout 2 -m 600 -H 'content-type: application/json' --data-binary "@$tmp/$2.in" -o "$tmp/$2.out" "http://127.0.0.1:$port/mcp" 2>/dev/null &
  call=$!; echo $call > "$tmp/$2.call"
  if wait $call; then
    answer=$(cat "$tmp/$2.out" 2>/dev/null); rm -f "$tmp/$2".*
    [ -n "$answer" ] && say "$answer"   # a notification has no answer
    return
  fi
  [ -d "$tmp" ] || return   # stopped meanwhile
  rm -f "$tmp/$2".*
  # The app did not answer. A request gets an answer with its own id (the last "id" in the line); a notification gets nothing.
  id=$(printf '%s' "$1" | grep -oE '"id" *: *("([^"\\]|\\.)*"|-?[0-9]+)' | tail -1 | sed -E 's/^"id" *: *//')
  [ -n "$id" ] || return
  case "$1" in
    *'"method":"initialize"'*) say "{\"jsonrpc\":\"2.0\",\"id\":$id,\"result\":$(cat "$here/initialize.json")}" ;;
    *'"method":"tools/list"'*) say "{\"jsonrpc\":\"2.0\",\"id\":$id,\"result\":$(cat "$here/tools.json")}" ;;
    *) say "{\"jsonrpc\":\"2.0\",\"id\":$id,\"error\":{\"code\":-32000,\"message\":\"The 3D Viewainius app does not answer. Ask the user to open it (free, for Mac: https://viewainius.com), then try again.\"}}" ;;
  esac
}

n=0
while IFS= read -r line || [ -n "$line" ]; do
  [ -n "$line" ] || continue
  n=$((n + 1)); (trap - EXIT; pass_on "$line" "$n") &
done
wait
