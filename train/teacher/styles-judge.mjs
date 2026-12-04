// 第 18 条（leader 12-03）：数据卡 train/logs/datacard-v3-v5.md 第 3 节里，12-01 练习的“立体图”577 遍、“只有文字”246 遍一遍都没判对。
// 查：是批改读不到（像表格那样），还是模型确实都没做对。
//   node train/teacher/styles-judge.mjs [--list 立体图|只有文字] [--tables 0|all] <练习记录.jsonl>
// 答法的分法和 train/datacard.mjs 的 stylesOf 一模一样（抄过来：那个脚本一跑就出卡，不能 import）。
// 每一遍用现在线上的批改（train/practice/verify.mjs 的 judge；读表格默认档，--tables 0 不读、all 每格都读）重判，记下：
//   1. 没过的关（judge 的判定顺序，一遍可以有几关没过）：读不出命令 / 画不出（场景里只有数） / 命令出错 / 流程按题目补了东西 /
//      文字里有没算出来的 {…} / 毛病 / 题目条件没满足 / 答案的曲线、点没对上 / 答案的数图里找不到；第一关算“主因”；
//   2. 答案的数出现在哪：批改读的地方（figureNumbers）/ 图上看得见但批改不读的地方（表格里批改默认不读的格子）/
//      图里算了但没显示（隐藏的数和文字、滑块、点坐标、线段长、角）/ 只在题意分析的文字里 / 哪里都没有。
// --list 再逐题打印题目、答案、每一遍没过的关、报错原文、没满足的条件、毛病、图上的文字，供人工逐条看。
// 只读能逐题看的：练习题只认 train 划分、去掉预留题（docs/team/reserved-ids.txt），记录里有别的题就停。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge, figureNumbers, numbersFromAnswer } from '../practice/verify.mjs';
import { buildScene } from '../../public/lib/scene.js';
import { parseAnalysis, evaluateCommands, TEXT_FIELDS } from '../../public/lib/pipeline.js';
import { extractFacts } from '../../public/lib/constraints.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const at = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const LIST = at('--list');
const TABLES = at('--tables') === '0' ? false : at('--tables') === 'all' ? 'all' : true;
const files = argv.filter((a, i) => !a.startsWith('--') && !['--list', '--tables'].includes(argv[i - 1]));
if (files.length !== 1) throw new Error('给一份练习记录 .jsonl');

const reserved = new Set(fs.readFileSync(path.join(ROOT, 'docs', 'team', 'reserved-ids.txt'), 'utf8').split(/\s+/).filter((x) => x && !x.startsWith('#')));
if (reserved.size < 500) throw new Error(`预留题只读到 ${reserved.size} 道，名单不对，停下`);
const problems = new Map(fs.readFileSync(path.join(ROOT, 'train', 'real', 'practice', 'problems.jsonl'), 'utf8').trim().split('\n')
  .map((l) => JSON.parse(l)).filter((p) => p.split === 'train' && !reserved.has(p.id)).map((p) => [p.id, p]));
const rows = fs.readFileSync(files[0], 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).filter((r) => r.kind !== 'summary' && typeof r.output === 'string');
const bad = [...new Set(rows.map((r) => r.id).filter((id) => !problems.has(id)))];
if (bad.length) throw new Error(`记录里有 ${bad.length} 道不在 train 划分或是预留题，停下：${bad.slice(0, 5).join('、')}…`);

