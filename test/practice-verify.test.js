// 练习的自动批改（train/practice/verify.mjs）：只从答案里提取确定的条件；对的图通过、故意改错的图不通过。
// 例子都是自己编的。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checksFromAnswer, numbersFromAnswer, judge, xValues, figureNumbers, cellNumber } from '../train/practice/verify.mjs';
import { buildScene } from '../public/lib/scene.js';
import { runChecks } from '../public/lib/checks.js';
import { parseAnalysis } from '../public/lib/pipeline.js';

const allOk = (cmds, checks) => runChecks(buildScene(cmds), checks).every((r) => r.ok);
const out = (commands) => JSON.stringify({ title: '练习', category: '解析几何', knowns: [], goal: '', layout: '', commands, insight: '' });

test('从答案里只提取确定的条件：曲线方程、带点名或“坐标/交点”的点', () => {
  assert.deepEqual(checksFromAnswer('$\\frac{x^{2}}{16}+\\frac{y^{2}}{8}=1$\n'), [{ type: 'curve', src: '(x^2)/(16)+(y^2)/(8)=1' }]);
  assert.deepEqual(checksFromAnswer('切线方程为 $y=2x-1$'), [{ type: 'curve', src: 'y=2x-1' }]);
  assert.deepEqual(checksFromAnswer('交点坐标为 $(1,2)$ 和 $(3,-4)$。'), [{ type: 'point', at: [1, 2] }, { type: 'point', at: [3, -4] }]);
  assert.deepEqual(checksFromAnswer('顶点 $(\\frac{1}{2}, -\\frac{9}{4})$'), [{ type: 'point', at: [0.5, -2.25] }]);
  // 区间、范围、分情况、没有点名的括号、只有一个变量的方程、角度：都不提取
  for (const s of ['单调递增区间为 $(1,2)$', '$a$ 的取值范围是 $(1,2)$', '$x^2+y^2=4$ 或 $x^2+y^2=9$', '$(1,2)$', '$x=1$', '$\\angle C=104^\\circ$'])
    assert.deepEqual(checksFromAnswer(s), [], s);
});

test('答案条件能分清对的图和改错的图', () => {
  const ell = checksFromAnswer('$\\frac{x^{2}}{16}+\\frac{y^{2}}{8}=1$');
  assert.ok(allOk(['E: x^2/16 + y^2/8 = 1'], ell));
  assert.ok(!allOk(['E: x^2/16 + y^2/9 = 1'], ell));
  const pts = checksFromAnswer('交点坐标为 $(1,2)$ 和 $(3,-4)$。');
  assert.ok(allOk(['A = (1, 2)', 'B = (3, -4)'], pts));
  assert.ok(!allOk(['A = (1, 2)', 'B = (3, 4)'], pts));
});

test('批改：答对才算对；命令出错、没有可核对的条件、输出不是 JSON，都不算对', () => {
  const p = { question: '已知椭圆 C 的离心率和焦点，求椭圆 C 的方程。', answer: '$\\frac{x^{2}}{16}+\\frac{y^{2}}{8}=1$' };
  assert.equal(judge(p, out(['E: x^2/16 + y^2/8 = 1'])).verdict, 'correct');
  assert.equal(judge(p, out(['E: x^2/16 + y^2/9 = 1'])).verdict, 'wrong');
  assert.equal(judge(p, out(['E: x^2/16 + y^2/8 = 1', 'A = Foo(1, 2, 3)'])).verdict, 'wrong');
  // 答案只有一个 2：图里没有算出来 → 判不出（mismatch）；算出来了也只是“弱”证据 → 判不出（unverifiable）
  assert.equal(judge({ question: '求 1+1 的值。', answer: '2' }, out(['A = (1, 1)'])).verdict, 'mismatch');
  assert.equal(judge({ question: '求 1+1 的值。', answer: '2' }, out(['A = (1, 1)', 'Text("和 = {1 + 1}", (0, 2))'])).verdict, 'unverifiable');
  assert.equal(judge(p, '不是 JSON').verdict, 'parse-fail');
});

