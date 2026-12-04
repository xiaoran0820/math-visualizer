# 修剪词表：只保留这个项目用得到的词（中文、日文、常用英文、数学符号，以及项目语料里出现过的词），
# 删掉其他语言（俄、韩、阿拉伯、泰文等）和冷僻的英文、代码碎片。除了词向量（token_embd）删掉对应的行，
# 其余张量一个字节不改。输出层和词向量共用（tie_word_embeddings），所以输出也只在保留的词里选。
#
#   train/.venv/bin/python train/prune/prune_vocab.py keep [--all-ascii]
#       → train/prune/keep.json：保留哪些词（规则在 2026-12-01 看任何结果之前定下，见 decide_keep）
#       --all-ascii → train/prune/keep-all-ascii.json：纯 ASCII 的词全部保留，只删其他语言。
#         只按编号留英文时，英文解答 28 段全部分词变了（convex、quadratic、altitude 这类常用词被拆开），
#         英文单词就占了 12.8 万个纯 ASCII 词里的 10.4 万个，想让英文不变只能全留
#   train/.venv/bin/python train/prune/prune_vocab.py apply <输入.gguf> <输出.gguf> [保留清单.json]
#       → 按保留清单（默认 keep.json）写出新的模型文件（手机用的原模型、Ollama 评测用的合并模型用同一份清单）
#
# 为什么分词不变：BPE 每一步合并的都是当前排名最靠前的那一对。原来分词时用到的合并，结果和两个组成部分都保留了
# （closure 保证），删掉的只是没用到的合并，所以每一步选中的还是同一对，分出来的词完全相同，只是编号变了。
# 语料里没出现过、又被删掉的词（比如冷僻的英文单词），会拆成更小的几段，模型照样能读能写。
import json, sys, glob, os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TOK = ROOT / 'train/base/Qwen3.5-2B/tokenizer.json'
KEEP = ROOT / 'train/prune/keep.json'
ASCII_LIMIT = 30000  # 纯英文、代码、数字的词，只保留编号小于这个的（BPE 越早学到的越常用）
ASCII_SHORT = 3      # ……但不超过 3 个字符的英文片段全部保留：公式里的字母组合、运算符、LaTeX 碎片（Pk、qx、=E、{}_、$i）。
                     # 2026-12-01 第一版只按编号留，过去问第二组开发集 29 段识别文字里有 7 段分词变了，拆开的都是这类片段；
                     # 加上这条只多 7,282 个词（约 13 MB），开发集变成 28 段不变（剩下 1 段是 equiv）


def byte_decoder():
    bs = list(range(ord('!'), ord('~') + 1)) + list(range(ord('¡'), ord('¬') + 1)) + list(range(ord('®'), ord('ÿ') + 1))
    cs = bs[:]
    n = 0
    for b in range(256):
        if b not in bs:
            bs.append(b); cs.append(256 + n); n += 1
    return {chr(c): b for b, c in zip(bs, cs)}


# 和项目无关的文字：西里尔、带附加符号的拉丁字母、阿拉伯、韩文、泰文、印度诸文字、希伯来、格鲁吉亚、缅甸、亚美尼亚、高棉、它拿、老挝、埃塞俄比亚
# （拉丁补充区里的 ×（U+00D7）、÷（U+00F7）是数学符号，不算：第一版把它们也算进去了，2026-12-01 改正）
OTHER = [(0x0400, 0x06FF), (0x0750, 0x077F), (0x00C0, 0x00D6), (0x00D8, 0x00F6), (0x00F8, 0x024F), (0x1E00, 0x1EFF), (0xAC00, 0xD7AF), (0x1100, 0x11FF), (0x3130, 0x318F),
         (0x0E00, 0x0E7F), (0x0900, 0x0DFF), (0x0590, 0x05FF), (0x10A0, 0x10FF), (0x1000, 0x109F), (0x0530, 0x058F), (0x1780, 0x17FF),
         (0x0780, 0x07BF), (0x0E80, 0x0EFF), (0x1200, 0x139F)]


def kind(token, dec):
    """ascii / cjk（含中日文字、假名、全角符号）/ sym（数学符号、希腊字母、其他标点）/ frag（半个字符）/ other（其他语言）"""
    b = bytes(dec[c] for c in token)
    try:
        s = b.decode('utf-8')
    except UnicodeDecodeError:
        return 'frag'
    if all(ord(c) < 128 for c in s):
        return 'ascii'
    if any(lo <= ord(c) <= hi for c in s for lo, hi in OTHER):
        return 'other'
    if any(0x3000 <= ord(c) <= 0x9FFF or 0xF900 <= ord(c) <= 0xFAFF or 0xFF00 <= ord(c) <= 0xFFEF or ord(c) >= 0x20000 for c in s):
        return 'cjk'
    return 'sym'


