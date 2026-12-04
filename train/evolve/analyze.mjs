// 阶段一的离线分析：只读特征文件（features.mjs 算好的）、人工核对结论、171 遍的逐条分类、第三版训练数据。
// 不调用模型，不改任何已有文件；全部数据都算，不抽样。
//   node train/evolve/analyze.mjs [--run <runs 下的目录名>] [--train-data <训练数据.jsonl>]
// 输出：train/evolve/runs/<目录>/analysis.json（全部数字）、analysis.md（表）
//
// 真对还是真错，见 lib/features.mjs 的 truthOf：人工核对过的按人工；没核对过的，答案对不上等“一定不对”的记错，
// 其余记“不知道”。比例都给上下界：下界把“不知道”全当对，上界全当错。
// 注意：自查规则是看着这 398 遍人工结论定的，在这 398 遍上的拦截率、误伤率偏乐观（阶段二在没见过的数据上再量）。
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, BASE, jsonl, rel, keyOf, loadVerdicts, loadProblems } from './lib/data.mjs';
import { FLAW_GROUPS, appPerfect, uiPass, uiNone, flawIds, selfFlags, ansStatus, truthOf, TEXT_GROUPS } from './lib/features.mjs';
import { agreementCounts, near, questionNumbers, keyNumbers } from './lib/keynums.mjs';
import { SIGNALS, asksValue, askedSignals } from './lib/asked.mjs';
import { buildScene } from '../../public/lib/scene.js';
import { parseAnalysis } from '../../public/lib/pipeline.js';

const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const runName = arg('run', BASE);
const runDir = path.join(ROOT, 'train', 'evolve', 'runs', runName);
const trainData = path.resolve(arg('train-data', path.join(ROOT, 'train', 'data', 'mlx-v3', 'train.jsonl')));
const review171 = path.join(ROOT, 'train', 'evolve', 'review', `${runName}.layout-171.tsv`);

const feats = jsonl(path.join(runDir, 'features.jsonl'));
const verdicts = loadVerdicts();
const K = (f) => keyOf(f.id, f.kind, f.k);
const agreeOf = agreementCounts(feats, K);
const catOf = (f) => verdicts.get(K(f))?.cat;

// ---------- 小工具 ----------
const tally = (rows, fn) => rows.reduce((acc, r) => { const k = fn(r); acc[k] = (acc[k] || 0) + 1; return acc; }, {});
const P = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null); // 百分比，保留一位
const pc = (a, b) => (b ? `${P(a, b)}%` : '—');
/** 一批输出里真对 / 真错 / 不知道各多少，“其实不对”的比例上下界 */
function truthStats(rows) {
  const t = { good: 0, bad: 0, unknown: 0, ...tally(rows, truthOf) };
  const n = rows.length;
  return { n, good: t.good, bad: t.bad, unknown: t.unknown, wrongLow: P(t.bad, n), wrongHigh: P(n - t.good, n) };
}
const range = (s) => (s.n ? (s.wrongLow === s.wrongHigh ? `${s.wrongLow}%` : `${s.wrongLow}%～${s.wrongHigh}%`) : '—');
const direct = feats.filter((f) => f.kind === 'direct');
const best3 = feats.filter((f) => f.kind === 'best3');
const labeled = feats.filter((f) => f.human);
const good = labeled.filter((f) => f.human.ok), bad = labeled.filter((f) => !f.human.ok);

const out = { run: runName, attempts: { all: feats.length, direct: direct.length, best3: best3.length, labeled: labeled.length, good: good.length, bad: bad.length } };

// ================= 头号指标：三种口径（leader 2026-12-03 17:50 定名，以后不混用，各版都报） =================
//   误放（界面口径）：图下方显示“核对题目条件 n/n 全部满足”（uiPass），其实不对。用户看到的就是它，是头号指标（任务四 16:27 的定义）。
//   流程停手：流程认为“全部满足”就不再修（appPerfect = isPerfect，含一条条件都没有的），其实不对。决定自查有没有机会出手。
//   没有核对：界面什么核对结果也不显示（题目里一条条件也提取不到，uiNone）。
const MEASURES = [
  ['ui', '误放（界面口径）', uiPass],
  ['stop', '流程停手', appPerfect],
];
function passTable(rows, base) {
  const steps = [
    ['现在', rows.filter(base)],
    ['加不依赖答案的自查后', rows.filter((f) => base(f) && !selfFlags(f).any)],
    ['再把“{…} 没解析出来”也算问题', rows.filter((f) => base(f) && !selfFlags(f).any && !f.unresolved)],
  ];
  return steps.map(([name, rs]) => ({
    name, ...truthStats(rs),
    // 已知错的来源：人工核对为错；没核对过、答案对不上（其中图里一个答案的数 / 曲线 / 点都没有的）
    humanBad: rs.filter((f) => f.human && !f.human.ok).length,
    answerMiss: rs.filter((f) => !f.human && ansStatus(f) === 'miss').length,
    answerNothing: rs.filter((f) => !f.human && ansStatus(f) === 'miss' && !(f.answer?.sat || 0) && !(f.numbers?.hit || 0)).length,
    shown: truthStats(rs.filter(uiPass)), // 界面显示“全部满足”的
    noCheck: truthStats(rs.filter(uiNone)), // 界面什么也不显示的
  }));
}
out.headline = {};
for (const [kind, rows] of [['direct', direct], ['best3', best3]]) {
  out.headline[kind] = {
    ...Object.fromEntries(MEASURES.map(([id, , fn]) => [id, passTable(rows, fn)])),
    none: { ...truthStats(rows.filter(uiNone)), of: rows.length },
    // 界面口径照任务四的定义算，不看能不能画、命令有没有错：画不出的 App 其实不显示核对结果；命令有错的同时报错
    uiUndrawable: rows.filter((f) => uiPass(f) && !f.drawable).length,
    uiWithErrors: rows.filter((f) => uiPass(f) && f.drawable && f.errors > 0).length,
  };
}
// 加了自查还通过、人工核对是错的：还剩哪些类别（查不出来的）
out.headline.remaining = Object.fromEntries(MEASURES.map(([id, , fn]) => {
  const rs = bad.filter((f) => fn(f) && !selfFlags(f).any);
  return [id, { n: rs.length, byCat: tally(rs, catOf) }];
}));