test('答案里的数：用引擎算出来，和图里算出的数核对', () => {
  assert.deepEqual(numbersFromAnswer('最大值 $11 + 8 \\sqrt{2}$，最小值 $11 - 8 \\sqrt{2}$。').map((n) => +n.v.toFixed(4)), [22.3137, -0.3137]);
  assert.deepEqual(numbersFromAnswer('体积 $\\frac{68}{3}$；四点不共面。').map((n) => +n.v.toFixed(4)), [22.6667]);
  assert.deepEqual(numbersFromAnswer('B：$-\\frac{3}{5}$').map((n) => n.v), [-0.6]);
  for (const s of ['$f(x)$ 在 $(0,1)$ 上单调递增', '$a$ 的取值范围是 $(1,2)$', '$y=2 x-2$', '交点坐标为 $(1,2)$']) assert.deepEqual(numbersFromAnswer(s), [], s);
  // 仿照 2026-11-20 试练里被旧批改判对的错图（焦点画错了 10 倍），题目和数字是自己改写的：抛物线 y² = 8x 的焦点是 (2, 0)
  const p = { question: '求抛物线 $y^2=8x$ 过焦点且垂直于轴的弦长，并求两端点。', answer: '弦长 $8$；端点 $(2,\\pm4)$。' };
  const wrong = ['C: y^2 = 8x', 'F = (0.2, 0) "F"', 'l1: y = -sqrt(8*0.2) * x #hl', 'l2: y = sqrt(8*0.2) * x #hl', 'A = Intersect(C, l1)', 'B = Intersect(C, l2)', 'Segment(A, B) #hl', 'Text("弦长 {Distance(A, B)}", (3, 0))'];
  assert.equal(judge(p, out(wrong)).verdict, 'wrong');
  const right = ['C: y^2 = 8x', 'F = (2, 0) "焦点"', 'A = (2, 4) #result', 'B = (2, -4) #result', 'Segment(A, B) #hl', 'Text("弦长 {Distance(A, B)}", (3, 0))'];
  assert.equal(judge(p, out(right)).verdict, 'correct');
  // 点都对、但文字里算出的弦长不对 → 不算对
  const badText = right.slice(0, 5).concat(['Text("弦长 {Distance(A, F)}", (3, 0))']);
  assert.equal(judge(p, out(badText)).verdict, 'mismatch');
});

test('答案是 y = …：斜率很大、相差不多的两条直线也要分得清', () => {
  // 仿照 2026-11-20 试练里被判对的错图（拐点处的切线画在了旁边一点），函数是自己编的：
  // f(x) = x³ − 12x² + 20x 的拐点在 x = 4，切线 y = −28x + 64；x = 3 处的切线是 y = −25x + 54
  const p = { question: '求 $f(x)=x^{3}-12x^{2}+20x$ 在拐点处的切线方程。', answer: '$y=64-28x$。' };
  assert.equal(judge(p, out(['f(x) = x^3 - 12x^2 + 20x', 'P = (3, f(3)) #result', 't = Tangent(3, f) #hl'])).verdict, 'wrong');
  assert.equal(judge(p, out(['f(x) = x^3 - 12x^2 + 20x', 'P = (4, f(4)) #result', 't = Tangent(4, f) #hl'])).verdict, 'correct');
});

