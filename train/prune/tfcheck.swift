// 压缩候选的快速筛查（C2）：把基准模型的输出整段喂回去（teacher forcing），记下每个位置上模型最想写的 token（第一名）
// 和第一名比第二名高多少（差距越小，越容易被一点点误差翻过来）。
// 为什么有用：贪心解码每一步都写第一名。两个模型在同一段文字的每个位置第一名都相同，各自生成时就写出逐字相同的文字；
// 第一处不同，就是候选的输出开始变的地方。整段一批算（每批 512 个位置），比逐个 token 生成快得多，所以拿来给张量排敏感度。
// 注意：整批算和逐个生成用的矩阵乘法不完全一样（舍入不同），这里只比较两个模型“在同样算法下”差多少；
// 能不能采用，仍以真生成的核对（eval/LOG.md 12-03 的 C1）为准。
// 提示的拼法和手机引擎（native/local-model/ios/Sources/LocalModelPlugin/LlamaEngine.swift 的 run）一样：
// 开头的系统消息单独算、ChatML、图片放在用户文字前、不思考时加空的 <think></think>、每批 512。
//   sh train/prune/tfcheck.sh <模型文件夹> <输入.jsonl> <输出.jsonl> [--ref 基准的输出.jsonl] [--cpu] [--limit N]
// 模型文件夹里：model.gguf，可选 adapter.gguf（作图 LoRA）、mmproj.gguf（看图）。
// 输入每行：{ "id": "类别:编号", "messages": [{ "role", "content", "image"?: base64 }], "lora": true/false, "think": false, "output": "喂进去的文字" }
// 输出每行：{ "id", "promptTokens", "n": 位置数, "agree": 第一名和喂进去的 token 相同的位置数, "top1": [...], "gap": [...], "topk": [[[id, 对数概率] × 16] …] }
// --ref（量候选时给基准模型的输出文件）：每个位置再算两样：第一名变没变（flip）；输出分布差多少（KL 散度，
// 按基准的前 16 名 + “其余”合成 17 格来算，是完整 KL 的下界），每行多 "flips"、"klMean"、"klMax"，最后按类别打汇总。
// 不给 --ref 时写 topk（基准用）；给了就不写，文件小很多。
// --imatrix 文件.json：顺带收集重要性矩阵（和 llama.cpp 的 imatrix 工具同样的做法）：每个权重矩阵（blk.* 和输出用的 token_embd）
// 做乘法时，输入向量每一列的平方，按 token 平均。量化时用它加权（requant.swift --imatrix），误差更多地落在输入小的列上。
// 只统计 16 个 token 以上的批（逐个生成那种 1 个 token 的不算），不统计 LoRA 自己的小矩阵。
// --removed 保留清单.json（train/prune/keep-all-ascii.json；要用原模型跑）：只删词表在“带温度抽样”时会不会变（docs/team/README.md 第 22 条 ②）。
// 只删词表里保留下来的词，分数（logit）和原模型一样；不同只在原模型有可能抽到被删的词。每个位置算：
//   不截断：温度 0.7、1 时被删的词的概率合计；
//   截断后（手机的采样链 LlamaEngine.swift Sampler：top_k 20 → top_p 0.95，都在没除温度的分数上算 → 除温度 → 抽）：同样两个温度的合计；
//   被删的词有没有进前 20 名、有没有留在 top_p 之后（没进前 20 名，这个位置上两个模型的抽样分布完全一样，和温度无关）。
//   进了前 20 名、没留在 top_p 之后，也不一定一样：top_p 是在前 20 名里重新归一化再累加的，只删词表的前 20 名换进了第 21 名，
//   分母变小，累加更早到 0.95，候选可能少一个。所以另算只删词表这边的前 20 名和 top_p 候选（保留词的 logit 和原模型相同，
//   直接在原模型的 logit 里跳过被删的词来取），数两边候选集不同的位置，再算两边最终抽样分布的总变差距离（温度 0.7、1）。
// 每行多 "removed"：各项的最大值、合计、超过百万分之一的位置数；最后按类别和全部打汇总。这个模式不写 topk。
import Accelerate
import Foundation
import llama

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(2) }
var args = Array(CommandLine.arguments.dropFirst())
guard args.count >= 3 else { fail("用法：tfcheck <模型文件夹> <输入.jsonl> <输出.jsonl> [--cpu] [--limit N]") }
let dir = URL(fileURLWithPath: args.removeFirst(), isDirectory: true)
let inFile = args.removeFirst(), outFile = args.removeFirst()
var cpu = false
var limit = Int.max
var refFile: String?
var imatrixFile: String?
var keepFile: String?
while !args.isEmpty {
  let a = args.removeFirst()
  switch a {
  case "--cpu": cpu = true
  case "--removed": guard let v = args.first else { fail("--removed 后面要写保留清单（train/prune/keep-all-ascii.json）") }; args.removeFirst(); keepFile = v
  case "--limit": guard let v = args.first, let n = Int(v) else { fail("--limit 后面要写数字") }; args.removeFirst(); limit = n
  case "--ref": guard let v = args.first else { fail("--ref 后面要写文件") }; args.removeFirst(); refFile = v
  case "--imatrix": guard let v = args.first else { fail("--imatrix 后面要写文件") }; args.removeFirst(); imatrixFile = v
  default: fail("不认识的参数：\(a)")
  }
}
// 重要性矩阵的累加（回调是 C 函数指针，不能捕获变量，用全局的）
var imSums: [String: [Double]] = [:]
var imCounts: [String: Int] = [:]
var imBuf: [Float] = []
let evalCallback: ggml_backend_sched_eval_callback = { t, ask, _ in
  guard let t, t.pointee.op == GGML_OP_MUL_MAT, let s0 = t.pointee.src.0, let s1 = t.pointee.src.1 else { return ask ? false : true }
  let name = withUnsafeBytes(of: s0.pointee.name) { String(cString: $0.bindMemory(to: CChar.self).baseAddress!) }
  guard name.hasPrefix("blk.") || name == "token_embd.weight", name.hasSuffix(".weight"), s1.pointee.type == GGML_TYPE_F32,
        s1.pointee.ne.1 >= 16, s1.pointee.ne.2 == 1, s1.pointee.ne.3 == 1, ggml_is_contiguous(s1) else { return ask ? false : true }
  if ask { return true }
  let cols = Int(s1.pointee.ne.0), rows = Int(s1.pointee.ne.1)
  let ptr: UnsafePointer<Float>
  if ggml_backend_buffer_is_host(s1.pointee.buffer) {
    ptr = UnsafePointer(s1.pointee.data!.assumingMemoryBound(to: Float.self))
  } else {
    if imBuf.count < cols * rows { imBuf = [Float](repeating: 0, count: cols * rows) }
    imBuf.withUnsafeMutableBytes { ggml_backend_tensor_get(s1, $0.baseAddress, 0, ggml_nbytes(s1)) }
    ptr = imBuf.withUnsafeBufferPointer { $0.baseAddress! }
  }
  var sums = imSums[name] ?? [Double](repeating: 0, count: cols)
  for r in 0..<rows {
    let row = ptr + r * cols
    for c in 0..<cols { let x = Double(row[c]); sums[c] += x * x }
  }
  imSums[name] = sums
  imCounts[name, default: 0] += rows
  return true
}
// 基准每个位置的第一名和前 16 名（id → 对数概率）
struct RefPos { let top1: Int32; let ids: [Int32]; let logp: [Float] }
var ref: [String: [RefPos]] = [:]
if let f = refFile {
  guard let t = try? String(contentsOfFile: f, encoding: .utf8) else { fail("读不了 \(f)") }
  for line in t.split(separator: "\n") {
    guard let o = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any], let id = o["id"] as? String,
          let top1 = o["top1"] as? [Int], let topk = o["topk"] as? [[[Double]]] else { fail("基准文件里没有 topk：\(f)") }
    ref[id] = zip(top1, topk).map { t, k in RefPos(top1: Int32(t), ids: k.map { Int32($0[0]) }, logp: k.map { Float($0[1]) }) }
  }
}
let K = 16
let threads = Int32(ProcessInfo.processInfo.environment["SHUXING_THREADS"].flatMap { Int($0) }
  ?? max(2, min(8, ProcessInfo.processInfo.activeProcessorCount - 2)))