// ================= 分析一：不依赖答案的检查 =================
const groups = FLAW_GROUPS.map((g) => ({
  id: g.id, name: g.name, needsAnswer: g.needsAnswer,
  badCaught: bad.filter((f) => f.flaws?.[g.id]).length,
  goodFlagged: good.filter((f) => f.flaws?.[g.id]).length,
}));
const caughtFree = bad.filter((f) => selfFlags(f).any);
const caughtAll = bad.filter((f) => flawIds(f).length);
const onlyAnswer = caughtAll.filter((f) => !selfFlags(f).any);
const cats = [...new Set(bad.map(catOf))].sort((a, b) => bad.filter((f) => catOf(f) === b).length - bad.filter((f) => catOf(f) === a).length);
out.a1 = {
  groups,
  labeled: {
    badCaught: caughtFree.length, bad: bad.length, goodFlagged: good.filter((f) => selfFlags(f).any).length, good: good.length,
    badCaughtWithAnswer: caughtAll.length,
    onlyByAnswer: onlyAnswer.map((f) => ({ id: f.id, which: `${f.kind}#${f.k}`, groups: flawIds(f) })),
    unresolved: { bad: bad.filter((f) => f.unresolved).length, good: good.filter((f) => f.unresolved).length,
      badNotOtherwiseCaught: bad.filter((f) => f.unresolved && !selfFlags(f).any).length },
    byCat: cats.map((c) => {
      const rs = bad.filter((f) => catOf(f) === c);
      return { cat: c, n: rs.length, caught: rs.filter((f) => selfFlags(f).any).length,
        caughtCommands: rs.filter((f) => selfFlags(f).commands).length, caughtTextOnly: rs.filter((f) => selfFlags(f).textOnly).length,
        caughtWithAnswer: rs.filter((f) => flawIds(f).length).length };
    }),
  },
};
// 全部输出：流程停手的里面，自查再拦下多少；拦下的和没拦下的各是什么
function allTable(rows) {
  const perfect = rows.filter(appPerfect);
  const flagged = perfect.filter((f) => selfFlags(f).any), kept = perfect.filter((f) => !selfFlags(f).any);
  const ans = (rs) => ({ n: rs.length, ...tally(rs, ansStatus), ...Object.fromEntries(Object.entries(truthStats(rs)).filter(([k]) => ['good', 'bad', 'unknown'].includes(k)).map(([k, v]) => [`truth_${k}`, v])) });
  return {
    n: rows.length, perfect: perfect.length,
    flagged: { ...ans(flagged), commands: flagged.filter((f) => selfFlags(f).commands).length, textOnly: flagged.filter((f) => selfFlags(f).textOnly).length },
    kept: ans(kept),
    unresolved: perfect.filter((f) => f.unresolved).length,
    unresolvedNotFlagged: kept.filter((f) => f.unresolved).length,
    // 拦下的里面答案对得上的，人工核对过多少、结论如何（看误伤）
    flaggedMatchLabeled: tally(flagged.filter((f) => ansStatus(f) === 'match' && f.human), (f) => (f.human.ok ? 'good' : 'bad')),
  };
}
out.a1.all = { direct: allTable(direct), best3: allTable(best3) };

