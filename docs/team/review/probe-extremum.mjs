// 极值点、零点、交点的 x 准到多少：新旧引擎各显示成什么。
import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [OLD, NEW] = process.argv.slice(2);
const imp = (t, rel) => import(pathToFileURL(path.resolve(t, rel)).href);
const M = { 旧: await imp(OLD, 'public/lib/scene.js'), 新: await imp(NEW, 'public/lib/scene.js') };
// 每个例子最后一项是真值：给一个算出来的 x，返回离它最近的那个真值（有好几个真值的取最近的）。
// 12-03 23:40 改：原来的“x 差”是 x 和它保留 6 位小数的差，真值不是有限小数时（±√2）报出来的不是和真值的差（任务四指出的）。
const nearest = (...ts) => (x) => ts.reduce((b, t) => (Math.abs(t - x) < Math.abs(b - x) ? t : b));
const shifts = (base, period) => (x) => base + period * Math.round((x - base) / period);
const cases = [
  [['f(x) = x^3 - 3x', 'E = Extremum(f, 1)', 'F = Extremum(f, 2)', 'Text("极值点 x = {x(E)} 和 x = {x(F)}，极值 {y(E)}、{y(F)}")'], ['E', 'F'], '真值 x = −1、1', nearest(-1, 1)],
  [['f(x) = sin(x) + cos(x)', 'E = Extremum(f, 1)', 'Text("x = {x(E)}，值 {y(E)}")'], ['E'], '真值 π/4 + kπ，值 ±√2', shifts(Math.PI / 4, Math.PI)],
  [['f(x) = x^2 - x', 'E = Extremum(f, 1)', 'Text("x = {x(E)}，值 {y(E)}")'], ['E'], '真值 x = 1/2，值 −1/4', nearest(0.5)],
  [['f(x) = x^2 - 2', 'R = Root(f, 1)', 'S = Root(f, 2)', 'Text("零点 x = {x(R)}、{x(S)}")'], ['R', 'S'], '真值 ±√2', nearest(-Math.SQRT2, Math.SQRT2)],
  [['f(x) = sin(x) - 1/2', 'R = Root(f, 1)', 'Text("零点 x = {x(R)}")'], ['R'], '真值 π/6 + 2kπ 或 5π/6 + 2kπ', (x) => nearest(shifts(Math.PI / 6, 2 * Math.PI)(x), shifts(5 * Math.PI / 6, 2 * Math.PI)(x))(x)],
  [['f(x) = x^2', 'g(x) = x + 1', 'P = Intersect(f, g, 1)', 'Text("交点 x = {x(P)}，y = {y(P)}")'], ['P'], '真值 (1±√5)/2，不是引擎认的形式', nearest((1 - Math.sqrt(5)) / 2, (1 + Math.sqrt(5)) / 2)],
  [['f(x) = x^2', 'g(x) = 2x + 3', 'P = Intersect(f, g, 1)', 'Q = Intersect(f, g, 2)', 'Text("交点 {P}、{Q}")'], ['P', 'Q'], '真值 (−1, 1)、(3, 9)', nearest(-1, 3)],
];
for (const [cmds, names, truth, trueX] of cases) {
  console.log(`${cmds.slice(0, -1).join(' ; ')}   （${truth}）`);
  for (const [k, m] of Object.entries(M)) {
    const sc = m.buildScene(cmds);
    const vals = names.map((n) => { const v = sc.values[n]; return v && v.T === 'point' ? `${n}: x 和真值差 ${Math.abs(v.x - trueX(v.x)).toExponential(1)}（x=${v.x}）` : `${n}: 没有值`; });
    const texts = sc.objects.filter((o) => o.value?.T === 'text').map((o) => o.value.text);
    console.log(`  ${k}：${texts.join(' ｜ ')}${sc.errors.length ? '  报错：' + sc.errors.map((e) => e.message).join('；') : ''}\n      ${vals.join('；')}`);
  }
}
