// 不依赖标准答案的自查（public/lib/selfcheck.js；阶段一写在 train/evolve/selfcheck.js，现在那里只转出）和流程里的两个开关。
// 例子都是自己编的，不用评测题集和练习题里的题。和 verify.mjs 在练习全部输出上逐条一致，由 train/evolve/parity.mjs 核对。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildScene } from '../public/lib/scene.js';
import { CATALOGS, say } from '../public/lib/i18n.js';
import { selfcheck, describeForRepair } from '../public/lib/selfcheck.js';
import { runPipeline, PIPELINE_PRESETS } from '../public/lib/pipeline.js';
import { extractFacts, stripChoiceOptions } from '../public/lib/constraints.js';
import { ja, en } from '../train/evolve/selfcheck.i18n.js';
import { compareDev, decide, readDev } from '../train/evolve/lib/gate.mjs';
import { askedSignals, asksValue, definitionOf, standsAlone } from '../train/evolve/lib/asked.mjs';
import { keyNumbers } from '../train/evolve/lib/keynums.mjs';
import { exprcheck } from '../train/evolve/lib/exprcheck.mjs';

const check = (commands, { question = '', layout = '', insight = '', options } = {}) =>
  selfcheck({ question, analysis: { commands, layout, insight }, scene: buildScene(commands, {}), options });
const brief = (issues) => issues.map(({ id, target, line, message }) => ({ id, target, line, message }));

test('图和说明都对的时候一条也不报', () => {
  const commands = ['A = (0, 0)', 'B = (3, 4)', 'Segment(A, B)', 'f(x) = (x - 1)^2 + 2', 'V = (1, 2) "最低点"', 'Text("AB = {Distance(A, B)}", (1, 1))'];
  const layout = '取 A(0, 0)、B(3, 4)；f(3) = 6，顶点 (1, 2)；AB 由程序计算。';
  assert.deepEqual(check(commands, { question: '已知 B 的纵坐标为正，求 AB 和 f(x) 的最小值', layout, insight: '距离 AB = 5。' }), []);
});

test('文字里的 {…} 显示成“—”：指出是哪一行', () => {
  const r = check(['l1 = Line((0, 0), (1, 0))', 'l2 = Line((0, 1), (1, 1))', 'P = Intersect(l1, l2)', 'Text("交点 {P}", (0, 3))']);
  assert.deepEqual(brief(r), [{ id: 'empty', target: 'commands', line: 3, message: '文字里的 {P} 显示成“—”' }]);
  assert.deepEqual(r[0].ui, ['noValue', { expr: 'P', shown: '—' }]);
});

test('区间左边大于右边才报；圆括号的 (5, 1) 可能是点，不报', () => {
  assert.deepEqual(brief(check(['f(x) = x^2', 'Text("值域 [5, 1]", (0, 3))'])), [{ id: 'interval', target: 'commands', line: 1, message: '文字里的区间 [5, 1] 左边大于右边' }]);
  assert.deepEqual(check(['f(x) = x^2', 'Text("经过 (5, 1)", (0, 3))']), []);
  assert.deepEqual(check(['f(x) = x^2', 'Text("值域 [1, 5]", (0, 3))']), []);
});

test('标成最值、零点的点：不在图像上、不是极值、纵坐标不是 0', () => {
  assert.deepEqual(brief(check(['f(x) = x^2', 'P = (1, 1) "最小值"'])), [{ id: 'special', target: 'commands', line: 1, message: '标成“最小值”的点 (1, 1) 不是极小值点' }]);
  assert.deepEqual(brief(check(['f(x) = x^2', 'P = (1, 3) "最低点"'])), [{ id: 'special', target: 'commands', line: 1, message: '标成“最低点”的点 (1, 3) 不在函数图像上' }]);
  assert.deepEqual(brief(check(['f(x) = x^2', 'Z = (1, 1) "零点"'])), [{ id: 'special', target: 'commands', line: 1, message: '标成“零点”的点纵坐标不是 0' }]);
  // 题目问区间上的最值：端点处的最值不是极值，只查在不在图像上
  assert.deepEqual(check(['f(x) = x^2', 'P = (1, 1) "最大值"'], { question: '求 f(x) 在区间 [-1, 1] 上的最大值' }), []);
  // “分母零点”是渐近线的位置，不查
  assert.deepEqual(check(['f(x) = 1/(x - 2)', 'Z = (2, 0) "分母零点"']), []);
});