test('文字或标签里留着没算出来的 {…}（引用了不存在的名字或函数），不算对；公式里的花括号不算', () => {
  // 仿照 2026-12-01 正式练习里被判对的输出（“直线方程 {Equation(l)}”“切线斜率 {k}”），题目是自己编的
  const p = { question: '已知椭圆 C 的离心率和焦点，求椭圆 C 的方程。', answer: '$\\frac{x^{2}}{16}+\\frac{y^{2}}{8}=1$' };
  const E = 'E: x^2/16 + y^2/8 = 1';
  assert.equal(judge(p, out([E, 'Text("方程 {Equation(E)}", (0, 3))'])).verdict, 'wrong');
  assert.equal(judge(p, out([E, 'Text("斜率 {k}", (0, 3))'])).verdict, 'wrong'); // 注意 {e} 是自然常数 e，算得出来
  assert.equal(judge(p, out([E, 'F = (2*sqrt(2), 0) "焦点 {c}"'])).verdict, 'wrong');
  assert.equal(judge(p, out([E, 'Text("方程 {Equation(E)}", (0, 3))'])).unresolved, 1);
  // 引用的东西有定义：算得出来，照常判对；$…$ 和 \(…\) 里的花括号是 LaTeX
  assert.equal(judge(p, out([E, 'a = 4', 'Text("长半轴 {a}", (0, 3))'])).verdict, 'correct');
  assert.equal(judge(p, out([E, 'Text("$\\frac{x^2}{16}+\\frac{y^2}{8}=1$", (0, 3))'])).verdict, 'correct');
  assert.equal(judge(p, out([E, 'Text("\\(\\frac{x^2}{16}\\)", (0, 3))'])).verdict, 'correct');
});

// 2026-12-01 逐条核对后补的检查（见 verify.mjs 的“图上的毛病”）。例子都是自己编的，仿照核对时见到的错法
const outL = (commands, layout = '', insight = '') => JSON.stringify({ title: '练习', category: '函数', knowns: [], goal: '', layout, commands, insight });
const flawsOf = (p, raw) => judge(p, raw).flaws || [];

test('图上的毛病：文字算出来是空的或“—”、区间颠倒、退化', () => {
  const p = { question: '求函数 $f(x)=x^2-4x+3$ 的零点。', answer: '零点 $1$ 和 $3$。' };
  const base = ['f(x) = x^2 - 4x + 3', 'A = (1, 0) #result', 'B = (3, 0) #result'];
  assert.equal(judge(p, out(base)).verdict, 'correct');
  // {l} 是一条直线、{Area(f)} 算不出：画面上是“直线 ”“面积 —”
  assert.match(flawsOf(p, out([...base, 'l: y = 2', 'Text("直线 {l}", (0, 4))'])).join(), /显示成空的/);
  assert.match(flawsOf(p, out([...base, 'Text("面积 {Area(f)}", (0, 4))'])).join(), /显示成“/);
  assert.equal(judge(p, out([...base, 'Text("AB = {Distance(A, B)}", (0, 4))'])).verdict, 'correct');
  // 方括号的区间左边大于右边；圆括号的 (3, 1) 可能是点，不查
  assert.match(flawsOf(p, out([...base, 'Text("值域 [3, -1]", (0, 4))'])).join(), /左边大于右边/);
  assert.equal(judge(p, out([...base, 'Text("值域 [-1, 3]", (0, 4))'])).verdict, 'correct');
  assert.equal(judge(p, out([...base, 'Text("点 (3, 1)", (0, 4))'])).verdict, 'correct');
  // 线段长度为 0、多边形两个顶点重合
  assert.match(flawsOf(p, out([...base, 'C = (2, 2)', 'D = (2, 2)', 'Segment(C, D)'])).join(), /长度为 0/);
  assert.match(flawsOf(p, out([...base, 'C = (2, 2)', 'D = (2, 2)', 'Polygon(A, B, C, D)'])).join(), /顶点重合/);
});

test('图上的毛病：标成最值、顶点、零点的点要在函数图像上，最值点要是极值', () => {
  const p = { question: '求 $f(x)=x^2-2x-3$ 的最小值。', answer: '最小值 $-4$。' };
  const f = 'f(x) = x^2 - 2x - 3';
  assert.equal(judge(p, out([f, 'V = Vertex(f) "最小值点" #result'])).verdict, 'correct');
  assert.equal(judge(p, out([f, 'V = (1, -4) "顶点" #result'])).verdict, 'correct');
  assert.match(flawsOf(p, out([f, 'M = (2, -4) "最小值点" #result'])).join(), /不在函数图像上/);
  // 在图像上、但不是极小值点（(0, -3) 处还在下降）
  assert.match(flawsOf(p, out([f, 'V = Vertex(f) #result', 'M = (0, -3) "最小值点"'])).join(), /不是极小值点/);
  assert.match(flawsOf(p, out([f, 'V = Vertex(f) #result', 'Z = (2, -3) "零点"'])).join(), /纵坐标不是 0/);
  // 区间上的最值可以在端点，只查在不在图像上
  const q = { question: '求 $f(x)=x^2-2x-3$ 在区间 $[2,4]$ 上的最大值。', answer: '最大值 $5$。' };
  assert.equal(judge(q, out([f, 'g(x) = Function(x^2 - 2x - 3, 2, 4) #hl', 'M = (4, f(4)) "最大值点" #result'])).verdict, 'correct');
});