let logCallback: ggml_log_callback = { level, text, _ in
  guard let text, level == GGML_LOG_LEVEL_ERROR else { return }
  FileHandle.standardError.write(("[llama] " + String(cString: text)).data(using: .utf8)!)
}
llama_log_set(logCallback, nil)
mtmd_helper_log_set(logCallback, nil)
llama_backend_init()

var mp = llama_model_default_params()
mp.n_gpu_layers = cpu ? 0 : 999
if cpu {
  // 只给 0 层不够：上下文还是会初始化 Metal（2026-12-03 在沙箱里报 failed to create command queue）。设备清单给空的，就只用处理器
  let none = UnsafeMutablePointer<ggml_backend_dev_t?>.allocate(capacity: 1)
  none.initialize(to: nil)
  mp.devices = none
}
guard let model = llama_model_load_from_file(dir.appendingPathComponent("model.gguf").path, mp) else { fail("模型加载失败") }
guard let vocab = llama_model_get_vocab(model) else { fail("没有词表") }
let nVocab = Int(llama_vocab_n_tokens(vocab))
// --removed：哪些词被删了（原模型的编号）。vDSP_vgathr 要从 1 开始的下标
var kept = [Bool](repeating: true, count: nVocab)
var removedIdx: [vDSP_Length] = []
if let f = keepFile {
  guard let d = FileManager.default.contents(atPath: f), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
        let ids = o["ids"] as? [Int] else { fail("读不了保留清单 \(f)") }
  kept = [Bool](repeating: false, count: nVocab)
  for i in ids {
    guard i >= 0 && i < nVocab else { fail("保留清单里的编号 \(i) 超出词表（\(nVocab) 个）：--removed 要用原模型") }
    kept[i] = true
  }
  for i in 0..<nVocab where !kept[i] { removedIdx.append(vDSP_Length(i + 1)) }
  print("词表 \(nVocab) 个，保留 \(ids.count) 个，被删 \(removedIdx.count) 个")
}
let TEMPS: [Float] = [0.7, 1.0]
let TOPK = 20, TOPP = 0.95
var cp = llama_context_default_params()
cp.n_ctx = 8192
cp.n_batch = 512
cp.n_ubatch = 512
cp.n_seq_max = 1
cp.n_threads = threads
cp.n_threads_batch = threads
if imatrixFile != nil { cp.cb_eval = evalCallback; cp.cb_eval_user_data = nil }
guard let ctx = llama_init_from_model(model, cp) else { fail("上下文创建失败") }
let fm = FileManager.default
let adapterPath = dir.appendingPathComponent("adapter.gguf").path
let adapter: OpaquePointer? = fm.fileExists(atPath: adapterPath) ? llama_adapter_lora_init(model, adapterPath) : nil
if fm.fileExists(atPath: adapterPath) && adapter == nil { fail("adapter.gguf 加载失败") }
var vision: OpaquePointer?
func visionContext() -> OpaquePointer {
  if let v = vision { return v }
  let mm = dir.appendingPathComponent("mmproj.gguf").path
  guard fm.fileExists(atPath: mm) else { fail("没有 mmproj.gguf，不能处理带图的输入") }
  var p = mtmd_context_params_default()
  p.use_gpu = !cpu
  p.print_timings = false
  p.n_threads = threads
  p.warmup = false
  p.image_max_tokens = 1024 // 和手机引擎一样
  guard let v = mtmd_init_from_file(mm, model, p) else { fail("mmproj.gguf 加载失败") }
  vision = v
  return v
}

