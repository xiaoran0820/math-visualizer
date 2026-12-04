// 第二档多语言：模型写的说明和图上标签的翻译（public/lib/translate.js）。
// 重点是“翻译只换文字”：公式、数字、实时表达式保住，换上译文后图形和核对结果与原来完全相同。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  labelSlots, applyLabels, protect, restore, checkKeeps, checkLang, buildTranslateRequest, translateSchema, applyTranslation, parseTranslation,
} from '../public/lib/translate.js';
import { buildScene } from '../public/lib/scene.js';
import { EXAMPLES, examplesFor } from '../public/examples.js';
import { schemaToGbnf } from '../public/lib/gbnf.js';
import { translateSystemFor, translateUserText } from '../public/lib/prompts.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('labelSlots：带汉字、假名的字符串和表格里不带引号的中文格子', () => {
  const cmds = [
    'M = (2, -3) "圆心"',
    'A = (0, 0) "A"', // 不带汉字：不用翻
    'Text("弧长 {Length(Arc(O, A, B))}，面积 {Area(Sector(O, A, B))}", (0, 5))',
    'Brace(A, B, “全部零件（看作 1）”)',
    'Row(红, 黄, 6/11*5/10)',
    'Table(X 的分布列)',
    'Row("甲", 0.3)',
    'Text("他说\\"对\\"", (1, 1))',
    'Text("頂点", (0, 0))',
  ];
  const slots = labelSlots(cmds);
  assert.deepEqual(slots.map((s) => [s.line, s.kind, s.text]), [
    [0, 'str', '圆心'],
    [2, 'str', '弧长 {Length(Arc(O, A, B))}，面积 {Area(Sector(O, A, B))}'],
    [3, 'str', '全部零件（看作 1）'],
    [4, 'cell', '红'],
    [4, 'cell', '黄'],
    [5, 'cell', 'X 的分布列'],
    [6, 'str', '甲'],
    [7, 'str', '他说"对"'],
    [8, 'str', '頂点'],
  ]);
  // 范围正好是原文里的那一段（字符串含引号，格子不含）
  for (const s of slots) {
    const piece = cmds[s.line].slice(s.start, s.end);
    if (s.kind === 'cell') assert.equal(piece, s.text);
    else assert.match(piece, /^["“][\s\S]*["”]$/);
  }
});

test('labelSlots：格子里夹着带引号的文字时只取字符串那一段，范围不重叠', () => {
  const slots = labelSlots(['Row(P("甲"), 0.5)', 'Row(0.5 "概率", 1)']);
  assert.deepEqual(slots.map((s) => [s.kind, s.text]), [['str', '甲'], ['str', '概率']]);
  const out = applyLabels(['Row(P("甲"), 0.5)', 'Row(0.5 "概率", 1)'], slots, ['A', 'probability']);
  assert.deepEqual(out, ['Row(P("A"), 0.5)', 'Row(0.5 "probability", 1)']);
});

test('applyLabels：同一行多处从后往前替换；null 保留原文；引号和反斜杠转义', () => {
  const cmds = ['Row(红, 黄, 6/11*5/10)', 'Text("角 $\\angle A$", (0, 0))', 'M = (2, -3) "圆心"'];
  const slots = labelSlots(cmds);
  const out = applyLabels(cmds, slots, ['red', 'yellow', 'angle $\\angle A$ "x"', null]);
  assert.deepEqual(out, ['Row("red", "yellow", 6/11*5/10)', 'Text("angle $\\\\angle A$ \\"x\\"", (0, 0))', 'M = (2, -3) "圆心"']);
  // 转义后作图引擎读回来的文字和译文一致
  const sc = buildScene(out, {});
  assert.equal(sc.errors.length, 0);
  assert.deepEqual(sc.objects.find((o) => o.kind === 'row').value.cells.slice(0, 2), ['red', 'yellow']);
  assert.equal(sc.objects.find((o) => o.value?.T === 'text').value.text, 'angle $\\angle A$ "x"');
});

