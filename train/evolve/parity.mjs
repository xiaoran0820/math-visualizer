// 核对 selfcheck.js 和 verify.mjs 不依赖答案的那几项逐条一致：在练习的全部输出上，两边报出的话一字不差、顺序相同，
// “{…} 没解析出来”的条数相同。不一致就列出来并以非零状态退出。
//   node train/evolve/parity.mjs [--attempts <练习输出.jsonl>]
import path from 'node:path';
import * as V from '../practice/verify.mjs';
import { loadProblems, loadAttempts, attemptsFile, evaluateOutput, rel } from './lib/data.mjs';
import { FLAW_GROUPS } from './lib/features.mjs';
import { selfcheck } from './selfcheck.js';

const argv = process.argv.slice(2);
const aFile = path.resolve(argv.includes('--attempts') ? argv[argv.indexOf('--attempts') + 1] : attemptsFile());
const problems = loadProblems();
const rows = loadAttempts(aFile);
const free = FLAW_GROUPS.filter((g) => !g.needsAnswer);
const t0 = Date.now();
let checked = 0, drawable = 0, flagged = 0, issues = 0;
const bad = [];
for (const [i, r] of rows.entries()) {
  const p = problems.get(r.id);
  if (!p) throw new Error(`练习题里没有 ${r.id}`);
  checked++;
  let ev = null;
  try { ev = r.error ? null : evaluateOutput(p, r.output); } catch { ev = null; }
  if (!ev || !ev.c.drawable) continue;
  drawable++;
  const { analysis: a, c } = ev;
  const want = free.flatMap((g) => g.run(a, c, p).map((m) => [g.id, m]));
  const got = selfcheck({ question: p.question, analysis: a, scene: c.scene, options: { unresolved: true } });
  const gotFlaws = got.filter((x) => x.id !== 'unresolved').map((x) => [x.id, x.message]);
  // verify 按组拼、selfcheck 按检查的顺序拼：textPoint 和 textFn 在两边都是先点后函数值，所以直接逐条比
  const same = JSON.stringify(want) === JSON.stringify(gotFlaws);
  const unresolvedSame = V.unresolvedText(c.scene).length === got.filter((x) => x.id === 'unresolved').length;
  if (gotFlaws.length) flagged++;
  issues += gotFlaws.length;
  if (!same || !unresolvedSame) bad.push({ id: r.id, which: `${r.kind}#${r.k}`, want, got: gotFlaws, unresolvedSame });
  if ((i + 1) % 1000 === 0) process.stderr.write(`${i + 1}/${rows.length} 遍，${((Date.now() - t0) / 1000).toFixed(0)} 秒\n`);
}
console.log(`${rel(aFile)}：${checked} 遍，能画的 ${drawable} 遍，自查报出问题的 ${flagged} 遍（${issues} 条），和 verify.mjs 不一致的 ${bad.length} 遍，用时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
for (const b of bad.slice(0, 20)) console.log(JSON.stringify(b));
process.exit(bad.length ? 1 : 0);
