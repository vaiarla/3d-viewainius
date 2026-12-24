# Homebrew cask, published in the tap repo vaiarla/homebrew-tap (Casks/3d-viewainius.rb).
# mac/release.sh updates version and sha256 here; copy the file to the tap with each release.
# Users run: brew install --cask vaiarla/tap/3d-viewainius
cask "3d-viewainius" do
  version "0.2.28"
  sha256 "a4992eebbaa023d7b07b30d7284bff5d42d03e7583c01547d65b4d333ff0c277"

  url "https://github.com/vaiarla/3d-viewainius/releases/download/v#{version}/3D-Viewainius-#{version}.dmg"
  name "3D Viewainius"
  desc "Live 3D preview for models drawn with Claude Code"
  homepage "https://github.com/vaiarla/3d-viewainius"

  depends_on arch: :arm64
  depends_on macos: :ventura

  app "3D Viewainius.app"

  zap trash: [
    "~/Library/Application Support/3D Viewainius",
    "~/Library/Caches/com.viewainius.app",
    "~/Library/HTTPStorages/com.viewainius.app",
    "~/Library/Logs/3D Viewainius",
    "~/Library/Preferences/com.viewainius.app.plist",
    "~/Library/WebKit/com.viewainius.app",
  ]

  # not notarized yet: macOS asks once on first launch
  caveats <<~TXT
    3D Viewainius is not yet notarized by Apple. On first launch, if macOS blocks it, open
    System Settings > Privacy & Security and click "Open Anyway".
    Then click "Claude" in the app to connect Claude Code.
  TXT
end
