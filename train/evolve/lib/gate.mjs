// 闸门：新版本能不能采用。
//   - 开发集（eval/problems.js）、过去问第二组开发集：逐题配对比（同一道题旧版、新版各做几次，做对几次）；
//   - 保留集：只比汇总（“完全符合题意”的次数），不看逐题——按团队规则，保留集和各测试集只看汇总。
// 规则（阶段一定下、还没用过；数值在 DEFAULTS 里，改要 leader 和用户同意）：
//   不采用：任何一题从“每次都对”变成“每次都错”；或者变差的题明显多于变好的题（符号检验，单侧 p < 0.05）；
//          或者保留集合计比旧版少 holdoutTolerance 题次以上。
//   要人看：其余任何变差的题（每题只做 2 次，掉一次可能是随机波动），列出来由人判断。
// 通过闸门也只是“可以提议采用”：换手机上的 adapter.gguf 要用户点头。
import fs from 'node:fs';

export const DEFAULTS = { pValue: 0.05, holdoutTolerance: 2 };
const DEV_SETS = ['dev', 'exam2-dev']; // 只有这两种可以逐题看

/**
 * 第一次用真的两版走闸门的输入：任务一 12-03 衡量第三版、第五版的结果文件（docs/team/README.md 18:50 一节）。
 * 过去问第二组是整组跑的，读的时候要给 exam2DevIds。gate.mjs 的默认；12-01 练习的空跑拼出的数据就是第五版的，也用它。
 */
export const V3_V5 = {
  modelBase: 'shuxing-2b-v3', modelNew: 'shuxing-2b-v5',
  devBase: 'eval/results/2026-12-03T09-43-42.json', devNew: 'eval/results/2026-12-03T09-41-51.json',
  exam2Base: 'eval/results/2026-12-03T08-26-59.json', exam2New: 'eval/results/2026-12-03T08-41-25.json',
  holdoutBase: 'eval/results/2026-12-03T08-58-04.md', holdoutNew: 'eval/results/2026-12-03T09-01-28.md',
};

/**
 * 读开发集类的评测结果（.json）：一个文件一个模型。
 * 过去问第二组整组跑的结果（题集 exam2，开发集和测试集混在一起）：要给 exam2DevIds（第二组开发集的题号），
 * 只留开发集的行；测试集的行读进来就丢掉，不计数、不返回（测试集只看汇总）。开发集的题号缺了任何一道就报错。
 */
export function readDev(file, { exam2DevIds = null } = {}) {
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = j.results || [];
  if (res.length !== 1) throw new Error(`${file}：要正好一个模型的结果，这里有 ${res.length} 个`);
  let rows = res[0].rows;
  let sets = [...new Set(rows.map((r) => r.set))];
  if (sets.length === 1 && sets[0] === 'exam2' && exam2DevIds) {
    rows = rows.filter((r) => exam2DevIds.has(r.id));
    const got = new Set(rows.map((r) => r.id));
    const missing = [...exam2DevIds].filter((id) => !got.has(id));
    if (missing.length) throw new Error(`${file}：过去问第二组开发集缺 ${missing.length} 道`);
    sets = ['exam2-dev'];
  }
  if (sets.length !== 1 || !DEV_SETS.includes(sets[0])) throw new Error(`${file} 的题集是 ${sets.join('、')}，只有开发集和过去问第二组开发集可以逐题比`);
  return { file, model: res[0].model, set: sets[0], rows: rows.map((r) => ({ id: r.id, run: r.run, correct: !!r.correct })) };
}

/** 读保留集（或别的只能看汇总的题集）的汇总：只取“题集”行和汇总表里这个模型的那一行，读到第一个“## ”小节就停 */
export function readSummary(file, model) {
  const head = [];
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) { if (l.startsWith('## ')) break; head.push(l); }
  const m = /^题集：([^，]+)，共 (\d+) 道(?:，每题重复 (\d+) 次)?/.exec(head.find((l) => l.startsWith('题集：')) || '');
  if (!m) throw new Error(`${file}：找不到题集行`);
  const header = head.find((l) => l.startsWith('| 模型 |') && l.includes('完全符合题意'));
  const row = head.find((l) => l.startsWith(`| ${model} |`) && header && l.split('|').length === header.split('|').length);
  if (!row) throw new Error(`${file}：汇总表里没有 ${model}`);
  const col = header.split('|').map((s) => s.trim()).indexOf('完全符合题意');
  const pct = Number(row.split('|').map((s) => s.trim())[col].replace('%', ''));
  const n = Number(m[2]) * Number(m[3] || 1);
  return { file, model, set: m[1], problems: Number(m[2]), runs: Number(m[3] || 1), n, pct, correct: Math.round((pct / 100) * n) };
}