func tokenize(_ text: String, addSpecial: Bool) -> [llama_token] {
  let utf8 = Array(text.utf8CString)
  let len = Int32(utf8.count - 1)
  let need = utf8.withUnsafeBufferPointer { llama_tokenize(vocab, $0.baseAddress, len, nil, 0, addSpecial, true) }
  var tokens = [llama_token](repeating: 0, count: Int(abs(need)) + 8)
  let n = utf8.withUnsafeBufferPointer { src in
    tokens.withUnsafeMutableBufferPointer { llama_tokenize(vocab, src.baseAddress, len, $0.baseAddress, Int32($0.count), addSpecial, true) }
  }
  return Array(tokens.prefix(max(0, Int(n))))
}
var batch = llama_batch_init(512, 0, 1)
func decode(_ tokens: [llama_token], at start: Int32, logitsAll: Bool, logitsLast: Bool) -> Bool {
  batch.n_tokens = Int32(tokens.count)
  for (i, t) in tokens.enumerated() {
    batch.token[i] = t
    batch.pos[i] = start + Int32(i)
    batch.n_seq_id[i] = 1
    batch.seq_id[i]![0] = 0
    batch.logits[i] = (logitsAll || (logitsLast && i == tokens.count - 1)) ? 1 : 0
  }
  return llama_decode(ctx, batch) == 0
}
// 一个位置的结果：第一名、它比第二名高多少；基准时还有前 16 名的对数概率；候选时有和基准比的 KL
struct Pos { let top1: Int32; let gap: Float; var topk: [(Int32, Float)] = []; var kl: Float = 0; var rem: Rem? = nil }
// --removed 一个位置：m = 不截断的概率合计，t = 截断后的；[0] 温度 0.7、[1] 温度 1
// kDiff：两个模型 top_p 之后的候选集不同；tv：两边最终抽样分布的总变差距离（候选集相同时是 0）。
// 被删的词进了前 20 名的位置，另存两边的前 20 名和各自留下几个（top、topP、kP），写进输出给别的程序逐个复算。
struct Rem { var m: [Double] = [0, 0]; var t: [Double] = [0, 0]; var in20 = false; var inK = false; var kSize = 0; var kDiff = false; var tv: [Double] = [0, 0]
  var top: [(Int, Float)] = []; var topP: [(Int, Float)] = []; var kP = 0 }
