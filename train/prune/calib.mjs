// C2 敏感度扫描的校准输入（tfcheck.swift 用）：和 C1 的核对输入不重叠，免得“在验收题上挑张量”。
//   node train/prune/calib.mjs  → train/logs/prune/calib.jsonl
// 三类，每条都把一段现成的文字整段喂给模型（不用先生成），比较候选和基准在每个位置上的第一名、输出分布：
//   lora:  作图 LoRA 的验证集（train/data/mlx-v3/valid.jsonl）里的题，系统提示就是 App 的 ANALYZE_SYSTEM_TUNED，喂训练答案；带 adapter
//   base:  同样的题和答案，不带 adapter（量原模型本身：识别、解题、翻译走的都是不带 LoRA 的原模型）
//   ocr:   识别的验证集（train/data/ocr/valid.jsonl，不是 C1 用的 150 张测试图），App 现在的识别提示 + 图片，喂标准转写
// 去掉题目文字和 C1 分析核对（开发集 19 题、练习题 200 道）相同的。
// 另写一份 calib-imatrix.jsonl 给收集重要性矩阵用（lora 60 条、base 30 条、ocr 30 张），和上面的不重叠：
// 用同一批输入既算重要性又量效果，会偏向“带重要性矩阵”的候选。
import fs from 'node:fs';
import path from 'node:path';
import { OCR_SYSTEM, ocrUserText } from '../../public/lib/prompts.js';
import { ROOT, LOGS, readJsonl, analyzeItems } from './items.mjs';

const N = { lora: 40, base: 40, ocr: 20 };
const NI = { lora: 60, base: 30, ocr: 30 };
const checkTexts = new Set((await analyzeItems()).map((it) => it.text.trim()));
const out = [];
let skipped = 0;
const v3 = readJsonl(path.join(ROOT, 'train', 'data', 'mlx-v3', 'valid.jsonl'));
const imat = [];
let k = 0;
for (const r of v3) {
  if (k >= N.lora + NI.lora) break;
  const [sys, user, asst] = r.messages;
  if (sys.role !== 'system' || user.role !== 'user' || asst.role !== 'assistant') continue;
  if (checkTexts.has(user.content.replace(/^题目：\n/, '').trim())) { skipped++; continue; }
  const messages = [{ role: 'system', content: sys.content }, { role: 'user', content: user.content }];
  if (k < N.lora) {
    out.push({ id: `lora:${k}`, messages, lora: true, think: false, output: asst.content });
    if (k < N.base) out.push({ id: `base:${k}`, messages, lora: false, think: false, output: asst.content });
  } else {
    const j = k - N.lora;
    imat.push({ id: `lora:i${j}`, messages, lora: true, think: false, output: asst.content });
    if (j < NI.base) imat.push({ id: `base:i${j}`, messages, lora: false, think: false, output: asst.content });
  }
  k++;
}
const ocrItem = (r, id) => {
  const asst = r.messages.find((m) => m.role === 'assistant');
  return { id, messages: [{ role: 'system', content: OCR_SYSTEM }, { role: 'user', content: ocrUserText(''), image: fs.readFileSync(r.images[0]).toString('base64') }], lora: false, think: false, output: asst.content };
};
const ocrAll = readJsonl(path.join(ROOT, 'train', 'data', 'ocr', 'valid.jsonl'));
ocrAll.slice(0, N.ocr).forEach((r, i) => out.push(ocrItem(r, `ocr:${i}`)));
ocrAll.slice(N.ocr, N.ocr + NI.ocr).forEach((r, i) => imat.push(ocrItem(r, `ocr:i${i}`)));
fs.writeFileSync(path.join(LOGS, 'calib-imatrix.jsonl'), imat.map((x) => JSON.stringify(x)).join('\n') + '\n');
const file = path.join(LOGS, 'calib.jsonl');
fs.writeFileSync(file, out.map((x) => JSON.stringify(x)).join('\n') + '\n');
const count = (p) => out.filter((x) => x.id.startsWith(p)).length;
console.log(`校准输入：lora ${count('lora:')} 条、base ${count('base:')} 条、ocr ${count('ocr:')} 条（和核对输入重复、去掉的 ${skipped} 条）→ ${path.relative(ROOT, file)}`);
console.log(`收集重要性矩阵用：${imat.length} 条（lora ${imat.filter((x) => x.id.startsWith('lora:')).length}、base ${imat.filter((x) => x.id.startsWith('base:')).length}、ocr ${imat.filter((x) => x.id.startsWith('ocr:')).length}）→ train/logs/prune/calib-imatrix.jsonl`);
