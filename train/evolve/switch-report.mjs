// 开关对比（自查开、关）报数：照 eval/LOG.md 2026-12-03 21:02、22:07 两条开跑前登记的口径算。只读结果文件，不调用模型。
//   node train/evolve/switch-report.mjs <RUN_DIR>        结果写到屏幕，也存成 RUN_DIR/report.md
// 读 RUN_DIR/results.txt（switch-eval.sh 写的：题集 流程 结果文件），每个题集一对：best3（关）、best3-selfcheck（开）。
//   1 开发集、过去问第二组开发集：每题 2 轮里“完全符合题意”的次数，开、关逐题配对：两边总数，变好、变差、一样的题数，
//     符号检验 p（单侧看变差，双侧也报），有没有题从 2/2 变成 0/2；两个合起来（48 题）再算一次。
//   2 保留集：只报两边“完全符合题意”的合计（不逐题，不列题号）。
//   3 代价：平均调用次数、平均耗时，开比关多多少。
//   4 汇总表的其余几列：照抄 RUN_DIR/progress.txt 里 switch-eval.sh 打的汇总行（这里不重算）。
//   22:07 加的：自查报出的问题里有几条是“组合数当成点”（口径同 leader docs/team/review/probe-d18.mjs 的正则）。
//     能数的：开的那一边每次尝试记了自查报了几条（不分种类）；两边最后采用的那一版存了命令和说明，离线重跑自查能分出种类。
//     数不了的：中途被换掉的那几版没存说明，分不出种类。离线重跑用最后那一版的全部命令（含程序补画的），和流程里略有不同。
// 怎么判（提议，开不开由 leader 和用户定；阈值同闸门 lib/gate.mjs）：
//   变差：任何一题从 2/2 变成 0/2；或者变差的题明显多于变好的（单侧 p < 0.05）；或者保留集开比关少 2 题次以上（少 3 题次起）。
//   变好：变好的题明显多于变差的（单侧 p < 0.05），而且不算变差。其余记“看不出差别”。合起来的 48 题用来判。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScene } from '../../public/lib/scene.js';
import { selfcheck } from '../../public/lib/selfcheck.js';
import { dropOcrPreamble, dropRunawayFigure } from '../../public/lib/prompts.js';
import { PROBLEMS } from '../../eval/problems.js';
import { HOLDOUT } from '../../eval/holdout.js';
import { EXAM_SETS } from '../../eval/exam-sets.js';
import { DEFAULTS } from './lib/gate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUN = process.argv[2];
if (!RUN) { console.error('用法：node train/evolve/switch-report.mjs <RUN_DIR>'); process.exit(2); }
const COMB = /^文字里写的 [CA]\s*\(\s*\d+\s*,\s*\d+\s*\) 图里没有这个点$/;
const OFF = 'best3', ON = 'best3-selfcheck';
const isDrawable = (scene) => scene.objects.some((o) => !['number', 'boolean', 'string'].includes(o.kind)); // 同 pipeline.js

// ---------- 读结果 ----------
const pairs = new Map(); // 题集 → { best3: 文件, best3-selfcheck: 文件 }
for (const line of fs.readFileSync(path.join(RUN, 'results.txt'), 'utf8').split('\n')) {
  const [set, pipe, file] = line.trim().split(/\s+/);
  if (!file) continue;
  if (!pairs.has(set)) pairs.set(set, {});
  pairs.get(set)[pipe] = path.resolve(ROOT, file);
}
const rowsOf = (file) => {
  const J = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (J.results.length !== 1) throw new Error(`${file} 里有 ${J.results.length} 个结果`);
  return { model: J.results[0].model, pipeline: J.results[0].pipeline, rows: J.results[0].rows };
};

// 题目文字：开发集、保留集用原文；过去问没有原文，用评测时一样的缓存识别结果（phone-base），清理也一样
const ocrDir = path.join(ROOT, 'eval', 'exam', 'ocr', 'phone-base');
const textOf = (set, id) => {
  const list = set === 'dev' ? PROBLEMS : set === 'holdout' ? HOLDOUT : EXAM_SETS[set] || [];
  const p = list.find((x) => x.id === id);
  if (p?.text) return p.text;
  const f = path.join(ocrDir, `${id}.json`);
  return fs.existsSync(f) ? dropRunawayFigure(dropOcrPreamble(JSON.parse(fs.readFileSync(f, 'utf8')).text)) : '';
};

