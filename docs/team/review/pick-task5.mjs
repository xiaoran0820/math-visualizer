// leader（2026-12-03）：任务五“Claude 写示范解答”小规模试验的题单。
// 从 12-01 练过的练习题（train 划分）里，去掉第五版训练用过的 145 道、老师试跑的 120 道，按来源各抽一半，固定种子。
// 预留题（docs/team/reserved-ids.txt）混进一道就停；不是 train 划分的混进一道就停。
// 题单按“题库、高考、题库、高考……”交替排，取前面任意偶数道都是两种来源各一半。
//   node docs/team/review/pick-task5.mjs [--n 60] [--seed 5] [--out docs/team/task-5-ids.txt]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng, shuffle } from '../../../train/gen/util.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const N = Number(arg('n', 60)), SEED = Number(arg('seed', 5));
const P = (...a) => path.join(ROOT, ...a);
const out = path.resolve(arg('out', P('docs/team/task-5-ids.txt')));
const lines = (f) => fs.readFileSync(f, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const read = (f) => lines(f).map((l) => JSON.parse(l));

const V3 = 'shuxing-2b-v3-2026-12-01T08-03-37';
const all = read(P('train/real/practice/problems.jsonl'));
const train = new Map(all.filter((p) => p.split === 'train').map((p) => [p.id, p]));
const practiced = read(P('train/real/practice/attempts', `${V3}.jsonl`)).filter((r) => r.kind === 'summary').map((r) => r.id);
const notTrain = practiced.filter((id) => !train.has(id));
if (notTrain.length) throw new Error(`练习记录里有 ${notTrain.length} 道不是 train 划分，停下`);
const reserved = new Set(lines(P('docs/team/reserved-ids.txt')).filter((x) => !x.startsWith('#')));
if (reserved.size < 500) throw new Error(`预留题只读到 ${reserved.size} 个，停下`);
const v5 = new Set(read(P('train/real/practice/v5-items.jsonl')).map((x) => x.id));
const pilot = new Set(lines(P('train/teacher/ids-120.txt')));
if (v5.size !== 145 || pilot.size !== 120) throw new Error(`第五版 ${v5.size} 道、试跑 ${pilot.size} 道，和预期的 145、120 不一样，停下`);

const pool = practiced.filter((id) => !v5.has(id) && !pilot.has(id));
const badPool = pool.filter((id) => reserved.has(id));
if (badPool.length) throw new Error(`候选里有 ${badPool.length} 道预留题，停下`);
const sources = [...new Set(pool.map((id) => train.get(id).source))].sort();
const per = N / sources.length;
if (!Number.isInteger(per)) throw new Error('题数要能被来源数整除');
const r = rng(SEED);
const bySource = sources.map((s) => shuffle(r, pool.filter((id) => train.get(id).source === s)).slice(0, per));
const picked = [];
for (let i = 0; i < per; i++) for (const list of bySource) picked.push(list[i]);
if (picked.length !== N || new Set(picked).size !== N) throw new Error('抽出来的题数不对');
for (const id of picked) {
  if (reserved.has(id) || v5.has(id) || pilot.has(id) || !train.has(id)) throw new Error(`题单里有不该有的题，停下`);
}
fs.writeFileSync(out, picked.join('\n') + '\n');
const tally = (ids, f) => { const m = {}; for (const id of ids) { const k = String(f(train.get(id)) ?? '（空）'); m[k] = (m[k] || 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('，'); };
console.log(`练过的 ${practiced.length} 道；第五版用过的 ${practiced.filter((id) => v5.has(id)).length} 道；试跑题单 ${practiced.filter((id) => pilot.has(id)).length} 道，其中也在第五版里的 ${practiced.filter((id) => pilot.has(id) && v5.has(id)).length} 道`);
console.log(`候选（两样都去掉）${pool.length} 道：${tally(pool, (p) => p.source)}；里面预留题 ${badPool.length} 道`);
console.log(`抽了 ${picked.length} 道（种子 ${SEED}）→ ${path.relative(ROOT, out)}：${tally(picked, (p) => p.source)}`);
console.log(`  候选按答案种类：${tally(pool, (p) => p.answerKind)}`);
console.log(`  题单按答案种类：${tally(picked, (p) => p.answerKind)}`);
console.log(`  题单里高考题的题型：${tally(picked.filter((id) => train.get(id).source === 'gaokao'), (p) => p.type)}`);
console.log(`  前 20 道：${tally(picked.slice(0, 20), (p) => p.source)}`);
