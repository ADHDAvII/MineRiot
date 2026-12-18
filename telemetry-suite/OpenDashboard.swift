import AppKit
import Foundation

// Double-clickable macOS app launcher: starts dashboard_server.py silently (if not running)
// and opens http://127.0.0.1:8787 in the user's browser without popping up Terminal.
let appURL = Bundle.main.bundleURL
let projectDir = appURL.deletingLastPathComponent()
let serverScript = projectDir.appendingPathComponent("dashboard_server.py")
let pidFile = projectDir.appendingPathComponent("dashboard.pid")

func isServerRunning() -> Bool {
    guard let raw = try? String(contentsOf: pidFile, encoding: .utf8)
        .trimmingCharacters(in: .whitespacesAndNewlines),
          let pid = Int32(raw) else {
        return false
    }
    return kill(pid, 0) == 0
}

if !isServerRunning(), FileManager.default.fileExists(atPath: serverScript.path) {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
    task.arguments = [serverScript.path]
    task.currentDirectoryURL = projectDir
    var env = ProcessInfo.processInfo.environment
    let extraPath = "/opt/homebrew/bin:/usr/local/bin"
    env["PATH"] = extraPath + ":" + (env["PATH"] ?? "/usr/bin:/bin")
    task.environment = env

    let logURL = projectDir.appendingPathComponent("dashboard.log")
    FileManager.default.createFile(atPath: logURL.path, contents: nil)
    if let logHandle = try? FileHandle(forWritingTo: logURL) {
        task.standardOutput = logHandle
        task.standardError = logHandle
    }
    task.standardInput = FileHandle.nullDevice
    try? task.run()
    Thread.sleep(forTimeInterval: 0.9)
}

if let url = URL(string: "http://127.0.0.1:8787") {
    NSWorkspace.shared.open(url)
}