test('protect / restore：{…}（可以嵌套）换成占位符；每个占位符恰好一次才填回，顺序可以变', () => {
  const p = protect('弧长 {Length(Arc(O, A, B))}，面积 {Area({x})}');
  assert.equal(p.text, '弧长 ⟦1⟧，面积 ⟦2⟧');
  assert.deepEqual(p.tokens, ['{Length(Arc(O, A, B))}', '{Area({x})}']);
  assert.equal(restore('area ⟦2⟧, arc ⟦1⟧', p.tokens), 'area {Area({x})}, arc {Length(Arc(O, A, B))}');
  assert.equal(restore('arc ⟦1⟧', p.tokens), null, '少了一个');
  assert.equal(restore('arc ⟦1⟧ ⟦1⟧ ⟦2⟧', p.tokens), null, '多了一个');
  assert.equal(restore('arc ⟦1⟧ ⟦3⟧', p.tokens), null, '编号不对');
  assert.deepEqual(protect('没配对 {x'), { text: '没配对 {x', tokens: [] });
  assert.equal(restore('plain', []), 'plain');
});

test('checkKeeps：公式原样（空白不计）、数字不少，否则说明原因', () => {
  assert.equal(checkKeeps('已知 $AB = 5$，求 $DE$', 'Given $AB=5$, find $DE$'), '');
  assert.equal(checkKeeps('已知 $AB = 5$', 'Given $AB = 6$'), 'math');
  assert.equal(checkKeeps('已知 $AB = 5$', 'Given AB = 5'), 'math', '公式丢了 $');
  assert.equal(checkKeeps('第 3 个点', 'the third point'), '', '英文写成单词的小数字按数字算');
  assert.equal(checkKeeps('第 2 问', 'part one'), 'number', '数字改了');
  assert.equal(checkKeeps('3 和 3', 'x and 3'), 'number', '重复的数字也要都在');
  assert.equal(checkKeeps('点 P', 'point P (1st)'), '', '多出数字不算错');
  assert.equal(checkKeeps('点 P', '  '), 'empty');
  assert.equal(checkKeeps('点 P', undefined), 'empty');
  assert.equal(checkKeeps('x^2-2x-3=0 的两根', 'roots of x²-2x-3=0'), '', '上标数字按数字算');
  assert.equal(checkKeeps('x₁+x₂=２', 'x_1 + x_2 = 2'), '', '下标、全角数字也是');
  assert.equal(checkKeeps('AD=√(5²-3²)', 'AD = √(52-32)'), 'number', '5² 是 5 和 2，不是 52');
});