// ================= 分析二：自洽 =================
const ag = (f) => agreeOf.get(K(f));
const buckets = (rows) => [0, 1, 2, 3].map((n) => ({ n, ...truthStats(rows.filter((f) => Math.min(ag(f).n, 3) === n)) }));
const cleanPass = (f) => appPerfect(f) && !selfFlags(f).any && !f.unresolved;
out.a2 = {
  informativeDirect: direct.filter((f) => ag(f).informative).length,
  bucketsAll: buckets(direct),
  bucketsCleanPass: buckets(direct.filter(cleanPass)),
  // 当“没有答案时的批改”：流程停手 + 自查干净 + 和至少 m 遍一致
  grader: [1, 2, 3].map((m) => {
    const rs = direct.filter((f) => cleanPass(f) && ag(f).n >= m);
    return { m, ...truthStats(rs), goodKept: rs.filter((f) => truthOf(f) === 'good').length, goodAll: direct.filter((f) => truthOf(f) === 'good').length };
  }),
};
// 探索：更严的“一致”（看过结果才想到的，数字偏乐观，只作阶段二的线索）
const shareN = (a, b) => a.filter((x) => b.some((y) => near(x, y))).length;
const VARIANTS = [
  ['至少一个数相同（上面用的）', (a, b) => shareN(a, b) >= 1],
  ['全部数相同', (a, b) => shareN(a, b) === a.length && shareN(b, a) === b.length],
  ['至少两个数相同', (a, b) => shareN(a, b) >= 2],
];
const directById = new Map();
for (const f of direct) { if (!directById.has(f.id)) directById.set(f.id, []); directById.get(f.id).push(f); }
out.a2.variants = VARIANTS.flatMap(([name, eq]) => [1, 2, 3].map((m) => {
  const rs = direct.filter((f) => {
    const a = f.keys?.computed || [];
    if (!a.length || !cleanPass(f)) return false;
    return directById.get(f.id).filter((g) => g !== f && (g.keys?.computed || []).length && eq(a, g.keys.computed)).length >= m;
  });
  return { name, m, ...truthStats(rs) };
}));
// 现在的自动批改（要答案）每道题选第一遍判对的；再加“和至少 m 遍一致”
const byId = new Map();
for (const f of feats) { if (!byId.has(f.id)) byId.set(f.id, []); byId.get(f.id).push(f); }
function pickStats(pick) {
  const picks = [...byId.values()].map(pick).filter(Boolean);
  return { problems: picks.length, ...truthStats(picks) };
}
const firstCorrect = (fs, extra = () => true) => fs.find((f) => f.judge === 'correct' && extra(f));
out.a2.pick = {
  baseline: pickStats((fs) => firstCorrect(fs)),
  agree: [1, 2].map((m) => ({ m, ...pickStats((fs) => firstCorrect(fs, (f) => ag(f).n >= m)) })),
  // 选不出来了、但本来有一遍人工核对是对的题
  lost: [1, 2].map((m) => ({ m, n: [...byId.values()].filter((fs) => firstCorrect(fs) && !firstCorrect(fs, (f) => ag(f).n >= m) && fs.some((f) => f.human?.ok)).length })),
};
// 没有答案时每道题选一遍（手机上 / 老师模型做没有答案的题）：几种选法的准确率
const directOf = (fs) => fs.filter((f) => f.kind === 'direct').sort((a, b) => a.k - b.k);
const rules = [
  ['第一遍（k = 0）', (fs) => directOf(fs)[0]],
  ['第一遍流程停手的', (fs) => directOf(fs).find(appPerfect)],
  ['第一遍流程停手且自查干净的', (fs) => directOf(fs).find(cleanPass)],
  ['流程停手且自查干净的里面和别的几遍一致最多的', (fs) => directOf(fs).filter(cleanPass).sort((a, b) => ag(b).n - ag(a).n || a.k - b.k)[0]],
];
out.a2.select = rules.map(([name, pick]) => {
  const s = pickStats(pick);
  return { name, ...s, of: byId.size, accLow: P(s.good, byId.size), accHigh: P(s.good + s.unknown, byId.size) };
});

// ================= 分析三：说明里的数 =================
const tsv = fs.readFileSync(review171, 'utf8').split('\n').filter((l) => l && !l.startsWith('#') && !l.startsWith('序号'))
  .map((l) => { const [no, id, w, cls, other, note] = l.split('\t'); const [kind, k] = w.split('#'); return { no: +no, id, kind, k: +k, cls, other: other === '是', note }; });
const featOf = new Map(feats.map((f) => [K(f), f]));
const rows171 = tsv.map((r) => ({ ...r, f: featOf.get(keyOf(r.id, r.kind, r.k)) }));
if (rows171.some((r) => !r.f)) throw new Error('171 遍的分类里有对不上练习输出的行');
const cls = tally(rows171, (r) => r.cls);
const numeric = rows171.filter((r) => r.cls.startsWith('数'));
const realLayout = rows171.length - (cls['无'] || 0);
out.a3 = {
  n: rows171.length, byClass: cls,
  byClassOther: tally(rows171, (r) => `${r.cls}${r.other ? '·有别的错' : ''}`),
  layoutReallyWrong: realLayout,
  fullyAvoidable: numeric.length, partlyAvoidable: numeric.length + (cls['混合'] || 0), notAvoidable: cls['说法'] || 0,
  wholeAttemptOk: numeric.filter((r) => !r.other).length,
  wholeAttemptOkResultOnly: rows171.filter((r) => r.cls === '数-结果' && !r.other).length,
  caughtNow: rows171.filter((r) => selfFlags(r.f).any).length,
  caughtNowByText: rows171.filter((r) => selfFlags(r.f).ids.some((id) => TEXT_GROUPS.includes(id))).length,
  caughtNowNumeric: numeric.filter((r) => selfFlags(r.f).any).length,
};
// “图错”里，只靠“说明和图对不上”才拦下的：说明里的数改由程序算以后，这个信号就没了（除非把模型写的数留作核对用，见设计）
const figBad = bad.filter((f) => catOf(f) === '图错');
out.a3.figureWrong = {
  n: figBad.length, caught: figBad.filter((f) => selfFlags(f).any).length,
  caughtOnlyByText: figBad.filter((f) => selfFlags(f).any && selfFlags(f).ids.every((id) => TEXT_GROUPS.includes(id))).length,
};
// 文字和图对不上被拦下的人工核对过的坏输出里，错在图上的和错在文字上的各多少（决定拦下以后改图还是改字）
const textCaughtBad = bad.filter((f) => selfFlags(f).ids.some((id) => TEXT_GROUPS.includes(id)));
out.a3.textCaughtBadByCat = tally(textCaughtBad, catOf);

