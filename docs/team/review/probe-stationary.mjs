// leader 对“最值点、极值点的 x 细化”（引擎第一批第 2 条，第二轮审查 B）的独立检查，2026-12-03。
// 不用任务四的造题脚本：另选一批函数族，真值自己算（公式，或者对解析的导数做二分）。只读，不改任何文件。
//   node docs/team/review/probe-stationary.mjs <没有 B 的那棵树> <有 B 的那棵树> [--seed N] [--n 每族个数]
// 每个情形量 Max/Min(f, lo, hi) 和 Extremum(Function(式子, lo, hi), 1)；整条实数轴上只有一个极值点的族再量 Extremum(f, 1) 和 Vertex(f)。
// 判这几件事：
//   认错：x 显示成精确形式（不带“≈”），读回来却不等于真值（差超过 1e-10·max(1, |真值|)）——硬伤，应当是 0；
//   显示变差：没有 B 时显示成精确且对，有 B 以后带了“≈”——应当是 0；
//   x 远了：有 B 以后 x 离真值比没有 B 时远，而且远出 1e-9·max(1, |真值|) 以外；
//   精度退了：没到上一条，但 x 的误差超过 1e-12·max(1, |真值|)，而且是没有 B 时的 10 倍以上（显示可能没变）；
//   值变差：最值本身比没有 B 时差（差出 1e-12·max(1, |值|) 以外）；
//   另外数：显示成精确且对的、带“≈”的、没给出极值点（“—”）的各多少；没有 B 时给了、有 B 以后没给出的记在“别的”里。
// 三组：一、二阶导不是 0 的普通驻点（要求认得出、不认错）；二、很平的驻点（二阶导是 0，不要求精确，只要求不比没有 B 时差）；三、固定的边角。
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? Number(argv[i + 1]) : d; };
const [OLD, NEW] = argv.filter((a, i) => !a.startsWith('--') && !['--seed', '--n'].includes(argv[i - 1]));
const imp = (t) => import(pathToFileURL(path.resolve(t, 'public/lib/scene.js')).href);
const E = { 无B: await imp(OLD), 有B: await imp(NEW) };
let seed = opt('--seed', 31);
const N = opt('--n', 1500);
const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const ri = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const u = (lo, hi) => lo + rnd() * (hi - lo);
const pick = (xs) => xs[ri(0, xs.length - 1)];
const r4 = (x) => +x.toFixed(4);
const P = (x) => `(${x})`;
// 解析导数在 [a, b] 上变号的那一点（二分到浮点极限）
function bisect(df, a, b) {
  let fa = df(a); const fb = df(b);
  if (!(fa * fb < 0)) return NaN;
  for (let i = 0; i < 200; i++) { const m = (a + b) / 2; if (m <= a || m >= b) break; const fm = df(m); if (fa * fm <= 0) b = m; else { a = m; fa = fm; } }
  return (a + b) / 2;
}

