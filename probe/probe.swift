import AppKit
import ApplicationServices
import Foundation

func emit(_ value: Any) {
  let data = try! JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])
  print(String(data: data, encoding: .utf8)!)
}

func front() -> [String: Any] {
  let app = NSWorkspace.shared.frontmostApplication
  return ["bundle": app?.bundleIdentifier ?? "", "pid": app?.processIdentifier ?? 0, "name": app?.localizedName ?? ""]
}

func windows(pid: Int32?) -> [[String: Any]] {
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
  return list.compactMap { info in
    let owner = info[kCGWindowOwnerPID as String] as? Int32 ?? 0
    if let pid, owner != pid { return nil }
    return [
      "pid": owner,
      "owner": info[kCGWindowOwnerName as String] as? String ?? "",
      "name": info[kCGWindowName as String] as? String ?? "",
      "layer": info[kCGWindowLayer as String] as? Int ?? 0,
      "bounds": info[kCGWindowBounds as String] as? [String: Any] ?? [:]
    ]
  }
}

func click(x: Double, y: Double) {
  let point = CGPoint(x: x, y: y)
  let source = CGEventSource(stateID: .hidSystemState)
  CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: point, mouseButton: .left)?.post(tap: .cghidEventTap)
  usleep(80_000)
  CGEvent(mouseEventSource: source, mouseType: .leftMouseDown, mouseCursorPosition: point, mouseButton: .left)?.post(tap: .cghidEventTap)
  usleep(60_000)
  CGEvent(mouseEventSource: source, mouseType: .leftMouseUp, mouseCursorPosition: point, mouseButton: .left)?.post(tap: .cghidEventTap)
}

func type(_ text: String) {
  let source = CGEventSource(stateID: .hidSystemState)
  for scalar in text.utf16 {
    var unit = scalar
    let down = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: true)
    down?.keyboardSetUnicodeString(stringLength: 1, unicodeString: &unit)
    down?.post(tap: .cghidEventTap)
    let up = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: false)
    up?.keyboardSetUnicodeString(stringLength: 1, unicodeString: &unit)
    up?.post(tap: .cghidEventTap)
    usleep(30_000)
  }
}

func key(_ code: CGKeyCode) {
  let source = CGEventSource(stateID: .hidSystemState)
  CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: true)?.post(tap: .cghidEventTap)
  CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: false)?.post(tap: .cghidEventTap)
}

let args = CommandLine.arguments
switch args.count > 1 ? args[1] : "" {
case "trusted":
  emit(["trusted": AXIsProcessTrusted()])
case "front":
  emit(front())
case "windows":
  emit(windows(pid: args.count > 2 ? Int32(args[2]) : nil))
case "click":
  click(x: Double(args[2])!, y: Double(args[3])!)
  usleep(250_000)
  emit(front())
case "type":
  type(args[2])
  usleep(200_000)
  emit(front())
case "return":
  key(36)
  usleep(250_000)
  emit(front())
case "activate":
  let target = NSRunningApplication.runningApplications(withBundleIdentifier: args[2]).first
  target?.activate()
  usleep(400_000)
  emit(front())
default:
  emit(["error": "usage: probe trusted|front|windows [pid]|click x y|type text|return|activate bundle"])
}
