// 训练用过的、准备用的题，和各评测集之间有没有同一道题（leader 12-04，总表第 43 条交任务一）。
//   node train/dup_eval.mjs > train/logs/dup-eval-output.txt
// 比法照 docs/team/review/dup-scan.mjs（norm、grams、sim 三个函数原样抄来）：
//   1. 规范化（去题号、空白、只管排版的命令）以后完全相同，算同题。
//   2. 两种重合比例（每 5 个字符一段）：重合的段数占“两道合起来”的、占“较短那道”的（较短那道不到 15 段时记 0）。
//      同题的水平（leader 看过题面的 12 对里最低的）：第一种 ≥ 0.57 或第二种 ≥ 0.83；“相近”的门槛是 0.35、0.7。
//      dup-scan.mjs 只对高考题算比例（题库的题是同一个模板换数字出的，本来就相近）；这里训练一侧每一条都算，
//      按训练一侧的来源分开报：模板生成的数据单独一行，比例高不一定是同题。
// 评测一侧只数个数，不输出题面和题号。训练一侧列题号；模板生成的数据没有题号，列“文件:行号”。
// 训练一侧：
//   用过的：train/data/ 下各版作图数据（train + valid；题面取用户消息“题目：”后面、修正说明前面那段），
//           识别数据 train/data/ocr（题面取要模型写出的转写）；
//   准备用的：练习题里可看的题（split=train、不在保留名单里；示范都从这里出）。
// 评测一侧：开发集、保留集、新题型集、过去问第一组、第二组（题面用评测时用的 phone-base 识别结果）、京大 KUM 28 题、
//   题库测试集（problems.jsonl 的 split=test）、保留名单。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (...p) => path.join(ROOT, ...p);
const SAME_J = 0.57, SAME_C = 0.83, NEAR_J = 0.35, NEAR_C = 0.7;

// ---- 以下三个函数和 docs/team/review/dup-scan.mjs 一字不差 ----
const FULL = { '，': ',', '；': ';', '：': ':', '（': '(', '）': ')', '．': '.', '。': '.', '？': '?' };
const norm = (q) => String(q)
  .replace(/^\s*\d{1,2}\s*[.．、]\s*/, '')
  .replace(/\\(quad|qquad|left|right|displaystyle|limits|bigg?|Bigg?)(?![a-zA-Z])/g, '')
  .replace(/\\[,;!: ]/g, '')
  .replace(/[，；：（）．。？]/g, (c) => FULL[c])
  .replace(/[\s~]/g, '');
const grams = (s) => { const g = new Set(); for (let i = 0; i + 5 <= s.length; i++) g.add(s.slice(i, i + 5)); return g; };
// ---- 抄完 ----

const readJsonl = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));