// 训练数据：layout 里有多少模型要自己算的数（不在题目里，也不是 0、±1、±2）、能不能和图里的值对上
const NUM_RE = /-?\d+(?:\.\d+)?/g;
const numsIn = (s) => [...String(s ?? '').matchAll(NUM_RE)].map((m) => Number(m[0])).filter(Number.isFinite);
const yOn = (v, x) => ((v.a == null || x >= v.a) && (v.b == null || x <= v.b) ? v.f(x) : NaN);
function sceneValues(scene, xs) {
  const vals = [];
  const push = (...v) => { for (const x of v) if (typeof x === 'number' && Number.isFinite(x)) vals.push(x); };
  for (const o of scene.objects) {
    const v = o.value;
    if (typeof v === 'number') push(v);
    if (o.labelText) push(...numsIn(o.labelText));
    if (!v || typeof v !== 'object') continue;
    if (v.T === 'point') push(v.x, v.y, v.z);
    else if (v.T === 'line') {
      push(v.p.x, v.p.y, v.q.x, v.q.y);
      if (v.kind === 'segment') push(Math.hypot(v.p.x - v.q.x, v.p.y - v.q.y, (v.p.z || 0) - (v.q.z || 0)));
      if (Math.abs(v.q.x - v.p.x) > 1e-12) { const k = (v.q.y - v.p.y) / (v.q.x - v.p.x); push(k, v.p.y - k * v.p.x); }
    } else if (['circle', 'arc', 'sector', 'sphere'].includes(v.T)) push(v.c?.x, v.c?.y, v.c?.z, v.r);
    else if (v.T === 'polygon' || v.T === 'polyline') {
      for (const p of v.pts) push(p.x, p.y, p.z);
      if (v.T === 'polygon') push(Math.abs(v.pts.reduce((s, p, i) => { const q = v.pts[(i + 1) % v.pts.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2));
    } else if (v.T === 'angle') push(v.deg);
    else if (v.T === 'integral') push(v.value);
    else if (v.T === 'function') for (const x of xs) push(yOn(v, x));
    else if (v.T === 'text') push(...numsIn(v.text));
    else if (v.T === 'row') push(...v.cells.flatMap((c) => (typeof c === 'number' ? [c] : numsIn(c))));
  }
  return vals;
}
function trainingDataStats(file) {
  const s = { examples: 0, withLayout: 0, byProgram: 0, withOwnNumbers: 0, ownNumbers: 0, matched: 0, withUnmatched: 0, buildFailed: 0 };
  for (const ex of jsonl(file)) {
    s.examples++;
    const msgs = ex.messages || [];
    const user = msgs.find((m) => m.role === 'user')?.content || '';
    const a = parseAnalysis(msgs.find((m) => m.role === 'assistant')?.content || '');
    if (!a || typeof a.layout !== 'string' || !a.layout.trim() || !a.commands?.length) continue;
    s.withLayout++;
    if (/由程序/.test(a.layout)) s.byProgram++;
    const given = questionNumbers(user.replace(/^题目：\s*/, ''));
    const own = numsIn(a.layout).filter((v) => !(Number.isInteger(v) && Math.abs(v) <= 2) && !given.some((g) => near(Math.abs(v), g)));
    if (!own.length) continue;
    s.withOwnNumbers++;
    s.ownNumbers += own.length;
    let vals = [];
    try { vals = sceneValues(buildScene(a.commands, {}), numsIn(a.layout)); } catch { s.buildFailed++; }
    const hit = own.filter((n) => vals.some((v) => near(n, v)));
    s.matched += hit.length;
    if (hit.length < own.length) s.withUnmatched++;
  }
  return s;
}
out.a3.trainingData = { file: rel(trainData), ...trainingDataStats(trainData) };

// ================= 分析四：不依赖答案的“所求有没有算”（leader 17:50 第 2 条） =================
// 四个信号见 lib/asked.mjs，各自量，再合起来量。“所求没算对”的小类用任务四的错因分层（train/teacher/layers.mjs 的输出，只读）：
// 一遍记在它第一个过不去的关，所以这几层里的都是命令没错、题目条件全满足、答案的曲线和点没错、图上没有自动查得出的毛病，
// 只是答案里的数在图里找不全的。
const layersFile = path.join(ROOT, 'train', 'teacher', 'runs', runName, 'layers.jsonl');
const layerOf = fs.existsSync(layersFile) ? new Map(jsonl(layersFile).map((r) => [keyOf(r.id, r.kind || 'direct', r.k), r.layer])) : null;
if (layerOf && feats.some((f) => !layerOf.has(K(f)))) throw new Error(`${rel(layersFile)} 和特征文件的遍对不上`);
const NUMS = [
  ['nums-none', '图里什么都没算'], ['nums-wrong', '图里算了，但数不对'], ['nums-textonly', '只写在说明里'],
  ['nums-wrongobj', '图里有这个数，但显示的是别的量'], ['nums-partial', '只算对一部分'],
];
const sigOf = (id) => (f) => !!f.asked?.[id];
const COMBOS = [
  ...SIGNALS.map(([id, name]) => [id, name, sigOf(id)]),
  ['constOwn', '3′ 同 3，且定义里有不在题目里的数（看过 3 的误伤后、按任务四约定草稿 0.1 对齐的变体）', sigOf('constOwn')],
  ['s123', '1、2、3 任一（所求是不是程序算的）', (f) => ['noComputed', 'noResult', 'constResult'].some((id) => f.asked?.[id])],
  ['all', '四个任一', (f) => SIGNALS.some(([id]) => f.asked?.[id])],
];
const practiced = loadProblems();
const ids = [...new Set(feats.map((f) => f.id))];
out.a4 = {
  problems: ids.length, asking: ids.filter((id) => asksValue(practiced.get(id).question)).length,
  layers: layerOf ? rel(layersFile) : null,
  numsTotal: layerOf ? feats.filter((f) => NUMS.some(([l]) => layerOf.get(K(f)) === l)).length : null,
  signals: COMBOS.map(([id, name, fn]) => {
    const parsed = direct.filter((f) => f.parse);
    return {
      id, name,
      directFired: parsed.filter(fn).length, directParsed: parsed.length,
      good: good.filter(fn).length, bad: bad.filter(fn).length,
      goodFlagged: good.filter(fn).map((f) => `${f.id}|${f.kind}#${f.k}`),
      badByCat: cats.map((c) => ({ cat: c, n: bad.filter((f) => catOf(f) === c).length, caught: bad.filter((f) => catOf(f) === c && fn(f)).length })),
      // 自查（现有 7 组）没拦下的坏输出里，它拦下多少
      badNotSelf: bad.filter((f) => !selfFlags(f).any && fn(f)).length,
      nums: layerOf ? NUMS.map(([l, nm]) => { const rs = feats.filter((f) => layerOf.get(K(f)) === l); return { layer: l, name: nm, n: rs.length, caught: rs.filter(fn).length }; }) : null,
      // 从“通过”里拿掉它报出来的：单独用、和现有自查一起用
      pass: Object.fromEntries(MEASURES.map(([mid, , base]) => [mid, {
        alone: truthStats(direct.filter((f) => base(f) && !fn(f))),
        withSelf: truthStats(direct.filter((f) => base(f) && !selfFlags(f).any && !fn(f))),
        withSelfUnresolved: truthStats(direct.filter((f) => base(f) && !selfFlags(f).any && !f.unresolved && !fn(f))),
      }])),
    };
  }),
};
// 第三版训练数据里，有多少条已经合这几条（第六版约定要求：标 #result、#result 由程序算、文字里不写自己算的数）
function contractStats(file) {
  const s = { examples: 0, parsed: 0, noComputed: 0, noResult: 0, constResult: 0, constOwn: 0, ownText: 0, ownLayout: 0, ownFigure: 0, allThree: 0, allThreeOwn: 0, buildFailed: 0 };
  for (const ex of jsonl(file)) {
    s.examples++;
    const msgs = ex.messages || [];
    const question = (msgs.find((m) => m.role === 'user')?.content || '').replace(/^题目：\s*/, '');
    const a = parseAnalysis(msgs.find((m) => m.role === 'assistant')?.content || '');
    if (!a || !a.commands?.length) continue;
    let sc;
    try { sc = buildScene(a.commands, {}); } catch { s.buildFailed++; continue; }
    s.parsed++;
    const g = askedSignals({ question, analysis: a, scene: sc, keys: keyNumbers(a.commands, sc, question) });
    for (const k of ['noComputed', 'noResult', 'constResult', 'constOwn', 'ownText']) if (g[k]) s[k]++;
    if (!g.noResult && !g.constOwn && !g.ownText) s.allThreeOwn++;
    if (g.ownLayout) s.ownLayout++;
    if (g.ownFigure) s.ownFigure++;
    if (!g.noResult && !g.constResult && !g.ownText) s.allThree++;
  }
  return s;
}
out.a4.trainingData = { file: rel(trainData), ...contractStats(trainData) };

// ================= 写出 =================
fs.writeFileSync(path.join(runDir, 'analysis.json'), JSON.stringify(out, null, 2) + '\n');

const md = [];
const L = (...s) => md.push(...s);
const hd = out.headline;
L(`# 阶段一离线分析：${runName}`, '', `由 \`train/evolve/analyze.mjs\` 生成，数字以 \`analysis.json\` 为准。全部 ${feats.length} 遍输出（直接作答 ${direct.length}、完整流程 ${best3.length}），人工核对过 ${labeled.length} 遍（好 ${good.length}、坏 ${bad.length}）。`, '');
L('真对 / 真错：人工核对过的按人工；没核对过的，答案里能核对的东西对不上（或画不出、命令有错、题目条件不满足）记错，其余记“不知道”。“其实不对”给上下界：下界把“不知道”全当对，上界全当错。', '');
L('## 头号指标：三种口径', '');
L('口径（leader 2026-12-03 17:50 定名，以后不混用）：**误放（界面口径）**＝图下方显示“核对题目条件 n/n 全部满足”、其实不对，用户看到的就是它，是头号指标（任务四 16:27 的定义，不管能不能画、命令有没有错）；**流程停手**＝流程认为全部满足就不再修（isPerfect：能画、命令没有错、条件全满足，一条条件都没有也算），决定自查有没有机会出手；**没有核对**＝界面什么核对结果也不显示（题目里一条条件也提取不到）。', '');
for (const [kind, name] of [['direct', '直接作答'], ['best3', '完整流程（best3）']]) {
  const h = hd[kind];
  L(`### ${name}`, '', '| 口径 | 遍数 | 已知对 | 已知错（人工 / 答案对不上 / 其中图里一个答案都没有） | 不知道 | 其实不对 | 其中界面显示全部满足：遍数 / 其实不对 | 其中界面什么也不显示：遍数 / 其实不对 |', '|---|---|---|---|---|---|---|---|');
  for (const [id, mname] of MEASURES) for (const r of h[id]) L(`| ${mname}：${r.name} | ${r.n} | ${r.good} | ${r.bad}（${r.humanBad} / ${r.answerMiss} / ${r.answerNothing}） | ${r.unknown} | ${range(r)} | ${r.shown.n} / ${range(r.shown)} | ${r.noCheck.n} / ${range(r.noCheck)} |`);
  L(`| 没有核对（界面什么也不显示） | ${h.none.n}（占 ${pc(h.none.n, h.none.of)}） | ${h.none.good} | ${h.none.bad} | ${h.none.unknown} | ${range(h.none)} | — | — |`, '');
  L(`界面口径的 ${h.ui[0].n} 遍里，命令有错的 ${h.uiWithErrors} 遍（界面同时报命令错误），画不出图的 ${h.uiUndrawable} 遍（App 实际不显示核对结果；按任务四的定义仍算进去）。`, '');
}
for (const [id, mname] of MEASURES) L(`${mname}：加了自查还通过、人工核对是错的 ${hd.remaining[id].n} 遍，按类别：${Object.entries(hd.remaining[id].byCat).map(([c, n]) => `${c} ${n}`).join('、')}。`, '');
L('## 分析一：不依赖答案的检查', '', `在人工核对过的 ${labeled.length} 遍上：拦下坏的 ${out.a1.labeled.badCaught}/${bad.length}（${pc(out.a1.labeled.badCaught, bad.length)}），误伤好的 ${out.a1.labeled.goodFlagged}/${good.length}。加上要答案的两组是 ${out.a1.labeled.badCaughtWithAnswer}/${bad.length}；只有要答案才拦得下的 ${out.a1.labeled.onlyByAnswer.length} 遍。`, '');
L('| 检查 | 要答案 | 拦下的坏输出 | 误伤的好输出 |', '|---|---|---|---|');
for (const g of groups) L(`| ${g.name} | ${g.needsAnswer ? '要' : '不要'} | ${g.badCaught} | ${g.goodFlagged} |`);
L('', '| 人工核对的错误类别 | 遍数 | 不依赖答案的自查拦下 | 其中图上的问题 / 只有文字对不上 | 加上要答案的检查 |', '|---|---|---|---|---|');
for (const c of out.a1.labeled.byCat) L(`| ${c.cat} | ${c.n} | ${c.caught}（${pc(c.caught, c.n)}） | ${c.caughtCommands} / ${c.caughtTextOnly} | ${c.caughtWithAnswer} |`);
L('', `“{…} 没解析出来”：坏的里面 ${out.a1.labeled.unresolved.bad} 遍有（其中自查没拦下的 ${out.a1.labeled.unresolved.badNotOtherwiseCaught} 遍），好的里面 ${out.a1.labeled.unresolved.good} 遍。`, '');
L('全部输出里，流程停手的输出被自查再拦下多少（答案：对得上 / 对不上 / 没有能核对的）：', '', '| | 遍数 | 流程停手 | 自查拦下（图上的 / 只有文字） | 拦下的：答案对得上 / 对不上 / 无 | 没拦下的：答案对得上 / 对不上 / 无 | “{…}”没解析出来（其中没被拦下） |', '|---|---|---|---|---|---|---|');
for (const [kind, name] of [['direct', '直接作答'], ['best3', '完整流程']]) {
  const t = out.a1.all[kind];
  L(`| ${name} | ${t.n} | ${t.perfect} | ${t.flagged.n}（${t.flagged.commands} / ${t.flagged.textOnly}） | ${t.flagged.match || 0} / ${t.flagged.miss || 0} / ${t.flagged.none || 0} | ${t.kept.match || 0} / ${t.kept.miss || 0} / ${t.kept.none || 0} | ${t.unresolved}（${t.unresolvedNotFlagged}） |`);
}
L('', '## 分析二：自洽（同一道题 4 遍直接作答，图里算出的关键数）', '', `有“有信息的关键数”的直接作答 ${out.a2.informativeDirect}/${direct.length} 遍。`, '');
L('| 和几遍一致 | 全部直接作答：遍数 / 已知对 / 已知错 / 不知道 | 流程停手且自查干净的：遍数 / 已知对 / 已知错 / 不知道 |', '|---|---|---|');
for (let i = 0; i < 4; i++) { const a = out.a2.bucketsAll[i], b = out.a2.bucketsCleanPass[i]; L(`| ${i} | ${a.n} / ${a.good} / ${a.bad} / ${a.unknown} | ${b.n} / ${b.good} / ${b.bad} / ${b.unknown} |`); }
L('', '当“没有答案时的批改”（流程停手、自查干净、和至少 m 遍一致）：', '', '| m | 选中的遍数 | 已知对 | 已知错 | 不知道 | 其实不对 | 留住的好输出 / 全部好输出（直接作答） |', '|---|---|---|---|---|---|---|');
for (const g of out.a2.grader) L(`| ${g.m} | ${g.n} | ${g.good} | ${g.bad} | ${g.unknown} | ${range(g)} | ${g.goodKept}/${g.goodAll} |`);
L('', '探索：更严的“一致”（看过结果才定的，偏乐观，只作阶段二的线索；流程停手且自查干净的直接作答）：', '', '| 一致的定义 | m | 选中的遍数 | 已知对 | 已知错 | 不知道 | 其实不对 |', '|---|---|---|---|---|---|---|');
for (const v of out.a2.variants) L(`| ${v.name} | ${v.m} | ${v.n} | ${v.good} | ${v.bad} | ${v.unknown} | ${range(v)} |`);
const pk = out.a2.pick;
L('', '现在的自动批改（要答案）每道题选第一遍判对的，再加“和至少 m 遍一致”：', '', '| 选法 | 选得出的题 | 已知对 | 已知错 | 不知道 | 选中的其实不对 | 有人工核对为对的一遍、却选不出来的题 |', '|---|---|---|---|---|---|---|');
L(`| 现在 | ${pk.baseline.problems} | ${pk.baseline.good} | ${pk.baseline.bad} | ${pk.baseline.unknown} | ${range(pk.baseline)} | — |`);
for (const [i, a] of pk.agree.entries()) L(`| 再加一致 ≥ ${a.m} | ${a.problems} | ${a.good} | ${a.bad} | ${a.unknown} | ${range(a)} | ${pk.lost[i].n} |`);
L('', `没有答案时每道题选一遍（${byId.size} 道题）：`, '', '| 选法 | 选得出的题 | 已知对 | 已知错 | 不知道 | 选中的其实不对 | 做对的比例（下界～上界） |', '|---|---|---|---|---|---|---|');
for (const s of out.a2.select) L(`| ${s.name} | ${s.problems} | ${s.good} | ${s.bad} | ${s.unknown} | ${range(s)} | ${s.accLow}%～${s.accHigh}% |`);
const a3 = out.a3;
L('', '## 分析三：说明里的数改由程序算', '', `171 遍（人工类别“文字错”、理由里写到 layout）逐条分类，见 \`${rel(review171)}\`：`, '');
L('| 类别 | 遍数 | 其中 layout 以外还有别的错 |', '|---|---|---|');
for (const c of ['数-结果', '数-推导', '混合', '说法', '无']) L(`| ${c} | ${cls[c] || 0} | ${a3.byClassOther[`${c}·有别的错`] || 0} |`);
L('', `layout 真有错的 ${a3.layoutReallyWrong} 遍：说明里的数都由程序算，完全能避免 ${a3.fullyAvoidable}（${pc(a3.fullyAvoidable, a3.layoutReallyWrong)}），至少能避免一部分 ${a3.partlyAvoidable}（${pc(a3.partlyAvoidable, a3.layoutReallyWrong)}），避免不了 ${a3.notAvoidable}（${pc(a3.notAvoidable, a3.layoutReallyWrong)}）。避免后整遍都对的 ${a3.wholeAttemptOk} 遍（只换结果数就够的 ${a3.wholeAttemptOkResultOnly} 遍）。`, '');
L(`现在的自查在这 171 遍上拦下 ${a3.caughtNow} 遍（靠“说明和图对不上”的 ${a3.caughtNowByText} 遍）；错在数上的 ${numeric.length} 遍里拦下 ${a3.caughtNowNumeric} 遍。`, '');
L(`人工类别“图错”的 ${a3.figureWrong.n} 遍：自查拦下 ${a3.figureWrong.caught} 遍，其中只靠“说明和图对不上”拦下的 ${a3.figureWrong.caughtOnlyByText} 遍——说明里的数改由程序算以后，要把模型写的数留作核对，否则这些就拦不下了。`, '');
L(`被“说明和图对不上”拦下的坏输出按类别：${Object.entries(a3.textCaughtBadByCat).map(([c, n]) => `${c} ${n}`).join('、')}。`, '');
const td = a3.trainingData;
L('', `训练数据（\`${td.file}\`，${td.examples} 条）：有 layout 的 ${td.withLayout} 条，写了“由程序”的 ${td.byProgram} 条；layout 里有模型要自己算的数（不在题目里，也不是 0、±1、±2）的 ${td.withOwnNumbers} 条（${pc(td.withOwnNumbers, td.withLayout)}），这样的数 ${td.ownNumbers} 个，其中能和图里的值对上的 ${td.matched} 个（${pc(td.matched, td.ownNumbers)}）；有对不上的数的 ${td.withUnmatched} 条。`, '');
const a4 = out.a4;
L('', '## 分析四：不依赖答案的“所求有没有算”', '');
L(`四个信号（\`train/evolve/lib/asked.mjs\`）：1 图里没有程序算出的量（关键数为空），而题目是在求东西；2 没有任何 #result；3 标了 #result 的数或点是直接写的（定义单独拿出来也算得出，不依赖别的对象）；4 图中文字、layout、insight 里有模型自己写的数（不在题目里，也不是 0、±1、±2，{…} 外面的）。练过的 ${a4.problems} 道题里在求东西的 ${a4.asking} 道。`, '');
L(`“所求没算对”的小类取自任务四的错因分层（\`${a4.layers || '没有这个文件'}\`，一遍记在它第一个过不去的关），共 ${a4.numsTotal} 遍（全部输出）。`, '');
L('| 信号 | 直接作答里报出的 | 人工：拦下坏的 | 人工：误伤好的 | 自查没拦下的坏输出里再拦下 | ' + NUMS.map(([, nm]) => nm).join(' | ') + ' |', '|---|---|---|---|---|' + NUMS.map(() => '---').join('|') + '|');
for (const s of a4.signals) L(`| ${s.name} | ${s.directFired}/${s.directParsed}（${pc(s.directFired, s.directParsed)}） | ${s.bad}/${bad.length} | ${s.good}/${good.length} | ${s.badNotSelf} | ` + (s.nums ? s.nums.map((x) => `${x.caught}/${x.n}`).join(' | ') : NUMS.map(() => '—').join(' | ')) + ' |');
L('', '人工核对的错误类别上各拦下多少：', '', '| 信号 | ' + cats.map((c) => `${c}（${bad.filter((f) => catOf(f) === c).length}）`).join(' | ') + ' |', '|---|' + cats.map(() => '---').join('|') + '|');
for (const s of a4.signals) L(`| ${s.name} | ${s.badByCat.map((x) => x.caught).join(' | ')} |`);
L('', '从“通过”里拿掉它报出来的以后（直接作答；“其实不对”给上下界）：', '', '| 信号 | 误放（界面口径）：单独用 | 和现有自查一起 | 再加 {…} | 流程停手：单独用 | 和现有自查一起 | 再加 {…} |', '|---|---|---|---|---|---|---|');
const cell = (t) => `${t.n} 遍（已知对 ${t.good}），${range(t)}`;
L(`| （不用信号） | ${cell(hd.direct.ui[0])} | ${cell(hd.direct.ui[1])} | ${cell(hd.direct.ui[2])} | ${cell(hd.direct.stop[0])} | ${cell(hd.direct.stop[1])} | ${cell(hd.direct.stop[2])} |`);
for (const s of a4.signals) L(`| ${s.name} | ${cell(s.pass.ui.alone)} | ${cell(s.pass.ui.withSelf)} | ${cell(s.pass.ui.withSelfUnresolved)} | ${cell(s.pass.stop.alone)} | ${cell(s.pass.stop.withSelf)} | ${cell(s.pass.stop.withSelfUnresolved)} |`);
const tdc = a4.trainingData;
L('', `第三版训练数据（\`${tdc.file}\`，${tdc.examples} 条，能建图的 ${tdc.parsed} 条）按同样的信号看：没有 #result 的 ${tdc.noResult}（${pc(tdc.noResult, tdc.parsed)}），#result 是直接写的 ${tdc.constResult}（${pc(tdc.constResult, tdc.parsed)}；按 3′ ${tdc.constOwn}），文字里有自己写的数 ${tdc.ownText}（${pc(tdc.ownText, tdc.parsed)}；layout 或 insight 里有的 ${tdc.ownLayout}、图中文字里有的 ${tdc.ownFigure}），图里没有程序算出的量 ${tdc.noComputed}；2、3、4 三条都不犯的 ${tdc.allThree}（${pc(tdc.allThree, tdc.parsed)}；3 换成 3′ 是 ${tdc.allThreeOwn}）。`);
L('', '误伤的好输出（题号|哪一遍）：', '');
for (const s of a4.signals.filter((x) => x.goodFlagged.length && (SIGNALS.some(([id]) => id === x.id) || x.id === 'constOwn'))) L(`- ${s.name}：${s.goodFlagged.join('、')}`);
fs.writeFileSync(path.join(runDir, 'analysis.md'), md.join('\n'));
console.log(`→ ${rel(path.join(runDir, 'analysis.md'))}、analysis.json`);
