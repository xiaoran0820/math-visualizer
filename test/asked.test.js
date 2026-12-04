// 约定检查的“命令里的数”（cmdOwn，train/evolve/lib/asked.mjs；leader 2026-12-04 第 40 条，口径丁）。
// 取法和量出来的数见 train/evolve/cmdnums.mjs、docs/team/report-2-evolve.md“第 36 条”。例子都是自己编的，不用评测题集和练习题里的题。
// 原有信号（noResult、constOwn、ownText 是任务五 check.mjs 第 3 条用的）的例子在 selfcheck.test.js，这里只查它们不因 cmdOwn 改变。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildScene } from '../public/lib/scene.js';
import { askedSignals, lineNumbers, SIGNALS } from '../train/evolve/lib/asked.mjs';
import { keyNumbers } from '../train/evolve/lib/keynums.mjs';

const asked = (question, commands) => {
  const scene = buildScene(commands, {});
  return askedSignals({ question, analysis: { commands, layout: '', insight: '' }, scene, keys: keyNumbers(commands, scene, question) });
};
const contract = (g) => !g.noResult && !g.constOwn && !g.ownText; // 现在的约定检查（任务五 check.mjs 第 3 条）
const nums = (g) => g.cmdNums.map(({ line, tok }) => `${line}:${tok}`);
const toks = (line) => lineNumbers(line).map((t) => t.tok);
const kept = (line) => lineNumbers(line).filter((t) => !t.layout && !t.expr).map((t) => t.tok); // 口径丁留下的（还没按“有信息的数”筛）

test('命令里的数：自己算出的系数写进函数，现在的约定检查看不到，cmdOwn 报；紧贴字母的、写了乘号的都报', () => {
  const q = '已知 f(x) = x^3 - 2x，求曲线 y = f(x) 在 x = 2 处的切线方程。';
  const glued = asked(q, ['f(x) = x^3 - 2x', 't(x) = 10x - 16 "切线" #result']);
  assert.equal(contract(glued), true);
  assert.equal(glued.cmdOwn, true);
  assert.deepEqual(glued.cmdNums, [{ line: 2, tok: '10', where: '命令' }, { line: 2, tok: '16', where: '命令' }]);
  assert.deepEqual(nums(asked(q, ['f(x) = x^3 - 2x', 't(x) = 10*(x - 2) + 4 #result'])), ['2:10', '2:4']);
  const byEngine = asked(q, ['f(x) = x^3 - 2x', "t(x) = f'(2)*(x - 2) + f(2) #result"]);
  assert.deepEqual([byEngine.cmdOwn, byEngine.cmdNums], [false, []]);
});

test('命令里的数：只用题目给的数和 0、±1、±2 列的式子不报；中间数单独写一行时，3′ 看不到、cmdOwn 报', () => {
  const q = '等差数列的首项为 3，公差为 4，求第 6 项。';
  const formula = asked(q, ['t = 3 + (6 - 1)*4 #result']);
  assert.deepEqual([formula.constResult, formula.constOwn, formula.cmdOwn], [true, false, false]);
  const direct = asked(q, ['t = 3 + 5*4 #result']);
  assert.deepEqual([direct.constOwn, direct.cmdOwn, nums(direct)], [true, true, ['1:5']]);
  const split = asked(q, ['d = 5*4', 't = 3 + d #result']);
  assert.deepEqual([split.constResult, split.constOwn, contract(split), split.cmdOwn, nums(split)], [false, false, true, true, ['1:5']]);
});

test('命令里的数：焦点写成 (8/4, 0)，4 不在题目里，报；note 里写明是哪条公式的算合约定，由人看 note 判，程序不判', () => {
  const g = asked('抛物线 y^2 = 8x 的焦点为 F，求 F 到直线 x = -3 的距离。', ['F = (8/4, 0) "焦点"', 'l: x = -3', 'd = Distance(F, l) #result']);
  assert.equal(contract(g), true);
  assert.deepEqual(g.cmdNums, [{ line: 1, tok: '4', where: '命令' }]);
});

