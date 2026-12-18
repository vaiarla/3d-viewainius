// Gives the settings shortcut in the .dmg its own icon (a padlock in the app's colours) and hides its file extension.
// mac/release.sh compiles it and runs: shortcut-icon <file>. The icon is drawn here, so no artwork is borrowed.
import AppKit
let file = CommandLine.arguments[1], S: CGFloat = 512
let img = NSImage(size: NSSize(width: S, height: S), flipped: false) { _ in
  let cream = NSColor(srgbRed: 0.965, green: 0.922, blue: 0.827, alpha: 1), dark = NSColor(srgbRed: 0.169, green: 0.106, blue: 0.071, alpha: 1)
  let rust = NSColor(srgbRed: 0.757, green: 0.267, blue: 0.055, alpha: 1)
  cream.setFill(); NSBezierPath(roundedRect: NSRect(x: 51, y: 51, width: 410, height: 410), xRadius: 92, yRadius: 92).fill()
  let shackle = NSBezierPath(); shackle.lineWidth = 34; shackle.lineCapStyle = .round            // the loop of the padlock
  shackle.move(to: NSPoint(x: 196, y: 262)); shackle.line(to: NSPoint(x: 196, y: 322))
  shackle.appendArc(withCenter: NSPoint(x: 256, y: 322), radius: 60, startAngle: 180, endAngle: 0, clockwise: true)
  shackle.line(to: NSPoint(x: 316, y: 262)); dark.setStroke(); shackle.stroke()
  rust.setFill(); NSBezierPath(roundedRect: NSRect(x: 156, y: 122, width: 200, height: 156), xRadius: 30, yRadius: 30).fill()   // the body
  cream.setFill(); NSBezierPath(ovalIn: NSRect(x: 236, y: 196, width: 40, height: 40)).fill()                                   // keyhole
  NSBezierPath(roundedRect: NSRect(x: 247, y: 158, width: 18, height: 52), xRadius: 9, yRadius: 9).fill()
  return true
}
guard NSWorkspace.shared.setIcon(img, forFile: file, options: []) else { FileHandle.standardError.write("could not set the icon\n".data(using: .utf8)!); exit(1) }
try! FileManager.default.setAttributes([.extensionHidden: true], ofItemAtPath: file)
