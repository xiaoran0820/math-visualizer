// 老师模型试跑的题单：从 12-01 练习做过的 948 道练习题（train 划分）里，按来源各抽一半，固定种子，结果写成题号文件。
//   node train/teacher/pick.mjs [--n 120] [--seed 1] [--out train/teacher/ids-120.txt]
// 只读练习题（train 划分），测试题不碰。每道题另外标出：第五版有没有用它训练（v5-items.jsonl 的 145 道）、
// v3 在 12-01 练习里有没有人工核对过的全对（按题），方便之后分开报：
//   - 和 v3 比“谁做对的多”：用全部抽到的题（v3 没用这些题训练过）；
//   - 量“能给训练添多少新数据”：只看第五版没用过的题（第五版的 145 道正是 v3 做对的 78 道和只错说明的 67 道）。
// 以后量第五版、第六版时，第五版用过的题要去掉；老师试跑的输出如果拿去训练，这份题单里的题也要去掉。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng, shuffle } from '../gen/util.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const N = Number(arg('n', 120)), SEED = Number(arg('seed', 1));
const out = path.resolve(arg('out', path.join(ROOT, 'train', 'teacher', `ids-${N}.txt`)));
const P = (...a) => path.join(ROOT, ...a);
const read = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));

const V3 = 'shuxing-2b-v3-2026-12-01T08-03-37';
const train = new Map(read(P('train/real/practice/problems.jsonl')).filter((p) => p.split === 'train').map((p) => [p.id, p]));
const practiced = read(P('train/real/practice/attempts', `${V3}.jsonl`)).filter((r) => r.kind === 'summary').map((r) => r.id);
for (const id of practiced) if (!train.has(id)) throw new Error(`练习记录里有不是 train 划分的题：${id}`);
const v5 = new Set(read(P('train/real/practice/v5-items.jsonl')).map((x) => x.id));
const ok = new Set(read(P('train/real/practice/review', `${V3}.verdicts.jsonl`)).filter((v) => v.ok).map((v) => v.id));

const r = rng(SEED);
const sources = [...new Set(practiced.map((id) => train.get(id).source))].sort();
const per = Math.ceil(N / sources.length);
const picked = sources.flatMap((s) => shuffle(r, practiced.filter((id) => train.get(id).source === s)).slice(0, per)).slice(0, N);

// 预留题（docs/team/reserved-ids.txt，leader 12-03 17:50 决定封存）不练、不进训练、不逐题看：题单里混进一道就停
const reserved = new Set(fs.readFileSync(P('docs/team/reserved-ids.txt'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));
if (reserved.size < 500) throw new Error(`预留题清单只读到 ${reserved.size} 个题号，不对（应为 595）`);
const hit = picked.filter((id) => reserved.has(id));
if (hit.length) throw new Error(`题单里混进了预留题：${hit.slice(0, 5).join('、')}${hit.length > 5 ? ' 等' : ''}，停下，没写文件`);
fs.writeFileSync(out, picked.join('\n') + '\n');
const count = (f) => sources.map((s) => `${s} ${picked.filter((id) => train.get(id).source === s && f(id)).length}`).join('，');
console.log(`抽了 ${picked.length} 道（种子 ${SEED}）→ ${path.relative(ROOT, out)}`);
console.log(`  按来源：${count(() => true)}`);
console.log(`  第五版用过的：${count((id) => v5.has(id))}`);
console.log(`  v3 有人工核对全对的一遍：${count((id) => ok.has(id))}`);