// ---------- 统计 ----------
const perProblem = (rows) => {
  const m = new Map();
  for (const r of rows) { const e = m.get(r.id) || { ok: 0, n: 0 }; e.n++; if (r.correct) e.ok++; m.set(r.id, e); }
  return m;
};
function binomTail(k, n) { // P(X >= k)，X ~ Binomial(n, 1/2)
  let c = 1, s = 0;
  for (let i = 0; i <= n; i++) { if (i >= k) s += c; c = (c * (n - i)) / (i + 1); }
  return n ? s / 2 ** n : 1;
}
const twoSided = (w, l) => Math.min(1, 2 * binomTail(Math.max(w, l), w + l));
const fmtP = (p) => (p >= 0.0995 ? p.toFixed(2) : p.toFixed(3));
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);

function paired(off, on) {
  const ids = [...off.keys()].filter((id) => on.has(id));
  let better = 0, worse = 0, same = 0;
  const fell = [], rose = [];
  for (const id of ids) {
    const a = off.get(id), b = on.get(id);
    if (b.ok > a.ok) better++; else if (b.ok < a.ok) worse++; else same++;
    if (a.ok === a.n && a.n > 0 && b.ok === 0) fell.push(id);
    if (b.ok === b.n && b.n > 0 && a.ok === 0) rose.push(id);
  }
  const sum = (m) => ids.reduce((s, id) => s + m.get(id).ok, 0), tot = (m) => ids.reduce((s, id) => s + m.get(id).n, 0);
  return { n: ids.length, offOk: sum(off), offN: tot(off), onOk: sum(on), onN: tot(on), better, worse, same, pWorse: binomTail(worse, worse + better), pTwo: twoSided(better, worse), fell, rose };
}

function selfIssues(set, rows) { // 最后采用的那一版离线重跑自查
  let n = 0, withAny = 0, total = 0, comb = 0, combRows = 0;
  for (const r of rows) {
    if (r.error || !r.finalCommands?.length) continue;
    n++;
    const scene = buildScene(r.finalCommands, {});
    const iss = isDrawable(scene) ? selfcheck({ question: textOf(set, r.id), analysis: { ...(r.analysis || {}), commands: r.finalCommands }, scene }) : [];
    const c = iss.filter((i) => COMB.test(i.message)).length;
    total += iss.length; comb += c;
    if (iss.length) withAny++;
    if (c) combRows++;
  }
  return { n, withAny, total, comb, combRows };
}
function liveCounts(rows) { // 开的那一边：流程里每次尝试记下的自查条数（不分种类）
  let tries = 0, withIssue = 0, total = 0, rowsWith = 0;
  for (const r of rows) {
    if (r.error) continue;
    let any = false;
    for (const a of r.attempts || []) {
      if (typeof a.selfcheck !== 'number') continue;
      tries++; total += a.selfcheck;
      if (a.selfcheck) { withIssue++; any = true; }
    }
    if (any) rowsWith++;
  }
  return { tries, withIssue, total, rowsWith };
}