test('说明里写的点图里没有、函数值算错、同名的量和图里不一致：都归“说明”', () => {
  assert.deepEqual(brief(check(['A = (1, 2)', 'B = (3, 4)', 'Segment(A, B)'], { layout: '取 A(1, 2)、B(3, 5)，连线段 AB。' })),
    [{ id: 'textPoint', target: 'text', line: undefined, message: '文字里写的 B(3, 5) 图里没有这个点' }]);
  assert.deepEqual(brief(check(['f(x) = x^2'], { layout: '代入得 f(2) = 5。' })),
    [{ id: 'textFn', target: 'text', line: undefined, message: '文字里写的 f(2) = 5，图里的函数值是 4' }]);
  assert.deepEqual(brief(check(['A = (0, 0)', 'B = (3, 4)', 'Segment(A, B)', 'Text("d = {Distance(A, B)}", (1, 1))'], { insight: '两点距离 d = 6。' })),
    [{ id: 'named', target: 'text', line: 3, message: '文字里写的 d = 6，图里算出来是 5' }]);
});

test('说明里写顶点、图里没画这个点但它确实是极值点：不算写错', () => {
  assert.deepEqual(check(['f(x) = (x - 1)^2 + 2'], { layout: '配方得顶点 (1, 2)。' }), []);
  assert.equal(check(['f(x) = (x - 1)^2 + 2'], { layout: '配方得顶点 (1, 3)。' }).length, 1);
});

test('有滑块的图不比同名的量（值会跟着拖动变）', () => {
  const commands = ['a = Slider(1, 5, 2)', 'A = (0, 0)', 'B = (a, 0)', 'Text("d = {Distance(A, B)}", (1, 1))'];
  assert.equal(buildScene(commands, {}).objects.some((o) => o.role === 'slider'), true);
  assert.deepEqual(check(commands, { layout: 'd = 3' }), []);
});

test('退化：线段长 0、多边形顶点重合', () => {
  assert.deepEqual(brief(check(['A = (1, 1)', 'B = (1, 1)', 's = Segment(A, B)', 'Polygon((0, 0), (1, 0), (1, 0))'])), [
    { id: 'degenerate', target: 'commands', line: 2, message: '线段 s 长度为 0' },
    { id: 'degenerate', target: 'commands', line: 3, message: '多边形 _1 有两个顶点重合' },
  ]);
});

test('题目给的坐标符号：图里同名的点要满足', () => {
  assert.deepEqual(brief(check(['A = (-1, 2)'], { question: '设 A 的横坐标为正' })), [{ id: 'sign', target: 'commands', line: 0, message: '题目要 A 的横坐标为正，图里是 -1' }]);
  assert.deepEqual(check(['A = (1, 2)'], { question: '设 A 的横坐标为正' }), []);
});

test('{…} 没算出来：选项打开才报（默认关，由用户定）', () => {
  const commands = ['Text("斜率 {kk}", (0, 3))'];
  assert.deepEqual(check(commands), []);
  assert.deepEqual(brief(check(commands, { options: { unresolved: true } })), [{ id: 'unresolved', target: 'commands', line: 0, message: '文字里的 {…} 没有算出来，画面上原样显示“斜率 {kk}”' }]);
  // 公式里的花括号是 LaTeX，不算
  assert.deepEqual(check(['Text("$\\frac{1}{2}$", (0, 3))'], { options: { unresolved: true } }), []);
});

test('纯函数：不改传进来的分析结果和命令', () => {
  const analysis = { commands: ['f(x) = x^2', 'P = (1, 1) "最小值"'], layout: 'f(2) = 5', insight: '' };
  const copy = JSON.parse(JSON.stringify(analysis));
  const scene = buildScene(analysis.commands, {});
  const r1 = selfcheck({ question: '', analysis, scene });
  const r2 = selfcheck({ question: '', analysis, scene });
  assert.deepEqual(analysis, copy);
  assert.deepEqual(r1, r2);
  assert.equal(r1.length, 2);
});

test('交给修正的只有图上的问题，带行号；说明和图对不上的不交（修正改不了说明）', () => {
  const r = check(['f(x) = x^2', 'P = (1, 1) "最小值"'], { layout: 'f(2) = 5' });
  assert.deepEqual(r.map((x) => x.target), ['commands', 'text']);
  assert.deepEqual(describeForRepair(r), ['第 2 行：标成“最小值”的点 (1, 1) 不是极小值点']);
  assert.deepEqual(describeForRepair([]), []);
});

