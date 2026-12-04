# 作图 LoRA（adapter.gguf，31 MB）的压缩候选（任务说明 C2 第 3 条）：
#   train/.venv/bin/python train/prune/adapter_variant.py 输入 adapter.gguf [输出 adapter.gguf] [--rank R] [--q8a]
# 只给输入：打印每类张量的奇异值分布（截到秩 4、8、12 各留下多少“能量”），不写文件。
# --rank R：按奇异值截秩。LoRA 给每个矩阵加的是 ΔW = B·A（B 是 输出×16，A 是 16×输入），秩最多 16。
#   对 ΔW 做奇异值分解，只留最大的 R 个方向：B' = U_R·√S_R，A' = √S_R·V_Rᵀ，文件小到 R/16。
#   llama.cpp 的缩放是 alpha ÷ 秩（秩从 B 的形状读），截秩后把 alpha 按 R/16 缩小，缩放系数（现在 320 ÷ 16 = 20）不变。
# --q8a：A（lora_a，形状 输入×秩，第一维 2048/6144 能被 32 整除）改存 Q8_0（每 32 个数一组，8 位整数 + 一个缩放系数，约 8.5 位）。
#   B（lora_b）第一维是 16，Q8_0 要求能被 32 整除，只能留半精度。
# 现在本来就是半精度（F16）存的，“改半精度”这一条省不了。
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'train/llama.cpp/gguf-py'))
import numpy as np  # noqa: E402
from gguf import GGUFReader, GGUFWriter, GGUFValueType, GGMLQuantizationType  # noqa: E402
from gguf import quants  # noqa: E402

args = sys.argv[1:]
src = args[0]
dst = args[1] if len(args) > 1 and not args[1].startswith('--') else None
rank = int(args[args.index('--rank') + 1]) if '--rank' in args else None
q8a = '--q8a' in args
r = GGUFReader(src)
alpha = float(r.fields['adapter.lora.alpha'].contents())
T = {t.name: t for t in r.tensors}
pairs = sorted({n[: -len('.lora_a')] for n in T if n.endswith('.lora_a')})


def f32(t):
    assert t.tensor_type == GGMLQuantizationType.F16, (t.name, t.tensor_type)
    return np.asarray(t.data, dtype=np.float32)  # numpy 形状：lora_a (秩, 输入)，lora_b (输出, 秩)


# 每对的奇异值：ΔW = B·A，用两次 QR 化成 16×16 的小矩阵再分解（不用算出 输出×输入 的大矩阵）
svd = {}
for p in pairs:
    A, B = f32(T[p + '.lora_a']), f32(T[p + '.lora_b'])
    qb, rb = np.linalg.qr(B)        # B = qb·rb
    qa, ra = np.linalg.qr(A.T)      # Aᵀ = qa·ra
    u, s, vt = np.linalg.svd(rb @ ra.T)
    svd[p] = (qb, qa, u, s, vt)

if dst is None:
    groups = defaultdict(list)
    for p, (_, _, _, s, _) in svd.items():
        groups[re.sub(r'blk\.\d+\.', '', p)].append(s)
    print(f'alpha {alpha}，秩 {svd[pairs[0]][3].size}，{len(pairs)} 对')
    print('每类张量：截到秩 R 时留下的能量（奇异值平方和的比例），取这一类里最差的一层 / 平均')
    for g, ss in sorted(groups.items()):
        e = lambda k: [float((s[:k] ** 2).sum() / (s ** 2).sum()) for s in ss]  # noqa: E731
        print(f'  {g:24s} ×{len(ss):2d}  ' + '  '.join(f'R={k}: {min(e(k)) * 100:5.1f}% / {np.mean(e(k)) * 100:5.1f}%' for k in (4, 8, 12)))
    sys.exit(0)

w = GGUFWriter(dst, r.fields['general.architecture'].contents())
for k, field in r.fields.items():
    if k.startswith('GGUF.') or k == 'general.architecture':
        continue
    v = field.contents()
    if k == 'adapter.lora.alpha' and rank:
        v = alpha * rank / svd[pairs[0]][3].size
    vt = field.types[0]
    w.add_key_value(k, v, vt, sub_type=field.types[-1] if vt == GGUFValueType.ARRAY else None)
before = after = 0
for t in r.tensors:
    before += int(t.n_bytes)
    p, which = t.name.rsplit('.', 1)
    if rank:
        qb, qa, u, s, vt = svd[p]
        sq = np.sqrt(s[:rank])
        arr = (qb @ (u[:, :rank] * sq)) if which == 'lora_b' else ((sq[:, None] * vt[:rank]) @ qa.T)
    else:
        arr = f32(t)
    arr = np.ascontiguousarray(arr.astype(np.float32))
    if which == 'lora_a' and q8a:
        q = quants.quantize(arr, GGMLQuantizationType.Q8_0)
        w.add_tensor(t.name, q, raw_shape=q.shape, raw_dtype=GGMLQuantizationType.Q8_0)
        after += q.nbytes
    else:
        h = arr.astype(np.float16)
        w.add_tensor(t.name, h)
        after += h.nbytes
w.write_header_to_file()
w.write_kv_data_to_file()
w.write_tensors_to_file(progress=False)
w.close()
print(f'{src} → {dst}：张量 {before / 1e6:.1f} MB → {after / 1e6:.1f} MB' + (f'（秩 16 → {rank}，alpha {alpha} → {alpha * rank / 16:g}）' if rank else '') + ('（lora_a 改 8 位）' if q8a else ''))
