// 两个模型在同一题集上按题配对比较（符号检验），只输出汇总，不列题号（测试集只看汇总）。
//   node train/paired.mjs <A 的结果 .json> <B 的结果 .json> [--split dev|test] [--name-a 第三版 --name-b 第五版]
// 结果文件：scripts/eval.js 或 train/bank_eval.mjs 写的 eval/results/*.json（results[0].rows[] 每行有 id、correct）。
// --split：过去问第二组只比开发集或测试集（eval/exam2.js 里的 split）。
// 每道题算“几轮做对”（每题 2 轮时是 0、1、2）：B 比 A 多的题、少的题、一样的题；
// 符号检验：只看多、少不一样的题，假设两个模型一样好，多和少各占一半，算出现这么偏（或更偏）的概率（双侧）。
// 标准误按题算（同一道题的几轮不是独立的）：每题做对的比例 x_i，正确率 = x_i 的平均，标准误 = x_i 的标准差 / √题数。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : null);
const files = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
if (files.length !== 2) { console.error('用法：node train/paired.mjs <A.json> <B.json> [--split dev|test]'); process.exit(2); }
const split = opt('split');
const nameA = opt('name-a') || 'A', nameB = opt('name-b') || 'B';
let keep = null;
if (split) {
  const { EXAM2 } = await import(path.join(ROOT, 'eval', 'exam2.js'));
  keep = new Set(EXAM2.filter((p) => p.split === split).map((p) => p.id));
}
const load = (f) => {
  const J = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (J.results.length !== 1) throw new Error(`${f} 里有 ${J.results.length} 个模型，只支持 1 个`);
  const m = new Map();
  for (const r of J.results[0].rows) {
    if (keep && !keep.has(r.id)) continue;
    const e = m.get(r.id) || { ok: 0, n: 0 };
    e.n++; if (r.correct) e.ok++;
    m.set(r.id, e);
  }
  return { model: J.results[0].model, m };
};
const A = load(files[0]), B = load(files[1]);
const ids = [...A.m.keys()].filter((id) => B.m.has(id));
const missing = new Set([...A.m.keys(), ...B.m.keys()]).size - ids.length;
const sumOf = (X, key) => ids.reduce((s, id) => s + X.m.get(id)[key], 0);
let more = 0, less = 0, tie = 0;
const xa = [], xb = [], d = [];
for (const id of ids) {
  const a = A.m.get(id), b = B.m.get(id);
  const pa = a.ok / a.n, pb = b.ok / b.n;
  xa.push(pa); xb.push(pb); d.push(pb - pa);
  if (pb > pa) more++; else if (pb < pa) less++; else tie++;
}
// 二项分布 Binomial(n, 1/2) 的双侧精确检验
function signTest(w, l) {
  const n = w + l;
  if (!n) return 1;
  const k = Math.min(w, l);
  let c = 1, tail = 0; // c = C(n, i)
  for (let i = 0; i <= k; i++) { tail += c; c = (c * (n - i)) / (i + 1); }
  return Math.min(1, (2 * tail) / 2 ** n);
}
const mean = (x) => x.reduce((s, v) => s + v, 0) / x.length;
const se = (x) => { const m = mean(x); return Math.sqrt(x.reduce((s, v) => s + (v - m) ** 2, 0) / (x.length - 1) / x.length); };
const pp = (v) => `${(v * 100).toFixed(1)}`;
const n = ids.length;
console.log(`${split ? `（${split === 'test' ? '测试集' : '开发集'}）` : ''}${n} 道题${missing ? `（另有 ${missing} 道只在一边有，没算）` : ''}，${sumOf(A, 'n')} / ${sumOf(B, 'n')} 题次`);
console.log(`  ${nameA}（${A.model}）完全正确 ${sumOf(A, 'ok')}/${sumOf(A, 'n')}（${pp(mean(xa))}% ± ${pp(se(xa))}）`);
console.log(`  ${nameB}（${B.model}）完全正确 ${sumOf(B, 'ok')}/${sumOf(B, 'n')}（${pp(mean(xb))}% ± ${pp(se(xb))}）`);
console.log(`  差 ${sumOf(B, 'ok') - sumOf(A, 'ok') >= 0 ? '+' : ''}${sumOf(B, 'ok') - sumOf(A, 'ok')} 题次（${pp(mean(d))} 个百分点，标准误 ± ${pp(se(d))}）；按题：${nameB}做对轮数多的 ${more} 题、少的 ${less} 题、一样的 ${tie} 题；符号检验 p = ${signTest(more, less).toFixed(3)}`);