test('命令里的数：摆位置、作图范围、数值起点的参数不算（Text 的位置、Function 的定义域、Slider、Root 和 Extremum 第 2 个起、Intersect 第 3 个起）', () => {
  assert.deepEqual(kept('Text("面积 {S}", (7.5, 3.5))'), []);
  assert.deepEqual(kept('Text("AB 的中点", Midpoint(A, B) + (0, 0.3))'), []);
  assert.deepEqual(kept('g = Function(x^2 - 3x, -7, 9)'), ['2', '3']);
  assert.deepEqual(kept('a = Slider(0, 37, 0.5)'), []);
  assert.deepEqual(kept('R = Root(f, 3)'), []);
  assert.deepEqual(kept('E = Extremum(f, 4)'), []);
  assert.deepEqual([toks('P = Intersect(f, h, 3)'), kept('P = Intersect(f, h, 3)')], [['3'], []]);
  assert.deepEqual(kept('P = Intersect(f, Line((0, 5), (1, 8)), 2)'), ['0', '5', '1', '8']);
});

test('命令里的数：写了 #expr 的行不算（式子类答案由 C5 逐点对照查）；名字里的数字、# 标记不算', () => {
  assert.deepEqual(toks('g(x) = If(x <= 4, 3x, 12) #expr(s, y1)'), ['4', '3', '12']);
  assert.deepEqual(kept('g(x) = If(x <= 4, 3x, 12) #expr(s, y1)'), []);
  assert.deepEqual(toks('b = a6 + log10(x2) #aux'), []);
  assert.deepEqual(toks('A1 = (3.5, 0) "A₁" #eq1'), ['3.5', '0']);
});

test('命令里的数：引号里只看 {…}（外面的数归 ownText），$…$ 里的花括号不算', () => {
  assert.deepEqual(lineNumbers('Text("面积 {0.5*a*b}，约 12", (1, 1))').map(({ tok, where, layout }) => [tok, where, layout]),
    [['1', '命令', true], ['1', '命令', true], ['0.5', '文字{…}', false]]);
  assert.deepEqual(kept('Text("$x^{3}$ 的系数是 {c}", (1, 1))'), []);
  const g = asked('直角三角形的两条直角边是 a、b，求它的面积。', ['a = Slider(1, 5, 3)', 'b = Slider(1, 5, 4)', 'Text("面积 {0.5*a*b}", (1, 1))']);
  assert.deepEqual(g.cmdNums, [{ line: 3, tok: '0.5', where: '文字{…}' }]);
});

test('命令里的数：已知的盲点（报不出，要人看）——选项里的数算题目里的数；0、±1、±2 不算', () => {
  const stem = '直线 y = 2x + 1 与 y = -x + 4 的交点坐标是';
  assert.deepEqual(nums(asked(stem, ['M = (1, 3) #result'])), ['1:3']);
  assert.deepEqual(nums(asked(`${stem}\nA. (1, 3)\nB. (3, 1)\nC. (2, 5)\nD. (-1, 5)`, ['M = (1, 3) #result'])), []);
  assert.deepEqual(nums(asked('求 f(x) = x^2 - 2x 的最小值。', ['m = -1 #result'])), []);
});

test('cmdOwn 只多返回 cmdOwn、cmdNums 两个字段：原有字段的名字和顺序不变，SIGNALS（分析表用的）不加它；commands 不是数组时不报错', () => {
  const g = asked('求直线 y = 2x + 1 与 y = -x + 4 的交点。', ['f(x) = 2x + 1', 'g(x) = -x + 4', 'A = Intersect(f, g, 1) "交点" #result']);
  assert.deepEqual(Object.keys(g), ['asks', 'noComputed', 'noResult', 'constResult', 'constOwn', 'ownText', 'results', 'constant', 'ownFigure', 'ownLayout', 'cmdOwn', 'cmdNums']);
  assert.deepEqual([g.cmdOwn, g.cmdNums], [false, []]);
  assert.deepEqual(SIGNALS.map(([k]) => k), ['noComputed', 'noResult', 'constResult', 'ownText']);
  const odd = askedSignals({ question: '求 x。', analysis: { commands: 'x = 7', layout: '', insight: '' }, scene: buildScene([], {}), keys: { computed: [], literal: [] } });
  assert.deepEqual([odd.cmdOwn, odd.cmdNums], [false, []]);
});