// 符号检验：变差 w 题、变好 b 题，两版一样好时“变差的至少 w 题”的概率
function signTestP(w, b) {
  const n = w + b;
  if (!n) return 1;
  let p = 0, c = 1; // c = C(n, i)
  for (let i = 0; i <= n; i++) { if (i >= w) p += c; c = (c * (n - i)) / (i + 1); }
  return p / 2 ** n;
}

/** 逐题配对：base、cand 是 readDev 的结果 */
export function compareDev(base, cand) {
  if (base.set !== cand.set) throw new Error(`题集不一样：${base.set} / ${cand.set}`);
  const per = new Map();
  for (const [who, d] of [['base', base], ['cand', cand]]) for (const r of d.rows) {
    if (!per.has(r.id)) per.set(r.id, { id: r.id, base: 0, cand: 0, baseRuns: 0, candRuns: 0 });
    const x = per.get(r.id);
    x[who] += r.correct ? 1 : 0;
    x[`${who}Runs`]++;
  }
  const items = [...per.values()];
  const mismatched = items.filter((x) => x.baseRuns !== x.candRuns).map((x) => x.id);
  const worse = items.filter((x) => x.cand < x.base), better = items.filter((x) => x.cand > x.base);
  return {
    set: base.set, baseModel: base.model, candModel: cand.model, problems: items.length,
    n: items.reduce((s, x) => s + x.baseRuns, 0),
    base: items.reduce((s, x) => s + x.base, 0), cand: items.reduce((s, x) => s + x.cand, 0),
    worse: worse.map(({ id, base: b, cand: c, baseRuns }) => ({ id, from: `${b}/${baseRuns}`, to: `${c}/${baseRuns}` })),
    better: better.length,
    collapsed: worse.filter((x) => x.base === x.baseRuns && x.cand === 0).map((x) => x.id),
    p: signTestP(worse.length, better.length), mismatched,
  };
}

/** 判断：dev 是 compareDev 的结果列表，holdout 是 [{ base: readSummary, cand: readSummary }] */
export function decide({ dev = [], holdout = [] }, opt = {}) {
  const o = { ...DEFAULTS, ...opt };
  const reasons = [], review = [];
  for (const d of dev) {
    if (d.mismatched.length) reasons.push(`${d.set}：两版做的题或次数对不上（${d.mismatched.join('、')}）`);
    for (const id of d.collapsed) reasons.push(`${d.set} ${id}：旧版每次都对，新版每次都错`);
    if (d.worse.length > d.better && d.p < o.pValue) reasons.push(`${d.set}：变差 ${d.worse.length} 题、变好 ${d.better} 题（符号检验 p = ${d.p.toFixed(3)}）`);
    for (const x of d.worse) if (!d.collapsed.includes(x.id)) review.push(`${d.set} ${x.id}：${x.from} → ${x.to}`);
  }
  for (const h of holdout) {
    if (h.base.n !== h.cand.n || h.base.set !== h.cand.set) reasons.push(`保留集：两版的题集或次数不一样（${h.base.set} ${h.base.n} / ${h.cand.set} ${h.cand.n}）`);
    else if (h.cand.correct < h.base.correct - o.holdoutTolerance) reasons.push(`${h.base.set}：完全符合题意 ${h.cand.correct}/${h.cand.n}，旧版 ${h.base.correct}/${h.base.n}，少了 ${h.base.correct - h.cand.correct} 题次（允许 ${o.holdoutTolerance}）`);
  }
  return { pass: reasons.length === 0, reasons, review, options: o };
}