// 例子来自开发集上手机原模型（2B）真实给出的译文
test('checkKeeps：给原文没加 $ 的式子加上 $ 可以，但内容要能在原文里找到；很短的式子可以去掉 $', () => {
  const ok = [
    ['令 y=0，x^2-2x-3=0 的两根是 -1 和 3', 'Setting y=0, the roots of $x^2-2x-3=0$ are -1 and 3'],
    ['取 BC 中点为原点，B(-3,0)、C(3,0)；高 AD=√(5²-3²)', String.raw`Take the midpoint of $BC$ as the origin, $B(-3,0)$ and $C(3,0)$; altitude $AD = \sqrt{5^2 - 3^2}$`],
    ['两边取对数得 bₙ = log₂(aₙ)，aₙ = 2^bₙ', String.raw`take logarithms to get $b_n = \log_2(a_n)$, so $a_n = 2^{b_n}$`],
    ['排除 y4=y2、y3=y1 等重复的情况', 'exclude repeated cases such as $y_4=y_2$ or $y_3=y_1$'],
    ['定积分用 Integral(g(θ), 0, π/2) 计算', String.raw`the integral is computed with Integral($g(\theta)$, 0, $\frac{\text{π}}{2}$)`],
    ['积分区间 [0, t] 上 |cos x| 的图形', String.raw`the graph of $|\cos x|$ on $[0, t]$`],
    ['求 $DE$ 的长', 'Find the length of DE'],
    ['$a_n$ 非常接近 $1$，但不是 $1$。', '$a_n$ is very close to 1, but not equal to 1.'],
    // 以下来自 4B 的译文
    ['当 a=pi/6 时的函数值', String.raw`Function value when $a=\pi/6$`], // 作图语言里 π 写作 pi
    [String.raw`$g(x) = \int_a^x f(t) \sin(x-t) dt$`, String.raw`$g(x) = \int_a^x f(t) \\sin(x-t) dt$`], // 反斜杠多了一个
    ['代入方程组求解 $h, k$', 'substitute to solve for $h$ and $k$'], // 并列项拆开
    ['在 $\triangle ABD$ 中', String.raw`in $\triangle ABD$`], // 原文的 \t 已经被读成制表符
  ];
  for (const [src, dst] of ok) assert.equal(checkKeeps(src, dst), '', dst);
  const bad = [
    ['最小值点的横坐标按 a<0、0≤a≤2、a>2 分段', String.raw`depending on whether $a<0$, $0\text{ to }2$, or $a>2$`], // 0≤a≤2 改成了 0 to 2
    [String.raw`$PA$ 切 $\odot O$ 于 $A$`, String.raw`$PA$ is tangent to $\bigodot O$ at $A$`], // 原有的公式改了
    ['取 BC 中点为原点', 'since triangle $ABC$ is isosceles, take the midpoint of $BC$'], // 加上的式子原文里没有
    [String.raw`高 $1$，底面 $\sqrt{2}$`, String.raw`height 1, base $\text{\sqrt{2}}$`],
    ['代入方程组求解 $h, k$', 'substitute to solve for $h$'], // 并列项少了一个
  ];
  for (const [src, dst] of bad) assert.equal(checkKeeps(src, dst), 'math', dst);
});

test('parseTranslation：模型没给 LaTeX 的反斜杠加转义时改回来；本来合法的转义照旧', () => {
  // 模型输出的 JSON 原文：\triangle 里的 \t 会被读成制表符，\sqrt 会让整段解析失败
  const raw = String.raw`{"a":"$\triangle OAP$ と $\frac{1}{2}$、$\sqrt{2}$、$\bot$、$\neq$、$\rho$","b":"第一行\n第二行\t。","c":"中 $\\theta$ \"q\" \underline{x}"}`;
  const p = parseTranslation(raw);
  assert.equal(p.a, String.raw`$\triangle OAP$ と $\frac{1}{2}$、$\sqrt{2}$、$\bot$、$\neq$、$\rho$`);
  assert.equal(p.b, '第一行\n第二行\t。', '真正的换行、制表符照旧');
  assert.equal(p.c, String.raw`中 $\theta$ "q" \underline{x}`);
  assert.equal(parseTranslation('不是 JSON'), null);
  assert.equal(parseTranslation('{"a":"x"'), null);
});

test('applyTranslation：标签里的占位符不能挪进公式（公式里的 {…} 不会被计算）', () => {
  const cmds = ['A = (0, 0)', 'B = (3, 4)', 'Text("长 {Distance(A, B)}", (0, 1))'];
  const req = buildTranslateRequest({}, cmds);
  assert.deepEqual(req.payload.labels, ['长 ⟦1⟧']);
  const bad = applyTranslation({}, cmds, req, { labels: ['length $⟦1⟧$'] }, 'en');
  assert.deepEqual([bad.commands[2], bad.report.why], [cmds[2], { placeholder: 1 }]);
  const good = applyTranslation({}, cmds, req, { labels: ['length ⟦1⟧'] }, 'en');
  assert.equal(good.commands[2], 'Text("length {Distance(A, B)}", (0, 1))');
  assert.equal(buildScene(good.commands, {}).objects.find((o) => o.value?.T === 'text').value.text, 'length 5', '实时表达式照常计算');
});