// ---------- 评测一侧 ----------
const reserved = new Set(fs.readFileSync(rel('docs', 'team', 'reserved-ids.txt'), 'utf8').split(/\s+/).filter((s) => s && !s.startsWith('#')));
if (reserved.size < 500) throw new Error(`保留名单只有 ${reserved.size} 道，少于 500 道，停止`);
const practice = readJsonl(rel('train', 'real', 'practice', 'problems.jsonl'));
const { PROBLEMS } = await import(rel('eval', 'problems.js'));
const { HOLDOUT } = await import(rel('eval', 'holdout.js'));
const { FRESH } = await import(rel('eval', 'fresh.js'));
const { EXAM } = await import(rel('eval', 'exam.js'));
const { EXAM2 } = await import(rel('eval', 'exam2.js'));
const ocrText = (id) => {
  const f = rel('eval', 'exam', 'ocr', 'phone-base', `${id}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).text : null;
};
const kum = JSON.parse(fs.readFileSync(rel('train', 'real', 'web', 'kum-bench', 'rows.json'), 'utf8')).rows.map((r) => r.row.question);
const EVAL = [
  ['开发集', PROBLEMS.map((p) => p.text)],
  ['保留集', HOLDOUT.map((p) => p.text)],
  ['新题型集', FRESH.map((p) => p.text)],
  ['过去问第一组', EXAM.map((p) => ocrText(p.id))],
  ['过去问第二组', EXAM2.map((p) => ocrText(p.id))],
  ['京大 KUM', kum],
  ['题库测试集', practice.filter((p) => p.split === 'test')],
  ['保留名单', practice.filter((p) => p.split === 'train' && reserved.has(p.id))],
];
const otherSplits = practice.filter((p) => p.split !== 'train' && p.split !== 'test').length;
const evalItems = []; // { set, k, g, ans }；ans 只给练习题文件里的题，只用来比“两边答案是否相同”，不输出
const missing = {};
for (const [set, list] of EVAL) for (const x of list) {
  const t = typeof x === 'string' || x == null ? x : x.question;
  if (typeof t !== 'string' || !t.trim()) { missing[set] = (missing[set] ?? 0) + 1; continue; }
  const k = norm(t);
  evalItems.push({ set, k, g: grams(k), ans: typeof x === 'object' && x ? x.answer : undefined });
}
const evalByKey = new Map();
for (const [i, e] of evalItems.entries()) { if (!evalByKey.has(e.k)) evalByKey.set(e.k, []); evalByKey.get(e.k).push(i); }
const index = new Map(); // 5 字符一段 → 含这一段的评测题
for (const [i, e] of evalItems.entries()) for (const x of e.g) { if (!index.has(x)) index.set(x, []); index.get(x).push(i); }

// ---------- 训练一侧 ----------
const GROUPS = [
  ['作图数据 mlx（最近一次生成的）', ['mlx']],
  ['作图数据第二版（mlx-v2、mlx-v2a）', ['mlx-v2', 'mlx-v2a']],
  ['作图数据第三版', ['mlx-v3']],
  ['作图数据第四版', ['mlx-v4']],
  ['作图数据第五版', ['mlx-v5']],
];
const STOP = ['你之前给出的作图', '请只使用系统提示', '程序核对发现', '其中这些命令有错', '补充说明：', '（附图是题目原图'];
const problemOf = (content) => {
  if (!content.startsWith('题目：\n')) return null;
  const paras = content.slice(4).split('\n\n');
  const keep = [];
  for (const p of paras) { if (STOP.some((s) => p.startsWith(s))) break; keep.push(p); }
  return keep.join('\n\n');
};
const train = new Map(); // 规范化后的题面 → { k, groups:Set, refs:[] }
const openIds = new Map(); // 可看的练习题：规范化后的题面 → 题号
for (const p of practice) if (p.split === 'train' && !reserved.has(p.id)) {
  const k = norm(p.question);
  if (!openIds.has(k)) openIds.set(k, []);
  openIds.get(k).push(p.id);
}
const add = (text, group, ref) => {
  const k = norm(text);
  if (!k) return;
  if (!train.has(k)) train.set(k, { k, groups: new Set(), refs: [] });
  const t = train.get(k);
  t.groups.add(group);
  t.refs.push(ref);
};
const counts = {};
for (const [group, dirs] of GROUPS) for (const d of dirs) for (const f of ['train.jsonl', 'valid.jsonl']) {
  const file = rel('train', 'data', d, f);
  if (!fs.existsSync(file)) continue;
  readJsonl(file).forEach((row, i) => {
    for (const m of row.messages) if (m.role === 'user') {
      const q = problemOf(m.content);
      if (q === null) throw new Error(`${d}/${f}:${i + 1} 的用户消息不是以“题目：”开头`);
      add(q, group, `${d}/${f}:${i + 1}`);
      counts[group] = (counts[group] ?? 0) + 1;
    }
  });
}
for (const f of ['train.jsonl', 'valid.jsonl']) {
  readJsonl(rel('train', 'data', 'ocr', f)).forEach((row, i) => {
    const a = row.messages.filter((m) => m.role === 'assistant');
    if (a.length !== 1) throw new Error(`ocr/${f}:${i + 1} 的转写不是一条`);
    add(a[0].content, '识别数据（ocr）', `ocr/${f}:${i + 1}`);
    counts['识别数据（ocr）'] = (counts['识别数据（ocr）'] ?? 0) + 1;
  });
}
const OPEN = '练习题里可看的题（准备用的）';
for (const p of practice) if (p.split === 'train' && !reserved.has(p.id)) { add(p.question, OPEN, p.id); counts[OPEN] = (counts[OPEN] ?? 0) + 1; }
// 高考题单列两行（dup-scan.mjs 的比例只对高考题算；也用来和 leader 第 43 条的数对照）
const GK_OPEN = `${OPEN}里的高考题`, GK_V5 = '作图数据第五版里的高考真题';
for (const t of train.values()) {
  if (!(openIds.get(t.k) ?? []).some((id) => id.startsWith('gk-'))) continue;
  if (t.groups.has(OPEN)) t.groups.add(GK_OPEN);
  if (t.groups.has('作图数据第五版')) t.groups.add(GK_V5);
}
const groupNames = [...GROUPS.map((g) => g[0]), GK_V5, '识别数据（ocr）', OPEN, GK_OPEN];
const answerOf = new Map(practice.map((p) => [p.id, p.answer]));
const maskNum = (k) => k.replace(/\d+(\.\d+)?/g, '#');
const pairs = []; // 达到同题水平、两边都是练习题文件里的题：[训练一侧题号, 评测题下标]

// 训练一侧的“题号”：可看的练习题用题号，其余用最前面的文件:行号
const label = (t) => {
  const ids = openIds.get(t.k);
  if (ids) return ids.join('、');
  return t.refs.length > 1 ? `${t.refs[0]} 等 ${t.refs.length} 处` : t.refs[0];
};

// ---------- 比 ----------
// res[group][set] = { exact:Set(评测题), same:Set, near:Set, maxJ, maxC, sameRefs:Set, exactRefs:Set }
const res = {};
for (const g of groupNames) { res[g] = {}; for (const [set] of EVAL) res[g][set] = { exact: new Set(), same: new Set(), near: new Set(), maxJ: 0, maxC: 0, exactRefs: new Set(), sameRefs: new Set() }; }
for (const t of train.values()) {
  const tg = grams(t.k);
  const hit = new Map();
  for (const x of tg) for (const i of index.get(x) ?? []) hit.set(i, (hit.get(i) ?? 0) + 1);
  const exactIdx = evalByKey.get(t.k) ?? [];
  for (const g of t.groups) for (const i of exactIdx) { const r = res[g][evalItems[i].set]; r.exact.add(i); r.exactRefs.add(label(t)); }
  for (const [i, inter] of hit) {
    const e = evalItems[i];
    const j = inter / (tg.size + e.g.size - inter || 1);
    const c = Math.min(tg.size, e.g.size) >= 15 ? inter / Math.min(tg.size, e.g.size) : 0;
    if ((j >= SAME_J || c >= SAME_C) && e.ans !== undefined) for (const id of openIds.get(t.k) ?? []) pairs.push([id, i, t.k]);
    for (const g of t.groups) {
      const r = res[g][e.set];
      if (j > r.maxJ) r.maxJ = j;
      if (c > r.maxC) r.maxC = c;
      if (j >= SAME_J || c >= SAME_C) { r.same.add(i); r.sameRefs.add(`${label(t)}（${j.toFixed(2)}/${c.toFixed(2)}）`); }
      if (j >= NEAR_J || c >= NEAR_C) r.near.add(i);
    }
  }
}

// ---------- 报 ----------
const out = [];
out.push('训练用过的、准备用的题，和各评测集之间的同题（node train/dup_eval.mjs）。评测一侧只数个数，不列题面和题号。');
out.push(`\n训练一侧（条数是题面出现的次数；去重以后共 ${train.size} 种题面）：`);
for (const g of groupNames) out.push(counts[g] !== undefined ? `  ${g}：${counts[g]} 条` : `  ${g}：${[...train.values()].filter((t) => t.groups.has(g)).length} 种题面`);
out.push('评测一侧：' + EVAL.map(([set, texts]) => `${set} ${texts.length} 道${missing[set] ? `（没有题面 ${missing[set]} 道，没比）` : ''}`).join('，') + (otherSplits ? `；练习题里另有 ${otherSplits} 道既不是 train 也不是 test，没比` : ''));
const sets = EVAL.map((e) => e[0]);
const table = (title, cell) => {
  out.push(`\n${title}`);
  out.push(`| 训练一侧 | ${sets.join(' | ')} |`);
  out.push(`|---|${sets.map(() => '---:').join('|')}|`);
  for (const g of groupNames) out.push(`| ${g} | ${sets.map((s) => cell(res[g][s])).join(' | ')} |`);
};
table('一、规范化以后完全相同：撞了几道评测题', (r) => String(r.exact.size));
table(`二、达到同题水平（第一种 ≥ ${SAME_J} 或第二种 ≥ ${SAME_C}）：撞了几道评测题`, (r) => String(r.same.size));
table(`三、相近（第一种 ≥ ${NEAR_J} 或第二种 ≥ ${NEAR_C}）：撞了几道评测题`, (r) => String(r.near.size));
table('四、两种比例的最高值（第一种/第二种）', (r) => `${r.maxJ.toFixed(2)}/${r.maxC.toFixed(2)}`);
out.push('\n五、训练一侧的题号（只列“完全相同”和“达到同题水平”的；括号里是两种比例）');
let any = false;
for (const g of groupNames) for (const s of sets) {
  const r = res[g][s];
  if (r.exactRefs.size) { any = true; out.push(`  ${g} × ${s}，完全相同：${[...r.exactRefs].join('；')}`); }
  if (r.sameRefs.size) { any = true; out.push(`  ${g} × ${s}，同题水平：${[...r.sameRefs].join('；')}`); }
}
if (!any) out.push('  没有');
// 达到同题水平的练习题对：是不是同一个模板换了数字（题面里的数都换成 # 以后相同），两边的标准答案是否相同（只数，不输出）
const byTrain = new Map();
for (const [id, i, k] of pairs) {
  const e = evalItems[i];
  const r = byTrain.get(id) ?? { n: 0, sameMasked: 0, sameAns: 0 };
  r.n++;
  if (maskNum(k) === maskNum(e.k)) r.sameMasked++;
  if (String(answerOf.get(id)).replace(/\s/g, '') === String(e.ans).replace(/\s/g, '')) r.sameAns++;
  byTrain.set(id, r);
}
out.push(`\n六、达到同题水平、两边都是练习题文件里的题（评测一侧是题库测试集或保留名单）：${pairs.length} 对，训练一侧 ${byTrain.size} 道`);
out.push(`  题面里的数都换成 # 以后完全相同（同一个模板换了数字）：${[...byTrain.values()].reduce((s, r) => s + r.sameMasked, 0)} 对`);
out.push(`  两边的标准答案相同：${[...byTrain.values()].reduce((s, r) => s + r.sameAns, 0)} 对`);
for (const [id, r] of byTrain) out.push(`  ${id}：${r.n} 对，换数字后相同 ${r.sameMasked}，答案相同 ${r.sameAns}`);
console.log(out.join('\n'));
