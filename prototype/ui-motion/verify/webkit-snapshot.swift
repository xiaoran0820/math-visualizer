// 在屏幕外开一个 WKWebView，按步骤载入本地页面、点击、截图、收集脚本错误：看网页在 WebKit 里的真实样子。
// 产品跑在 Safari，或者是 macOS、iOS 应用里嵌的 WKWebView 时，只在 Chrome 里看不够；这个工具不用开浏览器、
// 也不用另开一个应用实例，窗口放在屏幕外，用户看不见。只能在 macOS 上用。
//
// 编译：swiftc -O -parse-as-library webkit-snapshot.swift -o /tmp/webkit-snapshot
// 运行：/tmp/webkit-snapshot <步骤.json> <存图的文件夹> [dark|light]
//
// 步骤文件长这样。root 是页面能读到的文件夹（页面引用的样式、脚本、图片都要在它里面），
// load 里的相对路径从它算起，root 自己的相对路径从步骤文件所在的文件夹算起：
// {
//   "root": "../web",
//   "size": [1180, 780],
//   "steps": [
//     {"load": "index.html?demo"},      载一页，等它载完再往下；可以带查询串
//     {"wait": 1.2},                    等几秒（页面里要是有定时器送来的数据）
//     {"still": true},                  把动画和过渡的时长设成 0：截到的是停好的样子
//     {"js": "document.querySelector('button.menu').click(); 'ok'"},   跑一段脚本，打印它的结果（同步的，不能 await）
//     {"wait": 0.4},
//     {"snap": "menu-open"}             截图，存成 <名字>.png（屏幕是 2 倍的就是 2 倍图）
//     {"film": "draw", "every": 0.1, "seconds": 4, "width": 187.5}
//                                       连拍：每隔 every 秒截一张，拍 seconds 秒，存成 draw-000.png…，每张的时刻记在 draw.times.txt。
//                                       width 是截图的宽（点），2 倍屏上图的像素是它的 2 倍；省略就是窗口宽。动画要在 "visible": true 下才走
//     {"mouse": "down", "at": [180, 400]}
//                                       鼠标在页面上这一点（CSS 像素，从可见区域左上角算）按下；"up" 是松开。看按钮按下的样子（:active）用
//   ],
//   "raf": true,                        可选：页面一开始就把 requestAnimationFrame 换成 16 ms 的定时器
//   "visible": true                     可选：窗口贴着屏幕边，只露出 2 点宽的一条（量帧用，见下）
// }
// "visible": true 时窗口算“看得见”：requestAnimationFrame 和动画按屏幕的刷新率走，页面自己量帧量得到真实的数。
// 只露 2 点宽，用户几乎看不到；窗口排在最前但不激活应用，不抢键盘。
// 屏幕外的页面算“看不见”：requestAnimationFrame 一次也不回调，Web Animations 的时间轴也不走。
// 靠下一帧才重画的东西（例如整张重画的 SVG）在这里永远停在第一次画的样子；加 "raf": true 让它们照常重画。
// 换掉以后帧是定时器给的，量出来的帧数没有意义；动画的时间轴照样不走，要截停好的样子还是用 still 或页面自己的办法。
// 最后打印页面上没接住的脚本错误；有错误时退出码是 1。看的是静止的样子：动画顺不顺要在真实窗口里逐帧量
//（见 docs/ui-motion.md 第 7.3 节）。
//
// 页面不是用 file:// 载的，而是由这个工具用自己的地址（snapshot://local/…）把 root 里的文件交给它：
// 用 file:// 载的页面脚本出错时，WebKit 只给一句「Script error.」，看不到是哪个文件哪一行。
// 页面里的相对路径照常能用；用绝对的 file:// 地址引用的东西载不到。
import AppKit
import UniformTypeIdentifiers
import WebKit

enum Step {
  case load(String)
  case wait(Double)
  case still
  case js(String)
  case snap(String)
  /// 连拍：每隔 every 秒截一张，拍 seconds 秒，存成 <名字>-000.png…，时间记在 <名字>.times.txt
  case film(String, every: Double, seconds: Double, width: Double?)
  /// 鼠标按下或松开：x、y 是页面上的点（CSS 像素，从可见区域的左上角算）。看按钮按下时的样子（:active）用
  case mouse(down: Bool, x: Double, y: Double)
}

