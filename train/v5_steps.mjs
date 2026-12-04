// 方案 1（leader 12-04 的信）：第五版训练到第几步开始不列表格。
//   node train/v5_steps.mjs
// 只读 eval/results/ 里的结果文件，只看过去问第二组开发集（能逐题看；测试集不在这里看），只出汇总。
// “要表格的题”“列了表格”的算法和 train/v5_why.mjs 相同：题目的检验里有“列出表格”这一条；最后的图里有表格行。
// 前两行是 12-03 衡量（ABBA）的那两份，用来核对这个脚本和 v5_why.mjs 数得一样（第三版没列 4 题次、第五版 14 题次）；
// 后面是 12-04 用同一版代码（12-03 20:54 的指纹）跑的：第三版是任务二开关对比里“关”的那一次，第五版各步是任务一 08:00～08:31 跑的。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScene } from '../public/lib/scene.js';
import { runChecks } from '../public/lib/checks.js';
import { EXAM2 } from '../eval/exam2.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNS = [
  ['12-03 衡量 · 第三版', '2026-12-03T08-26-59.json'],
  ['12-03 衡量 · 第五版（855 步）', '2026-12-03T08-41-25.json'],
  ['12-04 · 第三版（任务二 07:47，开关关）', '2026-12-03T22-47-10.json'],
  ['12-04 · 第五版 214 步', '2026-12-03T23-07-56.json'],
  ['12-04 · 第五版 428 步', '2026-12-03T23-16-08.json'],
  ['12-04 · 第五版 642 步', '2026-12-03T23-24-39.json'],
  ['12-04 · 第五版 855 步（训练结束）', '2026-12-03T23-31-10.json'],
];
const rowSubs = (c) => (c.type === 'kind' && c.kind === 'row' ? [c] : (c.of || []).flatMap(rowSubs));
const dev = new Map(EXAM2.filter((p) => p.split === 'dev').map((p) => [p.id, p]));
const tableIds = new Set([...dev.values()].filter((p) => p.checks.some((c) => rowSubs(c).length)).map((p) => p.id));

console.log(`过去问第二组开发集 ${dev.size} 题，要表格的 ${tableIds.size} 题；每题 2 轮`);
console.log('| 哪一次 | 全部判对 | 要表格的题次 | 列了表格 | 没列表格 | 要表格的判对 | 没列表格又判错 | 复核和存的判定不一致 |');
console.log('|---|---:|---:|---:|---:|---:|---:|---:|');
for (const [name, f] of RUNS) {
  const J = JSON.parse(fs.readFileSync(path.join(root, 'eval', 'results', f), 'utf8'));
  // 12-03 衡量跑的是整个第二组（exam2），这里只留开发集的行
  if (!['exam2', 'exam2-dev'].includes(J.set) || J.results.length !== 1) throw new Error(`${f} 不是过去问第二组的单模型结果`);
  const rows = J.results[0].rows.filter((r) => dev.has(r.id));
  let ok = 0, t = 0, hasT = 0, tOk = 0, noTWrong = 0, mismatch = 0;
  for (const r of rows) {
    const p = dev.get(r.id);
    const sc = buildScene(r.finalCommands || [], {});
    if (runChecks(sc, p.checks).every((c) => c.ok) !== !!r.correct) mismatch++;
    if (r.correct) ok++;
    if (!tableIds.has(r.id)) continue;
    t++;
    const has = sc.objects.some((o) => o.value && o.value.T === 'row');
    if (has) hasT++;
    if (r.correct) tOk++;
    if (!has && !r.correct) noTWrong++;
  }
  console.log(`| ${name}（${J.results[0].model}） | ${ok}/${rows.length} | ${t} | ${hasT} | ${t - hasT} | ${tOk}/${t} | ${noTWrong} | ${mismatch} |`);
}
