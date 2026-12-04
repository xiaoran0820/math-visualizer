// 算出全部练习输出的特征，存成一个文件，三项分析和进化流程都从它读（不调用模型）。
//   node train/evolve/features.mjs [--attempts <练习输出.jsonl>] [--verdicts <人工结论.jsonl>] [--out <文件>]
// 默认：12-01 正式练习（5,258 遍）和它的 398 条人工结论 → train/evolve/runs/<练习文件名>/features.jsonl
// 输出里只有题号和数字、检查报出来的话，不含题目原文；但题号能对回练习题，按 train/real 的规矩不对外发布。
import path from 'node:path';
import { loadProblems, loadAttempts, loadVerdicts, attemptsFile, verdictsFile, writeJsonl, rel, ROOT } from './lib/data.mjs';
import { attemptFeatures } from './lib/features.mjs';

const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const aFile = path.resolve(arg('attempts', attemptsFile()));
const vFile = path.resolve(arg('verdicts', verdictsFile()));
const out = path.resolve(arg('out', path.join(ROOT, 'train', 'evolve', 'runs', path.basename(aFile, '.jsonl'), 'features.jsonl')));

const problems = loadProblems();
const rows = loadAttempts(aFile);
const verdicts = loadVerdicts(vFile);
const t0 = Date.now();
const feats = [];
for (const [i, r] of rows.entries()) {
  const p = problems.get(r.id);
  if (!p) throw new Error(`练习题里没有 ${r.id}`);
  if (p.split !== 'train') throw new Error(`${r.id} 不是练习题（split = ${p.split}），不能拿来分析`);
  feats.push(attemptFeatures(p, r, verdicts));
  if ((i + 1) % 500 === 0) process.stderr.write(`${i + 1}/${rows.length} 遍，${((Date.now() - t0) / 1000).toFixed(0)} 秒\n`);
}
writeJsonl(out, feats);
const labeled = feats.filter((f) => f.human).length;
console.log(`${feats.length} 遍（人工核对过的 ${labeled} 遍）→ ${rel(out)}，用时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
if (labeled !== verdicts.size) console.log(`注意：人工结论 ${verdicts.size} 条，对上的只有 ${labeled} 条`);
