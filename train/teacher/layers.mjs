// 错因分层：练习输出（train/practice/attempt.mjs 或 train/teacher/run.mjs 写的 attempts 文件）每一遍卡在哪一关。
// 不调用模型，只用现在的批改（train/practice/verify.mjs）和作图引擎重新建图；人工结论（review.mjs 写的 verdicts）有就用上。
//
//   node train/teacher/layers.mjs <attempts.jsonl> [--verdicts <verdicts.jsonl>] [--text-only <text-only.tsv>] [--whatif] [--examples N]
//   默认：12-01 正式练习（5,258 遍）、它的 398 条人工结论、67 道“图对只错说明”的清单。
//
// 漏斗（App 看到的那一版，程序补画算进去；按顺序，一遍记在它第一个过不去的关）：
//   1 输出不能用（不是 JSON、调用出错、画不出图）
//   2 命令出错：引擎不支持的写法（参数没定义成滑块、ax 连写、sin^2(x)、复数单位 i、常见函数用了大写名字）/ 模型写错（其余）
//   3 文字里引用了不存在的东西（画面上原样显示 {…}）
//   4 题目给的条件不满足：漏画（缺点、缺曲线、没有滑块、没有表格……）/ 数值、位置不对
//   5 答案的方程或点没画对
//   6 图上能自动查出的毛病（verify.mjs 的 flaws）：图的毛病 / 只有说明里写的点、函数值、同名的量和图对不上
//   7 答案的数在图里找不全：只对了一部分 / 图里有这个数但显示的是别的量 / 只写在说明里 / 图里算了但不对 / 图里什么都没算
//   8 自动判对，人工核对不过（12-01 核对时的类别）：文字错 / 措辞不当 / 图错 / 其他（多余误导、缺答案、退化、没有图形）
//   9 自动判对，没人工核对；10 人工核对：全对
// 每道题记它走得最远的那一遍所在的关（“这道题卡在哪”）；12-01 清单里“图对、只错在说明”的 67 道题单独记一关。
// 人工结论：review.mjs 写的 verdicts，再加上 train/teacher/runs/<attempts 文件名>/extra-verdicts.jsonl（任务四补核对的，格式相同）。
// --whatif：把“引擎不支持的写法”按假想的引擎兼容改写（自动建滑块、ax → a*x、sin^2(u) → sin(u)^2）再批改一次，
//   看多出多少自动判对——这是估算，不是改了引擎以后量的数（改写只是模拟，真改引擎要另做并在开发集、保留题上验证）。
// 输出：汇总表打到标准输出；每一遍的关卡写 train/teacher/runs/<attempts 文件名>/layers.jsonl（只有题号和数字，不含题目原文；
//   题号能对回练习题，按 train/real 的规矩不对外发布）。只读 split = train 的题；遇到别的划分直接报错退出。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge, figureNumbers, numbersFromAnswer } from '../practice/verify.mjs';
import { parseAnalysis, evaluateCommands } from '../../public/lib/pipeline.js';
import { extractFacts, describeViolations } from '../../public/lib/constraints.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const P = (...a) => path.join(ROOT, ...a);
const DEF = 'shuxing-2b-v3-2026-12-01T08-03-37';
const attemptsFile = path.resolve(argv[0] && !argv[0].startsWith('--') ? argv[0] : P('train/real/practice/attempts', `${DEF}.jsonl`));
const base = path.basename(attemptsFile, '.jsonl');
const verdictsFile = opt('verdicts', P('train/real/practice/review', `${base}.verdicts.jsonl`));
const textOnlyFile = opt('text-only', P('train/real/practice/review', `${base}.text-only.tsv`));
const EXAMPLES = Number(opt('examples', 0));

// ---------- 读数据 ----------
const problems = new Map();
for (const l of fs.readFileSync(P('train/real/practice/problems.jsonl'), 'utf8').trim().split('\n')) {
  const p = JSON.parse(l);
  problems.set(p.id, p);
}
const rows = fs.readFileSync(attemptsFile, 'utf8').trim().split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).filter((r) => r.kind !== 'summary');
for (const r of rows) {
  const p = problems.get(r.id);
  if (!p || p.split !== 'train') { console.error(`${r.id} 不是练习题（train 划分），这个脚本只分析练习题`); process.exit(1); }
}
const verdicts = new Map();
const extraFile = P('train/teacher/runs', base, 'extra-verdicts.jsonl');
for (const f of [verdictsFile, extraFile]) {
  if (!fs.existsSync(f)) continue;
  for (const l of fs.readFileSync(f, 'utf8').split('\n').filter((x) => x.trim())) {
    const v = JSON.parse(l);
    verdicts.set(`${v.id}|${v.kind}|${v.k}`, v);
  }
}
const textOnly = new Map(); // 题号 → 那一遍（图对、只错在说明字段）
if (fs.existsSync(textOnlyFile)) for (const l of fs.readFileSync(textOnlyFile, 'utf8').split('\n').filter((x) => x.trim())) {
  const [id, which, cat] = l.split('\t');
  textOnly.set(id, { which, cat });
}

