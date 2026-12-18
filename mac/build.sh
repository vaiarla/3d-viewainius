#!/bin/zsh
# Builds "3D Viewainius.app" next to this folder's parent. Run: ./mac/build.sh
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="${APP_OUT:-$ROOT/3D Viewainius.app}"   # mac/release.sh calls this with --icons-only for its own bundle
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
[ "$1" = --icons-only ] || swiftc -O -o "$APP/Contents/MacOS/3DViewainius" "$ROOT/mac/main.swift" -framework Cocoa -framework WebKit
# icon: the owner's icon package in assets/icon/ (do not edit those files; see its README)
cp "$ROOT/assets/icon/macos/icon.icns" "$APP/Contents/Resources/AppIcon.icns"
# The same icon with a light and a dark version, for macOS 26 and later: without it the system darkens the cream
# background by itself and the dark prompt disappears. mac/AppIcon.icon/icon.json says how the owner's layers are used.
if xcrun --find actool >/dev/null 2>&1; then
  I="$(mktemp -d)"; mkdir -p "$I/AppIcon.icon/Assets" "$I/out"; cp "$ROOT/mac/AppIcon.icon/icon.json" "$I/AppIcon.icon/"
  cp "$ROOT/assets/icon/icon-composer-layers/2-stripes.svg" "$I/AppIcon.icon/Assets/stripes.svg"
  cp "$ROOT/assets/icon/icon-composer-layers/3-prompt.svg" "$I/AppIcon.icon/Assets/prompt.svg"
  xcrun actool "$I/AppIcon.icon" --compile "$I/out" --app-icon AppIcon --platform macosx --minimum-deployment-target 13.0 \
    --output-partial-info-plist "$I/out/partial.plist" >/dev/null && cp "$I/out/Assets.car" "$APP/Contents/Resources/Assets.car"
  rm -rf "$I"
else echo "no actool (Xcode is not installed): the icon will have no dark version"; fi
# Dock icon follows light/dark mode while the app runs: the macOS template with the dark artwork swapped in
T="$(mktemp -d)"; swiftc -O -o "$T/render" "$ROOT/mac/render-icon.swift"
python3 - "$ROOT/assets/icon/svg" "$T/macos-dark.svg" <<'PY'
import re, sys
d = sys.argv[1]; tpl = open(f"{d}/icon-macos.svg").read(); dark = open(f"{d}/icon-dark.svg").read()
body = re.sub(r"<title>.*?</title>", "", dark.split(">", 1)[1].rsplit("</svg>", 1)[0], flags=re.S)
a = tpl.index('viewBox="0 0 300 300">') + len('viewBox="0 0 300 300">'); b = tpl.index("</svg></g>")
open(sys.argv[2], "w").write(tpl[:a] + body + tpl[b:])
PY
"$T/render" "$ROOT/assets/icon/svg/icon-macos.svg" "$APP/Contents/Resources/dock-light.png" 512
"$T/render" "$T/macos-dark.svg" "$APP/Contents/Resources/dock-dark.png" 512
rm -rf "$T"
[ "$1" = --icons-only ] && exit 0
# A development copy that runs beside an installed app: its own address, identity and name (see .viewainius-dev in app/paths.mjs)
SIDE="$(cat "$ROOT/.viewainius-dev" 2>/dev/null | tr -d '[:space:]')"
cat > "$APP/Contents/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>3D Viewainius${SIDE:+ (dev)}</string>
<key>CFBundleIdentifier</key><string>tech.goldingen.3dviewainius${SIDE:+.dev}</string>
<key>CFBundleExecutable</key><string>3DViewainius</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundleIconName</key><string>AppIcon</string>
<key>CFBundleShortVersionString</key><string>$(cat "$ROOT/VERSION")-dev</string>
<key>ViewerPort</key><integer>${SIDE:-7733}</integer>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
<key>ViewerRoot</key><string>$ROOT</string>
</dict></plist>
PL
codesign --force -s - "$APP" >/dev/null 2>&1 || true
echo "built: $APP"