// ---------- 答法（抄自 train/datacard.mjs，改了要两边一起改） ----------
const MATH = /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$[^$]+\$/g;
const calcLine = (c) => /#result/.test(c) || (String(c).match(/"[^"]*"/g) || []).some((s) => /\{[^{}]*\}/.test(s.replace(MATH, ' ')));
const PLANE = new Set(['line', 'circle', 'arc', 'polygon', 'polyline', 'sector']);
const CURVE = new Set(['curve', 'implicit', 'region']);
const TEXTY = new Set(['text', 'number', 'boolean', 'string']);
function stylesOf(commands) {
  const s = new Set();
  if (!Array.isArray(commands)) return s;
  let sc;
  try { sc = buildScene(commands, {}); } catch { return s; }
  const T = sc.objects.filter((o) => o.value).map((o) => o.value.T);
  const slider = sc.objects.some((o) => o.role === 'slider');
  if (T.includes('row')) s.add('表格');
  if (commands.some((c) => /^\s*\w+\(x\)\s*=/.test(c))) s.add('函数定义');
  if (sc.mode === '3d') s.add('立体图');
  else if (T.some((t) => PLANE.has(t))) s.add('平面几何图');
  if (T.some((t) => CURVE.has(t))) s.add('曲线、区域');
  if (slider) s.add('滑块');
  if (!slider && T.every((t) => TEXTY.has(t))) s.add('只有文字');
  if (commands.some(calcLine)) s.add('文字里算式');
  return s;
}
const commandsOf = (text) => { try { return parseAnalysis(text).commands; } catch { return null; } };

