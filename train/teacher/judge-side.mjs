// 第 18 条顺带查出的两处批改毛病，在 12-01 练习全部遍数、948 道题上量影响（任务四，2026-12-03）。
//   node train/teacher/judge-side.mjs <练习记录.jsonl>
// 1. 文字里的组合数、排列数“C(8,4)”“A(5,3)”被 textClaimFlaws 当成点 C(8,4)，报“图里没有这个点”：
//    数有这种毛病的遍；去掉这种毛病、其余都过（clean、题目条件、答案核对、答案的数，且强证据 > 0）会判对的遍逐个列出，要人工看是不是真对。
// 2. 答案取数（numbersFromAnswer）取错的题（图上照写正确答案对不对得上，见 answer-literal.mjs）：复数丢了 i、选序号或命题（(1)(3)、p₂）、
//    答案里带字母参数（πa²、M₁、R）。按答案原文的写法认，列出每道题和取出来的数，人工核。
// 只读能逐题看的：练习题只认 train 划分、去掉预留题，记录里有别的题就停。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge, numbersFromAnswer } from '../practice/verify.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const reserved = new Set(fs.readFileSync(path.join(ROOT, 'docs', 'team', 'reserved-ids.txt'), 'utf8').split(/\s+/).filter((x) => x && !x.startsWith('#')));
if (reserved.size < 500) throw new Error(`预留题只读到 ${reserved.size} 道，名单不对，停下`);
const P = new Map(fs.readFileSync(path.join(ROOT, 'train', 'real', 'practice', 'problems.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  .filter((p) => p.split === 'train' && !reserved.has(p.id)).map((p) => [p.id, p]));
const rows = fs.readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.kind !== 'summary' && typeof r.output === 'string');
if (rows.some((r) => !P.has(r.id))) throw new Error('记录里有不在 train 划分或是预留题的，停下');

const COMB = /^文字里写的 [CA]\s*\(\s*\d+\s*,\s*\d+\s*\) 图里没有这个点$/;
let withComb = 0;
const flipped = [];
for (const r of rows) {
  let J;
  try { J = judge(P.get(r.id), r.output, {}, {}); } catch { continue; }
  if (!J.flaws?.some((f) => COMB.test(f))) continue;
  withComb++;
  const rest = J.flaws.filter((f) => !COMB.test(f));
  const clean = J.drawable && !J.errors && !J.added && !J.unresolved && !rest.length;
  const numbersOk = J.numbers.total > 0 && J.numbers.hit === J.numbers.total;
  const strong = J.answer.sat + (numbersOk ? 1 : 0); // 近似：答案的数全中按有强证据算，逐遍人工看时再核
  if (clean && J.facts.sat === J.facts.total && J.answer.sat === J.answer.total && (numbersOk || !J.numbers.total) && strong > 0) flipped.push(`${r.id}#${r.kind}${r.k ?? ''}`);
}
console.log(`## 1. 组合数当成点\n有这种毛病的遍：${withComb} / ${rows.length}；只因为它判错的：${flipped.length}${flipped.length ? '：' + flipped.join('、') : ''}\n`);

const strip = (a) => a.replace(/^[A-D][：:]\s*/, '').replace(/\\(?:frac|dfrac|sqrt|pi|mathrm|left|right|cdot|times|in|infty|cup|cap|leq|geq|le|ge|lt|gt|neq|pm|circ|text|quad|qquad|overrightarrow|ln|sin|cos|tan|log|cdots)/g, ' ').replace(/\\[{},;!]/g, ' ');
const mathOf = (a) => (strip(a).match(/\$[^$]*\$/g) || []).join(' ');
const KINDS = [
  ['复数（答案带 i，取数时丢了 i）', (a) => /(?:\d|\})\s*(?:\\mathrm\{i\}|i)(?![a-z])|[+-]\s*(?:\\mathrm\{i\}|i)(?![a-z])/.test(a)],
  ['选序号或命题（(1)(3)、p₂、q₁）', (a) => /\(\d\)\s*\(\d\)|(?:\\mathrm\{[pPqQ]\}|\b[pPqQ])_\{?\d/.test(a)],
  ['答案里带字母参数（πa²、M₁、R）', (a) => !/=|＝|\\in\b/.test(a) && /\b(?:a|R|M)\b|M_\{?\d/.test(mathOf(a)) && !/\b[xy]\b/.test(mathOf(a))],
];
console.log('## 2. 答案取数取错的题（图上照写正确答案能不能对上：train/teacher/answer-literal-output.txt）');
for (const [name, f] of KINDS) {
  const ps = [...P.values()].filter((p) => f(String(p.answer)));
  console.log(`- ${name}：${ps.length} 道`);
  for (const p of ps) console.log(`  - ${p.id}「${String(p.answer).replace(/\s+/g, ' ').slice(0, 60)}」→ 取出 ${JSON.stringify(numbersFromAnswer(p.answer).map((n) => n.text))}`);
}
