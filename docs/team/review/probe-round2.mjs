// leader 的第二轮探针（2026-12-03）：任务四改完以后，“显示读回”和最值的边角。
//   node probe3.mjs <旧树> <新树>
import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [OLD, NEW] = process.argv.slice(2);
const imp = (t, rel) => import(pathToFileURL(path.resolve(t, rel)).href);
const N = await imp(NEW, 'public/lib/scene.js'), O = await imp(OLD, 'public/lib/scene.js');
const NC = await imp(NEW, 'public/lib/checks.js'), OC = await imp(OLD, 'public/lib/checks.js');
console.log('## 1. shownValue（显示 → 数）');
for (const s of ['1 2', '3 4/5', ' - 5 ', '3 cm', '1/ 2', 'π', '-π', '√2', '-√3/2', '2π/3', '1e+21', '12.5%', '≈0.3', '1/2/3', '0.5π', 'π/0', '√-1', '１２', '−3', '2√3/3', '1,234'])
  console.log(`  「${s}」→ ${N.shownValue(s)}`);
console.log('\n## 2. 表格核对：文字格子“1 2”会不会被读成 12');
for (const [name, M, C] of [['旧', O, OC], ['新', N, NC]]) {
  const sc = M.buildScene(['Row("编号", "1 2", "3 4")', 'Row("值", 5, 6)']);
  const r = C.runCheck ? C.runCheck(sc, { type: 'cells', values: [12] }) : null;
  console.log(`  ${name}：格子 ${JSON.stringify(sc.objects.filter((o) => o.value?.T === 'row').map((o) => o.value.cells))} → 条件“表格里有 12”：${r ? (r.ok ? '过' : '不过') + '（' + r.detail + '）' : '没有 runCheck'}`);
}
console.log('\n## 3. 最值');
const show = (cmds, names) => {
  const sc = N.buildScene(cmds);
  const errs = sc.errors.map((e) => `${e.src} ⇒ ${e.message}`);
  const vals = names.map((n) => { const o = sc.objects.find((x) => x.name === n); const v = sc.values[n]; return `${n} = ${v === null || v === undefined ? '（没有值）' : typeof v === 'number' ? v : v.T === 'point' ? N.formatValue(v) + `  [x=${v.x}, y=${v.y}]` : v.T}`; });
  const texts = sc.objects.filter((o) => o.value?.T === 'text').map((o) => o.value.text);
  console.log(`  ${cmds.join(' ; ')}\n    值：${vals.join(' ｜ ')}${texts.length ? '\n    文字：' + texts.join(' ｜ ') : ''}${errs.length ? '\n    报错：' + errs.join(' ｜ ') : ''}`);
};
show(['f(x) = sin(x)', 'M = Max(f, 0, 2pi)', 'Text("取最大值时 x = {x(M)}，最大值 {y(M)}")'], ['M']);
show(['f(x) = 2sin(x) + sin(2x)', 'm = Min(f, -pi, pi)', 'Text("x = {x(m)}，最小值 {y(m)}")'], ['m']);
show(['f(x) = x^3 - 3x', 'M = Max(f, -2, 3)', 'm = Min(f, -2, 3)', 'Text("最大值点 {M}，最小值点 {m}")'], ['M', 'm']);
show(['f(x) = x + 4/x', 'm = Min(f, 1, 5)', 'Text("x = {x(m)}，最小值 {y(m)}")'], ['m']);
show(['f(x) = x^2 - x', 'm = Min(f, 0, 2)', 'Text("x = {x(m)}，最小值 {y(m)}")'], ['m']);
show(['f(x) = cos(2x) + sqrt(3) sin(2x)', 'M = Max(f, 0, pi)', 'Text("x = {x(M)}，最大值 {y(M)}")'], ['M']);
show(['f(x) = x^2', 'P = Max(f, 2, 2)'], ['P']);
show(['f(x) = x^2', 'g(x) = 2x', 't = Slider(0, 5, 3)', 'a = Max(f(t), g(t))', 'b = Min(f(t), 4)'], ['a', 'b']);
show(['h(x) = Max(x, 0, 1)', 'k(x) = 2 Max(x, 0, 1)'], ['h', 'k']);
show(['f(x) = x^2', 'A = (0, 0)', 'B = (2, 0)', 'P = Max(f, A, B)'], ['P']);
show(['f(x) = If(x < 1, x, 0)', 'P = Max(f, 0, 2)'], ['P']);
show(['f(x) = abs(x - 1)', 'P = Min(f, -1, 3)', 'Q = Max(f, -1, 3)'], ['P', 'Q']);
show(['f(x) = floor(x)', 'P = Max(f, 0, 2.5)'], ['P']);
show(['f(x) = x^(1/3)', 'P = Min(f, 0, 8)', 'Q = Max(f, 0, 8)'], ['P', 'Q']);
show(['f(x) = e^x - x', 'm = Min(f, -1, 1)', 'Text("最小值 {y(m)}")'], ['m']);
show(['f(x) = ln(x) / x', 'M = Max(f, 1, 5)', 'Text("x = {x(M)}，最大值 {y(M)}")'], ['M']);