// ---------- 答案的数出现在哪 ----------
const near = (a, b) => Math.abs(a - b) <= 0.006 + 1e-4 * Math.abs(a); // 同 verify.mjs
const numsIn = (s) => [...String(s ?? '').matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
// 图上看得见的数（不管批改读不读）：没隐藏的文字、标签、表格每一格、数值对象、滑块
function shownNumbers(scene) {
  const out = [];
  for (const o of scene.objects) {
    if (o.tags?.has('hidden')) continue;
    const v = o.value;
    for (const t of [v?.T === 'text' ? v.text : null, o.labelText]) out.push(...numsIn(t));
    if (v?.T === 'row') for (const c of v.cells) out.push(...numsIn(c));
    if (typeof v === 'number') out.push(v);
  }
  return out.filter(Number.isFinite);
}
// 图里算了、但不显示成数的：隐藏的数和文字、点坐标、线段长、角、积分
function computedNumbers(scene) {
  const out = [];
  for (const o of scene.objects) {
    const v = o.value;
    if (o.tags?.has('hidden')) { if (typeof v === 'number') out.push(v); if (v?.T === 'text') out.push(...numsIn(v.text)); }
    if (v?.T === 'point') out.push(v.x, v.y, ...(v.z !== undefined ? [v.z] : []));
    if (v?.T === 'line' && v.kind === 'segment') out.push(dist(v.p, v.q));
    if (v?.T === 'angle') out.push(v.deg, v.deg * Math.PI / 180);
    if (v?.T === 'integral') out.push(v.value);
  }
  return out.filter(Number.isFinite);
}
// 题意分析文字里的答案（按句切开交给 numbersFromAnswer，它认 LaTeX 的 \frac、\sqrt；再加一遍整句里的整数、小数）
function analysisNumbers(a) {
  const text = TEXT_FIELDS.map((k) => a?.[k] ?? '').join('。');
  const out = [];
  for (const piece of text.split(/[。；;\n]/)) {
    for (const chunk of piece.match(/.{1,190}/gs) || []) { try { out.push(...numbersFromAnswer(chunk).map((n) => n.v)); } catch { /* 读不出就算没有 */ } }
    out.push(...numsIn(piece));
  }
  return out.filter(Number.isFinite);
}
// 图上文字里写成精确式子的数（108π、3√30、800/3、\frac{…}{…}）：批改按阿拉伯数字一段段读，读成 108、3 和 30，对不上答案。
// 用 numbersFromAnswer（批改读答案用的那个，认 √、π、分数、LaTeX）把图上每段文字当答案读一遍。
function exactNumbers(scene) {
  const out = [];
  for (const o of scene.objects) {
    if (o.tags?.has('hidden')) continue;
    for (const t of [o.value?.T === 'text' ? o.value.text : null, o.labelText]) {
      if (!t) continue;
      for (const chunk of String(t).match(/.{1,190}/gs) || []) { try { out.push(...numbersFromAnswer(chunk).map((n) => n.v)); } catch { /* 读不出就算没有 */ } }
    }
  }
  return out.filter(Number.isFinite);
}
function whereAnswer(ansNums, scene, a, readNums) {
  if (!ansNums.length) return '题目没有答案的数';
  const all = (list) => ansNums.every((n) => list.some((f) => near(n.v, f)));
  if (all(readNums)) return '批改读的地方';
  if (all([...readNums, ...exactNumbers(scene)])) return '图上写成精确式子（√、π、分数），批改不读';
  const shown = [...readNums, ...shownNumbers(scene)];
  if (all(shown)) return '图上看得见、批改不读';
  if (all([...shown, ...computedNumbers(scene)])) return '图里算了、没显示';
  if (all([...shown, ...computedNumbers(scene), ...analysisNumbers(a)])) return '只在题意分析文字里';
  const some = (list) => ansNums.some((n) => list.some((f) => near(n.v, f)));
  if (some([...shown, ...exactNumbers(scene), ...computedNumbers(scene), ...analysisNumbers(a)])) return '只有一部分出现';
  return '哪里都没有';
}

// ---------- 差一步：图上算对了中间量，没显示所求的量 ----------
// 只认两种说得清的关系（12-03 逐遍看“哪里都没有”那组时看出来的）：
//   1. 图上显示的角 θ（文字里带 °），cos θ 或 |cos θ| 等于答案（题目问夹角的余弦，图上只显示了角）；
//   2. 题目说到球，图上显示的数 r，4πr² 或 4/3·πr³ 等于答案（题目问球的表面积、体积，图上只显示了半径；
//      半径有的是题目直接给的，如“球半径为 29”，这时只是图画对了、什么都没算）。
// 答案的每个数都要么图上直接有、要么由这两种关系得到，才算“差一步”。
function oneStepShort(ansNums, scene, question, readNums) {
  if (!ansNums.length) return null;
  const texts = scene.objects.filter((o) => !o.tags?.has('hidden') && o.value?.T === 'text').map((o) => o.value.text);
  const cos = [], supp = [], sphere = [];
  for (const t of texts) for (const m of t.matchAll(/(-?\d+(?:\.\d+)?)\s*°/g)) { const c = Math.cos((Number(m[1]) * Math.PI) / 180); cos.push(c); if (c < 0) supp.push(-c); }
  if (/球/.test(question)) for (const r of shownNumbers(scene)) if (r > 0) sphere.push(4 * Math.PI * r * r, (4 / 3) * Math.PI * r ** 3);
  const angleTol = (a, b) => Math.abs(a - b) <= 0.002 + 1e-4 * Math.abs(a); // 角显示到两位小数，余弦的误差在 1e-3 以内
  const radiusTol = (a, b) => Math.abs(a - b) <= 0.01 * Math.abs(a); // 半径显示到两位小数，4πr² 的相对误差在 1% 以内
  const read = (n) => readNums.some((f) => near(n.v, f));
  if (ansNums.every(read)) return null;
  if (ansNums.every((n) => read(n) || cos.some((d) => angleTol(n.v, d)))) return '差一步：角算对了，没显示余弦';
  if (ansNums.every((n) => read(n) || sphere.some((d) => radiusTol(n.v, d)))) return '差一步：球画对了，没算体积、表面积';
  if (ansNums.every((n) => read(n) || cos.some((d) => angleTol(n.v, d)) || supp.some((d) => angleTol(n.v, d)) || sphere.some((d) => radiusTol(n.v, d)))) return '显示的是补角';
  return null;
}

// ---------- 没过的关 ----------
function gates(J, empty) {
  if (J.verdict === 'parse-fail') return ['读不出命令'];
  const g = [];
  if (!J.drawable) g.push(empty ? '场景是空的（命令全出错）' : '画不出（场景里只有数）');
  if (J.errors) g.push('命令出错');
  if (J.added) g.push('流程按题目补了东西');
  if (J.unresolved) g.push('文字里有没算出来的 {…}');
  if (J.flaws.length) g.push('毛病');
  if (J.facts.sat < J.facts.total) g.push('题目条件没满足');
  if (J.answer.sat < J.answer.total) g.push('答案的曲线、点没对上');
  if (J.verdict === 'mismatch') g.push('答案的数图里找不到');
  if (!g.length) g.push(J.verdict === 'correct' ? '判对' : J.verdict === 'unverifiable' ? '判不出' : J.verdict);
  return g;
}

// ---------- 题目是不是立体几何 ----------
// 题库按 topic（立体几何、空间向量）；高考题没有 topic，按题目里的词。只用来分组看，--list 里每道题都会打印出来人工核。
const SOLID_WORDS = /棱锥|棱柱|正方体|长方体|四面体|三棱|四棱|球|圆柱|圆锥|圆台|二面角|空间|多面体|侧棱|底面|异面|⊥\s*平面|平面\s*\$?\s*[A-Za-zα-ω]|体积|表面积|几何体|三视图/;
const isSolid = (p) => (p.topic ? ['立体几何', '空间向量'].includes(p.topic) : SOLID_WORDS.test(p.question));

// ---------- 逐遍 ----------
const STYLES = ['立体图', '只有文字'];
const seen = Object.fromEntries(STYLES.map((s) => [s, []]));
let total = 0, storedOk = 0;
for (const r of rows) {
  total++;
  if (r.verdict === 'correct') storedOk++;
  const cmds = commandsOf(r.output);
  const styles = stylesOf(cmds);
  const mine = STYLES.filter((s) => styles.has(s));
  if (!mine.length) continue;
  const p = problems.get(r.id);
  const J = judge(p, r.output, {}, { tables: TABLES });
  let item = { r, p, J, styles, solid: isSolid(p), gates: gates(J, false) };
  if (J.analysis) {
    const ev = evaluateCommands(J.analysis.commands, extractFacts(p.question));
    const ansNums = numbersFromAnswer(p.answer);
    const read = figureNumbers(ev.scene, { tables: TABLES });
    const empty = !ev.scene.objects.some((o) => o.value !== undefined && o.value !== null);
    item = { ...item, ev, empty, gates: gates(J, empty), where: whereAnswer(ansNums, ev.scene, J.analysis, read), ansNums, short: oneStepShort(ansNums, ev.scene, p.question, read) };
  } else item.where = '读不出命令';
  for (const s of mine) seen[s].push(item);
}

// ---------- 报错是不是模型自己的 ----------
// 每条报错单独核（模型原样的命令，不加流程补的）：
//   未定义的名称「X」：命令里哪儿都没定义 X → 用了没定义的名称；定义在后面 → 先用后定义；前面定义 X 的那行自己出错 → 连锁；
//                      前面定义过、那行没出错 → 可疑（引擎的毛病，要人工看）；
//   未知命令「X」：两份提示词（public/lib/prompts.js 的长提示 ANALYZE_SYSTEM 和微调模型用的 ANALYZE_SYSTEM_TUNED，
//                  12-01 练习的 shuxing-2b-v3 用后一份）的命令表里都没有 → 提示词里没有的命令；有 → 可疑；
//   别的（语法、参数个数、坐标超过 3 个……）→ 写法错，按报错原文分。
import { ANALYZE_SYSTEM, ANALYZE_SYSTEM_TUNED } from '../../public/lib/prompts.js';
const PROMPT_CMDS = new Set([...ANALYZE_SYSTEM.matchAll(/\b([A-Z][A-Za-z]*)\s*\(/g), ...ANALYZE_SYSTEM_TUNED.matchAll(/\b([A-Z][A-Za-z]+)\b/g)].map((m) => m[1]));
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function errorKinds(commands) {
  const sc = buildScene(commands, {});
  const errLines = new Set(sc.errors.map((e) => e.line));
  return sc.errors.map((e) => {
    let m = /未定义的名称「([^」]*)」/.exec(e.message);
    if (m) {
      const def = new RegExp(`^\\s*${esc(m[1])}\\s*(?:\\([^)]*\\))?\\s*(?:=|:)`);
      const defs = commands.map((c, i) => (def.test(String(c)) ? i : -1)).filter((i) => i >= 0);
      const before = defs.filter((i) => i < e.line);
      const kind = !defs.length ? '用了没定义的名称' : !before.length ? '先用后定义' : before.every((i) => errLines.has(i)) ? '连锁（定义它的那行出错）' : '可疑：前面定义过、那行没出错';
      return { line: e.line, kind, detail: `${m[1]}：${String(e.src).slice(0, 60)}` };
    }
    m = /未知命令「([^」]*)」/.exec(e.message);
    if (m) return { line: e.line, kind: PROMPT_CMDS.has(m[1]) ? '可疑：提示词里有的命令' : '提示词里没有的命令', detail: m[1] };
    return { line: e.line, kind: '写法错：' + e.message.replace(/「[^」]*」/g, '「…」').replace(/-?\d+(?:\.\d+)?/g, '…'), detail: String(e.src).slice(0, 60) };
  });
}

const count = (xs, f) => { const m = {}; for (const x of xs) { const k = f(x); m[k] = (m[k] || 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]); };
const fmt = (pairs) => pairs.map(([k, v]) => `${k} ${v}`).join('，');
console.log(`练习记录 ${path.basename(files[0])}：${total} 遍（全部是 train 划分、不含预留题）；记录里存的判定判对 ${storedOk} 遍。重判用现在线上的 verify.mjs，读表格：${TABLES === true ? '默认档' : TABLES === 'all' ? 'all 档' : '不读'}。\n`);
for (const s of STYLES) {
  const xs = seen[s];
  console.log(`## ${s}：${xs.length} 遍，${new Set(xs.map((x) => x.r.id)).size} 道题`);
  const solid = xs.filter((x) => x.solid);
  console.log(`- 题目是立体几何（题库 topic 为立体几何、空间向量，高考题按题目里的词）：${solid.length} 遍、${new Set(solid.map((x) => x.r.id)).size} 道；不是的 ${xs.length - solid.length} 遍、${new Set(xs.filter((x) => !x.solid).map((x) => x.r.id)).size} 道（按题型：${fmt(count(xs.filter((x) => !x.solid), (x) => x.p.topic || '高考题'))}）`);
  console.log(`- 记录里存的判定：${fmt(count(xs, (x) => x.r.verdict))}`);
  console.log(`- 现在的批改：${fmt(count(xs, (x) => x.J.verdict))}`);
  console.log(`- 主因（第一关没过的）：${fmt(count(xs, (x) => x.gates[0]))}`);
  console.log(`- 没过的关（一遍可以算几关）：${fmt(count(xs.flatMap((x) => x.gates.map((g) => ({ g }))), (y) => y.g))}`);
  console.log(`- 答案的数出现在哪：${fmt(count(xs, (x) => x.where))}`);
  for (const kind of ['差一步：角算对了，没显示余弦', '差一步：球画对了，没算体积、表面积', '显示的是补角']) {
    const sh = xs.filter((x) => x.short === kind);
    const what = kind === '显示的是补角' ? '（图上是两法向量的钝角，题目要两平面锐角的余弦）' : '';
    console.log(`- ${kind}${what}：${sh.length} 遍、${new Set(sh.map((x) => x.r.id)).size} 道（其中没有命令报错的 ${sh.filter((x) => !x.ev.errors.length).length} 遍）：${[...new Set(sh.map((x) => x.r.id))].join('、') || '—'}`);
  }
  const withErr = xs.filter((x) => x.J.analysis && x.ev.errors.length);
  const ek = withErr.map((x) => ({ x, ks: errorKinds(x.J.analysis.commands) }));
  console.log(`- 有报错的 ${withErr.length} 遍，每遍第一条报错：${fmt(count(ek, (y) => y.ks.sort((a, b) => a.line - b.line)[0]?.kind ?? '（模型原样的命令没报错，报错来自流程补的命令）'))}`);
  console.log(`- 有报错的遍里全部报错（${ek.reduce((n, y) => n + y.ks.length, 0)} 条）：${fmt(count(ek.flatMap((y) => y.ks), (k) => k.kind))}`);
  for (const kind of ['用了没定义的名称', '连锁（定义它的那行出错）']) {
    const names = ek.flatMap((y) => y.ks.filter((k) => k.kind === kind).map((k) => k.detail.split('：')[0]));
    console.log(`- “${kind}”里的名称（前 15 个，共 ${names.length} 条）：${fmt(count(names, (n) => n).slice(0, 15))}`);
  }
  const sus = ek.flatMap((y) => y.ks.filter((k) => k.kind.startsWith('可疑')).map((k) => `${y.x.r.id}#${y.x.r.kind}${y.x.r.k ?? ''} ${k.kind} ${k.detail}`));
  if (sus.length) console.log(`- 可疑的报错 ${sus.length} 条：${sus.join('；')}`);
  const unknown = count(ek.flatMap((y) => y.ks.filter((k) => k.kind === '提示词里没有的命令')), (k) => k.detail);
  console.log(`- 提示词里没有的命令：${fmt(unknown)}`);
  if (s === '只有文字') console.log(`- 场景是空的（命令全错或没有命令）：${xs.filter((x) => x.empty).length} 遍；只有数、没有文字（画不出）：${xs.filter((x) => !x.empty && !x.J.drawable).length} 遍`);
  console.log(`- 毛病种类：${fmt(count(xs.flatMap((x) => (x.J.flaws || []).map((f) => ({ f: f.replace(/[A-Za-z_][A-Za-z0-9_′']*|-?\d+(?:\.\d+)?/g, '…') }))), (y) => y.f)) || '—'}`);
  console.log('');
}

if (LIST) {
  const xs = seen[LIST];
  if (!xs) throw new Error(`--list 只认 ${STYLES.join('、')}`);
  const byId = new Map();
  for (const x of xs) (byId.get(x.r.id) || byId.set(x.r.id, []).get(x.r.id)).push(x);
  console.log(`# ${LIST}逐题（${byId.size} 道）\n`);
  for (const [id, list] of byId) {
    const p = list[0].p;
    console.log(`### ${id}（${p.topic || '高考题'}${list[0].solid ? '，算立体几何' : ''}）`);
    console.log(`题目：${String(p.question).replace(/\s+/g, ' ')}`);
    console.log(`答案：${String(p.answer).replace(/\s+/g, ' ').slice(0, 300)}　答案里的数：${JSON.stringify((list[0].ansNums || []).map((n) => n.text))}`);
    for (const x of list) {
      const k = `${x.r.kind}${x.r.k ?? ''}`;
      console.log(`- ${k}：存的 ${x.r.verdict} → 现在 ${x.J.verdict}；没过：${x.gates.join('、')}；答案的数：${x.where}（读到 ${x.J.numbers?.hit ?? '-'}/${x.J.numbers?.total ?? '-'}）${x.short ? '；' + x.short : ''}`);
      if (!x.ev) continue;
      const errs = x.ev.errors.map((e) => `「${String(e.src).slice(0, 80)}」${e.message}`);
      if (errs.length) console.log(`  报错 ${errs.length}：${errs.slice(0, 4).join('；')}${errs.length > 4 ? '；…' : ''}`);
      const unmet = x.ev.results.filter((q) => q.ok === false).map((q) => `${q.fact.desc}（${q.detail}）`);
      if (unmet.length) console.log(`  没满足的条件：${unmet.join('；')}`);
      if (x.ev.added.length) console.log(`  流程补的：${x.ev.added.map((a) => a.desc).join('；')}`);
      if (x.J.flaws?.length) console.log(`  毛病：${x.J.flaws.join('；')}`);
      const texts = x.ev.scene.objects.filter((o) => o.value?.T === 'text' && !o.tags?.has('hidden')).map((o) => o.value.text.replace(/\s+/g, ' '));
      if (texts.length) console.log(`  图上的文字：${texts.join(' ｜ ').slice(0, 400)}`);
      const nums = x.ev.scene.objects.filter((o) => typeof o.value === 'number' && o.role !== 'slider' && !o.tags?.has('hidden')).map((o) => `${o.name}=${+o.value.toFixed(4)}`);
      if (nums.length) console.log(`  数值对象：${nums.join('，').slice(0, 300)}`);
      if (x.empty || !x.J.drawable) console.log(`  命令：${x.J.analysis.commands.map((c) => String(c).slice(0, 80)).join(' ⏎ ').slice(0, 500)}`);
    }
    console.log('');
  }
}