// ---------- 命令出错：哪些是“引擎不支持的写法” ----------
const GREEK = /^(alpha|beta|gamma|delta|epsilon|theta|phi|varphi|omega|lambda|mu|rho|sigma|tau)$/;
// 常见的数学函数、圆锥曲线、平面：引擎现在不认这个名字（多是大写或别名），意思是确定的，可以考虑兼容
const STD_CMDS = new Set(['Sum', 'Min', 'Max', 'Log', 'Ln', 'Abs', 'Asin', 'Arcsin', 'Acos', 'Arccos', 'Atan', 'Arctan', 'Sin', 'Cos', 'Tan', 'Mean', 'Variance', 'Integrate', 'Focus', 'Ellipse', 'Hyperbola', 'Parabola', 'Plane']);
export function errorKind(e) {
  const key = e.ui?.[0] || '';
  const name = /「(.+?)」/.exec(e.message)?.[1] || '';
  if (key === 'undefinedName') {
    if (/^[a-df-hj-wz]$/.test(name) || GREEK.test(name)) return { engine: true, why: '参数没定义成滑块' };
    if (/^[a-wz][xy]$/.test(name)) return { engine: true, why: '系数和 x 连写（ax、kx）' };
    if (name === 'i') return { engine: true, why: '复数单位 i' };
    if (/^(sin|cos|tan)$/.test(name) && /(sin|cos|tan)\s*\^\s*\d/.test(e.src)) return { engine: true, why: 'sin^2(x) 这种写法' };
    if (/^[A-Z]/.test(name)) return { engine: false, why: '引用了没定义的点或对象' };
    if (/^[xy]$/.test(name)) return { engine: false, why: '把 x、y 当成数' };
    return { engine: false, why: '引用了没定义的名字' };
  }
  if (key === 'unknownCommand') return STD_CMDS.has(name) ? { engine: true, why: '常见函数用了引擎不认的名字' } : { engine: false, why: '编出来的命令或符号运算' };
  if (key === 'badChar') return { engine: false, why: '命令里夹了中文或怪字符' };
  return { engine: false, why: `格式错（${key || '其他'}）` };
}

