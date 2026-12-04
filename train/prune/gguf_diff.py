# 比较两个 GGUF 文件：元数据哪些不同、每个张量是否逐字节相同（类型、形状、数据）。压缩候选做完用它核对“没点到的张量没变”。
#   train/.venv/bin/python train/prune/gguf_diff.py 原.gguf 新.gguf [--expect '正则']
# --expect：预期会变的张量（正则）；有不在预期里的张量变了，或预期里的没变，退出码 1。
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'train/llama.cpp/gguf-py'))
from gguf import GGUFReader  # noqa: E402

args = sys.argv[1:]
if len(args) < 2:
    sys.exit('用法：gguf_diff.py 原.gguf 新.gguf [--expect 正则]')
expect = args[args.index('--expect') + 1] if '--expect' in args else None
a, b = GGUFReader(args[0]), GGUFReader(args[1])


def kv(r):
    out = {}
    for k, f in r.fields.items():
        if k.startswith('GGUF.'):
            continue
        try:
            v = f.contents()
        except Exception:  # noqa: BLE001
            v = [bytes(p) for p in f.parts]
        out[k] = v
    return out


ka, kb = kv(a), kv(b)
for k in sorted(set(ka) | set(kb)):
    if ka.get(k) != kb.get(k):
        va, vb = repr(ka.get(k, '（没有）')), repr(kb.get(k, '（没有）'))
        print(f'元数据不同：{k}：{va[:80]} → {vb[:80]}')

ta, tb = {t.name: t for t in a.tensors}, {t.name: t for t in b.tensors}
if list(ta) != list(tb):
    print(f'张量名单或顺序不同：只在原文件 {sorted(set(ta) - set(tb))[:5]}，只在新文件 {sorted(set(tb) - set(ta))[:5]}')
same = changed = 0
bad = []
mib_a = mib_b = 0.0
for name, x in ta.items():
    y = tb.get(name)
    if y is None:
        continue
    mib_a += x.n_bytes / 2**20
    mib_b += y.n_bytes / 2**20
    eq = x.tensor_type == y.tensor_type and list(x.shape) == list(y.shape) and \
        hashlib.sha256(x.data.tobytes()).digest() == hashlib.sha256(y.data.tobytes()).digest()
    want = bool(expect and re.search(expect, name))
    if eq:
        same += 1
        if want:
            bad.append(f'预期会变却没变：{name}')
    else:
        changed += 1
        print(f'  变了 {name}：{x.tensor_type.name} {x.n_bytes / 2**20:.2f} MiB → {y.tensor_type.name} {y.n_bytes / 2**20:.2f} MiB')
        if not want:
            bad.append(f'没点到却变了：{name}')
print(f'张量 {len(ta)} 个：逐字节相同 {same}，变了 {changed}；张量合计 {mib_a:.2f} → {mib_b:.2f} MiB；'
      f'文件 {Path(args[0]).stat().st_size:,} → {Path(args[1]).stat().st_size:,} 字节')
for l in bad:
    print(l)
sys.exit(1 if bad else 0)
