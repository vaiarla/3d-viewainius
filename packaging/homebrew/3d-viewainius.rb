# Homebrew cask for the future tap repo vaiarla/homebrew-tap (Casks/3d-viewainius.rb).
# Users then run: brew install --cask vaiarla/tap/3d-viewainius
# Needs a public download: a GitHub release of a public repo with the .dmg from mac/release.sh.
cask "3d-viewainius" do
  version "0.2.9"
  sha256 "76da1b7af760326de3045271642beccc4ab6be963cfdebfc051a62692a56d820"

  url "https://github.com/vaiarla/3d-viewainius/releases/download/v#{version}/3D-Viewainius-#{version}.dmg"
  name "3D Viewainius"
  desc "Live 3D preview for models drawn with Claude Code"
  homepage "https://github.com/vaiarla/3d-viewainius"

  depends_on arch: :arm64
  depends_on macos: ">= :ventura"

  app "3D Viewainius.app"

  # unsigned for now: Homebrew removes the quarantine flag only if the user asks (--no-quarantine)
  caveats <<~TXT
    3D Viewainius is not yet notarized by Apple. On first launch, if macOS blocks it, open
    System Settings > Privacy & Security and click "Open Anyway".
    Then click "Claude" in the app to connect Claude Code.
  TXT

  zap trash: [
    "~/Library/Application Support/3D Viewainius",
    "~/Library/Logs/3D Viewainius",
  ]
end