// ---------- 答案的数在哪 ----------
const near = (a, b) => Math.abs(a - b) <= 0.006 + 1e-4 * Math.abs(a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
// 图里所有的数（含没显示出来的）：点坐标、线段长、半径、数值对象（含滑块）、角、积分、多边形顶点、文字里的数
function allNumbers(scene) {
  const out = [];
  for (const o of scene.objects) {
    const v = o.value;
    if (typeof v === 'number') out.push(v);
    for (const t of [v?.T === 'text' ? v.text : null, o.labelText]) if (t) for (const m of String(t).matchAll(/-?\d+(?:\.\d+)?/g)) out.push(Number(m[0]));
    if (!v || typeof v !== 'object') continue;
    if (v.T === 'point') out.push(v.x, v.y, ...(v.z !== undefined ? [v.z] : []));
    if (v.T === 'line' && v.p && v.q) out.push(dist(v.p, v.q));
    if (v.T === 'circle' || v.T === 'arc' || v.T === 'sector') out.push(v.r);
    if (v.T === 'angle') out.push(v.deg, (v.deg * Math.PI) / 180);
    if (v.T === 'integral') out.push(v.value);
    if (v.T === 'polygon') for (const q of v.pts) out.push(q.x, q.y, ...(q.z !== undefined ? [q.z] : []));
  }
  return out.filter(Number.isFinite);
}
// 说明文字里的数（粗算）：小数、a/b、\frac{a}{b}、√n、a√n
function textNumbers(s) {
  const t = String(s || '').replace(/[−–]/g, '-');
  const out = [];
  for (const m of t.matchAll(/\\[dt]?frac\{(-?\d+(?:\.\d+)?)\}\{(\d+(?:\.\d+)?)\}/g)) out.push(Number(m[1]) / Number(m[2]));
  for (const m of t.matchAll(/(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g)) out.push(Number(m[1]) / Number(m[2]));
  for (const m of t.matchAll(/(-?\d*(?:\.\d+)?)\s*(?:√|\\sqrt)\s*\{?\(?(\d+(?:\.\d+)?)/g)) { const c = m[1] === '' ? 1 : m[1] === '-' ? -1 : Number(m[1]); out.push(c * Math.sqrt(Number(m[2]))); }
  for (const m of t.matchAll(/-?\d+(?:\.\d+)?/g)) out.push(Number(m[0]));
  return out.filter(Number.isFinite);
}

// ---------- 一遍输出卡在哪 ----------
export const LAYERS = [
  ['unusable', '输出不能用或画不出图'],
  ['cmd-model', '命令出错：模型写错'],
  ['cmd-engine', '命令出错：引擎不支持的写法'],
  ['unresolved', '文字里显示成 {…}（引用了不存在的东西）'],
  ['facts-missing', '题目条件不满足：漏画了点、线、滑块、表格'],
  ['facts-value', '题目条件不满足：数值、位置不对'],
  ['answer-geo', '答案的方程或点没画对'],
  ['flaws-fig', '图上有能自动查出的毛病'],
  ['flaws-text', '说明里写的点、函数值、同名的量和图对不上'],
  ['nums-none', '所求：图里什么都没算'],
  ['nums-wrong', '所求：图里算了，但数不对'],
  ['nums-textonly', '所求：只写在说明里，图没算对'],
  ['nums-wrongobj', '所求：图里有这个数，但显示的是别的量'],
  ['nums-partial', '所求：只算对了一部分'],
  ['human-other', '自动判对，人工：多余误导、缺答案、退化、没有图形'],
  ['human-fig', '自动判对，人工：图错'],
  ['human-text', '自动判对，人工：文字错（说明或图中文字里的数、结论、公式）'],
  ['human-textonly', '自动判对，人工：图对，只错在说明（12-01 清单，按题）'],
  ['human-word', '自动判对，人工：措辞不当'],
  ['unreviewed', '自动判对，没人工核对'],
  ['ok', '人工核对：全对'],
];
const RANK = Object.fromEntries(LAYERS.map(([k], i) => [k, i]));
const LABEL = Object.fromEntries(LAYERS);
const cache = new Map();
function probCache(p) {
  let c = cache.get(p.id);
  if (!c) { c = { extracted: extractFacts(p.question), nums: numbersFromAnswer(p.answer) }; cache.set(p.id, c); }
  return c;
}
export function classify(p, r, human) {
  const c = probCache(p);
  const rec = { id: r.id, source: r.source, kind: r.kind || 'direct', k: r.k };
  if (r.error) return { ...rec, layer: 'unusable', why: '调用出错' };
  let j;
  try { j = judge(p, r.output, { extracted: c.extracted, answerNumbers: c.nums }); } catch (e) { return { ...rec, layer: 'unusable', why: `批改时引擎出错：${e.message}` }; }
  if (!j.analysis) return { ...rec, layer: 'unusable', why: '不是能用的 JSON' };
  const ev = evaluateCommands(j.analysis.commands, c.extracted);
  rec.verdict = j.verdict;
  rec.appPass = c.extracted.facts.length > 0 && ev.sat === ev.total; // 图下方显示“核对题目条件 n/n 全部满足”
  rec.added = ev.added.length;
  if (!ev.drawable) return { ...rec, layer: 'unusable', why: '画不出图' };
  if (ev.errors.length) {
    const kinds = ev.errors.map(errorKind);
    const allEngine = kinds.every((x) => x.engine);
    return { ...rec, layer: allEngine ? 'cmd-engine' : 'cmd-model', why: (allEngine ? kinds : kinds.filter((x) => !x.engine))[0].why, errors: ev.errors.length };
  }
  if (j.unresolved) return { ...rec, layer: 'unresolved', why: '文字里有没算出来的 {…}' };
  if (ev.sat < ev.total) {
    const v = describeViolations(ev.results);
    const missing = v.every((s) => /缺少|没有|图中没有/.test(s));
    return { ...rec, layer: missing ? 'facts-missing' : 'facts-value', why: v[0] };
  }
  if (j.answer.sat < j.answer.total) return { ...rec, layer: 'answer-geo', why: `答案的曲线/点 ${j.answer.sat}/${j.answer.total}` };
  if (j.flaws.length) {
    // verify.mjs 里 layout、insight 对不上图的检查（textClaimFlaws、namedValueFlaws）报的话都以“文字里写的”开头
    const fig = j.flaws.filter((s) => !/^文字里写的/.test(s));
    const shown = (fig.length ? fig : j.flaws)[0];
    return { ...rec, layer: fig.length ? 'flaws-fig' : 'flaws-text', why: shown.replace(/-?\d+(?:\.\d+)?/g, '#').replace(/[A-Z][A-Za-z0-9']*/g, 'X').slice(0, 40), flaws: j.flaws.length };
  }
  if (j.numbers.total && j.numbers.hit < j.numbers.total) {
    const shown = figureNumbers(ev.scene), any = allNumbers(ev.scene);
    const txt = textNumbers([j.analysis.layout, j.analysis.insight, j.analysis.goal].join(' '));
    const ns = c.nums.filter((n) => n.distinctive).length ? c.nums.filter((n) => n.distinctive) : c.nums;
    const miss = ns.filter((n) => !shown.some((f) => near(n.v, f)));
    let layer;
    if (!miss.length || ns.some((n) => shown.some((f) => near(n.v, f)))) layer = 'nums-partial';
    else if (miss.every((n) => any.some((f) => near(n.v, f)))) layer = 'nums-wrongobj';
    else if (miss.every((n) => any.some((f) => near(n.v, f)) || txt.some((f) => near(n.v, f)))) layer = 'nums-textonly';
    else {
      const computed = ev.scene.objects.some((o) => o.tags?.has('result')) || j.analysis.commands.some((s) => /"[^"]*\{[^"}]+\}[^"]*"/.test(s)) || shown.length > 0;
      layer = computed ? 'nums-wrong' : 'nums-none';
    }
    return { ...rec, layer, why: `答案的数 ${j.numbers.hit}/${j.numbers.total}` };
  }
  // 到这里：App 这一层自动判对（程序补画算进去）。judge 判的是模型自己的命令，要程序补画的它记成 wrong。
  rec.autoApp = true;
  if (human) {
    if (human.ok) return { ...rec, layer: 'ok', why: '-' };
    const cat = human.cat;
    if (cat === '措辞不当') return { ...rec, layer: 'human-word', why: cat };
    if (cat === '文字错') return { ...rec, layer: 'human-text', why: cat };
    if (cat === '图错') return { ...rec, layer: 'human-fig', why: cat };
    return { ...rec, layer: 'human-other', why: cat };
  }
  return { ...rec, layer: 'unreviewed', why: j.verdict === 'correct' ? '自动判对' : `App 层判对（${j.verdict}：要程序补画 ${ev.added.length} 处）` };
}

// ---------- 假想的引擎兼容（--whatif） ----------
function rewriteSinPow(s) {
  // sin^2(u) → sin(u)^2：找到 ^n 后面的括号，配对到收尾的括号
  let out = s, guard = 0;
  const re = /\b(sin|cos|tan)\s*\^\s*(\d)\s*\(/;
  while (re.test(out) && guard++ < 10) {
    const m = re.exec(out);
    const start = m.index + m[0].length - 1;
    let depth = 0, end = -1;
    for (let i = start; i < out.length; i++) { if (out[i] === '(') depth++; else if (out[i] === ')') { depth--; if (!depth) { end = i; break; } } }
    if (end < 0) break;
    out = `${out.slice(0, m.index)}${m[1]}${out.slice(start, end + 1)}^${m[2]}${out.slice(end + 1)}`;
  }
  return out;
}
function whatIf(p, r) {
  const a = parseAnalysis(r.output);
  if (!a) return null;
  let cmds = a.commands.map(rewriteSinPow);
  const c = probCache(p);
  for (let round = 0; round < 3; round++) {
    const ev = evaluateCommands(cmds, c.extracted);
    const names = new Set();
    let changed = false;
    for (const e of ev.errors) {
      const k = errorKind(e);
      const name = /「(.+?)」/.exec(e.message)?.[1] || '';
      if (!k.engine) continue;
      if (k.why === '参数没定义成滑块') names.add(name);
      if (k.why === '系数和 x 连写（ax、kx）') {
        names.add(name[0]);
        cmds = cmds.map((s) => s.replace(new RegExp(`(?<![A-Za-z0-9_])${name[0]}${name[1]}(?![A-Za-z0-9_(])`, 'g'), `${name[0]}*${name[1]}`));
        changed = true;
      }
    }
    if (!names.size && !changed) break;
    cmds = [...[...names].map((n) => `${n} = Slider(-10, 10, 1)`), ...cmds];
  }
  const out = JSON.stringify({ ...a, commands: cmds });
  try { return judge(p, out, { extracted: c.extracted, answerNumbers: c.nums }).verdict; } catch { return null; }
}

// ---------- 跑 ----------
const recs = rows.map((r) => classify(problems.get(r.id), r, verdicts.get(`${r.id}|${r.kind || 'direct'}|${r.k}`)));
const outDir = P('train/teacher/runs', base);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'layers.jsonl'), recs.map((x) => JSON.stringify(x)).join('\n') + '\n');

const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : '—');
const sources = [...new Set(recs.map((r) => r.source))];
const tally = (list) => { const m = Object.fromEntries(LAYERS.map(([k]) => [k, 0])); for (const r of list) m[r.layer]++; return m; };
function table(title, groups) {
  console.log(`\n### ${title}\n`);
  console.log(`| 关卡 | ${groups.map(([g, l]) => `${g}（${l.length}）`).join(' | ')} |\n|---|${groups.map(() => '---').join('|')}|`);
  const t = groups.map(([, l]) => tally(l));
  for (const [k, label] of LAYERS) {
    if (t.every((m) => !m[k])) continue;
    console.log(`| ${label} | ${t.map((m, i) => `${m[k]}（${pct(m[k], groups[i][1].length)}）`).join(' | ')} |`);
  }
}
const direct = recs.filter((r) => r.kind === 'direct');
const best3 = recs.filter((r) => r.kind === 'best3');
console.log(`# 错因分层：${path.relative(ROOT, attemptsFile)}\n\n${rows.length} 遍（直接作答 ${direct.length}，完整流程 ${best3.length}），${new Set(rows.map((r) => r.id)).size} 道题；人工结论 ${verdicts.size} 条。`);
table('每一遍卡在哪（直接作答）', [...sources.map((s) => [s, direct.filter((r) => r.source === s)]), ['合计', direct]]);
if (best3.length) table('每一遍卡在哪（App 完整流程，只有直接作答都没判对的题才跑）', [...sources.map((s) => [s, best3.filter((r) => r.source === s)]), ['合计', best3]]);

// 每道题：走得最远的那一遍
const byProblem = new Map();
for (const r of recs) {
  const cur = byProblem.get(r.id);
  if (!cur || RANK[r.layer] > RANK[cur.layer]) byProblem.set(r.id, r);
}
// 12-01 逐条看过的“图对、只错在说明字段”的 67 道（没有一遍全对）：按题记成单独一关（措辞不当的仍记措辞不当）
for (const [id, t] of textOnly) {
  const cur = byProblem.get(id);
  if (!cur || cur.layer === 'ok') continue;
  byProblem.set(id, { ...cur, layer: t.cat === '措辞不当' ? 'human-word' : 'human-textonly', why: `12-01 清单：${t.which} ${t.cat}` });
}
const probs = [...byProblem.values()];
// 每道题一行（普查 census.mjs 用）：题号、来源、走得最远的那一遍的关卡
fs.writeFileSync(path.join(outDir, 'problem-layers.jsonl'), probs.map((r) => JSON.stringify({ id: r.id, source: r.source, layer: r.layer, kind: r.kind, k: r.k, why: r.why })).join('\n') + '\n');
table('每道题卡在哪（这道题所有遍里走得最远的那一遍）', [...sources.map((s) => [s, probs.filter((r) => r.source === s)]), ['合计', probs]]);

// 小类
function sub(title, list) {
  const m = new Map();
  for (const r of list) m.set(r.why, (m.get(r.why) || 0) + 1);
  console.log(`\n${title}：${[...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${v}`).join('；')}`);
}
sub('直接作答·命令出错（引擎不支持）按第一处错的原因', direct.filter((r) => r.layer === 'cmd-engine'));
sub('直接作答·命令出错（模型写错）按第一处模型写错的原因', direct.filter((r) => r.layer === 'cmd-model'));
sub('直接作答·图上的毛病（数字、点名换成 #、X）', direct.filter((r) => r.layer === 'flaws-fig'));
sub('直接作答·说明和图对不上（数字、点名换成 #、X）', direct.filter((r) => r.layer === 'flaws-text'));
sub('每道题·卡在命令出错（引擎不支持）的原因', probs.filter((r) => r.layer === 'cmd-engine'));
sub('每道题·卡在命令出错（模型写错）的原因', probs.filter((r) => r.layer === 'cmd-model'));
sub('每道题·卡在题目条件不满足的原因', probs.filter((r) => r.layer.startsWith('facts-')));

// App 的“核对通过”
console.log('\n### App 说“核对通过”（图下方“核对题目条件 n/n 全部满足”），每一遍当作 App 给用户的那一版\n');
console.log('| | 遍数 | App 说通过 | 其中自动判不对 | 其中人工核对不过 | 其中人工核对全对 | 其中自动判对、没人工核对 | App 没显示核对结果 |\n|---|---|---|---|---|---|---|---|');
for (const [name, list] of [['直接作答', direct], ['完整流程', best3]]) {
  if (!list.length) continue;
  const pass = list.filter((r) => r.appPass);
  const autoBad = pass.filter((r) => !r.autoApp).length;
  const humanBad = pass.filter((r) => r.layer.startsWith('human-')).length;
  const ok = pass.filter((r) => r.layer === 'ok').length;
  const unrev = pass.filter((r) => r.layer === 'unreviewed').length;
  const noFacts = list.filter((r) => r.appPass === false && probCache(problems.get(r.id)).extracted.facts.length === 0).length;
  console.log(`| ${name} | ${list.length} | ${pass.length}（${pct(pass.length, list.length)}） | ${autoBad} | ${humanBad} | ${ok} | ${unrev} | ${noFacts}（${pct(noFacts, list.length)}） |`);
}

// 多做几遍再选：第一遍就全对 vs 任何一遍全对（人工核对）
const okIds = new Set(recs.filter((r) => r.layer === 'ok').map((r) => r.id));
const firstOk = new Set(recs.filter((r) => r.layer === 'ok' && r.kind === 'direct' && r.k === 0).map((r) => r.id));
const directOk = new Set(recs.filter((r) => r.layer === 'ok' && r.kind === 'direct').map((r) => r.id));
console.log(`\n### 多做几遍再选（人工核对全对的题，按题算）\n\n第 1 遍直接作答就全对 ${firstOk.size} 道；4 遍直接作答里有一遍全对 ${directOk.size} 道；再加完整流程 ${okIds.size} 道（共 ${byProblem.size} 道）。`);
console.log('（只核对了自动判对的遍，判错的没人看过；自动判对但没核对的遍都属于已经有一遍全对的题，所以按题算的数是完整的。）');

if (EXAMPLES) {
  console.log(`\n### 每一关的例子（直接作答，每关前 ${EXAMPLES} 道不同的题）`);
  for (const [k, label] of LAYERS) {
    const seen = new Set(), ex = [];
    for (const r of direct) { if (r.layer !== k || seen.has(r.id)) continue; seen.add(r.id); ex.push(r); if (ex.length >= EXAMPLES) break; }
    if (ex.length) console.log(`- ${label}：${ex.map((r) => `${r.id} ${r.kind}#${r.k}（${r.why}）`).join('；')}`);
  }
}

if (argv.includes('--whatif')) {
  const target = recs.filter((r) => r.layer === 'cmd-engine');
  const res = target.map((r) => ({ r, v: whatIf(problems.get(r.id), rows.find((x) => x.id === r.id && (x.kind || 'direct') === r.kind && x.k === r.k)) }));
  const m = {};
  for (const x of res) m[x.v] = (m[x.v] || 0) + 1;
  const newIds = new Set(res.filter((x) => x.v === 'correct').map((x) => x.r.id));
  const already = new Set(recs.filter((r) => ['unreviewed', 'ok'].includes(r.layer) || r.layer.startsWith('human-')).map((r) => r.id));
  console.log(`\n### 假想的引擎兼容（估算）\n\n卡在“引擎不支持的写法”的 ${target.length} 遍，按兼容改写后重新批改：${JSON.stringify(m)}。`);
  console.log(`自动判对的遍属于 ${newIds.size} 道题，其中原来没有任何一遍自动判对的 ${[...newIds].filter((id) => !already.has(id)).length} 道。`);
  console.log('（复数单位 i、大写函数名没有模拟，还是会报错。自动判对的里有多少真对，要按人工核对的比例折算。）');
}
console.log(`\n每一遍的关卡：${path.relative(ROOT, path.join(outDir, 'layers.jsonl'))}`);