// ---------- 出报告 ----------
const out = [];
const say = (s = '') => out.push(s);
say(`# 开关对比报数（${path.basename(RUN)}）`);
say();
say('口径照 `eval/LOG.md` 2026-12-03 21:02、22:07 两条（开跑前登记的）。关 = `best3`，开 = `best3-selfcheck`，每题 2 轮。');
const SETS = [['dev', '开发集'], ['exam2-dev', '过去问第二组开发集'], ['holdout', '保留集']];
const data = new Map();
for (const [set] of SETS) {
  const p = pairs.get(set);
  if (!p?.[OFF] || !p?.[ON]) { say(`\n${set}：缺结果文件，没法比`); continue; }
  data.set(set, { off: rowsOf(p[OFF]), on: rowsOf(p[ON]), files: p });
}
for (const [set, name] of SETS) {
  const d = data.get(set);
  if (!d) continue;
  say(`\n## ${name}`);
  say(`结果文件：关 \`${path.relative(ROOT, d.files[OFF])}\`，开 \`${path.relative(ROOT, d.files[ON])}\`；模型 ${d.off.model} / ${d.on.model}`);
  const errs = (x) => x.rows.filter((r) => r.error).length;
  if (errs(d.off) || errs(d.on)) say(`- 出错没算的题次：关 ${errs(d.off)}，开 ${errs(d.on)}`);
  const off = perProblem(d.off.rows), on = perProblem(d.on.rows);
  if (set === 'holdout') {
    const s = (m) => [...m.values()].reduce((a, e) => [a[0] + e.ok, a[1] + e.n], [0, 0]);
    const [a, an] = s(off), [b, bn] = s(on);
    say(`- 完全符合题意（只看合计）：关 ${a}/${an}，开 ${b}/${bn}，差 ${b - a >= 0 ? '+' : ''}${b - a} 题次`);
    d.sum = { off: a, on: b };
  } else {
    const r = paired(off, on);
    d.paired = r;
    say(`- 完全符合题意：关 ${r.offOk}/${r.offN}，开 ${r.onOk}/${r.onN}（${r.n} 题）`);
    say(`- 按题：变好 ${r.better}、变差 ${r.worse}、一样 ${r.same}；符号检验 单侧（看变差）p = ${fmtP(r.pWorse)}，双侧 p = ${fmtP(r.pTwo)}`);
    say(`- 从 2/2 变成 0/2：${r.fell.length ? r.fell.join('、') : '没有'}；反过来从 0/2 变成 2/2：${r.rose.length ? r.rose.join('、') : '没有'}`);
  }
  const ok = (x) => x.rows.filter((r) => !r.error);
  const cOff = avg(ok(d.off).map((r) => r.calls)), cOn = avg(ok(d.on).map((r) => r.calls));
  const tOff = avg(ok(d.off).map((r) => r.seconds)), tOn = avg(ok(d.on).map((r) => r.seconds));
  say(`- 代价：平均调用 关 ${cOff.toFixed(2)} 次、开 ${cOn.toFixed(2)} 次（${cOn - cOff >= 0 ? '+' : ''}${(cOn - cOff).toFixed(2)}）；平均耗时 关 ${tOff.toFixed(1)} 秒、开 ${tOn.toFixed(1)} 秒（${tOn - tOff >= 0 ? '+' : ''}${(tOn - tOff).toFixed(1)}，${tOff ? `${(((tOn - tOff) / tOff) * 100).toFixed(0)}%` : '—'}）`);
  const live = liveCounts(d.on.rows);
  say(`- 自查（开的一边，流程里记的，不分种类）：${live.tries} 次尝试里 ${live.withIssue} 次报了问题，共 ${live.total} 条；${live.rowsWith} 个题次至少有一次报了`);
  const sOff = selfIssues(set, d.off.rows), sOn = selfIssues(set, d.on.rows);
  say(`- 最后采用的那一版离线重跑自查：关 ${sOff.n} 个题次里 ${sOff.withAny} 个有问题、共 ${sOff.total} 条，其中“组合数当成点” ${sOff.comb} 条（${sOff.combRows} 个题次）；开 ${sOn.n} 个题次里 ${sOn.withAny} 个有问题、共 ${sOn.total} 条，其中“组合数当成点” ${sOn.comb} 条（${sOn.combRows} 个题次）`);
}

// 两个开发集合起来
const dv = data.get('dev'), ex = data.get('exam2-dev'), ho = data.get('holdout');
let verdict = '没法判（缺结果）';
if (dv && ex) {
  const merge = (k) => new Map([...perProblem(dv[k].rows), ...[...perProblem(ex[k].rows)].map(([id, e]) => [`exam2:${id}`, e])]);
  const r = paired(merge('off'), merge('on'));
  say('\n## 两个开发集合起来');
  say(`- 完全符合题意：关 ${r.offOk}/${r.offN}，开 ${r.onOk}/${r.onN}（${r.n} 题）`);
  say(`- 按题：变好 ${r.better}、变差 ${r.worse}、一样 ${r.same}；单侧（看变差）p = ${fmtP(r.pWorse)}，双侧 p = ${fmtP(r.pTwo)}；单侧（看变好）p = ${fmtP(binomTail(r.better, r.better + r.worse))}`);
  const reasons = [];
  if (r.fell.length) reasons.push(`${r.fell.length} 题从 2/2 变成 0/2`);
  if (r.pWorse < DEFAULTS.pValue) reasons.push(`变差的题明显多（单侧 p = ${fmtP(r.pWorse)}）`);
  if (ho?.sum && ho.sum.on < ho.sum.off - DEFAULTS.holdoutTolerance) reasons.push(`保留集少 ${ho.sum.off - ho.sum.on} 题次`);
  const pBetter = binomTail(r.better, r.better + r.worse);
  verdict = reasons.length ? `变差：${reasons.join('；')}` : pBetter < DEFAULTS.pValue ? `变好（单侧 p = ${fmtP(pBetter)}）` : '看不出差别';
  if (!ho?.sum) verdict += '（保留集缺结果，没算进去）';
}
say(`\n## 按开跑前定的规则：${verdict}`);
say('\n汇总表的其余几列（几何条件满足、最终无错误、首次作图成功、修正采用、题目条件满足、程序补全）照抄 `progress.txt` 里的汇总行；保留集的按题配对只看 `progress.txt` 里 `train/paired.mjs` 的汇总。');
const text = out.join('\n') + '\n';
fs.writeFileSync(path.join(RUN, 'report.md'), text);
process.stdout.write(text);