// 例子来自开发集上手机原模型（2B）真实给出的译文
test('checkLang：英文里不能夹汉字；日文不能照抄中文、夹简体字或多出英文单词', () => {
  assert.equal(checkLang('交点的横坐标就是联立后方程的根。', 'The x-coordinate is a root of the equation obtained by联', 'en'), 'lang');
  assert.equal(checkLang('$\\text{面积}$ 的值', 'the value of $\\text{面积}$', 'en'), '', '公式里的汉字原样保留，不算');
  assert.equal(checkLang('平行四边形的对角线', '平行四边形的对角线', 'ja'), 'lang', '整句照抄（有日文不用的简体字）');
  assert.equal(checkLang('在 $\\triangle ABD$ 中用余弦定理。', '在 $\\triangle ABD$ 中用余弦定理。', 'ja'), 'lang', '照抄的长句没有假名');
  assert.equal(checkLang('三角形的中线', '三角形の median', 'ja'), 'lang', '多出英文单词');
  assert.equal(checkLang('平行四边形的对角线', '平行四辺形の対角線', 'ja'), '');
  assert.equal(checkLang('最高点', '最高点', 'ja'), '', '短的标签日文写法可以和中文一样');
  assert.equal(checkLang('把 f(t) 看作 Riemann 和', 'f(t) を Riemann 和とみなす', 'ja'), '', '原文里就有的英文单词可以留');
  assert.equal(checkLang('顶点', '顶点', 'fr'), '', '其它语言不检查');
  assert.equal(checkLang('求交点坐标', '求交点の座標', 'ja'), 'lang', '中文语序的“求 X”');
  assert.equal(checkLang('求 $f(x)$ 的最小值', '$f(x)$ の最小値を求めよ', 'ja'), '');
  assert.equal(checkLang('原抛物线', '元の抛物線', 'ja'), 'lang', '日文写作“放物線”');
  assert.equal(checkLang('用韦达定理', '解と係数の関係を用いる', 'ja'), '');
});

test('buildTranslateRequest：只送带汉字、假名的字段和标签；全是公式时不用翻', () => {
  const a = { title: '等腰三角形', category: '平面几何', knowns: ['$AB = AC = 5$', '$D$ 是 $BC$ 的中点'], goal: '求 $DE$', layout: 'A(0, 4)', insight: '' };
  const req = buildTranslateRequest(a, ['A = (0, 4)', 'Text("DE = {Distance(D, E)}", (1, 1))', 'Text("高 {Distance(A, D)}", (0, 2))']);
  assert.deepEqual(Object.keys(req.payload), ['title', 'knowns', 'goal', 'labels']);
  assert.deepEqual(req.payload.knowns, ['$AB = AC = 5$', '$D$ 是 $BC$ 的中点'], '数组整个送去，个数不变');
  assert.deepEqual(req.payload.labels, ['高 ⟦1⟧']);
  assert.deepEqual(req.tokens, [['{Distance(A, D)}']]);
  assert.equal(req.empty, false);
  assert.equal(buildTranslateRequest({ title: 'f(x)', knowns: ['$x>0$'] }, ['A = (0, 0)']).empty, true);
});

test('translateSchema：键和数组个数与原文相同，长度上限按原文放宽；手机上转成的语法也要求个数相同', () => {
  const payload = { title: '等腰三角形', knowns: ['甲', '乙乙乙'], labels: ['高 ⟦1⟧'] };
  const s = translateSchema(payload);
  assert.deepEqual(s.required, ['title', 'knowns', 'labels']);
  assert.equal(s.additionalProperties, false);
  assert.deepEqual([s.properties.knowns.minItems, s.properties.knowns.maxItems], [2, 2]);
  assert.equal(s.properties.title.maxLength, 80, '短的至少 80');
  assert.equal(translateSchema({ layout: '长'.repeat(100) }).properties.layout.maxLength, 500, '原文 5 倍');
  assert.equal(translateSchema({ layout: '长'.repeat(1000) }).properties.layout.maxLength, 2000, '最多 2000');
  const g = schemaToGbnf(s);
  assert.match(g, /\{1,1\}/, '两个元素：第一个之后正好再一个');
});

