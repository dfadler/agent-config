// Accessibility helper for demo-recording. demo.ts compiles and runs it; macOS only.
//   ax windows <pid>          one JSON line per window: id, bounds, onscreen
//   ax dump <pid>             labelled controls with their frames, one per line
//   ax frame <pid> <text>     JSON frame of the first control whose label contains <text>
//   ax click <pid> <text>     same, then a real click at its centre (the app must be frontmost)
// Frames are in points, relative to the window's top-left corner.
// Exit codes: 0 ok, 1 no matching control, 2 usage, 3 app not frontmost.
import AppKit
import ApplicationServices

func attr(_ e: AXUIElement, _ a: String) -> AnyObject? {
    var v: AnyObject?
    return AXUIElementCopyAttributeValue(e, a as CFString, &v) == .success ? v : nil
}
func str(_ e: AXUIElement, _ a: String) -> String { (attr(e, a) as? String) ?? "" }
func frame(_ e: AXUIElement) -> CGRect? {
    guard let p = attr(e, "AXPosition"), let s = attr(e, "AXSize") else { return nil }
    var pt = CGPoint.zero, sz = CGSize.zero
    AXValueGetValue(p as! AXValue, .cgPoint, &pt)
    AXValueGetValue(s as! AXValue, .cgSize, &sz)
    return CGRect(origin: pt, size: sz)
}
func label(_ e: AXUIElement) -> String {
    [str(e, "AXTitle"), str(e, "AXDescription"), (attr(e, "AXValue") as? String) ?? ""]
        .filter { !$0.isEmpty }.joined(separator: " | ")
}
func collect(_ e: AXUIElement, _ depth: Int, _ out: inout [AXUIElement]) {
    out.append(e)
    if depth > 60 { return }
    for c in (attr(e, "AXChildren") as? [AXUIElement]) ?? [] { collect(c, depth + 1, &out) }
}
func json(_ d: [String: Any]) -> String {
    String(data: try! JSONSerialization.data(withJSONObject: d, options: [.sortedKeys]), encoding: .utf8)!
}
func fail(_ message: String, _ code: Int32) -> Never {
    FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
    exit(code)
}

let args = CommandLine.arguments
guard args.count >= 3, let pid = Int32(args[2]) else { fail("usage: ax <windows|dump|frame|click> <pid> [text]", 2) }
let cmd = args[1]

if cmd == "windows" {
    let list = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as! [[String: Any]]
    for w in list where (w[kCGWindowOwnerPID as String] as? Int32) == pid && (w[kCGWindowLayer as String] as? Int) == 0 {
        let b = w[kCGWindowBounds as String] as! [String: CGFloat]
        if (b["Width"] ?? 0) < 200 { continue }
        print(json(["id": w[kCGWindowNumber as String] as! Int, "x": b["X"]!, "y": b["Y"]!, "w": b["Width"]!, "h": b["Height"]!,
                    "onscreen": (w[kCGWindowIsOnscreen as String] as? Bool) ?? false]))
    }
    exit(0)
}

let app = AXUIElementCreateApplication(pid)
// An Electron app builds its web accessibility tree only when asked.
AXUIElementSetAttributeValue(app, "AXManualAccessibility" as CFString, kCFBooleanTrue)

var all: [AXUIElement] = []
collect(app, 0, &all)
let windowFrame = ((attr(app, "AXWindows") as? [AXUIElement]) ?? []).first.flatMap(frame) ?? .zero

if cmd == "dump" {
    let roles: Set<String> = ["AXButton", "AXLink", "AXTextField", "AXTextArea", "AXMenuButton", "AXPopUpButton", "AXCheckBox", "AXRadioButton", "AXHeading", "AXTab"]
    func listed(_ e: AXUIElement) -> Bool { roles.contains(str(e, "AXRole")) && !label(e).isEmpty }
    // The web tree arrives some time after it is requested: look again for up to five seconds.
    for _ in 0..<10 where !all.contains(where: listed) {
        Thread.sleep(forTimeInterval: 0.5)
        all = []
        collect(app, 0, &all)
    }
    for e in all {
        let r = str(e, "AXRole"), l = label(e)
        guard roles.contains(r), !l.isEmpty, let f = frame(e), f.width > 0 else { continue }
        print(r, "|", l.prefix(70).replacingOccurrences(of: "\n", with: " "), "|", Int(f.minX - windowFrame.minX), Int(f.minY - windowFrame.minY), Int(f.width), Int(f.height))
    }
    exit(0)
}

guard cmd == "frame" || cmd == "click", args.count >= 4 else { fail("usage: ax <frame|click> <pid> <text>", 2) }
let want = args[3].lowercased()
let targets: Set<String> = ["AXButton", "AXLink", "AXMenuButton", "AXPopUpButton", "AXCheckBox", "AXRadioButton", "AXTab", "AXTextField", "AXTextArea"]
func find() -> AXUIElement? {
    all.first(where: { targets.contains(str($0, "AXRole")) && label($0).lowercased().contains(want) })
}
// The tree is built on request and changes after a click, so look again for up to three seconds.
var found = find()
for _ in 0..<6 where found == nil {
    Thread.sleep(forTimeInterval: 0.5)
    all = []
    collect(app, 0, &all)
    found = find()
}
guard let hit = found, let f = frame(hit) else { fail("no control matching \(args[3])", 1) }

print(json(["label": String(label(hit).prefix(70)), "role": str(hit, "AXRole"),
            "x": f.minX - windowFrame.minX, "y": f.minY - windowFrame.minY, "w": f.width, "h": f.height,
            "win_w": windowFrame.width, "win_h": windowFrame.height]))

if cmd == "click" {
    // A click lands on whatever is in front, so refuse unless that is the demo app.
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { fail("refusing to click: the demo app is not frontmost", 3) }
    let pt = CGPoint(x: f.midX, y: f.midY)
    let home = CGEvent(source: nil)!.location
    for type in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
        guard let ev = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: pt, mouseButton: .left) else { exit(1) }
        if type != .mouseMoved { ev.setIntegerValueField(.mouseEventClickState, value: 1) }
        ev.post(tap: .cghidEventTap)
        usleep(80_000)
    }
    CGWarpMouseCursorPosition(home)  // return the cursor to where the user had it
}
