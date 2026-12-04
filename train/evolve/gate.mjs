// 闸门：拿真的新旧两版评测结果走一遍（docs/self-evolve.md 5.2；规则在 lib/gate.mjs）。
// 默认是 12-03 任务一衡量第三版、第五版的结果文件（17:14～18:45 跑的，docs/team/README.md 18:50 一节）：
//   开发集、过去问第二组开发集逐题配对；保留集只读结果 .md 的题集行和汇总行。
// 过去问第二组是整组跑的（开发集和测试集混在一起），这里只留开发集的 29 道，测试集的行读进来就丢掉、不计不看。
//   node train/evolve/gate.mjs [--dev-base …json --dev-new …json --exam2-base …json --exam2-new …json
//                               --holdout-base …md --holdout-new …md --model-base 名字 --model-new 名字]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, rel } from './lib/data.mjs';
import { readDev, readSummary, compareDev, decide, V3_V5 } from './lib/gate.mjs';
import { EXAM_SETS } from '../../eval/exam-sets.js';

const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const R = (p) => path.resolve(ROOT, p);
const files = {
  devBase: R(arg('dev-base', V3_V5.devBase)), devNew: R(arg('dev-new', V3_V5.devNew)),
  exam2Base: R(arg('exam2-base', V3_V5.exam2Base)), exam2New: R(arg('exam2-new', V3_V5.exam2New)),
  holdoutBase: R(arg('holdout-base', V3_V5.holdoutBase)), holdoutNew: R(arg('holdout-new', V3_V5.holdoutNew)),
};
const modelBase = arg('model-base', V3_V5.modelBase), modelNew = arg('model-new', V3_V5.modelNew);
const exam2DevIds = new Set(EXAM_SETS['exam2-dev'].map((p) => p.id));

const load = (f) => readDev(f, { exam2DevIds });
const pairs = [[load(files.devBase), load(files.devNew)], [load(files.exam2Base), load(files.exam2New)]];
for (const [b, c] of pairs) if (b.model !== modelBase || c.model !== modelNew) throw new Error(`模型对不上：${b.model} / ${c.model}（应为 ${modelBase} / ${modelNew}）`);
const dev = pairs.map(([b, c]) => compareDev(b, c));
const holdout = [{ base: readSummary(files.holdoutBase, modelBase), cand: readSummary(files.holdoutNew, modelNew) }];
const verdict = decide({ dev, holdout });

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const out = path.join(ROOT, 'train/evolve/runs', `gate-${modelBase}-${modelNew}-${stamp}`);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'gate.json'), JSON.stringify({ inputs: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, rel(v)])), modelBase, modelNew, dev, holdout, verdict }, null, 1) + '\n');

for (const d of dev) {
  console.log(`${d.set}（${d.problems} 道 × ${d.n / d.problems} 次，逐题配对）：${d.baseModel} ${d.base}/${d.n} → ${d.candModel} ${d.cand}/${d.n}；变差 ${d.worse.length} 题、变好 ${d.better} 题，单侧符号检验 p = ${d.p.toFixed(4)}；每次都对变每次都错 ${d.collapsed.length} 题`);
  for (const w of d.worse) console.log(`    变差：${w.id} ${w.from} → ${w.to}`);
}
for (const h of holdout) console.log(`${h.base.set}（只看汇总）：${h.base.model} ${h.base.correct}/${h.base.n} → ${h.cand.model} ${h.cand.correct}/${h.cand.n}（完全符合题意 ${h.base.pct}% → ${h.cand.pct}%）`);
console.log(`\n结论：${verdict.pass ? '通过' : '不通过'}`);
for (const r of verdict.reasons) console.log(`  不通过的理由：${r}`);
if (verdict.review.length) console.log(`  要人看 ${verdict.review.length} 题（见上面“变差”里不是“每次都对变每次都错”的）`);
console.log(`记录在 ${rel(out)}/gate.json`);