func parseSteps(_ list: [[String: Any]]) -> [Step] {
  list.compactMap { item in
    if let page = item["load"] as? String { return .load(page) }
    if let seconds = item["wait"] as? Double { return .wait(seconds) }
    if let seconds = item["wait"] as? Int { return .wait(Double(seconds)) }
    if item["still"] as? Bool == true { return .still }
    if let code = item["js"] as? String { return .js(code) }
    if let name = item["snap"] as? String { return .snap(name) }
    if let name = item["film"] as? String {
      let num = { (key: String) -> Double? in (item[key] as? Double) ?? (item[key] as? Int).map(Double.init) }
      return .film(name, every: num("every") ?? 0.1, seconds: num("seconds") ?? 3, width: num("width"))
    }
    if let kind = item["mouse"] as? String, kind == "down" || kind == "up", let at = item["at"] as? [Any], at.count == 2 {
      let xy = at.compactMap { ($0 as? Double) ?? ($0 as? Int).map(Double.init) }
      if xy.count == 2 { return .mouse(down: kind == "down", x: xy[0], y: xy[1]) }
    }
    FileHandle.standardError.write(Data("看不懂这一步，跳过：\(item)\n".utf8))
    return nil
  }
}

/// 把 root 里的文件交给页面（snapshot://local/<相对 root 的路径>）。root 外面的一律不给。
final class LocalFiles: NSObject, WKURLSchemeHandler {
  static let scheme = "snapshot"
  let root: URL

  init(root: URL) {
    self.root = root.standardizedFileURL
  }

  /// 这个文件在不在 root 里
  func contains(_ file: URL) -> Bool {
    file.standardizedFileURL.path.hasPrefix(root.path + "/")
  }