test('applyTranslation：每个字段、每条标签单独检查，不过关的保留中文并计数', () => {
  const a = { title: '等腰三角形', category: '平面几何', knowns: ['$AB = AC = 5$', '$D$ 是 $BC$ 的中点'], goal: '求 $DE$ 的长', commands: [] };
  const cmds = ['D = (0, 0) "中点"', 'Text("DE 的长 {Distance(D, E)}", (1, 1))', 'Row(红, 黄)', 'Text("第 2 问", (0, 3))'];
  const req = buildTranslateRequest(a, cmds);
  const out = applyTranslation(a, cmds, req, {
    title: 'Isosceles triangle',
    knowns: ['$AB=AC=5$', '$D$ is the midpoint of $BC$'],
    goal: 'Find the length of $DF$', // 公式改了 → 保留中文
    labels: ['midpoint', 'length of DE ⟦1⟧', '{red}', 'yellow', 'the next part'], // 多出花括号、数字丢了 → 这两处保留
  }, 'en');
  assert.equal(out.analysis.title, 'Isosceles triangle');
  assert.deepEqual(out.analysis.knowns, ['$AB=AC=5$', '$D$ is the midpoint of $BC$']);
  assert.equal(out.analysis.goal, '求 $DE$ 的长');
  assert.equal(out.analysis.category, '平面几何', '题型不翻（界面按自己的语言显示）');
  assert.deepEqual(out.commands, ['D = (0, 0) "midpoint"', 'Text("length of DE {Distance(D, E)}", (1, 1))', 'Row(红, "yellow")', 'Text("第 2 问", (0, 3))']);
  assert.deepEqual(out.report, { fields: 4, fieldsKept: ['goal'], labels: 5, labelsKept: 2, why: { math: 1, brace: 1, number: 1 } });
  assert.equal(req.payload.labels.length, 5);
});

test('applyTranslation：译文多出花括号、换行、数组个数不对、整个结果不是对象', () => {
  const a = { knowns: ['甲', '乙'] };
  const cmds = ['Text("高 {Distance(A, D)}", (0, 2))', 'Text("底边", (0, 0))'];
  const req = buildTranslateRequest(a, cmds);
  const out = applyTranslation(a, cmds, req, { knowns: ['A'], labels: ['height ⟦1⟧ {x}', 'base\nline'] }, 'en');
  assert.deepEqual(out.analysis.knowns, ['甲', '乙'], '个数不对：整组保留');
  assert.deepEqual(out.commands, ['Text("高 {Distance(A, D)}", (0, 2))', 'Text("base line", (0, 0))']);
  assert.deepEqual(out.report, { fields: 2, fieldsKept: ['knowns[0]', 'knowns[1]'], labels: 2, labelsKept: 1, why: { count: 2, brace: 1 } });
  for (const bad of [null, 'oops', 42, []]) {
    const o = applyTranslation(a, cmds, req, bad, 'en');
    assert.deepEqual(o.commands, cmds);
    assert.deepEqual(o.report.fieldsKept.length + o.report.labelsKept, 4);
  }
});

test('applyTranslation：两条不同的命令译完变得一样（引擎会当重复跳过）时，这几行保留原文', () => {
  const cmds = ['Table(摸球)', 'Row(红, 红, 0.2)', 'Row(红, 黄, 0.2)', 'Row(黄, 黄, 0.1)'];
  const req = buildTranslateRequest({}, cmds);
  // “黄”被误译成 red：第 2、3 行会变得一样
  const out = applyTranslation({}, cmds, req, { labels: ['Balls', 'red', 'red', 'red', 'red', 'yellow', 'yellow'] }, 'en');
  assert.deepEqual(out.commands, ['Table("Balls")', 'Row(红, 红, 0.2)', 'Row(红, 黄, 0.2)', 'Row("yellow", "yellow", 0.1)']);
  assert.deepEqual([out.report.labelsKept, out.report.why], [4, { clash: 4 }]);
  assert.equal(buildScene(out.commands, {}).objects.length, 4, '表格的行一条不少');
  // 原本就一样的两行（引擎本来就只画一次）不算
  const same = ['Row(红, 0.2)', 'Row(红, 0.2)'];
  const r2 = buildTranslateRequest({}, same);
  assert.deepEqual(applyTranslation({}, same, r2, { labels: ['red', 'red'] }, 'en').commands, ['Row("red", 0.2)', 'Row("red", 0.2)']);
});

