// 第 18 条顺带查的“答案取数取错”的 22 道（judge-side.mjs 第 2 节列的）：图上用文字照写正确答案，批改的“答案的数”能不能全对上。
// 照写的文字是人按每道题的正确答案写的（复数写成 z = 3 + 2i，选序号写成“正确的是 (1)(4)”，带字母的写成 S = 7/3 πa²），
// 用 buildScene 建一个只有这条 Text 的场景，再用 verify.mjs 的 figureNumbers 读数、按 verify.mjs 的 near 比。
//   node train/teacher/answer-literal.mjs
import fs from 'node:fs';
import { numbersFromAnswer, figureNumbers } from '../practice/verify.mjs';
import { buildScene } from '../../public/lib/scene.js';
const reserved = new Set(fs.readFileSync('docs/team/reserved-ids.txt', 'utf8').split(/\s+/).filter((x) => x && !x.startsWith('#')));
if (reserved.size < 500) throw new Error('预留题名单不对');
const probs = new Map(fs.readFileSync('train/real/practice/problems.jsonl', 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((p) => p.split === 'train' && !reserved.has(p.id)).map((p) => [p.id, p]));
const near = (a, b) => Math.abs(a - b) <= 0.006 + 1e-4 * Math.abs(a); // 抄自 verify.mjs
const T = {
  'gk-I-choice-113': 'z = -3/5 + 4/5 i', 'gk-I-choice-122': 'z = 3 + i', 'gk-I-choice-184': 'z = -1 + 3/2 i', 'gk-I-choice-209': 'z = -1/3 + √3/3 i',
  'gk-II-choice-21': 'z = -1 + 1/2 i', 'gk-II-choice-71': 'z = 3 + 2i', 'gk-II-choice-79': 'z = 4/5 - 3/5 i', 'gk-II-choice-92': 'z = 1 + 3i', 'gk-II-choice-140': 'z̄ = -1 - 2i',
  'gk-I-choice-3': '真命题：q1, q4', 'gk-I-choice-15': '真命题：P1, P4', 'gk-I-choice-19': '真命题：p2, p4', 'gk-I-choice-84': '真命题：p1, p4',
  'gk-I-choice-135': '正确的是 (1)(4)', 'gk-I-choice-153': '正确的是 (1)(3)(4)', 'gk-I-choice-156': 'p1 = p4 = 0.4, p2 = p3 = 0.1',
  'gk-I-fill-31': '正确的是 (2)(3)', 'gk-I-fill-64': '正确的是 (2)(3)', 'gk-II-fill-2': '正确的是 (1)(2)(3)(5)',
  'gk-I-choice-7': 'S = 7/3 πa²', 'gk-I-choice-139': 'r = ∛(M2/(3M1)) · R', 'gk-II-choice-5': 'S = 6πa²',
};
let ok = 0;
for (const [id, text] of Object.entries(T)) {
  const p = probs.get(id); if (!p) throw new Error(`${id} 不在 train 划分或是预留题，停下`);
  const ans = numbersFromAnswer(p.answer);
  const sc = buildScene([`Text("${text}", (0, 0))`], {});
  const fig = figureNumbers(sc);
  const hit = ans.filter((n) => fig.some((f) => near(n.v, f)));
  const all = ans.length > 0 && hit.length === ans.length;
  if (all) ok++;
  console.log(`${all ? '对得上' : '对不上'}　${id}　图上写「${text}」读到 ${JSON.stringify(fig)}；答案取出 ${JSON.stringify(ans.map((n) => +n.v.toFixed(4)))}`);
}
console.log(`照写正确答案能全对上的：${ok} / ${Object.keys(T).length}`);
