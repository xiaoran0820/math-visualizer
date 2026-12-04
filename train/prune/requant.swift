// 压缩候选（C2）：在现有的手机模型上，只把指定的张量改成别的量化类型，其余张量逐字节照抄。
// 用 App 里同一份 llama.cpp 的 llama_model_quantize（allow_requantize：已经量化过的张量先还原成浮点再量化）。
//   sh train/prune/requant.sh 输入.gguf 输出.gguf [--set '正则=类型' …] [--embd 类型] [--imatrix 文件.json] [--dry]
// --set：张量名匹配正则的，改成这个类型（如 'blk\.(1[0-9])\.ffn_up=q3_k'），可以写多个，先写的先匹配。
// --embd：词向量表（token_embd，输入输出共用）改成这个类型。
// --imatrix：重要性矩阵（JSON：{ "张量名": [每一列的平均平方激活, …] }），量化时按它加权，误差更多地留在不重要的列上。
// --dry：只算大小、打出每个张量的类型，不写文件。
// 类型：q8_0 q6_k q5_k q4_k q3_k q2_k iq4_xs iq3_s f16 bf16。没被 --set / --embd 点到的张量，类型和 Q4_K_M 规则给的一样
// （现在的手机模型就是 Q4_K_M），类型一样就逐字节照抄，不会重新量化。
import Foundation
import llama

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(2) }
var args = Array(CommandLine.arguments.dropFirst())
guard args.count >= 2 else { fail("用法：requant 输入.gguf 输出.gguf [--set '正则=类型' …] [--embd 类型] [--imatrix 文件.json] [--dry]") }
let src = args.removeFirst(), dst = args.removeFirst()
let types: [String: ggml_type] = [
  "q8_0": GGML_TYPE_Q8_0, "q6_k": GGML_TYPE_Q6_K, "q5_k": GGML_TYPE_Q5_K, "q4_k": GGML_TYPE_Q4_K, "q3_k": GGML_TYPE_Q3_K,
  "q2_k": GGML_TYPE_Q2_K, "iq4_xs": GGML_TYPE_IQ4_XS, "iq3_s": GGML_TYPE_IQ3_S, "f16": GGML_TYPE_F16, "bf16": GGML_TYPE_BF16,
]
func type(_ s: String) -> ggml_type { guard let t = types[s.lowercased()] else { fail("不认识的类型：\(s)") }; return t }
var overrides: [(String, ggml_type)] = []
var embd = GGML_TYPE_COUNT
var imatrixFile: String?
var dry = false
while !args.isEmpty {
  let a = args.removeFirst()
  switch a {
  case "--set":
    guard let v = args.first, let eq = v.lastIndex(of: "=") else { fail("--set 要写成 '正则=类型'") }
    args.removeFirst()
    overrides.append((String(v[..<eq]), type(String(v[v.index(after: eq)...]))))
  case "--embd":
    guard let v = args.first else { fail("--embd 后面要写类型") }
    args.removeFirst(); embd = type(v)
  case "--imatrix":
    guard let v = args.first else { fail("--imatrix 后面要写文件") }
    args.removeFirst(); imatrixFile = v
  case "--dry": dry = true
  default: fail("不认识的参数：\(a)")
  }
}

llama_backend_init()
var p = llama_model_quantize_default_params()
p.ftype = LLAMA_FTYPE_MOSTLY_Q4_K_M
p.allow_requantize = true
p.dry_run = dry
p.token_embedding_type = embd
p.nthread = Int32(max(1, ProcessInfo.processInfo.activeProcessorCount - 2))

// 按张量指定类型：以 pattern 为空结尾的数组
let tt = UnsafeMutablePointer<llama_model_tensor_override>.allocate(capacity: overrides.count + 1)
for (i, (pat, t)) in overrides.enumerated() { tt[i] = llama_model_tensor_override(pattern: strdup(pat), type: t) }
tt[overrides.count] = llama_model_tensor_override(pattern: nil, type: GGML_TYPE_COUNT)
if !overrides.isEmpty { p.tt_overrides = UnsafePointer(tt) }

// 重要性矩阵：以 name 为空结尾的数组
var keep: [UnsafeMutablePointer<Float>] = []
if let f = imatrixFile {
  guard let d = FileManager.default.contents(atPath: f), let j = try? JSONSerialization.jsonObject(with: d) as? [String: [Double]] else { fail("读不了重要性矩阵 \(f)") }
  let im = UnsafeMutablePointer<llama_model_imatrix_data>.allocate(capacity: j.count + 1)
  for (i, (name, vals)) in j.sorted(by: { $0.key < $1.key }).enumerated() {
    let buf = UnsafeMutablePointer<Float>.allocate(capacity: vals.count)
    for (k, v) in vals.enumerated() { buf[k] = Float(v) }
    keep.append(buf)
    im[i] = llama_model_imatrix_data(name: strdup(name), data: UnsafePointer(buf), size: vals.count)
  }
  im[j.count] = llama_model_imatrix_data(name: nil, data: nil, size: 0)
  p.imatrix = UnsafePointer(im)
  print("重要性矩阵：\(j.count) 个张量")
}

let t0 = Date()
let rc = llama_model_quantize(src, dst, &p)
print(rc == 0 ? "\(dry ? "只算了大小" : "量化完成")，用时 \(String(format: "%.0f", Date().timeIntervalSince(t0))) 秒\(dry ? "" : " → \(dst)")" : "量化失败（\(rc)）")
exit(rc == 0 ? 0 : 1)
