# 把看图部分（mmproj.gguf）的矩阵从 16 位（BF16）改成 8 位（Q8_0）。
#   train/.venv/bin/python train/prune/mmproj_q8.py <输入 mmproj.gguf> <输出 mmproj.gguf> [--only 正则]
# --only（12-03 加，C2 敏感度扫描用）：只改名字匹配这个正则的矩阵，其余照原样（BF16）抄过去。
# 照 llama.cpp 的惯例：二维的矩阵（24 层的 attn_qkv、attn_out、ffn_up、ffn_down，和把图像特征接到文字模型的 mm.*）改成 Q8_0；
# 偏置、归一化、切块卷积（patch_embd）、位置编码（position_embd）本来就是 F32，原样保留（卷积要用浮点）。
# Q8_0：每 32 个数一组，存一个 16 位的缩放系数和 32 个 8 位整数，相当于每个数 8.5 位。
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'train/llama.cpp/gguf-py'))
import numpy as np
from gguf import GGUFReader, GGUFWriter, GGUFValueType, GGMLQuantizationType, LlamaFileType
from gguf import quants


def main(src, dst, only=None):
    r = GGUFReader(src)
    w = GGUFWriter(dst, r.fields['general.architecture'].contents())
    for k, field in r.fields.items():
        if k.startswith('GGUF.') or k == 'general.architecture':
            continue
        v = field.contents()
        if k == 'general.file_type' and only is None:
            v = int(LlamaFileType.MOSTLY_Q8_0)
        vt = field.types[0]
        w.add_key_value(k, v, vt, sub_type=field.types[-1] if vt == GGUFValueType.ARRAY else None)
    before = after = 0
    for t in r.tensors:
        before += int(t.n_bytes)
        if t.tensor_type == GGMLQuantizationType.BF16 and len(t.shape) == 2 and (only is None or re.search(only, t.name)):
            f32 = quants.dequantize(t.data, GGMLQuantizationType.BF16)
            q = quants.quantize(f32.astype(np.float32), GGMLQuantizationType.Q8_0)
            w.add_tensor(t.name, q, raw_shape=q.shape, raw_dtype=GGMLQuantizationType.Q8_0)
            after += q.nbytes
        elif t.tensor_type == GGMLQuantizationType.BF16:
            w.add_tensor(t.name, t.data, raw_shape=t.data.shape, raw_dtype=GGMLQuantizationType.BF16)
            after += int(t.n_bytes)
        else:
            assert t.tensor_type == GGMLQuantizationType.F32, (t.name, t.tensor_type)
            w.add_tensor(t.name, t.data)
            after += int(t.n_bytes)
    w.write_header_to_file()
    w.write_kv_data_to_file()
    w.write_tensors_to_file(progress=False)
    w.close()
    print(f'{src} → {dst}：张量 {before / 1e6:.0f} MB → {after / 1e6:.0f} MB')


if __name__ == '__main__':
    a = sys.argv[1:]
    main(a[0], a[1], a[a.index('--only') + 1] if '--only' in a else None)
