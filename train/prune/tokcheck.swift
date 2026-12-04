// 修剪词表的核对：用手机 App 同一份 llama.cpp 分词器，把同一批文字分别用两个模型文件分词，
// 逐条比较分出来的每一段（按文字比较，所以编号变了也能比）。
//   sh train/prune/tokcheck.sh <原模型.gguf> <新模型.gguf> <文字.json> [--quiet] [--show]
// 文字.json：字符串数组（每段算一条），或者字符串数组的数组（一条 = 一道题在 App 里发给模型的几段，有一段不同这条就算不同；
// train/prune/tok-texts.mjs 导出的就是这种）。
// 输出：一共多少条（段）、完全相同多少条、两边的词数合计；不加 --quiet 时列出不同的条的序号（只看汇总的题集加 --quiet）。
import Foundation
import llama

let args = CommandLine.arguments
let usage = "用法：tokcheck 原模型.gguf 新模型.gguf 文字.json [--quiet] [--show]\n"
guard args.count >= 4, let data = FileManager.default.contents(atPath: args[3]),
      let json = try? JSONSerialization.jsonObject(with: data) else {
    FileHandle.standardError.write(usage.data(using: .utf8)!)
    exit(2)
}
let items: [[String]]
let grouped: Bool
if let flat = json as? [String] {
    items = flat.map { [$0] }
    grouped = false
} else if let nested = json as? [[String]] {
    items = nested
    grouped = true
} else {
    FileHandle.standardError.write(usage.data(using: .utf8)!)
    exit(2)
}
let texts = items.flatMap { $0 }
var itemOf: [Int] = []
for (i, it) in items.enumerated() { itemOf.append(contentsOf: Array(repeating: i, count: it.count)) }
let quiet = args.contains("--quiet")
llama_log_set({ _, _, _ in }, nil)
llama_backend_init()

func loadVocab(_ path: String) -> OpaquePointer {
    var p = llama_model_default_params()
    p.vocab_only = true
    guard let m = llama_model_load_from_file(path, p), let v = llama_model_get_vocab(m) else {
        FileHandle.standardError.write("读不了 \(path)\n".data(using: .utf8)!)
        exit(1)
    }
    return v
}

// 和 LlamaEngine.swift 的 tokenize / piece 相同（parse_special = true，不自动加开头的特殊词）
func tokenize(_ vocab: OpaquePointer, _ text: String) -> [llama_token] {
    let utf8 = Array(text.utf8CString)
    let len = Int32(utf8.count - 1)
    let need = utf8.withUnsafeBufferPointer { llama_tokenize(vocab, $0.baseAddress, len, nil, 0, false, true) }
    var tokens = [llama_token](repeating: 0, count: Int(abs(need)) + 8)
    let n = utf8.withUnsafeBufferPointer { src in
        tokens.withUnsafeMutableBufferPointer { llama_tokenize(vocab, src.baseAddress, len, $0.baseAddress, Int32($0.count), false, true) }
    }
    return Array(tokens.prefix(max(0, Int(n))))
}

func piece(_ vocab: OpaquePointer, _ token: llama_token) -> [UInt8] {
    var buf = [CChar](repeating: 0, count: 64)
    var n = llama_token_to_piece(vocab, token, &buf, Int32(buf.count), 0, true)
    if n < 0 {
        buf = [CChar](repeating: 0, count: Int(-n))
        n = llama_token_to_piece(vocab, token, &buf, Int32(buf.count), 0, true)
    }
    return buf.prefix(Int(max(0, n))).map { UInt8(bitPattern: $0) }
}

let a = loadVocab(args[1]), b = loadVocab(args[2])
print("词表大小：\(llama_vocab_n_tokens(a)) → \(llama_vocab_n_tokens(b))")
var same = 0, tokensA = 0, tokensB = 0
var diff: [Int] = []
for (i, t) in texts.enumerated() {
    let ta = tokenize(a, t), tb = tokenize(b, t)
    tokensA += ta.count
    tokensB += tb.count
    if ta.count == tb.count && zip(ta, tb).allSatisfy({ piece(a, $0.0) == piece(b, $0.1) }) {
        same += 1
    } else {
        diff.append(i)
    }
}
if grouped {
    let diffItems = Array(Set(diff.map { itemOf[$0] })).sorted()
    print("一共 \(items.count) 条（\(texts.count) 段），分词完全相同 \(items.count - diffItems.count) 条，不同 \(diffItems.count) 条（\(diff.count) 段）；词数合计 \(tokensA) → \(tokensB)")
    if !quiet && !diffItems.isEmpty { print("不同的条的序号：\(diffItems.prefix(200).map(String.init).joined(separator: ","))") }
} else {
    print("一共 \(texts.count) 段，分词完全相同 \(same) 段，不同 \(texts.count - same) 段；词数合计 \(tokensA) → \(tokensB)")
    if !quiet && !diff.isEmpty { print("不同的序号：\(diff.prefix(200).map(String.init).joined(separator: ","))") }
}
// --show：逐段列出不同的地方（只用于可以逐条看的文字）
if args.contains("--show") {
    for i in diff.prefix(20) {
        let pa = tokenize(a, texts[i]).map { String(decoding: piece(a, $0), as: UTF8.self) }
        let pb = tokenize(b, texts[i]).map { String(decoding: piece(b, $0), as: UTF8.self) }
        var k = 0
        while k < min(pa.count, pb.count) && pa[k] == pb[k] { k += 1 }
        let show = { (p: [String]) in p[max(0, k - 2)..<min(p.count, k + 4)].map { $0.debugDescription }.joined(separator: " ") }
        print("第 \(i) 段，第 \(k) 个词开始不同：原 \(show(pa)) ／ 新 \(show(pb))")
    }
}
fflush(stdout)
exit(0)
