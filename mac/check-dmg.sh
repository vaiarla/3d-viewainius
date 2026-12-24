#!/bin/zsh
# Proves that a release .dmg works: macOS opens it, the app inside is complete, and its server starts and says its version.
# A matching checksum does not prove this: the published 0.2.28 image was damaged when it was made, without an error (BUG-022).
# Run: mac/check-dmg.sh <file.dmg> <version> [<the .app it was made from>]     exit 0 = good. Changes nothing outside a temporary folder.
set -u
DMG="$1"; WANT="$2"; SRC="${3:-}"; T="$(mktemp -d)"; M="$T/mnt"; PID=""; mkdir "$M" "$T/home"
done_() { [ -n "$PID" ] && kill "$PID" 2>/dev/null && wait "$PID" 2>/dev/null; [ -d "$M/3D Viewainius.app" ] && hdiutil detach "$M" -quiet -force; rmdir "$M" 2>/dev/null && rm -rf "$T"; }
trap done_ EXIT
fail() { echo "BAD .dmg: $1 ($DMG)" >&2; exit 1; }

hdiutil verify -quiet "$DMG" || fail "macOS does not accept the image"
hdiutil attach -quiet -nobrowse -readonly -mountpoint "$M" "$DMG" || fail "macOS cannot open it"
A="$M/3D Viewainius.app"; R="$A/Contents/Resources"
[ -L "$M/Applications" ] || fail "the Applications shortcut is missing"
codesign --verify --strict "$A" || fail "the app's signature does not match its files"
if [ -n "$SRC" ]; then diff -rq "$SRC" "$A" || fail "the app inside differs from the one it was made from"; fi
PORT=$((20000 + $$ % 20000))   # own home and workspace: must not touch the settings of whoever runs this
env -i HOME="$T/home" PATH=/usr/bin:/bin VIEWER_PORT=$PORT VIEWAINIUS_WORKSPACE="$T/home/ws" "$R/node" "$R/app/server.mjs" >"$T/home/log" 2>&1 & PID=$!
for _ in {1..100}; do INFO="$(curl -s -m 2 "http://127.0.0.1:$PORT/api/info")"; [ -n "$INFO" ] && break; kill -0 $PID 2>/dev/null || break; sleep 0.2; done
echo "$INFO" | grep -qF "$(basename "$T")/home/ws" || { cat "$T/home/log" >&2; fail "the server in the app did not start"; }   # another program may answer on this port
GOT="$(echo "$INFO" | sed -n 's/.*"version": *"\([^"]*\)".*/\1/p')"
[ "$GOT" = "$WANT" ] || { cat "$T/home/log" >&2; fail "the app inside says version '$GOT', expected '$WANT'"; }
echo "good .dmg: opens, and the app inside starts as $GOT ($DMG)"
