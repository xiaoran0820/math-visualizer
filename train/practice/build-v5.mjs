// 第五版训练数据（2026-12-01，你选的「78 道加重写的 67 道」）：
//   第三版的全部数据（train/data/mlx-v3）+ 练习里人工核对过的 145 道真题（每道一条，重复 REPEAT 次）。
//   node train/practice/build-v5.mjs [REPEAT，默认 2] [随机种子，默认 5]
// 145 道 = 核对通过的 78 遍（原样）+ 67 遍“图对、只错在说明字段”的（说明字段按 train/real/practice/review/rewrite-67.mjs 改写）。
// 两种都做同样的清理：值为空、也没有别的命令引用的命令（两条直线的“第二个交点”之类）去掉，画面不变。
// 每条都要过：JSON 往返不变、现在的批改判对且没有图上的毛病、长度不超过输出格式的上限、图里每个对象的值和清理前一样。
// 题目和输出里有题库、高考原题：写在 train/data/mlx-v5（不提交）和 train/real/practice/（不公开）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAnalysis } from '../../public/lib/pipeline.js';
import { buildScene } from '../../public/lib/scene.js';
import { ANALYZE_SYSTEM_TUNED, analyzeUserText } from '../../public/lib/prompts.js';
import { judge } from './verify.mjs';
import { rng, shuffle } from '../gen/util.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPEAT = Number(process.argv[2]) || 2, SEED = Number(process.argv[3]) || 5;
const BASE = 'shuxing-2b-v3-2026-12-01T08-03-37';
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const jsonl = (p) => rd(p).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const problems = Object.fromEntries(jsonl('train/real/practice/problems.jsonl').map((p) => [p.id, p]));
const rows = jsonl(`train/real/practice/attempts/${BASE}.jsonl`).filter((r) => r.kind !== 'summary');
const verdicts = jsonl(`train/real/practice/review/${BASE}.verdicts.jsonl`);
const { default: patches } = await import(path.join(ROOT, 'train/real/practice/review/rewrite-67.mjs'));

const attemptOf = (id, which) => {
  const [kind, k] = which.split('#');
  const r = rows.find((x) => x.id === id && x.kind === kind && x.k === Number(k));
  if (!r) throw new Error(`找不到 ${id} ${which}`);
  return r;
};
const FIELDS = ['title', 'category', 'knowns', 'goal', 'layout', 'commands', 'insight'];
const LIMIT = { title: 30, goal: 200, layout: 500, insight: 240 };

// 值为空、名字没被别的命令引用（或者没有名字）的命令：什么也不画，去掉
function dropEmpty(commands) {
  const sc = buildScene(commands, {});
  const dead = new Set();
  for (const o of sc.objects) {
    if (o.lineNo < 0 || (o.value !== null && o.value !== undefined)) continue;
    const named = !/^_/.test(o.name);
    const used = named && commands.some((c, i) => i !== o.lineNo && new RegExp(`(?<![A-Za-z0-9_'])${o.name.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}(?![A-Za-z0-9_'])`).test(c));
    if (!used) dead.add(o.lineNo);
  }
  return { commands: commands.filter((_, i) => !dead.has(i)), dropped: commands.filter((_, i) => dead.has(i)) };
}
// 图里每个有名字的对象的值（清理、改写前后要一样）
const sig = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' ? +x.toFixed(6) : typeof x === 'function' ? undefined : x));
const values = (commands) => Object.fromEntries(buildScene(commands, {}).objects.filter((o) => !/^_/.test(o.name)).map((o) => [o.name, sig(o.value)]));

