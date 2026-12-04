// leader（2026-12-04，总表第 39 条）：Claude 写示范解答放大的题单。用户原话「可以，放大」。
// 题池和小规模试验（pick-task5.mjs）是同一个：12-01 练过的练习题（train 划分）去掉第五版用过的 145 道、老师试跑的 120 道，共 696 道；
// 再去掉试验做过的 60 道（docs/team/task-5-ids.txt），剩 636 道，按来源打乱（固定种子），均分成 6 批，每批题库 64 道、高考 42 道。
// 每批一个目录 train/claude-demos/scale/b1 … b6，题单写在里面的 ids.txt，批内两种来源按比例穿插（做到一半停下来，比例也差不多）。
// 预留题、不是 train 划分的、试验做过的混进一道就停；ids.txt 已经在而内容不同也停（不许悄悄换掉一批正在做的题）。
//   node docs/team/review/pick-task5-scale.mjs [--seed 6] [--batches 6]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng, shuffle } from '../../../train/gen/util.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const SEED = Number(arg('seed', 6)), B = Number(arg('batches', 6));
const P = (...a) => path.join(ROOT, ...a);
const lines = (f) => fs.readFileSync(f, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const read = (f) => lines(f).map((l) => JSON.parse(l));

const V3 = 'shuxing-2b-v3-2026-12-01T08-03-37';
const train = new Map(read(P('train/real/practice/problems.jsonl')).filter((p) => p.split === 'train').map((p) => [p.id, p]));
const practiced = read(P('train/real/practice/attempts', `${V3}.jsonl`)).filter((r) => r.kind === 'summary').map((r) => r.id);
if (practiced.some((id) => !train.has(id))) throw new Error('练习记录里有不是 train 划分的题，停下');
const reserved = new Set(lines(P('docs/team/reserved-ids.txt')).filter((x) => !x.startsWith('#')));
if (reserved.size < 500) throw new Error(`预留题只读到 ${reserved.size} 个，停下`);
const v5 = new Set(read(P('train/real/practice/v5-items.jsonl')).map((x) => x.id));
const pilot = new Set(lines(P('train/teacher/ids-120.txt')));
const trial = new Set(lines(P('docs/team/task-5-ids.txt')));
if (v5.size !== 145 || pilot.size !== 120 || trial.size !== 60) throw new Error(`第五版 ${v5.size}、试跑 ${pilot.size}、试验 ${trial.size}，和预期的 145、120、60 不一样，停下`);

const pool = practiced.filter((id) => !v5.has(id) && !pilot.has(id) && !trial.has(id));
if (pool.some((id) => reserved.has(id))) throw new Error('候选里有预留题，停下');
const sources = [...new Set(pool.map((id) => train.get(id).source))].sort();
const r = rng(SEED);
const bySource = sources.map((s) => shuffle(r, pool.filter((id) => train.get(id).source === s)));
for (const list of bySource) if (list.length % B) throw new Error(`某个来源有 ${list.length} 道，不能均分成 ${B} 批`);
const tally = (ids, f) => { const m = {}; for (const id of ids) { const k = String(f(train.get(id)) ?? '（空）'); m[k] = (m[k] || 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('，'); };
console.log(`候选 ${pool.length} 道（696 − 试验的 60）：${tally(pool, (p) => p.source)}；种子 ${SEED}，分 ${B} 批`);
const seen = new Set();
for (let k = 0; k < B; k++) {
  const parts = bySource.map((list) => { const n = list.length / B; return list.slice(k * n, (k + 1) * n); });
  // 批内按比例穿插：每道题的位置是（它在本来源里的序号 + 0.5）/ 本来源在这一批的道数
  const batch = parts.flatMap((list, si) => list.map((id, j) => ({ id, key: (j + 0.5) / list.length, si }))).sort((a, b) => a.key - b.key || a.si - b.si).map((x) => x.id);
  for (const id of batch) {
    if (seen.has(id) || reserved.has(id) || v5.has(id) || pilot.has(id) || trial.has(id) || !train.has(id)) throw new Error(`第 ${k + 1} 批里有不该有的题，停下`);
    seen.add(id);
  }
  const dir = P('train/claude-demos/scale', `b${k + 1}`), file = path.join(dir, 'ids.txt'), text = batch.join('\n') + '\n';
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') !== text) throw new Error(`${path.relative(ROOT, file)} 已经在，内容和这次算的不一样，停下`);
  fs.mkdirSync(path.join(dir, 'drafts'), { recursive: true });
  fs.writeFileSync(file, text);
  console.log(`b${k + 1}：${batch.length} 道（${tally(batch, (p) => p.source)}）；答案种类：${tally(batch, (p) => p.answerKind)}；高考题型：${tally(batch.filter((id) => train.get(id).source === 'gaokao'), (p) => p.type)}；前 20 道：${tally(batch.slice(0, 20), (p) => p.source)}`);
}
if (seen.size !== pool.length) throw new Error(`分出去 ${seen.size} 道，候选 ${pool.length} 道，对不上`);
console.log(`合计 ${seen.size} 道，6 批互不重复；预留题 0、第五版 0、老师试跑 0、试验做过的 0`);