// 前 20 名（从高到低）。keptOnly：只从保留的词里取（只删词表那边：保留词的 logit 和原模型相同）
func top20(_ l: UnsafeMutablePointer<Float>, keptOnly: Bool) -> [(Int, Float)] {
  var top: [(Int, Float)] = []
  var floor = -Float.infinity
  for i in 0..<nVocab where (!keptOnly || kept[i]) && (l[i] > floor || top.count < TOPK) {
    top.append((i, l[i]))
    if top.count > TOPK { top.sort { $0.1 > $1.1 }; top.removeLast(); floor = top.last!.1 }
  }
  top.sort { $0.1 > $1.1 }
  return top
}
// 手机的 top_p：在前 20 名里按没除温度的概率从高往低累加，到 0.95 为止，至少留 1 个。返回留下几个
func topPCut(_ top: [(Int, Float)]) -> Int {
  let mx = Double(top[0].1)
  let e = top.map { exp(Double($0.1) - mx) }
  let z = e.reduce(0, +)
  var cum = 0.0
  for (i, x) in e.enumerated() { cum += x / z; if cum >= TOPP { return i + 1 } }
  return top.count
}
// 一组候选按 logit/T 做 softmax：{ 词 → 概率 }
func tempered(_ c: [(Int, Float)], _ T: Float) -> [Int: Double] {
  let mx = Double(c.map { $0.1 }.max()!)
  let w = c.map { exp((Double($0.1) - mx) / Double(T)) }
  let z = w.reduce(0, +)
  var p: [Int: Double] = [:]
  for (t, x) in zip(c, w) { p[t.0] = x / z }
  return p
}
var scratch = [Float](repeating: 0, count: nVocab)
var gathered = [Float](repeating: 0, count: max(1, removedIdx.count))
func removedStats(_ l: UnsafeMutablePointer<Float>, _ v1: Float) -> Rem {
  var r = Rem()
  let n = vDSP_Length(nVocab)
  for (ti, T) in TEMPS.enumerated() {
    // 概率 ∝ exp((logit - 最大) / T)
    var a = 1 / T, b = -v1 / T
    vDSP_vsmsa(l, 1, &a, &b, &scratch, 1, n)
    var cnt = Int32(nVocab)
    scratch.withUnsafeMutableBufferPointer { vvexpf($0.baseAddress!, $0.baseAddress!, &cnt) }
    var total: Float = 0, rem: Float = 0
    vDSP_sve(scratch, 1, &total, n)
    vDSP_vgathr(scratch, removedIdx, 1, &gathered, 1, vDSP_Length(removedIdx.count))
    vDSP_sve(gathered, 1, &rem, vDSP_Length(removedIdx.count))
    r.m[ti] = Double(rem) / Double(total)
  }
  // 手机的采样链：前 20 名 → 在它们里面按没除温度的概率从高往低累加，到 0.95 为止（至少留 1 个）→ 除温度
  let top = top20(l, keptOnly: false)
  let k = topPCut(top)
  let mx = Double(top[0].1)
  let K = Array(top.prefix(k))
  r.kSize = k
  r.in20 = top.contains { !kept[$0.0] }
  r.inK = K.contains { !kept[$0.0] }
  for (ti, T) in TEMPS.enumerated() {
    let w = K.map { exp((Double($0.1) - mx) / Double(T)) }
    let zt = w.reduce(0, +)
    r.t[ti] = zip(K, w).filter { !kept[$0.0.0] }.map { $0.1 }.reduce(0, +) / zt
  }
  // 被删的词没进前 20 名：两边前 20 名一样，候选、分布都一样
  if r.in20 {
    let tP = top20(l, keptOnly: true)
    let kP = topPCut(tP)
    let KP = Array(tP.prefix(kP))
    r.top = top; r.topP = tP; r.kP = kP
    if Set(K.map { $0.0 }) != Set(KP.map { $0.0 }) {
      r.kDiff = true
      for (ti, T) in TEMPS.enumerated() {
        let po = tempered(K, T), pp = tempered(KP, T)
        r.tv[ti] = Set(po.keys).union(pp.keys).map { abs((po[$0] ?? 0) - (pp[$0] ?? 0)) }.reduce(0, +) / 2
      }
    }
  }
  return r
}
func position(_ idx: Int32, _ r: RefPos?) -> Pos {
  guard let l = llama_get_logits_ith(ctx, idx) else { fail("取不到第 \(idx) 个位置的 logits") }
  var b1 = 0, v1 = -Float.infinity, v2 = -Float.infinity
  for i in 0..<nVocab {
    let v = l[i]
    if v > v1 { v2 = v1; v1 = v; b1 = i } else if v > v2 { v2 = v }
  }
  var p = Pos(top1: Int32(b1), gap: v1 - v2)
  // 对数概率 = logit - logsumexp(全部 logit)
  var neg = -v1
  var n = vDSP_Length(nVocab)
  vDSP_vsadd(l, 1, &neg, &scratch, 1, n)
  var cnt = Int32(nVocab)
  scratch.withUnsafeMutableBufferPointer { vvexpf($0.baseAddress!, $0.baseAddress!, &cnt) }
  var sum: Float = 0
  vDSP_sve(scratch, 1, &sum, n)
  let lse = v1 + log(sum)
  n = 0
  if let r {
    // 17 格的 KL：基准前 16 名各一格，其余合成一格
    var kl: Float = 0, pr: Float = 0, pc: Float = 0
    for (id, lp) in zip(r.ids, r.logp) {
      let q = l[Int(id)] - lse
      let pb = exp(lp)
      kl += pb * (lp - q)
      pr += pb
      pc += exp(q)
    }
    let restB = max(1 - pr, 1e-12), restC = max(1 - pc, 1e-12)
    kl += restB * (log(restB) - log(restC))
    p.kl = max(0, kl)
  } else if keepFile != nil {
    p.rem = removedStats(l, v1)
  } else {
    // 前 16 名
    var best: [(Int32, Float)] = []
    var floor = -Float.infinity
    for i in 0..<nVocab where l[i] > floor || best.count < K {
      best.append((Int32(i), l[i]))
      if best.count > K { best.sort { $0.1 > $1.1 }; best.removeLast(); floor = best.last!.1 }
    }
    best.sort { $0.1 > $1.1 }
    p.topk = best.map { ($0.0, $0.1 - lse) }
  }
  return p
}
let imEnd = tokenize("<|im_end|>", addSpecial: false)
guard imEnd.count == 1 else { fail("<|im_end|> 不是单个 token") }

