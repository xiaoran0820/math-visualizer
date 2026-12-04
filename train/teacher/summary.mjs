// 老师试跑的汇总和人工核对辅助：同一份题单上，几份记录（老师模型、v3 的 12-01 练习……）按严格标准并排比较。
//   node train/teacher/summary.mjs <记录.jsonl> [<记录2.jsonl> …] [--ids train/teacher/ids-120.txt]
//   node train/teacher/summary.mjs <记录.jsonl> --todo           列出还没人工核对的自动判对（按核对顺序）
//   node train/teacher/summary.mjs <记录.jsonl> --show <题号> <direct|best3|app> <k>   打印一遍的完整内容，人工核对用
// 只读练习题（train 划分）。不调用模型。
//
// 判对分两层（定义见 eval/LOG.md 2026-12-03 16:27）：
//   自动判对 = train/practice/verify.mjs 的 judge 判 correct（上限）；
//   做对     = 自动判对，并且人工逐条核对过、三条都对。只有这个才写“做对”。
// 两种看法：
//   按题（给训练找数据）：这道题有没有一遍做对；第 1 遍、4 遍直接作答、再加完整流程分开报。
//   App（给用户的那一版）：完整流程每一遍，看 App 给用户看的那一版（模型命令加程序补画）。
//     老师试跑的记录里存了 appOutput；12-01 练习的记录没存，用模型命令重新补画（程序补画是确定的，结果相同）。
// 人工结论从两处读（格式都是 review.mjs 写的那种，每行 {id, kind, k, ok, cat, reason}）：
//   train/real/practice/review/<记录文件名>.verdicts.jsonl（review.mjs 写的，核对的是模型自己写的那一版）；
//   train/teacher/runs/<记录文件名>/extra-verdicts.jsonl（手写追加；App 那一版用 kind: "app"）。
//   App 那一版和模型自己写的一样（程序没有补画）时，直接用 best3 那一遍的人工结论。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAnalysis, evaluateCommands } from '../../public/lib/pipeline.js';
import { extractFacts } from '../../public/lib/constraints.js';
import { checksFromAnswer, numbersFromAnswer, judge } from '../practice/verify.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const files = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--show') { i += 3; continue; }
  if (argv[i].startsWith('--')) { if (['--ids'].includes(argv[i])) i++; continue; }
  files.push(path.resolve(argv[i]));
}
if (!files.length) { console.error('用法见文件开头'); process.exit(1); }
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : []);
const problems = new Map(read(path.join(ROOT, 'train/real/practice/problems.jsonl')).filter((p) => p.split === 'train').map((p) => [p.id, p]));
const idsFile = path.resolve(opt('ids', path.join(ROOT, 'train/teacher/ids-120.txt')));
const ids = fs.readFileSync(idsFile, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
for (const id of ids) if (!problems.has(id)) { console.error(`题单里有不是练习题（train 划分）的题号：${id}`); process.exit(1); }
const idSet = new Set(ids);
const cache = new Map();
const cacheOf = (p) => {
  if (!cache.has(p.id)) cache.set(p.id, { extracted: extractFacts(p.question), answerChecks: checksFromAnswer(p.answer), answerNumbers: numbersFromAnswer(p.answer) });
  return cache.get(p.id);
};
const safeJudge = (p, out) => { try { return judge(p, out, cacheOf(p)); } catch (e) { return { verdict: 'judge-error' }; } };
// App 给用户看的那一版：有 appOutput 就用；没有就用模型命令重新补画
function appOf(r) {
  if (r.appOutput !== undefined) return r.appOutput;
  const a = parseAnalysis(r.output || '');
  if (!a) return r.output || '';
  const ev = evaluateCommands(a.commands, cacheOf(problems.get(r.id)).extracted);
  return JSON.stringify({ ...a, commands: ev.commands });
}

function load(file) {
  const base = path.basename(file, '.jsonl');
  const rows = read(file).filter((r) => r.kind !== 'summary' && idSet.has(r.id));
  const verdicts = new Map();
  for (const f of [path.join(ROOT, 'train/real/practice/review', `${base}.verdicts.jsonl`), path.join(ROOT, 'train/teacher/runs', base, 'extra-verdicts.jsonl')]) {
    for (const v of read(f)) verdicts.set(`${v.id}|${v.kind}|${v.k}`, v);
  }
  for (const r of rows) {
    const p = problems.get(r.id);
    r.auto = r.error ? 'error' : safeJudge(p, r.output).verdict; // 用现在的批改重判，不用跑的时候记下的
    r.human = verdicts.get(`${r.id}|${r.kind || 'direct'}|${r.k}`);
    if (r.kind === 'best3') {
      const app = r.error ? '' : appOf(r);
      r.appSame = app === r.output;
      r.appAuto = r.error ? 'error' : r.appSame ? r.auto : safeJudge(p, app).verdict;
      r.appHuman = verdicts.get(`${r.id}|app|${r.k}`) || (r.appSame ? r.human : undefined);
    }
  }
  return { file, base, rows, model: rows[0]?.model || base.replace(/-\d{4}-\d\d-\d\dT.*$/, '') };
}
const runs = files.map(load);

// ---------- --show：打印一遍的完整内容 ----------
if (argv.includes('--show')) {
  const i = argv.indexOf('--show');
  const [id, kind, k] = [argv[i + 1], argv[i + 2], Number(argv[i + 3])];
  const p = problems.get(id);
  if (!p) { console.error('不是练习题（train 划分）：' + id); process.exit(1); }
  const r = runs[0].rows.find((x) => x.id === id && (x.kind || 'direct') === (kind === 'app' ? 'best3' : kind) && x.k === k);
  if (!r) { console.error('没有这一遍'); process.exit(1); }
  const out = kind === 'app' ? appOf(r) : r.output;
  const a = parseAnalysis(out || '');
  const j = safeJudge(p, out);
  console.log(`=== ${id} ${kind}#${k}（${p.source}·${p.type || p.family || ''}） 自动：${j.verdict}`);
  console.log('题目：' + p.question.replace(/\s+/g, ' '));
  console.log('答案：' + String(p.answer).replace(/\s+/g, ' '));
  if (!a) { console.log('（解析不了）'); process.exit(0); }
  for (const f of ['title', 'knowns', 'goal', 'layout', 'insight']) console.log(`${f}：${typeof a[f] === 'string' ? a[f] : JSON.stringify(a[f])}`);
  a.commands.forEach((c, n) => console.log(`  ${n + 1}. ${c}`));
  const ev = evaluateCommands(a.commands, cacheOf(p).extracted);
  if (ev.added.length) console.log('程序补画：' + ev.added.map((x) => x.src || JSON.stringify(x)).join('；'));
  const f4 = (v) => (typeof v === 'number' ? +v.toFixed(4) : v);
  const val = (v) => (v == null ? '（空）' : typeof v === 'number' ? f4(v) : v.T === 'point' ? `(${f4(v.x)}, ${f4(v.y)}${v.z !== undefined ? ', ' + f4(v.z) : ''})` : v.T === 'text' ? `「${v.text}」` : v.T === 'row' ? `[${v.cells.join(' | ')}]` : v.T === 'angle' ? `${f4(v.deg)}°` : v.T);
  console.log('图里：' + ev.scene.objects.filter((o) => o.lineNo !== -1).map((o) => `${o.name}=${val(o.value)}${o.labelText && o.labelText !== o.name ? `「${o.labelText}」` : ''}`).join('；'));
  if (ev.errors.length) console.log('报错：' + ev.errors.map((e) => e.message).join('；'));
  console.log(`批改：题目条件 ${j.facts?.sat}/${j.facts?.total}，答案的曲线/点 ${j.answer?.sat}/${j.answer?.total}，答案的数 ${j.numbers?.hit}/${j.numbers?.total} ${JSON.stringify(j.numbers?.values || [])}${j.flaws?.length ? '，毛病：' + j.flaws.join('；') : ''}`);
  process.exit(0);
}

// ---------- --todo：还没人工核对的自动判对 ----------
if (argv.includes('--todo')) {
  const { rows, base } = runs[0];
  const order = (r) => (r.kind === 'best3' ? 10 : 0) + r.k;
  const byId = new Map();
  for (const r of rows) (byId.get(r.id) || byId.set(r.id, []).get(r.id)).push(r);
  const need = [], needApp = [];
  for (const id of ids) {
    const rs = (byId.get(id) || []).sort((a, b) => order(a) - order(b));
    // 按题：按顺序第一遍自动判对的；核对不过就看下一遍，直到有一遍过（和 review.mjs 一样）
    for (const r of rs.filter((x) => x.auto === 'correct')) {
      if (!r.human) { need.push(`${r.id} ${r.kind || 'direct'}#${r.k}`); break; }
      if (r.human.ok) break;
    }
    // App：每一遍完整流程，App 那一版自动判对的都要核对
    for (const r of rs.filter((x) => x.kind === 'best3' && x.appAuto === 'correct' && !x.appHuman)) needApp.push(`${r.id} app#${r.k}${r.appSame ? '（和 best3 那一遍相同）' : ''}`);
  }
  console.log(`按题要核对的 ${need.length} 遍（用 review.mjs 核对，结论写进 train/real/practice/review/${base}.verdicts.jsonl）：\n${need.join('\n') || '（没有）'}`);
  console.log(`\nApp 那一版要核对的 ${needApp.length} 遍（结论追加进 train/teacher/runs/${base}/extra-verdicts.jsonl，kind 写 "app"）：\n${needApp.join('\n') || '（没有）'}`);
  process.exit(0);
}

// ---------- 汇总 ----------
const pc = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : '—');
const ok = (r) => r.auto === 'correct' && r.human?.ok === true;
const appOk = (r) => r.appAuto === 'correct' && r.appHuman?.ok === true;
function stats(run, subset) {
  const rows = run.rows.filter((r) => subset.has(r.id));
  const has = new Set(rows.map((r) => r.id));
  const direct = rows.filter((r) => (r.kind || 'direct') === 'direct'), best3 = rows.filter((r) => r.kind === 'best3');
  const probs = (f) => new Set(rows.filter(f).map((r) => r.id));
  return {
    n: has.size,
    first: { auto: probs((r) => (r.kind || 'direct') === 'direct' && r.k === 0 && r.auto === 'correct'), ok: probs((r) => (r.kind || 'direct') === 'direct' && r.k === 0 && ok(r)) },
    anyDirect: { auto: probs((r) => (r.kind || 'direct') === 'direct' && r.auto === 'correct'), ok: probs((r) => (r.kind || 'direct') === 'direct' && ok(r)) },
    any: { auto: probs((r) => r.auto === 'correct' || r.appAuto === 'correct'), ok: probs((r) => ok(r) || appOk(r)) },
    unreviewed: rows.filter((r) => (r.auto === 'correct' && !r.human) || (r.appAuto === 'correct' && !r.appHuman)).length,
    direct: direct.length, best3: best3.length,
    app: { runs: best3.length, auto: best3.filter((r) => r.appAuto === 'correct').length, ok: best3.filter(appOk).length, probs: new Set(best3.map((r) => r.id)).size },
  };
}
const sources = [...new Set(ids.map((id) => problems.get(id).source))].sort();
const v5 = new Set(read(path.join(ROOT, 'train/real/practice/v5-items.jsonl')).map((x) => x.id));
const subsets = [['全部', new Set(ids)], ...sources.map((s) => [s, new Set(ids.filter((id) => problems.get(id).source === s))]), ['第五版没用过的', new Set(ids.filter((id) => !v5.has(id)))]];
console.log(`# 老师试跑汇总（题单 ${path.relative(ROOT, idsFile)}，${ids.length} 道）\n`);
console.log('“做对”= 自动判对并且人工核对三条都对；括号里是自动判对（上限）。还没核对完时，“做对”偏低、括号偏高。\n');
for (const [name, set] of subsets) {
  console.log(`### ${name}（${set.size} 道）\n`);
  console.log('| 记录 | 有记录的题 | 第 1 遍直接作答做对 | 直接作答任一遍做对 | 任一遍做对（含完整流程） | App 那一版做对（按遍） | 还没核对的自动判对 |');
  console.log('|---|---|---|---|---|---|---|');
  for (const run of runs) {
    const s = stats(run, set);
    const cell = (x) => `${x.ok.size}（${x.auto.size}）`;
    console.log(`| ${run.model} | ${s.n} | ${s.direct ? cell(s.first) : '—'} | ${s.direct ? cell(s.anyDirect) : '—'} | ${cell(s.any)} | ${s.app.runs ? `${s.app.ok}/${s.app.runs} = ${pc(s.app.ok, s.app.runs)}（${s.app.auto}）` : '—'} | ${s.unreviewed} |`);
  }
  console.log('');
}
// 两份记录按题配对（符号检验）：“任一遍做对”和“App 那一版做对的遍数”
function signTest(b, c) {
  const n = b + c;
  if (!n) return 1;
  let p = 0;
  const C = (n, k) => { let x = 1; for (let i = 1; i <= k; i++) x = (x * (n - k + i)) / i; return x; };
  for (let i = 0; i <= Math.min(b, c); i++) p += C(n, i) / 2 ** n;
  return Math.min(1, 2 * p);
}
if (runs.length >= 2) {
  console.log('### 两两比较（按题配对，符号检验，全部题）\n');
  const all = new Set(ids);
  for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++) {
    const A = runs[i], B = runs[j];
    const common = ids.filter((id) => A.rows.some((r) => r.id === id) && B.rows.some((r) => r.id === id));
    const okSet = (run) => new Set(run.rows.filter((r) => ok(r) || appOk(r)).map((r) => r.id));
    const a = okSet(A), b = okSet(B);
    const onlyA = common.filter((id) => a.has(id) && !b.has(id)).length, onlyB = common.filter((id) => b.has(id) && !a.has(id)).length;
    console.log(`- ${A.model} 对 ${B.model}（共同 ${common.length} 道）：任一遍做对，只有前者对 ${onlyA} 道、只有后者对 ${onlyB} 道，p = ${signTest(onlyA, onlyB).toFixed(3)}`);
    const appCount = (run, id) => run.rows.filter((r) => r.id === id && r.kind === 'best3' && appOk(r)).length;
    const both = common.filter((id) => A.rows.some((r) => r.id === id && r.kind === 'best3') && B.rows.some((r) => r.id === id && r.kind === 'best3'));
    if (both.length) {
      const more = both.filter((id) => appCount(A, id) > appCount(B, id)).length, less = both.filter((id) => appCount(A, id) < appCount(B, id)).length;
      console.log(`  App 那一版做对的遍数（两份都有完整流程的 ${both.length} 道）：前者多 ${more} 道、后者多 ${less} 道，p = ${signTest(more, less).toFixed(3)}`);
    }
  }
  void all;
}
