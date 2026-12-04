// 苹果系统自带的文字识别（Vision 的 VNRecognizeTextRequest），量它能不能顶替模型的看图部分（docs/team/README.md 第 23 条）。
// 只量，不进 App。由 train/ocr/apple_ocr.mjs 编译和调用：
//   apple_ocr <清单.json> <输出目录> [--langs zh-Hans,en-US] [--no-correction] [--auto] [--fast]
// 清单：[{ "id": "...", "image": "绝对路径", "langs": ["ja-JP", "en-US"] }]，每张图的 langs 可以覆盖 --langs。
// 输出：<输出目录>/<id>.txt（识别出的文字：按行从上到下、行内从左到右），<输出目录>/run.json（设置、每张耗时、用的计算单元）。
// 计算单元：每个阶段优先用神经网络引擎，没有就用 CPU，不用显卡（显卡锁在别的任务手里时也能跑）。
import CoreML
import Foundation
import Vision

let args = CommandLine.arguments
guard args.count >= 3, let data = FileManager.default.contents(atPath: args[1]),
      let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
    FileHandle.standardError.write("用法：apple_ocr 清单.json 输出目录 [--langs zh-Hans,en-US] [--no-correction] [--auto] [--fast]\n".data(using: .utf8)!)
    exit(2)
}
let outDir = URL(fileURLWithPath: args[2], isDirectory: true)
try FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)
func opt(_ name: String) -> String? {
    guard let i = args.firstIndex(of: name), i + 1 < args.count else { return nil }
    return args[i + 1]
}
let defaultLangs = (opt("--langs") ?? "zh-Hans,en-US").split(separator: ",").map(String.init)
let correction = !args.contains("--no-correction")
let auto = args.contains("--auto")
let fast = args.contains("--fast")

func deviceName(_ d: MLComputeDevice) -> String {
    switch d {
    case .cpu: return "cpu"
    case .gpu: return "gpu"
    case .neuralEngine: return "ane"
    @unknown default: return "other"
    }
}

// 一行一行拼起来：按框的中线从上到下排，中线相差不到半个行高的算同一行，行内从左到右
func assemble(_ obs: [VNRecognizedTextObservation]) -> String {
    let items: [(box: CGRect, text: String)] = obs.compactMap { o in
        guard let t = o.topCandidates(1).first?.string else { return nil }
        return (o.boundingBox, t)
    }.sorted { $0.box.midY > $1.box.midY }
    var lines: [[(box: CGRect, text: String)]] = []
    for it in items {
        if let last = lines.last?.last, abs(last.box.midY - it.box.midY) < 0.5 * min(last.box.height, it.box.height) {
            lines[lines.count - 1].append(it)
        } else {
            lines.append([it])
        }
    }
    return lines.map { $0.sorted { $0.box.minX < $1.box.minX }.map(\.text).joined(separator: " ") }.joined(separator: "\n")
}

var runs: [[String: Any]] = []
var devicesUsed: [String: String] = [:]
for entry in list {
    guard let id = entry["id"] as? String, let image = entry["image"] as? String else { continue }
    let langs = (entry["langs"] as? [String]) ?? defaultLangs
    let req = VNRecognizeTextRequest()
    req.revision = VNRecognizeTextRequestRevision3
    req.recognitionLevel = fast ? .fast : .accurate
    req.recognitionLanguages = langs
    req.usesLanguageCorrection = correction
    req.automaticallyDetectsLanguage = auto
    if let stages = try? req.supportedComputeStageDevices {
        for (stage, devices) in stages {
            let pick = devices.first { if case .neuralEngine = $0 { return true }; return false }
                ?? devices.first { if case .cpu = $0 { return true }; return false }
            if let d = pick {
                req.setComputeDevice(d, for: stage)
                devicesUsed[stage.rawValue] = deviceName(d)
            }
        }
    }
    let t0 = Date()
    let handler = VNImageRequestHandler(url: URL(fileURLWithPath: image), options: [:])
    var text = ""
    var error: String? = nil
    do {
        try handler.perform([req])
        text = assemble(req.results ?? [])
    } catch let e {
        error = String(describing: e)
    }
    let secs = Date().timeIntervalSince(t0)
    try text.write(to: outDir.appendingPathComponent("\(id).txt"), atomically: true, encoding: .utf8)
    var r: [String: Any] = ["id": id, "seconds": (secs * 1000).rounded() / 1000, "langs": langs]
    if let error { r["error"] = error }
    runs.append(r)
}
let summary: [String: Any] = [
    "engine": "Vision VNRecognizeTextRequest revision 3",
    "level": fast ? "fast" : "accurate", "languageCorrection": correction, "automaticallyDetectsLanguage": auto,
    "devices": devicesUsed, "os": ProcessInfo.processInfo.operatingSystemVersionString, "items": runs,
]
let json = try JSONSerialization.data(withJSONObject: summary, options: [.prettyPrinted, .sortedKeys])
try json.write(to: outDir.appendingPathComponent("run.json"))
print("识别 \(runs.count) 张，出错 \(runs.filter { $0["error"] != nil }.count) 张；计算单元 \(devicesUsed)")