  /// root 里一个文件的地址；带上查询串
  func address(of file: URL, query: String?) -> URL? {
    guard contains(file) else { return nil }
    var components = URLComponents()
    components.scheme = Self.scheme
    components.host = "local"
    components.path = String(file.standardizedFileURL.path.dropFirst(root.path.count))
    components.percentEncodedQuery = query
    return components.url
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
    let file = root.appendingPathComponent(url.path)
    guard contains(file), let data = FileManager.default.contents(atPath: file.standardizedFileURL.path) else {
      return task.didFailWithError(URLError(.fileDoesNotExist))
    }
    let type = UTType(filenameExtension: file.pathExtension)
    let mime = type?.preferredMIMEType ?? "application/octet-stream"
    let text = type?.conforms(to: .text) == true || ["js", "mjs", "json", "svg", "css", "html"].contains(file.pathExtension.lowercased())
    task.didReceive(URLResponse(url: url, mimeType: mime, expectedContentLength: data.count, textEncodingName: text ? "utf-8" : nil))
    task.didReceive(data)
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

@MainActor
final class Runner: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
  let files: LocalFiles
  let out: URL
  let dark: Bool
  let size: NSSize
  let fakeRaf: Bool
  let visible: Bool
  var steps: [Step]
  var window: NSWindow!
  var web: WKWebView!
  var errors: [String] = []
  /// 正在等哪一次载入载完（每次载入加一）；载完、失败或超时就清掉，免得同一步往下走两次
  var loading: Int?
  var loads = 0
  /// 一页最多等多久：WebKit 不肯载的时候可能什么回调都不给
  let loadTimeout: Double = 20

  init(root: URL, out: URL, dark: Bool, size: NSSize, steps: [Step], fakeRaf: Bool = false, visible: Bool = false) {
    self.files = LocalFiles(root: root)
    self.out = out
    self.dark = dark
    self.size = size
    self.steps = steps
    self.fakeRaf = fakeRaf
    self.visible = visible
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    let config = WKWebViewConfiguration()
    config.setURLSchemeHandler(files, forURLScheme: LocalFiles.scheme)
    let content = WKUserContentController()
    // 页面上没接住的错误报回来。通道取个不常见的名字，免得和页面自己要找的 webkit.messageHandlers 撞上：
    // 有的页面靠「有没有某个通道」判断自己是不是嵌在应用里
    content.add(self, name: "snapshotLog")
    let catcher = """
      window.addEventListener('error', (e) => webkit.messageHandlers.snapshotLog.postMessage('error: ' + e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
      window.addEventListener('unhandledrejection', (e) => webkit.messageHandlers.snapshotLog.postMessage('rejection: ' + ((e.reason && e.reason.message) || e.reason)));
      """
    content.addUserScript(WKUserScript(source: catcher, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    if fakeRaf {
      let raf = "window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16); window.cancelAnimationFrame = (id) => clearTimeout(id);"
      content.addUserScript(WKUserScript(source: raf, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    config.userContentController = content
    web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: config)
    web.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
    if visible {
      // WebKit 默认按“窗口有没有被挡住”判断页面看不看得见；只露一条时它仍算被挡住。
      // 关掉这项检测（WebKit 给测试用的开关，不是公开接口），页面就按“看得见”跑
      let sel = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
      if web.responds(to: sel) {
        typealias Setter = @convention(c) (AnyObject, Selector, Bool) -> Void
        unsafeBitCast(web.method(for: sel), to: Setter.self)(web, sel, false)
        print("已关掉窗口遮挡检测")
      } else {
        print("这个版本的 WebKit 没有遮挡检测开关")
      }
    }
    web.navigationDelegate = self
    // 放在屏幕外：用户看不见，WebKit 照样画
    var origin = NSPoint(x: -10000, y: -10000)
    if visible, let main = NSScreen.main {
      // 依次试：右边、左边、底边各露 2 点；露出去的那部分不能落到别的显示器上
      let f = main.frame
      let others = NSScreen.screens.filter { $0 != main }.map { $0.frame }
      let candidates = [
        NSPoint(x: f.maxX - 2, y: f.minY),
        NSPoint(x: f.minX - size.width + 2, y: f.minY),
        NSPoint(x: f.minX, y: f.minY - size.height + 2),
      ]
      origin = candidates.first { p in !others.contains { $0.intersects(NSRect(origin: p, size: size)) } } ?? candidates[0]
      print("窗口露出 2 点：", origin, "屏幕", f)
    }
    window = NSWindow(contentRect: NSRect(origin: origin, size: size), styleMask: [.borderless], backing: .buffered, defer: false)
    window.contentView = web
    window.orderFrontRegardless()
    next()
  }

  nonisolated func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    MainActor.assumeIsolated { self.errors.append(String(describing: message.body)) }
  }

  nonisolated func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    MainActor.assumeIsolated { self.loaded(nil) }
  }

  nonisolated func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    let text = "载入失败：\(error.localizedDescription)"
    MainActor.assumeIsolated { self.loaded(text) }
  }

  nonisolated func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    let text = "载入失败：\(error.localizedDescription)"
    MainActor.assumeIsolated { self.loaded(text) }
  }

  /// 这一页载完了（或失败了）：只在确实在等的时候往下走一步
  func loaded(_ failure: String?) {
    guard loading != nil else { return }
    loading = nil
    if let failure { errors.append(failure) }
    next()
  }

  func next() {
    guard !steps.isEmpty else { return finish() }
    switch steps.removeFirst() {
    case .load(let page):
      // 本机起的服务（例如 http://127.0.0.1:3000/）：直接载这个地址
      if page.hasPrefix("http://127.0.0.1:") || page.hasPrefix("http://localhost:"), let url = URL(string: page) {
        print("load", page)
        loads += 1
        let token = loads
        loading = token
        web.load(URLRequest(url: url))
        DispatchQueue.main.asyncAfter(deadline: .now() + loadTimeout) {
          guard self.loading == token else { return }
          self.loaded("载入超时（\(Int(self.loadTimeout)) 秒）：\(page)")
        }
        return
      }
      let parts = page.split(separator: "?", maxSplits: 1).map(String.init)
      let file = parts[0].hasPrefix("/") ? URL(fileURLWithPath: parts[0]) : files.root.appendingPathComponent(parts[0])
      guard let url = files.address(of: file, query: parts.count > 1 ? parts[1] : nil) else {
        errors.append("页面不在 root 里：\(file.standardizedFileURL.path)。把 root 设成包住它的文件夹")
        return next()
      }
      print("load", file.standardizedFileURL.path + (parts.count > 1 ? "?" + parts[1] : ""))
      loads += 1
      let token = loads
      loading = token
      web.load(URLRequest(url: url))
      DispatchQueue.main.asyncAfter(deadline: .now() + loadTimeout) {
        guard self.loading == token else { return }
        self.loaded("载入超时（\(Int(self.loadTimeout)) 秒）：\(file.path)")
      }
    case .wait(let seconds):
      DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { self.next() }
    case .still:
      let code = """
        (() => { const s = document.createElement('style'); s.textContent = '*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition: none !important; }'; document.head.append(s); return 'still'; })()
        """
      run(code)
    case .js(let code):
      run(code)
    case .snap(let name):
      web.takeSnapshot(with: WKSnapshotConfiguration()) { image, error in
        if let image, let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff),
          let png = bitmap.representation(using: .png, properties: [:])
        {
          let file = self.out.appendingPathComponent("\(name).png")
          do {
            try png.write(to: file)
            print("snap", file.path)
          } catch {
            self.errors.append("存图失败 \(file.path)：\(error.localizedDescription)")
          }
        } else {
          self.errors.append("截图失败 \(name)：\(error?.localizedDescription ?? "没有图")")
        }
        self.next()
      }
    case .mouse(let down, let x, let y):
      // 照 WebKit 自己的测试工具（WebKitTestRunner 的 EventSenderProxy）的做法：造一个鼠标事件，交给那个点上的视图
      let local = NSPoint(x: x, y: web.isFlipped ? y : web.bounds.height - y)
      let inWindow = web.convert(local, to: nil)
      guard
        let event = NSEvent.mouseEvent(
          with: down ? .leftMouseDown : .leftMouseUp, location: inWindow, modifierFlags: [],
          timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil,
          eventNumber: 0, clickCount: 1, pressure: down ? 1 : 0)
      else {
        errors.append("造不出鼠标事件：\(x), \(y)")
        return next()
      }
      let target = window.contentView?.hitTest(inWindow) ?? web!
      if down { target.mouseDown(with: event) } else { target.mouseUp(with: event) }
      print("mouse", down ? "down" : "up", x, y)
      next()
    case .film(let name, let every, let seconds, let width):
      filmStart = CACurrentMediaTime()
      filmIndex = 0
      filmTimes = ["# 帧号 开始截图的时刻 ms 截完的时刻 ms（从连拍开始算）"]
      shoot(name, every: every, seconds: seconds, width: width)
    }
  }

