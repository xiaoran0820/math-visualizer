# 各张量降一档后权重本身变了多少（不用显卡）：把两个 GGUF 里同名的张量都还原成浮点，算相对误差 = ‖新 − 旧‖ ÷ ‖旧‖。
#   train/.venv/bin/python train/prune/quant_error.py 原.gguf 候选.gguf [--md 输出.md]
# 只比两边类型不同的张量（类型相同的逐字节照抄，误差为 0）。按“类别”（去掉层号）汇总：张量数、大小变化、相对误差的平均和最大。
# 这只是权重层面的误差；对输出的影响要看 tfcheck（每个位置的第一名、KL），不同张量对输出的敏感度差很多。
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'train/llama.cpp/gguf-py'))
import numpy as np  # noqa: E402
from gguf import GGUFReader  # noqa: E402
from gguf import quants  # noqa: E402

args = sys.argv[1:]
a, b = GGUFReader(args[0]), GGUFReader(args[1])
md = args[args.index('--md') + 1] if '--md' in args else None
tb = {t.name: t for t in b.tensors}
rows = defaultdict(lambda: {'n': 0, 'mib_a': 0.0, 'mib_b': 0.0, 'err': [], 'types': set()})
per = []
for t in a.tensors:
    u = tb[t.name]
    if t.tensor_type == u.tensor_type:
        continue
    x = quants.dequantize(t.data, t.tensor_type).astype(np.float64)
    y = quants.dequantize(u.data, u.tensor_type).astype(np.float64)
    e = float(np.linalg.norm(y - x) / np.linalg.norm(x))
    k = re.sub(r'blk\.\d+\.', 'blk.N.', t.name)
    r = rows[k]
    r['n'] += 1
    r['mib_a'] += t.n_bytes / 2**20
    r['mib_b'] += u.n_bytes / 2**20
    r['err'].append(e)
    r['types'].add(f'{t.tensor_type.name}→{u.tensor_type.name}')
    per.append((t.name, e))
lines = ['| 类别 | 个数 | 类型 | MiB | 相对误差 平均 / 最大 |', '|---|---:|---|---|---|']
for k, r in sorted(rows.items(), key=lambda kv: -(kv[1]['mib_a'] - kv[1]['mib_b'])):
    lines.append(f"| {k} | {r['n']} | {'、'.join(sorted(r['types']))} | {r['mib_a']:.1f} → {r['mib_b']:.1f} | {np.mean(r['err']) * 100:.2f}% / {max(r['err']) * 100:.2f}% |")
print('\n'.join(lines))
if md:
    Path(md).write_text(f'# 降一档后的权重误差：{Path(args[0]).parent.name} → {Path(args[1]).parent.name}\n\n' + '\n'.join(lines) + '\n\n逐个张量：\n\n' + '\n'.join(f'- {n}：{e * 100:.3f}%' for n, e in per) + '\n')
