// Draw a lettered badge on an app's icon and set it as the Finder icon of other apps.
// The icon is attached from outside the bundle's Contents, so the code signature is
// not touched. Called by scripts/ts/badged-claude-app.ts.
//
//   swift badge-icon.swift <icon-source-app> <text> <hex-colour> <target-app>...
import AppKit

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data("\(message)\n".utf8))
    exit(1)
}

let args = Array(CommandLine.arguments.dropFirst())
guard args.count >= 4, let hex = UInt32(args[2], radix: 16) else {
    fail("usage: badge-icon.swift <icon-source-app> <text> <hex-colour> <target-app>...")
}
let badgeColor = NSColor(
    deviceRed: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255,
    blue: CGFloat(hex & 0xff) / 255, alpha: 1)

let canvas = NSRect(x: 0, y: 0, width: 1024, height: 1024)
guard let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: 1024, pixelsHigh: 1024, bitsPerSample: 8,
        samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
        bytesPerRow: 0, bitsPerPixel: 0),
    let context = NSGraphicsContext(bitmapImageRep: rep)
else { fail("could not create the icon canvas") }
NSGraphicsContext.current = context
context.imageInterpolation = .high

// Keep everything inside the standard tile shape, or macOS puts the icon on a grey plate.
NSBezierPath(
    roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 185, yRadius: 185
).addClip()
NSWorkspace.shared.icon(forFile: args[0])
    .draw(in: canvas, from: .zero, operation: .sourceOver, fraction: 1)

// Badge: lower right, inside the tile, large enough to read at Dock size.
let diameter: CGFloat = 400, ring: CGFloat = 26
let badge = NSRect(x: 924 - diameter - 20, y: 120, width: diameter, height: diameter)
NSColor.white.setFill()
NSBezierPath(ovalIn: badge).fill()
badgeColor.setFill()
NSBezierPath(ovalIn: badge.insetBy(dx: ring, dy: ring)).fill()
let text = NSAttributedString(
    string: args[1],
    attributes: [
        .font: NSFont.systemFont(ofSize: args[1].count > 1 ? 190 : 265, weight: .heavy),
        .foregroundColor: NSColor.white,
    ])
let size = text.size()
text.draw(at: NSPoint(x: badge.midX - size.width / 2, y: badge.midY - size.height / 2))
context.flushGraphics()

let image = NSImage(size: canvas.size)
image.addRepresentation(rep)
for target in args.dropFirst(3) where !NSWorkspace.shared.setIcon(image, forFile: target, options: []) {
    fail("could not set the icon of \(target)")
}