  // 连拍用的状态（一次只拍一段）
  var filmStart: CFTimeInterval = 0
  var filmIndex = 0
  var filmTimes: [String] = []

  /// 截一张、存下、记时间；没拍够就隔一会儿再截。截图本身要几十毫秒，所以间隔按“上一张截完”往后算
  func shoot(_ name: String, every: Double, seconds: Double, width: Double?) {
    let config = WKSnapshotConfiguration()
    if let width { config.snapshotWidth = NSNumber(value: width) }
    let t0 = CACurrentMediaTime()
    web.takeSnapshot(with: config) { image, error in
      let t1 = CACurrentMediaTime()
      if let image, let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff),
        let png = bitmap.representation(using: .png, properties: [:])
      {
        let file = self.out.appendingPathComponent(String(format: "%@-%03d.png", name, self.filmIndex))
        do { try png.write(to: file) } catch { self.errors.append("存图失败 \(file.path)：\(error.localizedDescription)") }
        self.filmTimes.append(String(format: "%03d %.1f %.1f", self.filmIndex, (t0 - self.filmStart) * 1000, (t1 - self.filmStart) * 1000))
        self.filmIndex += 1
      } else {
        self.errors.append("连拍失败 \(name)：\(error?.localizedDescription ?? "没有图")")
      }
      if t1 - self.filmStart < seconds {
        DispatchQueue.main.asyncAfter(deadline: .now() + max(0, every - (t1 - t0))) {
          self.shoot(name, every: every, seconds: seconds, width: width)
        }
      } else {
        let file = self.out.appendingPathComponent("\(name).times.txt")
        try? (self.filmTimes.joined(separator: "\n") + "\n").write(to: file, atomically: true, encoding: .utf8)
        print("film", name, self.filmIndex, "张")
        self.next()
      }
    }
  }

  func run(_ code: String) {
    web.evaluateJavaScript(code) { result, error in
      if let error { self.errors.append("脚本出错：\((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error.localizedDescription)") }
      if let result { print("js →", result) }
      self.next()
    }
  }

  func finish() {
    if errors.isEmpty {
      print("脚本错误：没有")
    } else {
      print("脚本错误：")
      for line in errors { print("  " + line) }
    }
    exit(errors.isEmpty ? 0 : 1)
  }
}

@main
struct Main {
  static func main() {
    // 一行一行地打出来：输出接到文件、管道上时也看得到走到了哪一步
    setvbuf(stdout, nil, _IOLBF, 0)
    let args = CommandLine.arguments
    guard args.count >= 3 else {
      FileHandle.standardError.write(Data("用法：webkit-snapshot <步骤.json> <存图的文件夹> [dark|light]\n".utf8))
      exit(2)
    }
    guard let data = FileManager.default.contents(atPath: args[1]),
      let plan = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
      let list = plan["steps"] as? [[String: Any]]
    else {
      FileHandle.standardError.write(Data("读不了步骤文件 \(args[1])：要一个带 steps 数组的 JSON\n".utf8))
      exit(2)
    }
    let base = URL(fileURLWithPath: args[1]).deletingLastPathComponent()
    let root = (plan["root"] as? String).map { URL(fileURLWithPath: $0, relativeTo: base).standardizedFileURL } ?? base
    let out = URL(fileURLWithPath: args[2])
    try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
    let dimensions = (plan["size"] as? [Double]) ?? (plan["size"] as? [Int])?.map(Double.init) ?? [1180, 780]
    let size = NSSize(width: dimensions.first ?? 1180, height: dimensions.count > 1 ? dimensions[1] : 780)
    let dark = args.count > 3 ? args[3] != "light" : true
    let steps = parseSteps(list)

    let app = NSApplication.shared
    app.setActivationPolicy(.prohibited)
    let runner = MainActor.assumeIsolated { Runner(root: root, out: out, dark: dark, size: size, steps: steps, fakeRaf: plan["raf"] as? Bool ?? false, visible: plan["visible"] as? Bool ?? false) }
    app.delegate = runner
    app.run()
  }
}