var prefixCache: [String: (Int32, [UInt8])] = [:]
var loraOn = false
guard let text = try? String(contentsOfFile: inFile, encoding: .utf8) else { fail("读不了 \(inFile)") }
fm.createFile(atPath: outFile, contents: nil)
guard let out = FileHandle(forWritingAtPath: outFile) else { fail("写不了 \(outFile)") }
let t0 = Date()
var done = 0, positions = 0
var summary: [String: (items: Int, flipped: Int, flips: Int, kl: Double)] = [:]
var classPositions: [String: Int] = [:]
// 六项：不截断 0.7、1，截断后 0.7、1，分布差（总变差距离）0.7、1
struct RemAgg { var positions = 0; var in20 = 0; var inK = 0; var kSum = 0; var kDiff = 0; var max: [Double] = [0, 0, 0, 0, 0, 0]; var sum: [Double] = [0, 0, 0, 0, 0, 0]; var n6 = [0, 0, 0, 0, 0, 0] }
var remAgg: [String: RemAgg] = [:]
for line in text.split(separator: "\n") where done < limit {
  guard let obj = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any],
        let id = obj["id"] as? String, let msgs = obj["messages"] as? [[String: Any]], let output = obj["output"] as? String else { fail("输入格式不对：\(line.prefix(80))") }
  let wantLora = (obj["lora"] as? Bool ?? false) && adapter != nil
  if wantLora != loraOn {
    if wantLora {
      var ads: [OpaquePointer?] = [adapter]
      var sc: [Float] = [1]
      _ = ads.withUnsafeMutableBufferPointer { ab in sc.withUnsafeMutableBufferPointer { llama_set_adapters_lora(ctx, ab.baseAddress, 1, $0.baseAddress) } }
    } else {
      _ = llama_set_adapters_lora(ctx, nil, 0, nil)
    }
    loraOn = wantLora
  }
  llama_memory_clear(llama_get_memory(ctx), true)
  // 和手机引擎一样拼提示
  let image = msgs.first(where: { $0["image"] is String }).flatMap { ($0["image"] as? String).flatMap { Data(base64Encoded: $0) } }
  let marker = image != nil ? String(cString: mtmd_default_marker()) : ""
  var prefix = "", prompt = "", placed = false
  for (i, m) in msgs.enumerated() {
    let role = m["role"] as? String ?? "user"
    var content = (m["content"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    let hasImage = m["image"] is String
    if hasImage, !placed { content = marker + content; placed = true }
    let block = "<|im_start|>\(role)\n\(content)<|im_end|>\n"
    if i == 0 && role == "system" && !hasImage { prefix = block } else { prompt += block }
  }
  prompt += "<|im_start|>assistant\n"
  prompt += (obj["think"] as? Bool ?? false) ? "<think>\n" : "<think>\n\n</think>\n\n"

  var nPast: Int32 = 0
  if !prefix.isEmpty {
    let key = "\(loraOn)|\(prefix)"
    if let (n, st) = prefixCache[key], st.withUnsafeBufferPointer({ llama_state_seq_set_data(ctx, $0.baseAddress, $0.count, 0) }) > 0 {
      nPast = n
    } else {
      llama_memory_clear(llama_get_memory(ctx), true)
      let toks = tokenize(prefix, addSpecial: true)
      var i = 0
      while i < toks.count {
        let part = Array(toks[i..<min(i + 512, toks.count)])
        guard decode(part, at: Int32(i), logitsAll: false, logitsLast: false) else { fail("系统提示解码失败") }
        i += part.count
      }
      nPast = Int32(toks.count)
      let need = llama_state_seq_get_size(ctx, 0)
      var buf = [UInt8](repeating: 0, count: need)
      let written = buf.withUnsafeMutableBufferPointer { llama_state_seq_get_data(ctx, $0.baseAddress, need, 0) }
      if written > 0 { prefixCache[key] = (nPast, Array(buf[0..<written])) }
    }
  }
  let addSpecial = prefix.isEmpty
  var promptTokens = 0
  if let image {
    let v = visionContext()
    let wrapper = image.withUnsafeBytes { raw -> mtmd_helper_bitmap_wrapper in
      mtmd_helper_bitmap_init_from_buf(v, raw.bindMemory(to: UInt8.self).baseAddress, raw.count, false, mtmd_helper_init_opt_default())
    }
    guard let bitmap = wrapper.bitmap else { fail("\(id)：图片读不了") }
    guard let chunks = mtmd_input_chunks_init() else { fail("\(id)：图片处理失败") }
    let rc: Int32 = prompt.withCString { cstr in
      var t = mtmd_input_text(text: cstr, text_len: strlen(cstr), add_special: addSpecial, parse_special: true)
      let bitmaps: [OpaquePointer?] = [bitmap]
      return bitmaps.withUnsafeBufferPointer { mtmd_tokenize(v, chunks, &t, $0.baseAddress, 1) }
    }
    guard rc == 0 else { fail("\(id)：图片处理失败（\(rc)）") }
    promptTokens = Int(nPast) + Int(mtmd_helper_get_n_tokens(chunks))
    var newPast: llama_pos = 0
    guard mtmd_helper_eval_chunks(v, ctx, chunks, nPast, 0, 512, true, &newPast) == 0 else { fail("\(id)：图片和题目解码失败") }
    nPast = newPast
    mtmd_input_chunks_free(chunks)
    mtmd_bitmap_free(bitmap)
  } else {
    let toks = tokenize(prompt, addSpecial: addSpecial)
    promptTokens = Int(nPast) + toks.count
    var i = 0
    while i < toks.count {
      let part = Array(toks[i..<min(i + 512, toks.count)])
      guard decode(part, at: nPast, logitsAll: false, logitsLast: i + part.count == toks.count) else { fail("\(id)：题目解码失败") }
      nPast += Int32(part.count)
      i += part.count
    }
  }
  // 输出：基准的文字 + 结束符；第 k 个位置预测第 k 个输出 token
  let outToks = tokenize(output, addSpecial: false) + imEnd
  guard Int(nPast) + outToks.count < 8192 else { fail("\(id)：太长，超出上下文") }
  let refPos = refFile == nil ? nil : ref[id]
  if refFile != nil && refPos == nil { fail("\(id)：基准文件里没有这一条") }
  if let rp = refPos, rp.count != outToks.count { fail("\(id)：位置数和基准不同（\(outToks.count) / \(rp.count)），词表或输入不一样？") }
  var res: [Pos] = [position(-1, refPos?[0])]
  var k = 0
  let feed = Array(outToks.dropLast())
  while k < feed.count {
    let part = Array(feed[k..<min(k + 512, feed.count)])
    guard decode(part, at: nPast, logitsAll: true, logitsLast: true) else { fail("\(id)：输出解码失败") }
    for j in 0..<part.count { res.append(position(Int32(j), refPos?[res.count])) }
    nPast += Int32(part.count)
    k += part.count
  }
  let r3 = { (x: Float) -> Double in (Double(x) * 1000).rounded() / 1000 }
  var rec: [String: Any] = ["id": id, "promptTokens": promptTokens, "n": outToks.count,
                            "agree": zip(res, outToks).filter { $0.top1 == $1 }.count,
                            "top1": res.map { Int($0.top1) }, "gap": res.map { r3($0.gap) }]
  if let rp = refPos {
    let flips = zip(res, rp).filter { $0.top1 != $1.top1 }.count
    let kls = res.map { $0.kl }
    rec["flips"] = flips
    rec["firstFlip"] = res.indices.first { res[$0].top1 != rp[$0].top1 } ?? -1
    rec["klMean"] = (Double(kls.reduce(0, +)) / Double(kls.count) * 1e6).rounded() / 1e6
    rec["klMax"] = r3(kls.max() ?? 0)
    let cls = id.split(separator: ":").first.map(String.init) ?? id
    var s = summary[cls] ?? (0, 0, 0, 0)
    s.items += 1; s.flipped += flips > 0 ? 1 : 0; s.flips += flips; s.kl += Double(kls.reduce(0, +))
    summary[cls] = s
    classPositions[cls, default: 0] += outToks.count
  } else if keepFile != nil {
    // 六项：不截断 0.7、不截断 1、截断后 0.7、截断后 1、分布差 0.7、分布差 1
    let rs = res.compactMap { $0.rem }
    let vals: [[Double]] = [rs.map { $0.m[0] }, rs.map { $0.m[1] }, rs.map { $0.t[0] }, rs.map { $0.t[1] }, rs.map { $0.tv[0] }, rs.map { $0.tv[1] }]
    let names = ["m07", "m10", "t07", "t10", "tv07", "tv10"]
    var o: [String: Any] = ["in20": rs.filter { $0.in20 }.count, "inK": rs.filter { $0.inK }.count, "kSum": rs.reduce(0) { $0 + $1.kSize }, "kDiff": rs.filter { $0.kDiff }.count]
    let cls = id.split(separator: ":").first.map(String.init) ?? id
    var agg = remAgg[cls] ?? RemAgg()
    agg.positions += rs.count
    agg.in20 += o["in20"] as! Int
    agg.inK += o["inK"] as! Int
    agg.kSum += o["kSum"] as! Int
    agg.kDiff += o["kDiff"] as! Int
    for (j, v) in vals.enumerated() {
      let mx = v.max() ?? 0, sum = v.reduce(0, +), n6 = v.filter { $0 > 1e-6 }.count
      o[names[j]] = ["max": mx, "sum": sum, "over1e-6": n6]
      agg.max[j] = max(agg.max[j], mx); agg.sum[j] += sum; agg.n6[j] += n6
    }
    remAgg[cls] = agg
    // 被删的词进了前 20 名的位置：两边的前 20 名 [编号, logit, 保留 1/删 0]、各留几个、候选集不同没有、分布差，给别的程序逐个复算
    o["in20Detail"] = rs.enumerated().filter { $0.element.in20 }.map { (i, x) -> [String: Any] in
      ["i": i, "k": x.kSize, "kP": x.kP, "kDiff": x.kDiff, "tv": x.tv,
       "top": x.top.map { [Double($0.0), Double($0.1), kept[$0.0] ? 1.0 : 0.0] }, "topP": x.topP.map { [Double($0.0), Double($0.1)] }]
    }
    rec["removed"] = o
  } else {
    rec["topk"] = res.map { p in p.topk.map { [Double($0.0), (Double($0.1) * 10000).rounded() / 10000] } }
  }
  out.write(try! JSONSerialization.data(withJSONObject: rec))
  out.write("\n".data(using: .utf8)!)
  done += 1
  positions += outToks.count
}
try? out.close()
print("\(done) 条，\(positions) 个位置，用时 \(String(format: "%.0f", Date().timeIntervalSince(t0))) 秒\(cpu ? "（处理器）" : "") → \(outFile)")
if let f = imatrixFile {
  var obj: [String: [Double]] = [:]
  for (name, sums) in imSums { let n = Double(imCounts[name] ?? 1); obj[name] = sums.map { $0 / n } }
  let data = try! JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys])
  fm.createFile(atPath: f, contents: data)
  let toks = imCounts.values.max() ?? 0
  print("重要性矩阵：\(obj.count) 个矩阵，每个最多 \(toks) 个 token → \(f)")
}
for cls in summary.keys.sorted() {
  let s = summary[cls]!, n = classPositions[cls] ?? 1
  print("  \(cls)：\(s.items) 条里 \(s.flipped) 条有位置的第一名变了，共 \(s.flips) / \(n) 个位置；平均 KL \(String(format: "%.6f", s.kl / Double(n)))")
}
if keepFile != nil {
  var all = RemAgg()
  for a in remAgg.values {
    all.positions += a.positions; all.in20 += a.in20; all.inK += a.inK; all.kSum += a.kSum; all.kDiff += a.kDiff
    for j in 0..<6 { all.max[j] = max(all.max[j], a.max[j]); all.sum[j] += a.sum[j]; all.n6[j] += a.n6[j] }
  }
  let g = { (x: Double) in String(format: "%.3g", x) }
  let rows = remAgg.sorted(by: { $0.key < $1.key }) + [("全部", all)]
  let cell = { (a: RemAgg, j: Int) in "\(g(a.max[j])) / \(g(a.sum[j] / Double(max(1, a.positions)))) / \(a.n6[j])" }
  print("被删的词的概率合计（每格：最大 / 平均 / 超过百万分之一的位置数）：")
  print("| 类别 | 位置 | 不截断 0.7 | 不截断 1 | 截断后 0.7 | 截断后 1 | 被删的词进前 20 名 | 留在 top_p 之后 | top_p 后平均剩几个 |")
  print("|---|---:|---|---|---|---|---:|---:|---:|")
  for (cls, a) in rows {
    print("| \(cls) | \(a.positions) | \((0..<4).map { cell(a, $0) }.joined(separator: " | ")) | \(a.in20) | \(a.inK) | \(String(format: "%.2f", Double(a.kSum) / Double(max(1, a.positions)))) |")
  }
  print("")
  print("手机上两个模型的抽样分布差多少（top_p 之后的候选集不同的位置数；总变差距离，每格：最大 / 平均 / 超过百万分之一的位置数）：")
  print("| 类别 | 位置 | 候选集不同 | 温度 0.7 | 温度 1 |")
  print("|---|---:|---:|---|---|")
  for (cls, a) in rows {
    print("| \(cls) | \(a.positions) | \(a.kDiff) | \(cell(a, 4)) | \(cell(a, 5)) |")
  }
}
fflush(stdout)
_exit(0) // 跳过 C++ 静态析构（和 llm-cli 一样）
