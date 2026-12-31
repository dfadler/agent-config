// Accessibility helper for demo-recording. demo.ts compiles and runs it; macOS only.
//   ax windows <pid>                    one JSON line per window: id, bounds, onscreen
//   ax dump <pid> [window-id]           labelled controls with their frames, one per line
//   ax frame <pid> <text> [window-id]   JSON frame of the first control whose label contains <text>
//   ax target <pid> <text> [window-id]  frame of the control `click` would press (headings excluded)
//   ax click <pid> <text> [window-id]   that control's frame, then a real click at its centre
//                                       (the app must be frontmost)
// With a window id (from `ax windows`), only controls in that window are listed or matched;
// without one, the app's first window is used. Frames are in points, relative to that
// window's top-left corner.
// Exit codes: 0 ok, 1 no matching control, 2 usage, 3 app not frontmost, 4 ambiguous window.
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
func windowInfo(_ options: CGWindowListOption, _ id: CGWindowID) -> [[String: Any]] {
    (CGWindowListCopyWindowInfo(options, id) as? [[String: Any]]) ?? []
}
func bounds(_ w: [String: Any]) -> CGRect {
    let b = (w[kCGWindowBounds as String] as? [String: CGFloat]) ?? [:]
    return CGRect(x: b["X"] ?? 0, y: b["Y"] ?? 0, width: b["Width"] ?? 0, height: b["Height"] ?? 0)
}

let args = CommandLine.arguments
guard args.count >= 3, let pid = Int32(args[2]) else { fail("usage: ax <windows|dump|frame|target|click> <pid> [text] [window-id]", 2) }
let cmd = args[1]

if cmd == "windows" {
    for w in windowInfo([.optionAll], kCGNullWindowID) where (w[kCGWindowOwnerPID as String] as? Int32) == pid && (w[kCGWindowLayer as String] as? Int) == 0 {
        let b = bounds(w)
        if b.width < 200 { continue }
        print(json(["id": (w[kCGWindowNumber as String] as? Int) ?? 0, "x": b.minX, "y": b.minY, "w": b.width, "h": b.height,
                    "onscreen": (w[kCGWindowIsOnscreen as String] as? Bool) ?? false]))
    }
    exit(0)
}

let textCommand = cmd == "frame" || cmd == "target" || cmd == "click"
guard cmd == "dump" || textCommand, args.count >= (textCommand ? 4 : 3) else { fail("usage: ax <dump|frame|target|click> <pid> [text] [window-id]", 2) }
let windowArg = textCommand ? (args.count >= 5 ? args[4] : nil) : (args.count >= 4 ? args[3] : nil)
let windowId: CGWindowID? = windowArg.flatMap { CGWindowID($0) }
if windowArg != nil && windowId == nil { fail("window-id must be a number", 2) }

let app = AXUIElementCreateApplication(pid)
// An Electron app builds its web accessibility tree only when asked.
AXUIElementSetAttributeValue(app, "AXManualAccessibility" as CFString, kCFBooleanTrue)

/// The accessibility window to work in: the one whose frame matches the given window id's
/// bounds, or the app's first window when no id was given.
func targetWindow() -> (element: AXUIElement, frame: CGRect)? {
    let windows = ((attr(app, "AXWindows") as? [AXUIElement]) ?? []).compactMap { w in frame(w).map { (element: w, frame: $0) } }
    guard let id = windowId else { return windows.first }
    guard let want = windowInfo([.optionIncludingWindow], id).first.map(bounds) else { return nil }
    let matches = windows.filter { w in
        abs(w.frame.minX - want.minX) <= 2 && abs(w.frame.minY - want.minY) <= 2
            && abs(w.frame.width - want.width) <= 2 && abs(w.frame.height - want.height) <= 2
    }
    // Windows are matched by bounds, so two in the same place cannot be told apart: refuse.
    if matches.count > 1 { fail("two windows share the recorded window's position and size; move or close one", 4) }
    return matches.first
}
/// The target window and every element in it. The tree is built on request and changes
/// after a click, so callers look again for a few seconds before giving up.
func snapshot() -> (frame: CGRect, all: [AXUIElement])? {
    guard let w = targetWindow() else { return nil }
    var all: [AXUIElement] = []
    collect(w.element, 0, &all)
    return (w.frame, all)
}

let clickable: Set<String> = ["AXButton", "AXLink", "AXMenuButton", "AXPopUpButton", "AXCheckBox", "AXRadioButton", "AXTab", "AXTextField", "AXTextArea"]
// A heading can carry a coachmark but cannot be clicked.
let listed = clickable.union(["AXHeading"])
/// A control `dump` lists and `frame` accepts: a listed role, a label, and a visible size.
/// More than one point each way: a control scrolled out of view can report a one-point sliver.
func shown(_ e: AXUIElement) -> Bool {
    guard listed.contains(str(e, "AXRole")), !label(e).isEmpty, let f = frame(e) else { return false }
    return f.width > 1 && f.height > 1
}

if cmd == "dump" {
    var snap = snapshot()
    for _ in 0..<10 where !(snap?.all.contains(where: shown) ?? false) {
        Thread.sleep(forTimeInterval: 0.5)
        snap = snapshot()
    }
    guard let s = snap else { fail("no window to list controls in", 1) }
    for e in s.all where shown(e) {
        guard let f = frame(e) else { continue }
        print(str(e, "AXRole"), "|", label(e).prefix(70).replacingOccurrences(of: "\n", with: " "), "|",
              Int(f.minX - s.frame.minX), Int(f.minY - s.frame.minY), Int(f.width), Int(f.height))
    }
    exit(0)
}

let want = args[3].lowercased()
// `target` and `click` share one role set, so the outline is drawn on the control that gets pressed.
let roles = cmd == "frame" ? listed : clickable
func find(_ s: (frame: CGRect, all: [AXUIElement])?) -> AXUIElement? {
    s?.all.first(where: { shown($0) && roles.contains(str($0, "AXRole")) && label($0).lowercased().contains(want) })
}
var snap = snapshot()
var found = find(snap)
for _ in 0..<6 where found == nil {
    Thread.sleep(forTimeInterval: 0.5)
    snap = snapshot()
    found = find(snap)
}
guard let hit = found, let f = frame(hit), let window = snap?.frame else { fail("no control matching \(args[3])", 1) }

print(json(["label": String(label(hit).prefix(70)), "role": str(hit, "AXRole"),
            "x": f.minX - window.minX, "y": f.minY - window.minY, "w": f.width, "h": f.height,
            "win_w": window.width, "win_h": window.height]))

if cmd == "click" {
    // A click lands on whatever is in front, so refuse unless that is the demo app.
    func frontmost() -> Bool { NSWorkspace.shared.frontmostApplication?.processIdentifier == pid }
    guard frontmost() else { fail("refusing to click: the demo app is not frontmost", 3) }
    let pt = CGPoint(x: f.midX, y: f.midY)
    let home = CGEvent(source: nil)!.location
    for type in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
        // Check again right before the button goes down: another app may have come forward
        // since the move. This narrows that gap; it cannot close it.
        if type == .leftMouseDown && !frontmost() {
            CGWarpMouseCursorPosition(home)
            fail("refusing to click: another app came to the front", 3)
        }
        guard let ev = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: pt, mouseButton: .left) else { exit(1) }
        if type != .mouseMoved { ev.setIntegerValueField(.mouseEventClickState, value: 1) }
        ev.post(tap: .cghidEventTap)
        usleep(80_000)
    }
    CGWarpMouseCursorPosition(home)  // return the cursor to where the user had it
}