test('图上的毛病：答案里的 x = c 图里要有；竖线只能在答案或题目的 x = c 上', () => {
  assert.deepEqual(xValues('$f(-8)=-34$；$x=-6$。'), [-6]);
  assert.deepEqual(xValues('值域 $[11,+\\infty)$；$x=-5$ 时取到 $11$。'), [-5]);
  assert.deepEqual(xValues('$x\\in\\{-9,5,7\\}$'), [-9, 5, 7]);
  assert.deepEqual(xValues('对称轴 $x=-4$，顶点 $(-4,11)$。'), [-4]);
  assert.deepEqual(xValues('$x=2k\\pi+\\frac{\\pi}{2}$'), []);
  const p = { question: '已知 $f(x)=2x+1$。求 $f(3)$，并解方程 $f(x)=11$。', answer: '$f(3)=7$；$x=5$。' };
  const base = ['f(x) = 2x + 1', 'P = (3, f(3)) #result', 'l: y = 11 #aux'];
  assert.equal(judge(p, out([...base, 'B = Intersect(f, l) #result'])).verdict, 'correct');
  assert.match(flawsOf(p, out(base)).join(), /x = 5 图里没有/);
  assert.match(flawsOf(p, out([...base, 'B = Intersect(f, l) #result', 'm: x = 4 #aux'])).join(), /竖线 x = 4/);
  assert.equal(judge(p, out([...base, 'B = Intersect(f, l) #result', 'm: x = 5 #aux'])).verdict, 'correct');
});

test('图上的毛病：layout 里写的点、函数值、同名的量要和图对得上', () => {
  const p = { question: '求直线 $y=x+1$ 与 $y=-x+5$ 的交点。', answer: '交点 $(2,3)$。' };
  const cmds = ['f(x) = x + 1', 'g(x) = -x + 5', 'A = Intersect(f, g) #result'];
  assert.equal(judge(p, outL(cmds, '联立 x+1=-x+5，得 x=2；交点 (2, 3)。')).verdict, 'correct');
  assert.match(flawsOf(p, outL(cmds, '联立得 2x=4，x=2；交点 (2, 5)。')).join(), /图里没有这个点/);
  assert.match(flawsOf(p, outL(cmds, '先算 f(2)=4，再求交点。')).join(), /函数值是 3/);
  assert.equal(judge(p, outL(cmds, '代入 f(2)=2+1=3。')).verdict, 'correct');
  // 竖线 x = 2 上随便取的两个点不算“图里有这个点”
  assert.match(flawsOf(p, outL([...cmds, 'm: x = 2 #aux'], '顶点 (2, 1)')).join(), /图里没有这个点/);
  // 图中文字写 d = {…}，layout 里同名的 d 要一样
  const q = { question: '求点 $P=(3,4)$ 到原点的距离。', answer: '$5$' };
  const c2 = ['O = (0, 0)', 'P = (3, 4)', 'Segment(O, P) #hl', 'Text("d = {Distance(O, P)}", (1, 3))'];
  assert.equal(judge(q, outL(c2, 'd=√(3²+4²)=5')).verdict, 'correct');
  assert.match(flawsOf(q, outL(c2, 'd=√(3²+4²)=7')).join(), /图里算出来是 5/);
});