test('applyTranslation：英文译文里残留的全角标点换成英文标点，公式里不动；语言不对的保留中文', () => {
  const a = { layout: 'T=2π/2=π；最大值 2，在 x=π/12 处取到。', insight: '$f(x)=\\max\\{1，2\\}$ 的图像', goal: '求 $DE$' };
  const req = buildTranslateRequest(a, []);
  const out = applyTranslation(a, [], req, {
    layout: 'T=2π/2=π；Maximum value 2，attained at x=π/12。',
    insight: 'graph of $f(x)=\\max\\{1，2\\}$（solid）',
    goal: '求 $DE$', // 照抄中文
  }, 'en');
  assert.equal(out.analysis.layout, 'T=2π/2=π; Maximum value 2, attained at x=π/12.');
  assert.equal(out.analysis.insight, 'graph of $f(x)=\\max\\{1，2\\}$ (solid)');
  assert.equal(out.analysis.goal, '求 $DE$');
  assert.deepEqual(out.report.why, { lang: 1 });
});

test('applyTranslation：公式里多出的反斜杠（\\\\sin 会显示成换行加 sin）改回单个，日文、英文都改', () => {
  const a = { insight: String.raw`注意 $\sin(x-t)$ 的导数` };
  const req = buildTranslateRequest(a, []);
  for (const [lang, dst, want] of [
    ['ja', String.raw`$\\sin(x-t)$ の導関数に注意する`, String.raw`$\sin(x-t)$ の導関数に注意する`],
    ['en', String.raw`note the derivative of $\\sin(x-t)$`, String.raw`note the derivative of $\sin(x-t)$`],
  ]) {
    const out = applyTranslation(a, [], req, { insight: dst }, lang);
    assert.equal(out.analysis.insight, want, lang);
  }
});

// ---------------- 图形不变：用真实的作图命令逐条比对 ----------------
// 假的“译文”：每段汉字、假名换成一个由它的字符算出的 ASCII 词（不同的原文译成不同的词），其余（公式、数字、占位符）不动
const CJK_RUN = /[぀-ヿ㐀-鿿豈-﫿]+/g;
const fake = (s) => String(s).replace(CJK_RUN, (m) => `Z${[...m].map((c) => c.codePointAt(0).toString(36)).join('')}`);

// 把场景里每个对象的值、标签、报错收集起来；文字按 fake 前后都算相同，数字保留 9 位
function compareScenes(before, after) {
  const s1 = buildScene(before, {}), s2 = buildScene(after, {});
  if (s1.errors.length !== s2.errors.length) return { ok: false, why: `报错数 ${s1.errors.length} → ${s2.errors.length}` };
  if (s1.objects.length !== s2.objects.length) return { ok: false, why: '对象个数不同' };
  let changed = 0;
  const same = (x, y, at) => {
    if (typeof x === 'function' || typeof y === 'function') return '';
    if (typeof x === 'string' && typeof y === 'string') {
      if (x === y) return '';
      if (fake(x) === y) { changed++; return ''; }
      return `${at}: ${JSON.stringify(x)} → ${JSON.stringify(y)}`;
    }
    if (typeof x === 'number' && typeof y === 'number') return (Number.isNaN(x) && Number.isNaN(y)) || Number(x.toFixed(9)) === Number(y.toFixed(9)) ? '' : `${at}: ${x} → ${y}`;
    if (x && y && typeof x === 'object' && typeof y === 'object') {
      const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
      for (const k of keys) { const w = same(x[k], y[k], `${at}.${k}`); if (w) return w; }
      return '';
    }
    return x === y ? '' : `${at}: ${JSON.stringify(x)} → ${JSON.stringify(y)}`;
  };
  for (let i = 0; i < s1.objects.length; i++) {
    const o1 = s1.objects[i], o2 = s2.objects[i];
    const w = same([o1.name, o1.kind, o1.value, o1.labelText ?? null], [o2.name, o2.kind, o2.value, o2.labelText ?? null], o1.name);
    if (w) return { ok: false, why: w };
  }
  return { ok: true, changed };
}

