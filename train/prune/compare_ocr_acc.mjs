// 压缩模型的核对：程序生成的 150 张识别图（train/data/ocr-test.jsonl，有标准答案），两份识别结果逐张比较。
// 逐字相同的不用看；不同的那些，逐张算字符准确率（和 train/ocr/eval_ocr.mjs 同一个算法），看是升是降。
//   node train/prune/compare_ocr_acc.mjs <结果名A> <结果名B> [--list]
// 结果在 train/logs/ocr-eval/<结果名>/<题号>.txt（eval_ocr.mjs 写的）。--list 逐张列出不同的那些（生成图，可以逐张看）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [A, B] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!A || !B) { console.error('用法：node train/prune/compare_ocr_acc.mjs <结果名A> <结果名B> [--list]'); process.exit(2); }
const truth = Object.fromEntries(fs.readFileSync(path.join(ROOT, 'train', 'data', 'ocr-test.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((it) => [it.id, it]));
const load = (name) => { const d = path.join(ROOT, 'train', 'logs', 'ocr-eval', name); return Object.fromEntries(fs.readdirSync(d).filter((f) => f.endsWith('.txt')).map((f) => [f.slice(0, -4), fs.readFileSync(path.join(d, f), 'utf8')])); };
const a = load(A), b = load(B);
// 和 eval_ocr.mjs 相同：只比较“有内容的字符”（去掉空白、$ 等排版符号），编辑距离
const chars = (s) => [...String(s).replace(/\$|\\[,;!]|\s+/g, '')];
function lev(x, y) {
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[y.length];
}
const acc = (t, g) => { const p = chars(t), q = chars(g); return p.length ? Math.max(0, 1 - lev(p, q) / p.length) : 0; };
const ids = Object.keys(a).filter((id) => id in b && truth[id]).sort();
const diff = ids.filter((id) => a[id] !== b[id]);
let up = 0, down = 0, same = 0, sumA = 0, sumB = 0, dA = 0, dB = 0;
const rows = [];
for (const id of ids) {
  const x = acc(truth[id].text, a[id]), y = acc(truth[id].text, b[id]);
  sumA += x; sumB += y;
  if (a[id] === b[id]) continue;
  dA += x; dB += y;
  if (y > x + 1e-9) up++; else if (y < x - 1e-9) down++; else same++;
  rows.push({ id, lang: truth[id].lang, a: x, b: y });
}
const pc = (v) => `${(v * 100).toFixed(1)}%`;
console.log(`识别（生成的 ${ids.length} 张）${A} → ${B}：逐字相同 ${ids.length - diff.length}，不同 ${diff.length}`);
console.log(`  不同的 ${diff.length} 张：准确率升 ${up}、降 ${down}、不变 ${same}；这些张的平均准确率 ${pc(dA / (diff.length || 1))} → ${pc(dB / (diff.length || 1))}`);
console.log(`  全部 ${ids.length} 张的平均准确率 ${pc(sumA / ids.length)} → ${pc(sumB / ids.length)}`);
if (process.argv.includes('--list')) for (const r of rows) console.log(`  ${r.id}（${r.lang}）${pc(r.a)} → ${pc(r.b)}`);
