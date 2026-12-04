# 压缩候选（C2）：在现有的手机模型上只改指定张量的量化类型，其余张量逐字节照抄。
#   train/.venv/bin/python train/prune/make_candidate.py 输入.gguf 输出.gguf [--set '正则=类型' …] [--from 类型] [--embd 类型] [--imatrix 文件.json] [--dry]
# 为什么要这个外壳：App 用的 llama.cpp（b12110）的 Q4_K_M 规则和现在手机模型文件里的类型对不上（规则会把一些层的 ffn_down
# 从 4 位升到 6 位、另一些从 6 位降到 4 位），直接按规则重新量化会顺带改掉很多张量。所以在这里逐个张量定好类型，
# 交给 llama.cpp 的全是 “^完整名字$=类型”：点到的写新类型，没点到的写现在的类型（类型不变的张量 llama.cpp 不重新量化，逐字节照抄）。
# 不依赖 llama.cpp 里多条规则谁先生效（试过：同一个张量匹配多条时，先写的生效）。
# --set：名字匹配正则的张量改成这个类型；可以写多个，一个张量按第一条匹配的算。
# --from：只改现在是这个类型的（比如 ffn_down 有的层 6 位、有的层 4 位，--from q6_k 只降 6 位的那些）。
# --embd X 等于 --set '^token_embd\.weight$=X'（输入输出共用的词向量表）。
# 做完用 gguf_diff.py 核对：没点到的张量逐字节相同。
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'train/llama.cpp/gguf-py'))
from gguf import GGUFReader  # noqa: E402

args = sys.argv[1:]
if len(args) < 2:
    sys.exit('用法：make_candidate.py 输入.gguf 输出.gguf [--set 正则=类型 …] [--from 类型] [--embd 类型] [--imatrix 文件.json] [--dry]')
src, dst, rest = args[0], args[1], args[2:]
user, passthru, src_type = [], [], None
i = 0
while i < len(rest):
    a = rest[i]
    if a == '--set':
        pat, _, ty = rest[i + 1].rpartition('=')
        user.append((pat, ty.lower()))
        i += 2
    elif a == '--embd':
        user.append((r'^token_embd\.weight$', rest[i + 1].lower()))
        i += 2
    elif a == '--from':
        src_type = rest[i + 1].lower()
        i += 2
    elif a == '--imatrix':
        passthru += [a, rest[i + 1]]
        i += 2
    elif a == '--dry':
        passthru.append(a)
        i += 1
    else:
        sys.exit(f'不认识的参数：{a}')

targets, sets = {}, []
for t in GGUFReader(src).tensors:
    ty = t.tensor_type.name.lower()
    hit = next((to for pat, to in user if re.search(pat, t.name)), None)
    if hit and (src_type is None or ty == src_type):
        targets[t.name] = (ty, hit)
        sets.append((t.name, hit))
    elif ty != 'f32':  # 不量化的张量（归一化、卷积、ssm 参数）llama.cpp 自己就不动
        sets.append((t.name, ty))
if user and not targets:
    sys.exit('--set 一个张量也没点到')
cmd = ['sh', str(ROOT / 'train/prune/requant.sh'), src, dst]
for name, ty in sets:
    cmd += ['--set', f'^{re.escape(name)}$={ty}']
r = subprocess.run(cmd + passthru, capture_output=True, text=True)
out = r.stdout + r.stderr
changed = []
for l in out.splitlines():
    # 只算大小时：type = q6_K, size = 304.57 MiB -> 255.26 MiB (q5_K)；真做时：type = q6_K, converting to q5_K .. size = 304.57 MiB -> 255.26 MiB
    m = re.search(r'\]\s+(\S+)\s+- .*type =\s+(\S+), size =\s+([\d.]+) MiB ->\s+([\d.]+) MiB \((\S+)\)', l)
    if m:
        name, a, b, x, y = m.group(1), m.group(2), m.group(5), m.group(3), m.group(4)
    else:
        m = re.search(r'\]\s+(\S+)\s+- .*type =\s+(\S+), converting to (\S+) \.\. size =\s+([\d.]+) MiB ->\s+([\d.]+) MiB', l)
        if not m:
            continue
        name, a, b, x, y = m.group(1), m.group(2), m.group(3), m.group(4), m.group(5)
    if a != b:
        changed.append(name)
        print(f'  改了 {name}：{a} → {b}，{x} → {y} MiB')
for l in out.splitlines():
    if re.search(r'model size|quant size|量化完成|只算了大小|量化失败|重要性矩阵|error|failed', l):
        print(l.replace('llama_model_quantize_impl: ', '').strip())
miss = sorted(set(targets) - set(changed) - {n for n, (a, b) in targets.items() if a == b})
extra = sorted(set(changed) - set(targets))
print(f'点到 {len(targets)} 个张量，改了 {len(changed)} 个' + (f'；点到但没改：{miss}' if miss else '') + (f'；没点到却改了：{extra}' if extra else ''))
sys.exit(r.returncode or (1 if miss or extra else 0))