const items = [], problemsLog = [];
function add(id, which, source, patch) {
  const p = problems[id], r = attemptOf(id, which);
  const a = parseAnalysis(r.output);
  const before = values(a.commands);
  let commands = a.commands.slice();
  const changes = [];
  if (patch) {
    for (const d of patch.drop || []) {
      const i = commands.indexOf(d);
      if (i < 0) throw new Error(`${id}：要删的命令不在里面：${d}`);
      commands.splice(i, 1); changes.push(`删 ${d}`);
    }
    for (const [o, n] of Object.entries(patch.replace || {})) {
      const i = commands.indexOf(o);
      if (i < 0) throw new Error(`${id}：要换的命令不在里面：${o}`);
      commands[i] = n; changes.push(`换 ${o} → ${n}`);
    }
  }
  const cleaned = dropEmpty(commands);
  commands = cleaned.commands;
  for (const d of cleaned.dropped) changes.push(`删空命令 ${d}`);
  const out = Object.fromEntries(FIELDS.map((f) => [f, f === 'commands' ? commands : a[f]]));
  if (patch) for (const [f, v] of Object.entries(patch.set)) { if (!FIELDS.includes(f) || f === 'commands') throw new Error(`${id}：不能改 ${f}`); out[f] = v; changes.push(`改 ${f}`); }
  // 检查
  const raw = JSON.stringify(out);
  const back = parseAnalysis(raw);
  if (JSON.stringify(back.commands) !== JSON.stringify(commands)) throw new Error(`${id}：JSON 往返后命令变了`);
  const j = judge(p, raw);
  if (j.verdict !== 'correct' || (j.flaws || []).length) throw new Error(`${id}：批改 ${j.verdict} ${(j.flaws || []).join('；')}`);
  for (const [f, n] of Object.entries(LIMIT)) if (String(out[f] || '').length > n) throw new Error(`${id}：${f} 超长`);
  if (out.knowns.length > 10 || out.knowns.some((s) => s.length > 120) || commands.length > 60 || commands.some((c) => c.length > 160)) throw new Error(`${id}：超长`);
  const after = values(commands);
  for (const [name, v] of Object.entries(after)) if (before[name] !== v) throw new Error(`${id}：${name} 的值变了`);
  items.push({ id, which, source, rewritten: !!patch, messages: [
    { role: 'system', content: ANALYZE_SYSTEM_TUNED },
    { role: 'user', content: analyzeUserText(p.question, '', false) },
    { role: 'assistant', content: raw },
  ] });
  problemsLog.push({ id, which, source, rewritten: !!patch, changes });
}

for (const v of verdicts.filter((x) => x.ok)) add(v.id, `${v.kind}#${v.k}`, v.id.startsWith('bank-') ? 'bank' : 'gaokao', null);
for (const pt of patches) add(pt.id, pt.which, pt.id.startsWith('bank-') ? 'bank' : 'gaokao', pt);
if (new Set(items.map((x) => x.id)).size !== items.length) throw new Error('有题出现了两次');

// 第五版 = 第三版的训练、验证数据 + 145 道练习题（只进训练集，每道 REPEAT 次），训练集整体打乱
const v3train = rd('train/data/mlx-v3/train.jsonl').split('\n').filter((l) => l.trim());
const v3valid = rd('train/data/mlx-v3/valid.jsonl').split('\n').filter((l) => l.trim());
const practice = items.flatMap((x) => Array.from({ length: REPEAT }, () => JSON.stringify({ messages: x.messages })));
const train = shuffle(rng(SEED), [...v3train, ...practice]);
const dir = path.join(ROOT, 'train/data/mlx-v5');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'train.jsonl'), train.join('\n') + '\n');
fs.writeFileSync(path.join(dir, 'valid.jsonl'), v3valid.join('\n') + '\n');
const count = (f) => items.filter(f).length;
const meta = {
  base: 'mlx-v3', repeat: REPEAT, seed: SEED, v3train: v3train.length, v3valid: v3valid.length,
  practiceProblems: items.length, practiceExamples: practice.length, train: train.length, valid: v3valid.length,
  practice: { bank: count((x) => x.source === 'bank'), gaokao: count((x) => x.source === 'gaokao'), asIs: count((x) => !x.rewritten), rewritten: count((x) => x.rewritten) },
  attempts: `train/real/practice/attempts/${BASE}.jsonl`,
};
fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
// 145 道各自的来历和改动（不公开）
fs.writeFileSync(path.join(ROOT, 'train/real/practice/v5-items.jsonl'), items.map(({ messages, ...x }) => JSON.stringify({ ...x, changes: problemsLog.find((p) => p.id === x.id).changes, output: messages[2].content })).join('\n') + '\n');
console.log(JSON.stringify(meta));
const withChanges = problemsLog.filter((p) => p.changes.length);
console.log(`有改动的 ${withChanges.length} 道：原样的 ${withChanges.filter((p) => !p.rewritten).length} 道只删了空命令；改写的 ${withChanges.filter((p) => p.rewritten).length} 道`);
for (const p of withChanges.filter((x) => x.changes.some((c) => c.startsWith('删') || c.startsWith('换')))) console.log(`  ${p.id} ${p.which}：${p.changes.filter((c) => c.startsWith('删') || c.startsWith('换')).join('；')}`);