test('三语文字：日文、英文文字表里有自查用到的全部键，和草稿一字不差，显示出来没有漏填的参数', () => {
  const keysOf = (cat) => Object.keys(cat).filter((k) => k.startsWith('selfcheck.')).sort();
  assert.deepEqual(keysOf(CATALOGS.ja), keysOf(CATALOGS.en));
  assert.deepEqual(keysOf(CATALOGS.ja), Object.keys(ja).sort(), '和草稿 train/evolve/selfcheck.i18n.js 的键一样');
  for (const [lang, draft] of [['ja', ja], ['en', en]]) for (const [k, v] of Object.entries(draft)) assert.equal(String(CATALOGS[lang][k]), String(v), `${lang} 的 ${k} 和草稿不一样`);
  const src = fs.readFileSync(new URL('../public/lib/selfcheck.js', import.meta.url), 'utf8');
  const used = new Set([...src.matchAll(/\['(\w+)', (?:\{|at\b)/g)].map((m) => `selfcheck.${m[1]}`));
  assert.ok(used.size >= 12, `只找到 ${used.size} 个键`);
  for (const k of used) assert.ok(k in CATALOGS.ja && k in CATALOGS.en, `文字表里没有 ${k}`);
  for (const k of keysOf(CATALOGS.en)) assert.ok(used.has(k), `文字表里多了 ${k}`);
  // 用 i18n.js 真正的 say 和文字表显示一遍
  const issues = [
    ...check(['l1 = Line((0, 0), (1, 0))', 'l2 = Line((0, 1), (1, 1))', 'P = Intersect(l1, l2)', 'Text("交点 {P}", (0, 3))']),
    ...check(['f(x) = x^2', 'Text("值域 [5, 1]", (0, 3))', 'P = (1, 1) "最小值"', 'Q = (1, 3) "最低点"', 'Z = (2, 4) "零点"'], { layout: 'f(2) = 5，A(7, 7)' }),
    ...check(['A = (-1, 2)', 'B = (-1, 2)', 's = Segment(A, B)', 'Polygon((0, 0), (1, 0), (1, 0))', 'Text("d = {Distance(A, (2, 6))}", (1, 1))'], { question: '设 A 的横坐标为正', layout: 'd = 9' }),
    ...check(['Text("斜率 {kk}", (0, 3))'], { options: { unresolved: true } }),
  ];
  assert.deepEqual([...new Set(issues.map((i) => i.id))].sort(), ['degenerate', 'empty', 'interval', 'named', 'sign', 'special', 'textFn', 'textPoint', 'unresolved']);
  assert.equal(new Set(issues.map((i) => i.ui[0])).size, 12, '除了“显示成空的”，每个键都显示一遍');
  for (const i of issues) {
    assert.equal(say('selfcheck', i.ui, i.message, 'zh'), i.message, '中文界面显示原文');
    for (const lang of ['ja', 'en']) {
      const s = say('selfcheck', i.ui, i.message, lang);
      assert.notEqual(s, i.message, `${lang} 没有换掉：${i.message}`);
      for (const k of Object.keys(i.ui[1])) assert.ok(!s.includes(`{${k}}`), `${lang} 有没填的参数 ${k}：${s}`);
      assert.ok(!/undefined|NaN/.test(s), `${lang}：${s}`);
    }
  }
});

// ---- 进化流程的闸门（train/evolve/lib/gate.mjs；规则见 docs/self-evolve.md）。放在这里是因为任务二阶段一只新增这一个测试文件 ----
const devOf = (model, results) => ({ model, set: 'dev', rows: Object.entries(results).flatMap(([id, rs]) => rs.map((correct, i) => ({ id, run: i + 1, correct }))) });

test('闸门：逐题配对，某题从每次都对变成每次都错就不采用；只掉一次的列出来给人看', () => {
  const base = devOf('旧', { a: [true, true], b: [true, true], c: [true, false] });
  const same = compareDev(base, devOf('新', { a: [true, true], b: [true, true], c: [false, true] }));
  assert.deepEqual(decide({ dev: [same] }), { pass: true, reasons: [], review: [], options: { pValue: 0.05, holdoutTolerance: 2 } });
  const collapsed = decide({ dev: [compareDev(base, devOf('新', { a: [false, false], b: [true, true], c: [true, true] }))] });
  assert.equal(collapsed.pass, false);
  assert.deepEqual(collapsed.reasons, ['dev a：旧版每次都对，新版每次都错']);
  const dipped = decide({ dev: [compareDev(base, devOf('新', { a: [true, false], b: [true, true], c: [true, false] }))] });
  assert.equal(dipped.pass, true);
  assert.deepEqual(dipped.review, ['dev a：2/2 → 1/2']);
});

test('闸门：变差的题明显多于变好的（符号检验）不采用；保留集只比汇总，少 2 题次以内算波动', () => {
  const ids = 'abcdefgh'.split('');
  const base = devOf('旧', Object.fromEntries(ids.map((id) => [id, [true, true]])));
  const cand = devOf('新', Object.fromEntries(ids.map((id) => [id, [true, false]])));
  const d = compareDev(base, cand);
  assert.equal(d.worse.length, 8);
  assert.equal(d.p, 1 / 256);
  assert.match(decide({ dev: [d] }).reasons[0], /变差 8 题、变好 0 题/);
  const sum = (correct) => ({ set: '保留集', n: 38, correct, model: 'm' });
  assert.equal(decide({ holdout: [{ base: sum(29), cand: sum(27) }] }).pass, true);
  assert.equal(decide({ holdout: [{ base: sum(29), cand: sum(26) }] }).pass, false);
});

// ---------- 不依赖答案的“所求有没有算”（train/evolve/lib/asked.mjs，docs/self-evolve.md 2.5、第 9 节） ----------
const asked = (question, commands, { layout = '', insight = '' } = {}) => {
  const scene = buildScene(commands, {});
  return askedSignals({ question, analysis: { commands, layout, insight }, scene, keys: keyNumbers(commands, scene, question) });
};
const flags = (g) => ['noComputed', 'noResult', 'constResult', 'constOwn', 'ownText'].filter((k) => g[k]);

test('所求有没有算：所求由程序算出、标了 #result、说明只写方法，一个信号也不报', () => {
  const q = '求直线 y = 2x + 1 与 y = -x + 4 的交点。';
  assert.deepEqual(flags(asked(q, ['f(x) = 2x + 1', 'g(x) = -x + 4', 'A = Intersect(f, g, 1) "交点" #result'], { layout: '联立两条直线，交点由程序计算。' })), []);
});

test('所求有没有算：没标 #result、答案写在文字里；#result 是直接写的坐标；layout 里写自己算的数', () => {
  const q = '求直线 y = 2x + 1 与 y = -x + 4 的交点。';
  assert.deepEqual(flags(asked(q, ['f(x) = 2x + 1', 'g(x) = -x + 4', 'Text("交点 (1, 3)", (0, 5))'])), ['noComputed', 'noResult', 'ownText']);
  assert.deepEqual(flags(asked(q, ['f(x) = 2x + 1', 'g(x) = -x + 4', 'A = (1, 3) "交点" #result'])), ['constResult', 'constOwn']);
  assert.deepEqual(flags(asked(q, ['f(x) = 2x + 1', 'g(x) = -x + 4', 'A = Intersect(f, g, 1) #result'], { layout: '联立得 3x = 3，交点 (1, 3)。' })), ['ownText']);
});

test('所求有没有算：只用题目给的数列的式子，按 3 报、按 3′ 不报（任务四约定草稿 0.1 允许）', () => {
  const g = asked('圆的半径为 3，求圆的面积。', ['C = Circle((0, 0), 3)', 'S = pi*3^2 #result', 'Text("面积 {S}", (0, 4))']);
  assert.deepEqual(flags(g), ['constResult']);
  assert.deepEqual(g.constant, ['S']);
});

test('所求有没有算：定义能不能单独算出，和引擎对常数坐标点的判断一致；只要证明的题不算在求东西', () => {
  const sc = buildScene(['A = (2, 3)', 'f(x) = x^2', 'B = (1, f(1))', 'C = Intersect(f, xAxis, 1)', 'a = Slider(0, 5, 1)', 'P(4, 1)'], {});
  const by = (n) => sc.objects.find((o) => o.name === n);
  assert.deepEqual(['A', 'B', 'C', 'a', 'P'].map((n) => standsAlone(by(n))), [true, false, false, true, true]);
  assert.deepEqual(['A', 'B', 'C', 'P'].map((n) => by(n).role === 'free' || by(n).role === 'fixed'), [true, false, false, true]);
  assert.equal(definitionOf('P = (4, 0) "最优解" #result'), '(4, 0)');
  assert.equal(definitionOf('f(x) = x^2'), null);
  assert.equal(asksValue('求证：三角形三个内角的和是 180°。'), false);
  assert.equal(asksValue('证明 f(x) 在 R 上单调递增。'), false);
  assert.equal(asksValue('求 f(2) 的值，并证明 f(x) 是奇函数。'), true);
  assert.equal(asksValue('若 a + b = 3，则 ab 的最大值为'), true);
});

// ---- 流程里的两个开关（pipeline.js 的 selfcheck、stripChoices，默认关）----
test('去掉选项：行首的 A.～D.（或 (A)～(D)）起到末尾都去掉；点名 A、B、C、D、不全的选项、没有选项的题都不动', () => {
  assert.equal(stripChoiceOptions('g(x) = x^3 的极小值是\nA. 0\nB. 1\nC. 2\nD. 不存在'), 'g(x) = x^3 的极小值是');
  assert.equal(stripChoiceOptions('则下列正确的是\n(A) 1\n(B) 2\n(C) 3\n(D) 4'), '则下列正确的是');
  assert.equal(stripChoiceOptions('则轨迹方程为\nA. $x^{2}+y^{2}=4$\nB. $x^{2}+y^{2}=2$\nC. $(x-2)^{2}+y^{2}=1$\nD.\n\n$x^{2}+(y-3)^{2}=9$'), '则轨迹方程为');
  for (const q of ['点 A、B、C、D 在圆 x^2 + y^2 = 4 上', '已知\nA. 1\nB. 2\nC. 3', '求 AB 的长。']) assert.equal(stripChoiceOptions(q), q);
});

test('去掉选项的开关：选项里的方程、“中位数”不再当成题目条件；开关关着和不传一样', () => {
  const q1 = '动点 P 满足条件，则轨迹方程为\nA. $x^{2}+y^{2}=4$\nB. $x^{2}+y^{2}=2$\nC. $(x-2)^{2}+y^{2}=1$\nD.\n\n$x^{2}+(y-3)^{2}=9$';
  const q2 = '某组数据如下，则下列结论中错误的是 ()\nA. 中位数为 5\nB. 平均数大于 6\nC. 众数为 7\nD. 方差为 2';
  for (const q of [q1, q2]) {
    const off = extractFacts(q), on = extractFacts(q, { stripChoices: true });
    assert.equal(JSON.stringify(on), JSON.stringify(extractFacts(stripChoiceOptions(q))), '去掉选项以后和只给题干一样');
    assert.ok(off.facts.length > on.facts.length, '不去掉时从选项里多提取了条件');
    assert.equal(JSON.stringify(extractFacts(q, { stripChoices: false })), JSON.stringify(off));
  }
});

test('自查开关：关着时第一版全部满足就停；开着时图上有问题就重新生成，选问题少的那一版；对比用的预设只差一个开关', async () => {
  const text = '已知函数 f(x) = (x - 1)^2 + 2，求 f(x) 的最小值。';
  const out = (commands) => JSON.stringify({ title: 't', category: '函数', knowns: [], goal: '', layout: '', commands, insight: '' });
  const bad = ['f(x) = (x - 1)^2 + 2', 'P = (1, 1) "最小值"'], good = ['f(x) = (x - 1)^2 + 2', 'P = (1, 2) "最小值"'];
  const fake = (outs) => ({
    async analyze(body, signal, onEvent) { onEvent({ t: 'delta', v: outs.shift() }); onEvent({ t: 'done', stats: {} }); },
    async repair() { throw new Error('自查开关不触发修正'); },
  });
  const off = await runPipeline({ text, api: fake([out(bad), out(good)]), options: PIPELINE_PRESETS.best3 });
  assert.equal(off.calls, 1);
  assert.equal(off.best.source, 'first');
  assert.equal('selfcheck' in off.best, false);
  assert.equal(off.attempts.some((a) => 'selfcheck' in a), false);
  const on = await runPipeline({ text, api: fake([out(bad), out(good)]), options: PIPELINE_PRESETS['best3-selfcheck'] });
  assert.equal(on.calls, 2);
  assert.equal(on.best.source, 'retry1');
  assert.deepEqual(on.best.selfcheck, []);
  assert.deepEqual(on.attempts.map((a) => a.selfcheck), [1, 0]);
  const { selfcheck: s1, ...rest1 } = PIPELINE_PRESETS['best3-selfcheck'];
  const { stripChoices: s2, ...rest2 } = PIPELINE_PRESETS['best3-nochoices'];
  assert.deepEqual([s1, s2], [true, true]);
  assert.deepEqual(rest1, PIPELINE_PRESETS.best3);
  assert.deepEqual(rest2, PIPELINE_PRESETS.best3);
});

// 式子逐点对照（train/evolve/lib/exprcheck.mjs；docs/self-evolve.md 9.5）。例子是编的：
// 动点 P 从原点出发沿 x 轴走到 3，再向上走；y1 = |AP|，对的式子 g(x) = If(x <= 3, x, sqrt(9 + (x - 3)^2))。
test('式子逐点对照：对的式子在不少于 20 个位置上一致；改系数、挪分段点、漏一段、只在初始位置相等的都抓得住；配对不合约定的报出来', () => {
  const base = ['A = (0, 0)', 's = Slider(0, 6, 1)', 'P = (If(s <= 3, s, 3), If(s <= 3, 0, s - 3))', 'y1 = Distance(A, P)'];
  const run = (def, tag = '#expr(s, y1)') => exprcheck([...base, `g(x) = ${def} ${tag}`])[0];
  const ok = run('If(x <= 3, x, sqrt(9 + (x - 3)^2))');
  assert.equal(ok.status, 'consistent');
  assert.ok(ok.compared >= 20, `对照了 ${ok.compared} 个位置`);
  assert.match(ok.message, /^式子是模型写的，在 \d+ 个位置上和图里量出的值一致$/);
  // 改一个系数、挪分段点、漏一段、只在初始位置 s = 1 碰巧相等
  for (const wrong of ['If(x <= 3, 1.1x, sqrt(9 + (x - 3)^2))', 'If(x <= 4, x, sqrt(9 + (x - 3)^2))', 'x', 'x^2 - x + 1']) {
    const r = run(wrong);
    assert.equal(r.status, 'inconsistent', wrong);
    assert.match(r.message, /^式子是模型写的，s = .+ 时式子是 .+，图里量出 .+$/, wrong);
  }
  // 配对不合约定：没写对照、参数不是滑块、量只是 s 的算式、量用到了式子本身
  assert.equal(run('x', '#expr').status, 'bad-pairing');
  assert.match(run('x', '#expr(A, y1)').reason, /A 不是图里的滑块/);
  assert.match(exprcheck(['A = (0, 0)', 's = Slider(0, 6, 1)', 'y1 = 2s', 'g(x) = 2x #expr(s, y1)'])[0].reason, /不是由构造量出来的/);
  assert.match(exprcheck(['s = Slider(0, 6, 1)', 'g(x) = 2x #expr(s, y1)', 'y1 = g(s)'])[0].reason, /用到了式子 g 本身/);
  // 量只在一部分位置量得出（s < 4 时 P 不存在）：对照得了的不到 20 个，不算核对过
  const part = exprcheck(['A = (0, 0)', 's = Slider(0, 6, 1)', 'P = (sqrt(s - 4), 0)', 'y1 = Distance(A, P)', 'g(x) = sqrt(x - 4) #expr(s, y1)'])[0];
  assert.equal(part.status, 'unchecked');
  assert.match(part.message, /没有核对：只有 \d+ 个位置对照得了/);
  // 没有 #expr 的命令不查
  assert.deepEqual(exprcheck(base), []);
});

// 闸门读过去问第二组整组跑的结果（开发集、测试集混在一起）：只留开发集的行。例子是编的题号。
test('闸门：整组的结果给了开发集题号才读，只留开发集的行，测试集的行不返回；开发集缺题就报错', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'));
  const file = path.join(dir, 'exam2.json');
  const rows = [['d1', 1, true], ['d1', 2, false], ['t1', 1, true], ['t1', 2, true], ['d2', 1, true], ['d2', 2, true]]
    .map(([id, run, correct]) => ({ id, run, correct, set: 'exam2' }));
  fs.writeFileSync(file, JSON.stringify({ results: [{ model: 'm', rows }] }));
  try {
    assert.throws(() => readDev(file), /只有开发集和过去问第二组开发集可以逐题比/);
    const d = readDev(file, { exam2DevIds: new Set(['d1', 'd2']) });
    assert.equal(d.set, 'exam2-dev');
    assert.deepEqual(d.rows.map((r) => r.id), ['d1', 'd1', 'd2', 'd2']);
    assert.throws(() => readDev(file, { exam2DevIds: new Set(['d1', 'd3']) }), /缺 1 道/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