function translateFake(analysis) {
  const req = buildTranslateRequest(analysis, analysis.commands);
  const result = Object.fromEntries(Object.entries(req.payload).map(([k, v]) => [k, Array.isArray(v) ? v.map(fake) : fake(v)]));
  // 不传语言：只做公式、数字、占位符这些检查，让尽量多的文字换上去（语言检查只会让更多处保留原文，不影响图形）
  return { req, out: applyTranslation(analysis, analysis.commands, req, result) };
}

function checkAll(list, label) {
  let slots = 0, changed = 0, kept = 0;
  for (const { id, analysis } of list) {
    if (!Array.isArray(analysis?.commands)) continue;
    const { req, out } = translateFake(analysis);
    const r = compareScenes(analysis.commands, out.commands);
    assert.ok(r.ok, `${label} ${id}：${r.why}`);
    slots += req.slots.length;
    kept += out.report.labelsKept;
    changed += r.changed;
    // 每个字段：要么换成了 fake 的译文，要么因为公式里有汉字而保留原文
    for (const k of ['title', 'goal', 'layout', 'insight']) {
      if (k in req.payload) assert.ok(out.analysis[k] === fake(analysis[k]).trim() || out.report.fieldsKept.includes(k), `${label} ${id} ${k}`);
    }
  }
  return { slots, changed, kept };
}

test('换上译文后图形不变：全部示例题（中、日、英三套）', () => {
  let total = { slots: 0, changed: 0 };
  for (const lang of ['zh', 'ja', 'en']) {
    const r = checkAll(examplesFor(lang), `示例(${lang})`);
    total = { slots: total.slots + r.slots, changed: total.changed + r.changed };
  }
  assert.ok(total.slots > 10, `示例里应该有要翻的标签（实际 ${total.slots}）`);
  assert.ok(total.changed > 0, '至少有标签真的换成了译文，比对才有意义');
  assert.equal(EXAMPLES, examplesFor('zh'));
});

// 训练数据只在本机（不进仓库）：有就逐条比对，没有就跳过
const TRAIN_FILES = ['mlx', 'mlx-v2', 'mlx-v2a', 'mlx-v3', 'mlx-v4', 'mlx-v5']
  .flatMap((d) => ['train', 'valid'].map((f) => path.join(root, 'train/data', d, `${f}.jsonl`)))
  .filter((f) => fs.existsSync(f));

test('换上译文后图形不变：训练数据里的全部作图命令（本机有数据时）', { skip: !TRAIN_FILES.length && '没有训练数据' }, (t) => {
  const seen = new Set();
  const list = [];
  for (const f of TRAIN_FILES) {
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line).messages.find((m) => m.role === 'assistant');
      let a;
      try { a = JSON.parse(msg.content); } catch { continue; }
      const key = JSON.stringify(a.commands);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ id: `${path.basename(path.dirname(f))}#${list.length}`, analysis: a });
    }
  }
  const r = checkAll(list, '训练数据');
  t.diagnostic(`比对了 ${list.length} 组不同的命令：${r.slots} 处标签，换成译文后 ${r.changed} 处文字变了，${r.kept} 处按规则保留原文`);
  assert.ok(list.length > 1000 && r.changed > 1000);
});

test('提示词：日文、英文各一份；送去的 JSON 原样附在后面', () => {
  assert.match(translateSystemFor('ja'), /日本語/);
  assert.match(translateSystemFor('en'), /English/);
  for (const lang of ['ja', 'en']) {
    const sys = translateSystemFor(lang);
    assert.ok(sys.includes('⟦1⟧'), '说明占位符要原样保留');
    assert.ok(sys.includes('$...$'), '说明公式要原样保留');
  }
  const payload = { title: '等腰三角形', labels: ['高 ⟦1⟧'] };
  const user = translateUserText(payload, 'en');
  assert.ok(user.endsWith(JSON.stringify(payload, null, 1)));
});
