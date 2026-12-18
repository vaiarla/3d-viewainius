# 3D Viewainius: app icon package

Icon: **Terminal Stripe**. A dark `>_` terminal prompt with five 70s racing stripes curving around it, on cream.

## For Claude CLI

Copy this folder into the repo (for example `assets/icon/`), then tell Claude:

> Wire up the app icon from `assets/icon/` using its README. Detect the framework (Electron, Tauri, plain web) and use the matching files below. Don't edit the icon files.

## Which file goes where

| Target | File | Notes |
|---|---|---|
| **Master source** | `svg/icon.svg` | Full-bleed square, no corners. Edit this one and re-export everything else from it. |
| Dark variant | `svg/icon-dark.svg` | Same design on dark brown, with a yellow prompt. |
| **macOS app (.icns)** | `macos/icon.icns` | Uses Apple's macOS icon template: the body is 824 px inside a 1024 px canvas, with corners and shadow already applied. |
| macOS, Xcode / Icon Composer | `icon-composer-layers/*.svg` | Background, stripes and prompt as separate layers, for the Liquid Glass effect. |
| iOS / visionOS / App Store | `png/full-bleed/icon-1024.png` | The system adds the corner mask, so this file has none. |
| **Windows** | `windows/icon.ico` | Contains 16, 32, 48, 64, 128 and 256 px. |
| Linux | `png/rounded/icon-{16…1024}.png` | Install into `hicolor/<size>x<size>/apps/`. |
| **Web / favicon** | `web/favicon.svg`, `web/favicon.ico` | |
| iOS home screen (web) | `web/apple-touch-icon.png` | 180 px, full-bleed. |
| PWA | `web/site.webmanifest`, `web/icon-192.png`, `web/icon-512.png`, `web/icon-maskable-512.png` | |

### Electron (electron-builder)
```json
"build": {
  "mac":   { "icon": "assets/icon/macos/icon.icns" },
  "win":   { "icon": "assets/icon/windows/icon.ico" },
  "linux": { "icon": "assets/icon/png/rounded" }
}
```
Dock icon while running in development: `app.dock.setIcon('assets/icon/macos/png/icon-512.png')`.

### Tauri
```
npx tauri icon assets/icon/png/full-bleed/icon-1024.png
```
Afterwards, replace `src-tauri/icons/icon.icns` with `macos/icon.icns`. Tauri's own generator doesn't add the macOS corners and shadow.

### Web
```html
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
```

## Colours

| Role | Hex |
|---|---|
| Background | `#F6EBD3` (dark variant: `#1E140D`) |
| Stripes, inner to outer | `#F4D35E` `#F2A541` `#E8692C` `#C1440E` `#7A2E1A` |
| Prompt `>_` | `#2B1B12` (dark variant: `#F4D35E`) |

## Rules
- Keep all text out of the icon. The app name goes next to it, never inside.
- At 16 px the prompt is only a few pixels wide. If the favicon or the Windows taskbar icon needs to read better, make a simplified small version (larger prompt, fewer stripes) rather than scaling the big one down.
- macOS 26 and later: an app built without an Icon Composer `.icon` file may get its icon drawn inside a grey square. For a native look, build a `.icon` file from `icon-composer-layers/` in Icon Composer, which comes with Xcode.