// ---------- 函数族：make() 返回 { expr, kind, x（真值）, lo, hi } ----------
const FAMS = {
  // —— 驻点有引擎认得的形式（整数、分数、根号、π 的有理倍数）——
  'x/(x²+a²)（±a）': () => {
    const a = ri(1, 9), neg = rnd() < 0.5;
    const c = { expr: `x/(x^2 + ${a * a})`, kind: neg ? 'min' : 'max', x: neg ? -a : a };
    const l = a * u(0.1, 0.9), h = a * u(1.1, 4);
    return neg ? { ...c, lo: r4(-h), hi: r4(-l) } : { ...c, lo: r4(l), hi: r4(h) };
  },
  'xⁿ·e^(−x)（n）': () => { const n = ri(1, 6); return { expr: `x^${n} e^(-x)`, kind: 'max', x: n, lo: r4(n * u(0.2, 0.9)), hi: r4(n * u(1.1, 3)) }; },
  'A cos(ωx + rπ) + B': () => {
    const A = pick([1, 2, 3, 5, 7]), w = pick([1, 2, 3, 5]), j = ri(-11, 11), k = pick([-1, 0, 1]), B = ri(-4, 4);
    const x = Math.PI * (2 * k - j / 12) / w, half = Math.PI / w;
    return { expr: `${A}cos(${w}x + (${j}/12)pi) + (${B})`, kind: 'max', x, lo: r4(x - half * u(0.1, 0.9)), hi: r4(x + half * u(0.1, 0.9)) };
  },
  'x·√(c²−x²)（c√2/2）': () => { const c = ri(1, 9); return { expr: `x sqrt(${c * c} - x^2)`, kind: 'max', x: c / Math.SQRT2, lo: r4(c * u(0.05, 0.6)), hi: r4(c * u(0.75, 0.99)) }; },
  '(x−p)²(x−q)²（最小值 0，或中点的极大）': () => {
    let p = ri(-9, 9), q = ri(-9, 9); while (q === p) q = ri(-9, 9); if (p > q) [p, q] = [q, p];
    const gap = q - p, expr = `(x - (${p}))^2*(x - (${q}))^2`, t = ri(0, 2);
    if (t === 0) return { expr, kind: 'min', x: p, lo: r4(p - u(0.2, 2)), hi: r4(p + gap * u(0.1, 0.45)) };
    if (t === 1) return { expr, kind: 'min', x: q, lo: r4(q - gap * u(0.1, 0.45)), hi: r4(q + u(0.2, 2)) };
    const m = (p + q) / 2; return { expr, kind: 'max', x: m, lo: r4(m - gap / 2 * u(0.1, 0.9)), hi: r4(m + gap / 2 * u(0.1, 0.9)) };
  },
  'sin²x（kπ 处是 0，π/2 + kπ 处是 1）': () => {
    const k = ri(-3, 3), top = rnd() < 0.5, x = top ? Math.PI / 2 + k * Math.PI : k * Math.PI;
    return { expr: 'sin(x)^2', kind: top ? 'max' : 'min', x, lo: r4(x - u(0.2, 1.4)), hi: r4(x + u(0.2, 1.4)) };
  },
  'x − a·ln x（a）': () => { const [n, d] = pick([[1, 1], [2, 1], [3, 1], [5, 1], [7, 1], [9, 1], [1, 2], [3, 2], [5, 2], [4, 3]]), a = n / d; return { expr: `x - (${n}/${d})ln(x)`, kind: 'min', x: a, lo: r4(a * u(0.2, 0.9)), hi: r4(a * u(1.1, 3)) }; },
  '√(x²+a²) + √((x−d)²+b²)（ad/(a+b)）': () => {
    const a = ri(1, 6), b = ri(1, 6), d = ri(1, 12), x = a * d / (a + b);
    return { expr: `sqrt(x^2 + ${a * a}) + sqrt((x - ${d})^2 + ${b * b})`, kind: 'min', x, lo: r4(x - u(0.2, 3)), hi: r4(x + u(0.2, 3)) };
  },
  'x − atan(kx)（√(k−1)/k）': () => { const k = ri(2, 10), x = Math.sqrt(k - 1) / k; return { expr: `x - atan(${k}x)`, kind: 'min', x, lo: r4(x * u(0.2, 0.9)), hi: r4(x * u(1.1, 4)) }; },
  'ax² + bx + c（顶点 −b/(2a)，另量整条的 Extremum 和 Vertex）': () => {
    const [n, d] = pick([[1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [1, 2], [1, 3], [3, 2], [2, 3], [1, 4]]), sg = rnd() < 0.5 ? -1 : 1, b = ri(-12, 12), c0 = ri(-9, 9);
    const a = sg * n / d, x = -b / (2 * a);
    return { expr: `(${sg * n}/${d})x^2 + (${b})x + (${c0})`, kind: a > 0 ? 'min' : 'max', x, lo: r4(x - u(0.3, 4)), hi: r4(x + u(0.3, 4)), whole: true };
  },
  // —— 驻点没有引擎认得的形式：显示“≈”才对；显示成精确形式就必须等于真值 ——
  '三次，驻点是 (−a ± √n)/3': () => {
    let a, b, D; do { a = ri(-6, 6); b = ri(-9, 9); D = a * a - 3 * b; } while (!a || D <= 0 || Number.isInteger(Math.sqrt(D)));
    const s = Math.sqrt(D), x1 = (-a - s) / 3, x2 = (-a + s) / 3, gap = x2 - x1, expr = `x^3 + (${a})x^2 + (${b})x`;
    return rnd() < 0.5 ? { expr, kind: 'max', x: x1, lo: r4(x1 - u(0.2, 2)), hi: r4(x1 + gap * u(0.1, 0.9)) } : { expr, kind: 'min', x: x2, lo: r4(x2 - gap * u(0.1, 0.9)), hi: r4(x2 + u(0.2, 2)) };
  },
  'x·k^(−x)（1/ln k）': () => { const k = pick([2, 3, 5, 7, 10]), x = 1 / Math.log(k); return { expr: `x*${k}^(-x)`, kind: 'max', x, lo: r4(x * u(0.2, 0.9)), hi: r4(x * u(1.1, 4)) }; },
  'x²− k·sin x（2x = k·cos x 的根）': () => { const k = ri(1, 9), x = bisect((t) => 2 * t - k * Math.cos(t), 0, Math.PI / 2); return { expr: `x^2 - ${k}sin(x)`, kind: 'min', x, lo: r4(x - u(0.1, 0.9) * x), hi: r4(x + u(0.2, 1.5)) }; },
  'eˣ + kx² − mx（超越方程的根）': () => { const k = ri(1, 5), m = ri(2, 30), x = bisect((t) => Math.exp(t) + 2 * k * t - m, -50, 50); return { expr: `e^x + ${k}x^2 - ${m}x`, kind: 'min', x, lo: r4(x - u(0.2, 3)), hi: r4(x + u(0.2, 3)) }; },
  'ln x − k·x³（(1/(3k))^(1/3)）': () => { const k = ri(1, 9), x = Math.cbrt(1 / (3 * k)); return { expr: `ln(x) - ${k}x^3`, kind: 'max', x, lo: r4(x * u(0.2, 0.9)), hi: r4(x * u(1.1, 3)) }; },
  'sin x + sin(√2·x)（超越方程的根）': () => {
    const df = (t) => Math.cos(t) + Math.SQRT2 * Math.cos(Math.SQRT2 * t), x = bisect(df, 1.0, 1.5);
    return { expr: 'sin(x) + sin(sqrt(2)x)', kind: 'max', x, lo: r4(x - u(0.2, 0.9)), hi: r4(x + u(0.2, 0.9)) };
  },
  'x·(ln x)²（e^(−2)）': () => { const x = Math.exp(-2); return { expr: 'x*ln(x)^2', kind: 'max', x, lo: r4(u(0.03, 0.1)), hi: r4(u(0.2, 0.8)) }; },
  'xˣ（1/e）': () => { const x = Math.exp(-1); return { expr: 'x^x', kind: 'min', x, lo: r4(u(0.05, 0.3)), hi: r4(u(0.45, 2)) }; },
};

// ---------- 很平的驻点（二阶导是 0）：比函数值有时反而找得准（最值是 0 时，0 附近的浮点数很密） ----------
const frac = () => { const d = pick([1, 1, 1, 2, 3, 4]), n = ri(-9 * d, 9 * d); return { v: n / d, s: d === 1 ? `${n}` : `${n}/${d}` }; };
const around = (x, c) => ({ ...c, x, lo: r4(x - u(0.3, 3)), hi: r4(x + u(0.3, 3)) });
const FLAT = {
  'k(x − a)⁴，最值是 0': () => { const a = frac(), k = pick([1, 2, 3, -1, -2, -3]); return around(a.v, { expr: `(${k})*(x - (${a.s}))^4`, kind: k > 0 ? 'min' : 'max', whole: true }); },
  'k(x − a)⁶，最值是 0': () => { const a = frac(), k = pick([1, 2, -1, -2]); return around(a.v, { expr: `(${k})*(x - (${a.s}))^6`, kind: k > 0 ? 'min' : 'max', whole: true }); },
  'k(x − a)⁴ + B（B ≠ 0）': () => { const a = frac(), k = pick([1, 2, 3, -1, -2, -3]), B = pick([-7, -3, -1, 1, 2, 5, 10]); return around(a.v, { expr: `(${k})*(x - (${a.s}))^4 + (${B})`, kind: k > 0 ? 'min' : 'max', whole: true }); },
  '展开写的 (x − a)⁴（各项相消）': () => { const a = ri(1, 5); return around(a, { expr: `x^4 - ${4 * a}x^3 + ${6 * a * a}x^2 - ${4 * a ** 3}x + ${a ** 4}`, kind: 'min', whole: true }); },
  '|x − a|³，最值是 0': () => { const a = frac(); return around(a.v, { expr: `abs(x - (${a.s}))^3`, kind: 'min', whole: true }); },
  'sin⁴x（kπ 处是 0）': () => { const k = ri(-3, 3), x = k * Math.PI; return { expr: 'sin(x)^4', kind: 'min', x, lo: r4(x - u(0.2, 1.4)), hi: r4(x + u(0.2, 1.4)) }; },
  '(x − p)²(x − q)⁴ 在 q 处（最值是 0）': () => {
    let p = ri(-9, 9), q = ri(-9, 9); while (q === p) q = ri(-9, 9); const gap = Math.abs(q - p);
    return { expr: `(x - (${p}))^2*(x - (${q}))^4`, kind: 'min', x: q, lo: r4(q - gap * u(0.1, 0.45)), hi: r4(q + gap * u(0.1, 0.45)) };
  },
  'x⁴·eˣ 在 0 处（最值是 0）': () => ({ expr: 'x^4*e^x', kind: 'min', x: 0, lo: r4(-u(0.3, 2)), hi: r4(u(0.3, 2)) }),
  'e^(−(x − a)⁴)（最值是 1）': () => { const a = frac(); return around(a.v, { expr: `e^(-(x - (${a.s}))^4)`, kind: 'max', whole: true }); },
};

// ---------- 固定的边角：[说明, 式子, 'max'|'min', lo, hi, 真的最值点（null = 不止一处，只比值）, 真的最值] ----------
const kinkNear = (eps) => [`光滑的最大值点 1，右边 ${eps} 处有折点`, `If(x < ${1 + eps}, -(x - 1)^2, -(x - 1)^2 - 5(x - ${1 + eps}))`, 'max', 0, 2, 1, 0];
const FIXED = [
  ...[1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7, 1e-8].map(kinkNear),
  ['最大值在折点 0.3（左边是抛物线的上升段）', 'If(x < 0.3, -(x - 1)^2, -0.49 - 5(x - 0.3))', 'max', -1, 2, 0.3, -0.49],
  ['两边斜率不同的尖点 2/3', 'If(x < 2/3, 2(x - 2/3), -(x - 2/3)/3)', 'max', 0, 2, 2 / 3, 0],
  ['对称的尖点 0.7', '-abs(x - 0.7)', 'max', 0, 2, 0.7, 0],
  ['|x² − 1| 的最小值点 1（尖点）', 'abs(x^2 - 1)', 'min', 0, 2, 1, 0],
  ['|x² − 1| 在 0 处的极大', 'abs(x^2 - 1)', 'max', -0.5, 0.5, 0, 1],
  ['√(4 − x²) 的最大值点 0', 'sqrt(4 - x^2)', 'max', -2, 2, 0, 2],
  ['变化快：sin(40x)，π/80', 'sin(40x)', 'max', 0, 0.07, Math.PI / 80, 1],
  ['变化快：sin(100x)，π/200', 'sin(100x)', 'max', 0, 0.03, Math.PI / 200, 1],
  ['变化快：cos(60x)，0', 'cos(60x)', 'max', -0.02, 0.03, 0, 1],
  ['很平：−(x − 1)⁴', '-(x - 1)^4', 'max', -1, 3, 1, 0],
  ['很平：−(x − 2)⁶', '-(x - 2)^6', 'max', 0, 5, 2, 0],
  ['很平：x⁴', 'x^4', 'min', -2, 3, 0, 0],
  ['很平：(x − 1)⁴ + 2', '(x - 1)^4 + 2', 'min', -1, 4, 1, 2],
  ['很平：x⁶ − 1', 'x^6 - 1', 'min', -1.5, 2, 0, -1],
  ['值很大：1000000 + sin x，π/2', '1000000 + sin(x)', 'max', 0, 3, Math.PI / 2, 1000001],
  ['值很大：(x − 3)² + 1e8', '(x - 3)^2 + 100000000', 'min', 0, 5, 3, 1e8],
  ['端点：x² 在 [−1, 3]（Extremum 该给里面的极小值点 0）', 'x^2', 'max', -1, 3, 3, 9, { x: 0, kind: 'min' }],
  ['端点：x³ 在 [−2, 1]（没有极值点，Extremum 该是“—”）', 'x^3', 'min', -2, 1, -2, -8, 'none'],
  ['平台：min(x, 1) 在 [0, 2]（只比值）', 'min(x, 1)', 'max', 0, 2, null, 1],
  ['阶梯：floor(x) 在 [0, 2.5]（只比值）', 'floor(x)', 'max', 0, 2.5, null, 2],
  ['上确界取不到：If(x < 1, x, 0)（已知限制，只比值）', 'If(x < 1, x, 0)', 'max', 0, 2, null, 1],
];

// ---------- 量 ----------
const WHICH = { M: (c) => (c.kind === 'max' ? 'Max' : 'Min'), E: () => 'Extremum（限定区间）', W: () => 'Extremum（整条）', V: () => 'Vertex' };
function run(mod, c) {
  const mm = c.kind === 'max' ? 'Max' : 'Min';
  const keys = c.whole ? ['M', 'E', 'W', 'V'] : ['M', 'E'];
  const cmds = [`f(x) = ${c.expr}`, `M = ${mm}(f, ${P(c.lo)}, ${P(c.hi)})`, `g = Function(${c.expr}, ${P(c.lo)}, ${P(c.hi)})`, 'E = Extremum(g, 1)'];
  if (c.whole) cmds.push('W = Extremum(f, 1)', 'V = Vertex(f)');
  keys.forEach((k, i) => cmds.push(`Text("{x(${k})}", (0, ${i}))`));
  const s = mod.buildScene(cmds, {});
  const texts = s.objects.filter((o) => o.value?.T === 'text').map((o) => o.value.text);
  const r = { errors: s.errors.map((e) => e.message), read: mod.shownValue || E.有B.shownValue, keys };
  keys.forEach((k, i) => { r[k] = { shown: texts[i], x: s.values[k]?.x, y: s.values[k]?.y }; });
  return r;
}
const isApprox = (t) => /≈/.test(String(t));
const out = [];
const bad = { 认错: [], 显示变差: [], 'x 远了': [], 精度退了: [], 值变差: [], 报错: [], 别的: [] };
function judge(fam, c, which, o, n, read, trueY) {
  const tag = `${fam}｜${which}｜f(x) = ${c.expr}，[${c.lo}, ${c.hi}]，真值 x = ${c.x}`;
  const st = { exactOld: 0, exactNew: 0 };
  const scale = Math.max(1, Math.abs(c.x ?? 0)), tol = 1e-10 * scale;
  for (const [k, r] of [['exactOld', o], ['exactNew', n]]) {
    if (r.shown === undefined || r.shown === '—' || isApprox(r.shown)) continue; // “—” 是没给出极值点，不算显示成精确
    const v = read(r.shown);
    if (c.x === null) continue;
    if (v !== null && Math.abs(v - c.x) <= tol) st[k] = 1;
    else if (k === 'exactNew') bad.认错.push(`${tag}：有 B 显示「${r.shown}」（算出的 x = ${r.x}，差 ${Math.abs(r.x - c.x).toExponential(1)}）；没有 B 显示「${o.shown}」`);
    else st.oldWrong = 1;
  }
  if (st.exactOld && !st.exactNew) bad.显示变差.push(`${tag}：「${o.shown}」→「${n.shown}」（x ${o.x} → ${n.x}）`);
  if (c.x !== null && Number.isFinite(n.x) && Number.isFinite(o.x)) {
    const eo = Math.abs(o.x - c.x), en = Math.abs(n.x - c.x);
    if (en > eo + 1e-9 * scale) bad['x 远了'].push(`${tag}：x 差 ${eo.toExponential(1)} → ${en.toExponential(1)}（「${o.shown}」→「${n.shown}」）`);
    else if (en > 1e-12 * scale && en > 10 * eo) bad.精度退了.push(`${tag}：x 差 ${eo.toExponential(1)} → ${en.toExponential(1)}（「${o.shown}」→「${n.shown}」）`);
  }
  if (Number.isFinite(n.y) && Number.isFinite(o.y)) {
    const sgn = c.kind === 'max' ? 1 : -1;
    if (sgn * (n.y - o.y) < -1e-12 * Math.max(1, Math.abs(o.y))) bad.值变差.push(`${tag}：最值 ${o.y} → ${n.y}`);
    if (trueY !== undefined && Math.abs(n.y - trueY) > 1e-9 * Math.max(1, Math.abs(trueY)) && Math.abs(n.y - trueY) > Math.abs(o.y - trueY) + 1e-12) bad.值变差.push(`${tag}：最值离真值 ${trueY} 更远了：${o.y} → ${n.y}`);
  }
  return st;
}

out.push(`没有 B：${path.resolve(OLD)}`, `有 B：${path.resolve(NEW)}`, `种子 ${opt('--seed', 31)}，每族 ${N} 个情形`);
const t0 = Date.now();
function sweep(title, fams) {
  out.push('', `## ${title}`, '', '| 函数族 | 情形 | 次 | 没有 B：精确且对 | 有 B：精确且对 | 有 B：带“≈” | 有 B：没给出 | 认错 | 显示变差 | x 远了 | 精度退了 | 值变差 |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
  const TOT = { n: 0, eo: 0, en: 0, ap: 0, none: 0 }, len0 = Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, v.length]));
  const since = (k, from) => bad[k].length - from[k];
  for (const [fam, make] of Object.entries(fams)) {
    let n = 0, eo = 0, en = 0, ap = 0, none = 0, cases = 0; const at0 = Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, v.length]));
    for (let i = 0; i < N; i++) {
      let c; do { c = make(); } while (!(Number.isFinite(c.x) && c.lo > -100 && c.hi < 100 && c.lo < c.x && c.x < c.hi));
      const ro = run(E.无B, c), rn = run(E.有B, c);
      cases++;
      if (rn.errors.length) { bad.报错.push(`${fam}｜f(x) = ${c.expr}，[${c.lo}, ${c.hi}]：${rn.errors.join('；')}`); continue; }
      for (const which of rn.keys) {
        n++;
        const st = judge(fam, c, WHICH[which](c), ro[which], rn[which], rn.read);
        eo += st.exactOld; en += st.exactNew; if (rn[which].shown !== undefined && isApprox(rn[which].shown)) ap++;
        if (rn[which].shown === undefined || rn[which].shown === '—') { none++; if (!(ro[which].shown === undefined || ro[which].shown === '—')) bad.别的.push(`${fam}｜${WHICH[which](c)}｜f(x) = ${c.expr}，[${c.lo}, ${c.hi}]：没有 B 给了「${ro[which].shown}」，有 B 没给出`); }
      }
    }
    out.push(`| ${fam} | ${cases} | ${n} | ${eo} | ${en} | ${ap} | ${none} | ${since('认错', at0)} | ${since('显示变差', at0)} | ${since('x 远了', at0)} | ${since('精度退了', at0)} | ${since('值变差', at0)} |`);
    TOT.n += n; TOT.eo += eo; TOT.en += en; TOT.ap += ap; TOT.none += none;
  }
  out.push(`| 合计 | | ${TOT.n} | ${TOT.eo} | ${TOT.en} | ${TOT.ap} | ${TOT.none} | **${since('认错', len0)}** | **${since('显示变差', len0)}** | **${since('x 远了', len0)}** | **${since('精度退了', len0)}** | **${since('值变差', len0)}** |`);
}
sweep('一、普通驻点（二阶导不是 0）的随机函数族', FAMS);
sweep('二、很平的驻点（二阶导是 0）：不要求精确，只要求不比没有 B 时差', FLAT);
out.push('', `两组用时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);

out.push('', '## 三、固定的边角（每行：没有 B → 有 B）', '');
for (const [note, expr, kind, lo, hi, x, y, ext] of FIXED) {
  const c = { expr, kind, lo, hi, x };
  const ro = run(E.无B, c), rn = run(E.有B, c);
  const f = (r) => `「${r.shown}」x=${r.x}，值 ${r.y}`;
  judge(note, c, kind === 'max' ? 'Max' : 'Min', ro.M, rn.M, rn.read, y);
  // Extremum 找的是区间里面的极值点：最值在端点的两条另给真值（'none' = 应当没有）
  if (ext === 'none') { if (rn.E.shown !== '—') bad.别的.push(`${note}｜Extremum 应当没有，有 B 显示「${rn.E.shown}」`); }
  else judge(note, ext ? { ...c, ...ext } : c, 'Extremum（限定区间）', ro.E, rn.E, rn.read, ext ? undefined : y);
  out.push(`- ${note}（真值 x = ${x === null ? '不止一处' : x}，最值 ${y}）`,
    `    ${kind === 'max' ? 'Max' : 'Min'}：${f(ro.M)} → ${f(rn.M)}`, `    Extremum：${f(ro.E)} → ${f(rn.E)}${rn.errors.length ? '  报错：' + rn.errors.join('；') : ''}`);
}

// 多个极值点：第 n 个极值点细化以后还是原来那一个
out.push('', '## 四、多个极值点：Extremum(f, n) 细化以后还是同一个', '');
for (const [expr, truths] of [['x^4 - 5x^2 + 4', [-Math.sqrt(2.5), 0, Math.sqrt(2.5)]], ['x^3 - 3x', [-1, 1]], ['x^5 - 5x', [-1, 1]], ['sin(x) + x/2', null]]) {
  const cmds = [`f(x) = ${expr}`]; const k = truths ? truths.length : 4;
  for (let i = 1; i <= k; i++) cmds.push(`E${i} = Extremum(f, ${i})`);
  cmds.push(`Text("${Array.from({ length: k }, (_, i) => `{x(E${i + 1})}`).join(' | ')}")`);
  const row = [];
  for (const [name, mod] of Object.entries(E)) {
    const s = mod.buildScene(cmds, {});
    const xs = Array.from({ length: k }, (_, i) => s.values[`E${i + 1}`]?.x);
    row.push(`    ${name}：「${s.objects.filter((o) => o.value?.T === 'text').map((o) => o.value.text).join('')}」 x = ${xs.map((v) => (v === undefined ? '无' : v)).join('、')}`);
    if (name === '有B' && truths) xs.forEach((v, i) => { if (!(Math.abs(v - truths[i]) < 1e-9)) bad['x 远了'].push(`Extremum(${expr}, ${i + 1})：x = ${v}，真值 ${truths[i]}`); });
  }
  out.push(`- f(x) = ${expr}${truths ? `（真值 ${truths.join('、')}）` : ''}`, ...row);
}

out.push('', '## 有问题的（每类最多列 40 条）', '');
for (const [k, list] of Object.entries(bad)) { out.push(`- ${k}：${list.length} 次`); for (const b of list.slice(0, 40)) out.push(`    - ${b}`); }
console.log(out.join('\n'));