def corpus_texts():
    """项目自己的语料（不含保留集、新题型集、过去问、题库测试题型、京大题：这些只用来事后核对）"""
    for f in sorted(glob.glob(str(ROOT / 'train/data/**/*.jsonl'), recursive=True)):
        if 'test' in os.path.basename(f):
            continue
        for line in open(f, encoding='utf-8'):
            if not line.strip():
                continue
            j = json.loads(line)
            for m in j.get('messages', []):
                c = m.get('content')
                if isinstance(c, list):
                    c = ' '.join(x.get('text', '') for x in c if isinstance(x, dict))
                yield c
                if isinstance(c, str):  # 带上 ChatML 外壳（和手机引擎拼提示一样），外壳和内容交界处的词也要保留
                    yield f"<|im_start|>{m.get('role', 'user')}\n{c.strip()}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
            for k in ('question', 'text', 'answer'):
                if isinstance(j.get(k), str):
                    yield j[k]
    prompts = ROOT / 'train/prune/prompt-texts.json'  # App 运行时拼出来的完整提示（node train/prune/prompt-texts.mjs 生成）
    assert prompts.exists(), '先运行 node train/prune/prompt-texts.mjs'
    yield from json.load(open(prompts, encoding='utf-8'))
    split = json.load(open(ROOT / 'eval/bank-split.json', encoding='utf-8'))
    test_families = set(split['testFamilies'])
    for line in open(ROOT / split['bank'], encoding='utf-8'):
        j = json.loads(line)
        if j.get('family_id') in test_families:
            continue
        for v in j.values():
            if isinstance(v, str) and len(v) > 1:
                yield v
    for f in sorted(glob.glob(str(ROOT / 'train/real/web/gaokao-bench/*.json'))):
        d = json.load(open(f, encoding='utf-8'))
        for ex in d.get('example', []):
            for k in ('question', 'answer', 'analysis'):
                v = ex.get(k)
                if isinstance(v, list):
                    v = ' '.join(map(str, v))
                if isinstance(v, str):
                    yield v
    for f in sorted(glob.glob(str(ROOT / 'train/real/practice/attempts/*.jsonl'))):
        for line in open(f, encoding='utf-8'):
            try:
                yield json.loads(line).get('output')
            except Exception:
                pass
    for f in [ROOT / 'public/lib/prompts.js'] + sorted(Path(ROOT / 'public/lib/i18n').glob('*.js')):
        yield open(f, encoding='utf-8').read()
    dev = ROOT / 'train/prune/dev-texts.json'  # node 导出的开发集题目文字（见 README）
    if dev.exists():
        yield from json.load(open(dev, encoding='utf-8'))


def decide_keep(all_ascii=False):
    from tokenizers import Tokenizer
    tok = json.load(open(TOK, encoding='utf-8'))
    vocab, merges, added = tok['model']['vocab'], tok['model']['merges'], tok['added_tokens']
    dec = byte_decoder()
    tk = Tokenizer.from_file(str(TOK))
    used = set()
    n_texts = 0
    for t in corpus_texts():
        if t:
            used.update(tk.encode(t, add_special_tokens=False).ids)
            n_texts += 1
    id2t = {i: t for t, i in vocab.items()}
    keep = {t for t in vocab if len(t) == 1}  # 256 个单字节，任何文字都能拼出来
    keep |= {id2t[i] for i in used if i in id2t}
    counts = {}
    for t, i in vocab.items():
        k = kind(t, dec)
        counts[k] = counts.get(k, 0) + 1
        if k in ('cjk', 'sym', 'frag') or (k == 'ascii' and (all_ascii or i < ASCII_LIMIT or len(t) <= ASCII_SHORT)):
            keep.add(t)  # 纯 ASCII 的词，字节映射后一个字符对应一个字节，len(t) 就是字符数
    parts = {}
    for m in merges:
        a, b = m.split(' ', 1) if isinstance(m, str) else m
        parts[a + b] = (a, b)
    stack = list(keep)
    while stack:  # 保留的词，它的两个组成部分也要保留（一直往下）
        for p in parts.get(stack.pop(), ()):
            if p not in keep:
                keep.add(p); stack.append(p)
    ids = sorted(vocab[t] for t in keep) + sorted(a['id'] for a in added)
    info = {
        'note': '修剪词表时保留哪些词（原模型的编号）。规则 2026-12-01 定下：256 个单字节、项目语料里出现过的词、中日文、数学符号和希腊字母、半个字符的字节片段、'
                f'编号小于 {ASCII_LIMIT} 或不超过 {ASCII_SHORT} 个字符的纯英文词、全部特殊词，再补上这些词的组成部分。删掉其他语言和冷僻的英文、代码碎片。'
                '（同一天第二版：补上 × ÷ 的分类错误，加上短英文片段这条，依据是过去问第二组开发集）',
        'corpus_texts': n_texts, 'corpus_tokens': len(used), 'kinds': counts, 'ascii_limit': ASCII_LIMIT, 'ascii_short': ASCII_SHORT,
        'all_ascii': all_ascii, 'kept': len(ids), 'ids': ids,
    }
    if all_ascii:
        info['note'] += '（--all-ascii：纯 ASCII 的词全部保留，只删其他语言）'
    out = KEEP.with_name('keep-all-ascii.json') if all_ascii else KEEP
    out.write_text(json.dumps(info, ensure_ascii=False))
    print(f'语料 {n_texts} 段，用到 {len(used)} 个词；保留 {len(ids)} 个（原来 {len(vocab) + len(added)} 个普通词和特殊词）→ {out}')