test('图上的毛病：题目给的横、纵坐标符号；答案里的根式坐标和带 ± 的渐近线', () => {
  const p = { question: '直线 $y=x$ 与圆 $x^2+y^2=8$ 交于 $A,B$，$A$ 为横坐标为正的交点。求 $A$。', answer: '$A(2,2)$' };
  const c = ['C: x^2 + y^2 = 8', 'l: y = x'];
  assert.equal(judge(p, out([...c, 'A = Intersect(C, l, 2) #result', 'B = Intersect(C, l, 1)'])).verdict, 'correct');
  assert.match(flawsOf(p, out([...c, 'A = (-2, -2) #result', 'B = (2, 2)'])).join(), /横坐标为正/);
  assert.deepEqual(checksFromAnswer('焦点 $(0,\\pm2 \\sqrt{13})$'), [{ type: 'point', at: [0, 2 * Math.sqrt(13)] }, { type: 'point', at: [0, -2 * Math.sqrt(13)] }]);
  assert.deepEqual(checksFromAnswer('渐近线 $y=\\pm\\frac{2}{3}x$').map((c) => c.src), ['y=(2)/(3)x', 'y=-(2)/(3)x']);
});

test('图上的毛病：不该报的情形（逐条核对时发现的误报，都改掉了）', () => {
  // “sin x = 8/17”说的是三角函数值，不是 x 的值
  assert.deepEqual(xValues('最大值时 $\\sin x=\\frac{8}{17},\\cos x=\\frac{15}{17}$'), []);
  // “分母零点”本来就不在函数图像上
  const p = { question: '解不等式 $\\frac{x-1}{x-3}\\ge0$。', answer: '$x\\in(-\\infty,1]\\cup(3,+\\infty)$，分界点 $1$ 和 $3$。' };
  assert.deepEqual(flawsOf(p, out(['f(x) = (x - 1)/(x - 3)', 'A = (1, 0) "分子零点" #result', 'B = (3, 0) "分母零点" #result'])), []);
  // layout 写对了顶点、只是没画这个点；竖直渐近线 x = 3
  const q = { question: '求 $f(x)=x^2-2x-3$ 的最小值。', answer: '最小值 $-4$。' };
  assert.equal(judge(q, outL(['f(x) = x^2 - 2x - 3', 'Text("最小值 {f(1)}", (1, -5))'], '配方得 (x-1)²-4，顶点 (1, -4)。')).verdict, 'correct');
  const r = { question: '已知 $f(x)=\\frac{1}{x-3}+2$，解方程 $f(x)=3$。', answer: '$x=4$；交点坐标 $(4,3)$。' };
  assert.equal(judge(r, out(['f(x) = 1/(x - 3) + 2', 'l: y = 3 #aux', 'A = Intersect(f, l) #result', 'm: x = 3 #aux'])).verdict, 'correct');
  // 有滑块时，文字里写的值可能是另一个位置的，不比
  const s = { question: '求点 $P=(3,4)$ 到原点的距离。', answer: '$5$' };
  assert.equal(judge(s, outL(['k = Slider(1, 3, 1)', 'O = (0, 0)', 'P = (3k, 4k)', 'Segment(O, P)', 'Text("d = {Distance(O, P)}", (1, 3))'], 'k=2 时 d=10')).verdict, 'correct');
});

test('完整流程选出的那一版重新写成 JSON 后，命令和批改结果都不变（练习收集修正后的版本时用）', () => {
  const p = { question: '已知椭圆 C 的离心率和焦点，求椭圆 C 的方程。', answer: '$\\frac{x^{2}}{16}+\\frac{y^{2}}{8}=1$' };
  const raws = [
    out(['E: x^2/16 + y^2/8 = 1', 'Text("\\frac{x^2}{16}", (0, 3))']),
    out(['E: x^2/16 + y^2/9 = 1']),
    // 模型在 JSON 里只写了一个反斜杠：\f 被 JSON 当成换页符，parseAnalysis 会还原成 \frac
    '{"title":"t","commands":["E: x^2/16 + y^2/8 = 1","Text(\\"\\frac{1}{2}\\", (0, 1))"]}',
  ];
  for (const raw of raws) {
    const again = JSON.stringify(parseAnalysis(raw));
    assert.deepEqual(parseAnalysis(again).commands, parseAnalysis(raw).commands);
    assert.equal(judge(p, again).verdict, judge(p, raw).verdict);
  }
  assert.equal(parseAnalysis(raws[2]).commands[1], 'Text("\\frac{1}{2}", (0, 1))');
});

