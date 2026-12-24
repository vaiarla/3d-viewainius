#!/bin/zsh
# Builds a self-contained "3D Viewainius.app" and a .dmg in dist/ for other people (Apple Silicon).
# Unlike mac/build.sh (development: runs the code in this folder with the system's Node.js), the release app carries
#   Contents/Resources/app        the server, viewer and importers (with their node_modules)
#   Contents/Resources/node       Node.js (official nodejs.org build, checksum-verified)
#   Contents/Resources/assets     the icon package
#   Contents/Resources/.claude-plugin + claude-plugin   the Claude Code plugin the setup panel installs
# Run: ./mac/release.sh   (needs app/node_modules: run `npm install` in app/ first)
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(cat "$ROOT/VERSION")"
NODE_V=v26.15.0
DIST="$ROOT/dist"; APP="$DIST/3D Viewainius.app"; R="$APP/Contents/Resources"
CACHE="$HOME/Library/Caches/3d-viewainius-build"; mkdir -p "$CACHE"
[ -d "$ROOT/app/node_modules" ] || { echo "run npm install in app/ first"; exit 1; }

# Node.js: download once, verify against nodejs.org's published checksums
NT="node-$NODE_V-darwin-arm64.tar.gz"
if [ ! -f "$CACHE/$NT" ]; then
  curl -sfL -o "$CACHE/SHASUMS256.txt" "https://nodejs.org/dist/$NODE_V/SHASUMS256.txt"
  curl -sfL -o "$CACHE/$NT" "https://nodejs.org/dist/$NODE_V/$NT"
fi
(cd "$CACHE" && grep " $NT\$" SHASUMS256.txt | shasum -a 256 -c - >/dev/null) || { echo "Node.js checksum mismatch"; rm -f "$CACHE/$NT"; exit 1; }

rm -rf "$DIST"; mkdir -p "$APP/Contents/MacOS" "$R"
swiftc -O -target arm64-apple-macos13.0 -o "$APP/Contents/MacOS/3DViewainius" "$ROOT/mac/main.swift" -framework Cocoa -framework WebKit
APP_OUT="$APP" "$ROOT/mac/build.sh" --icons-only

# Three.js: only what the viewer loads (build/ and the add-ons), not its sources and example assets
rsync -a --exclude .DS_Store --exclude '/test' --exclude '/eslint.config.mjs' --exclude 'node_modules/three/src' --include 'node_modules/three/build/three.module.js' --include 'node_modules/three/build/three.core.js' --exclude 'node_modules/three/build/*' --include 'node_modules/three/examples/jsm/***' --exclude 'node_modules/three/examples/*' "$ROOT/app/" "$R/app/"
(cd "$R/app" && npm prune --omit=dev --silent)   # the linter and other development-only packages stay out of the app
rsync -a --exclude .DS_Store "$ROOT/assets/icon/" "$R/assets/icon/"
rsync -a "$ROOT/.claude-plugin/" "$R/.claude-plugin/"; rsync -a --exclude .DS_Store "$ROOT/claude-plugin/" "$R/claude-plugin/"
tar -xzf "$CACHE/$NT" -C "$CACHE" "node-$NODE_V-darwin-arm64/bin/node" "node-$NODE_V-darwin-arm64/LICENSE"
cp "$CACHE/node-$NODE_V-darwin-arm64/bin/node" "$R/node"; cp "$CACHE/node-$NODE_V-darwin-arm64/LICENSE" "$R/node-LICENSE.txt"
cp "$ROOT/VERSION" "$R/VERSION"
cp "$ROOT/LICENSE" "$R/LICENSE.txt" 2>/dev/null || true

cat > "$APP/Contents/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>3D Viewainius</string>
<key>CFBundleDisplayName</key><string>3D Viewainius</string>
<key>CFBundleIdentifier</key><string>com.viewainius.app</string>
<key>CFBundleExecutable</key><string>3DViewainius</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundleIconName</key><string>AppIcon</string>
<key>CFBundleShortVersionString</key><string>$VERSION</string>
<key>CFBundleVersion</key><string>$VERSION</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSArchitecturePriority</key><array><string>arm64</string></array>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PL
# ad-hoc signature (no Apple Developer account yet): people confirm once in System Settings > Privacy & Security
codesign --force -s - "$APP"

# .dmg with the usual drag-to-Applications layout, plus first-launch help (mac/dmg/): the app is not notarized,
# so macOS blocks it once, before any of the app's own code can explain why
STAGE="$(mktemp -d)"; cp -R "$APP" "$STAGE/"; ln -s /Applications "$STAGE/Applications"; cp "$ROOT/mac/dmg/"* "$STAGE/"
T="$(mktemp -d)"; swiftc -O -o "$T/shortcut-icon" "$ROOT/mac/shortcut-icon.swift" && "$T/shortcut-icon" "$STAGE/Open Privacy & Security.inetloc"; rm -rf "$T"
DMG="$DIST/3D-Viewainius-$VERSION.dmg"
hdiutil create -volname "3D Viewainius" -srcfolder "$STAGE" -format UDZO -ov "$DMG"; rm -rf "$STAGE"
shasum -a 256 "$DMG" | tee "$DMG.sha256"
# the same .dmg under a name without the version: attach both to the GitHub release, so that
# https://github.com/vaiarla/3d-viewainius/releases/latest/download/3D-Viewainius.dmg is always the newest one
cp "$DMG" "$DIST/3D-Viewainius.dmg"; cmp "$DMG" "$DIST/3D-Viewainius.dmg"
"$ROOT/mac/check-dmg.sh" "$DMG" "$VERSION" "$APP"   # stops here when the image does not open or its app does not start
du -sh "$APP" "$DMG"
# keep the Homebrew cask in step with this .dmg (copy it to the tap repo when publishing)
CASK="$ROOT/packaging/homebrew/3d-viewainius.rb"
sed -i '' -e "s/^  version \".*\"/  version \"$VERSION\"/" -e "s/^  sha256 \".*\"/  sha256 \"$(cut -d' ' -f1 "$DMG.sha256")\"/" "$CASK"