def apply(src, dst, keep_file=KEEP):
    import numpy as np
    sys.path.insert(0, str(ROOT / 'train/llama.cpp/gguf-py'))
    from gguf import GGUFReader, GGUFWriter, GGUFValueType
    keep = json.load(open(keep_file, encoding='utf-8'))['ids']
    new_id = {old: i for i, old in enumerate(keep)}
    r = GGUFReader(src)
    f = r.fields
    tokens = f['tokenizer.ggml.tokens'].contents()
    types = f['tokenizer.ggml.token_type'].contents()
    merges = f['tokenizer.ggml.merges'].contents()
    hf = json.load(open(TOK, encoding='utf-8'))
    for t, i in hf['model']['vocab'].items():
        assert tokens[i] == t, f'模型文件的词表和 tokenizer.json 对不上：{i}'
    for a in hf['added_tokens']:
        assert tokens[a['id']] == a['content'], f'特殊词对不上：{a}'
    kept = set(tokens[i] for i in keep)
    new_merges = [m for m in merges if (lambda a, b: a in kept and b in kept and a + b in kept)(*m.split(' ', 1))]
    arch = f['general.architecture'].contents()
    w = GGUFWriter(dst, arch)
    replaced = {'general.architecture', 'tokenizer.ggml.tokens', 'tokenizer.ggml.token_type', 'tokenizer.ggml.merges'}
    for k, field in f.items():
        if k.startswith('GGUF.') or k in replaced:
            continue
        v = field.contents()
        if k.endswith('_token_id'):
            v = new_id[v]
        vt = field.types[0]
        w.add_key_value(k, v, vt, sub_type=field.types[-1] if vt == GGUFValueType.ARRAY else None)
    w.add_key_value('tokenizer.ggml.tokens', [tokens[i] for i in keep], GGUFValueType.ARRAY, sub_type=GGUFValueType.STRING)
    w.add_key_value('tokenizer.ggml.token_type', [types[i] for i in keep], GGUFValueType.ARRAY, sub_type=GGUFValueType.INT32)
    w.add_key_value('tokenizer.ggml.merges', new_merges, GGUFValueType.ARRAY, sub_type=GGUFValueType.STRING)
    idx = np.array(keep, dtype=np.int64)
    for t in r.tensors:
        data = t.data
        if t.name == 'token_embd.weight':
            assert data.shape[0] == len(tokens), data.shape
            data = np.ascontiguousarray(data[idx])
        if data.dtype == np.uint8 or t.tensor_type.name not in ('F32', 'F16'):
            w.add_tensor(t.name, data, raw_shape=data.shape, raw_dtype=t.tensor_type)
        else:
            w.add_tensor(t.name, data)
    w.write_header_to_file()
    w.write_kv_data_to_file()
    w.write_tensors_to_file(progress=False)
    w.close()
    print(f'{src} → {dst}：词 {len(tokens)} → {len(keep)}，合并规则 {len(merges)} → {len(new_merges)}，'
          f'{os.path.getsize(src) / 1e6:.0f} MB → {os.path.getsize(dst) / 1e6:.0f} MB')


if __name__ == '__main__':
    if sys.argv[1] == 'keep':
        decide_keep(all_ascii='--all-ascii' in sys.argv)
    elif sys.argv[1] == 'apply':
        apply(sys.argv[2], sys.argv[3], *(sys.argv[4:5] or [KEEP]))