test('表格只认标了 #result 的行和“标签 | 值”两格的行；旧判法（不读表格）能复现', () => {
  // 整格是数才算：整数、有限小数、分数、≈小数；文字格里的数字不算
  assert.equal(cellNumber('3/8'), 0.375);
  assert.equal(cellNumber('≈0.333'), 0.333);
  assert.equal(cellNumber('-2'), -2);
  assert.equal(cellNumber('0.25'), 0.25);
  for (const c of ['P', '第2次', 'p1', 'C. 10001', '', '3/9=1/3']) assert.equal(cellNumber(c), null, c);
  const has = (scene, v, opts) => figureNumbers(buildScene(scene), opts).some((x) => Math.abs(x - v) < 1e-9);
  // 1. 标了 #result 的行：每个数都算；不标就不算（多值的行可能是编号、枚举）
  const dist = ['Row(X, 0, 1, 2, 3)', 'Row(P, (1/2)^3, 3*(1/2)^3, 3*(1/2)^3, (1/2)^3) #result'];
  assert.ok(has(dist, 0.125) && has(dist, 0.375));
  assert.ok(!has(dist, 0.375, { tables: false }));
  assert.ok(!has(['Row(P, (1/2)^3, 3*(1/2)^3, 3*(1/2)^3, (1/2)^3)'], 0.375));
  // 2. “标签 | 值”两格的行算第二格
  assert.ok(has(['Row("第二次也是红", 1/2)'], 0.5));
  assert.ok(!has(['Row(1/4, 1/2)'], 0.5)); // 第一格是数，不是标签
  // 编号行、标了 #hidden 的行都不算
  assert.ok(!has(['Row(k, 1, 2, 3, 4, 5, 6, 7, 8)'], 4));
  assert.ok(!has(['Row(P, 3/8) #hidden'], 0.375));
  // 整道题：分布列整行标 #result。读表格判对，旧判法判“答案的数对不上”
  const p = { question: '抛掷一枚质地均匀的硬币 3 次，设正面朝上的次数为 X，求 X 的分布列。', answer: '$P(X=0)=\\frac{1}{8}$，$P(X=1)=\\frac{3}{8}$，$P(X=2)=\\frac{3}{8}$，$P(X=3)=\\frac{1}{8}$' };
  const raw = out(['Table("X 的分布列")', 'Row(X, 0, 1, 2, 3)', 'Row(P, (1/2)^3, 3*(1/2)^3, 3*(1/2)^3, (1/2)^3) #result']);
  assert.equal(judge(p, raw).verdict, 'correct');
  assert.equal(judge(p, raw, {}, { tables: false }).verdict, 'mismatch');
  // 表格里的数不对，读表格也不判对
  const bad = out(['Table("X 的分布列")', 'Row(X, 0, 1, 2, 3)', 'Row(P, 1/4, 1/4, 1/4, 1/4) #result']);
  assert.equal(judge(p, bad).verdict, 'mismatch');
  // 编号行里碰巧有答案的数，默认不判对；'all' 档每格都读（挑候选题用），会判对
  const q = { question: '等比数列 {a_n} 中，a_1 = 1，公比为 2，求 a_3。', answer: '4' };
  const idx = out(['Table("前几项")', 'Row(n, 1, 2, 3, 4, 5)', 'Row(a_n, 1, 2, 8, 16, 32)']);
  assert.equal(judge(q, idx).verdict, 'mismatch');
  assert.equal(judge(q, idx, {}, { tables: 'all' }).verdict, 'correct');
  assert.ok(has(['Row(p1, 真)'], 1, { tables: 'all' }) && !has(['Row(p1, 真)'], 1));
});
