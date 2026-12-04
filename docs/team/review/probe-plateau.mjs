// leader 的定向检查（2026-12-04，第四轮审查）：很平的最值点，真值是整数 a，函数是 ±(x − a)^n + B（n = 4、6）。
// 起因：任务四的 stationary-exact.mjs 换种子 54 时出现 1 次认错：x^4 − 4 的极小值点显示成“0.0001220703125”，不带“≈”。
// 原因（量出来的）：−4 附近相邻两个浮点数隔 2^-51，x^4 < 2^-52 时 x^4 − 4 算出来正好是 −4，所以 |x| < 2^-13 这一段函数值全相等；
// 找最值的搜索停在这一段的边上，x ≈ 2^-13 = 1/8192；新引擎“认分数”（分母 ≤ 10 万）把它认成 1/8192，小数优先时写成 0.0001220703125。
// 线上引擎只认两位小数以内的数，这里显示“≈0”。
// 量什么：每种函数随机取区间（端点四位小数，a 在区间里面），看 Min/Max(f, lo, hi) 和 Extremum(g, 1) 把 x 显示成什么。
//   精确且对：不带“≈”，读回等于 a；带“≈”；没给出；认错：不带“≈”，读回不等于 a。
// 用法：node docs/team/review/probe-plateau.mjs <种子> <每种函数的区间数> <名字=引擎那棵树> …
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [seed0, n0, ...trees] = process.argv.slice(2);
const N = Number(n0);
// [式子, a, 要的是最大还是最小, 说明]
const FAMS = [];
for (const B of [-4, -3, 2, 3, 40, -50, 1, -1]) FAMS.push([`x^4 + (${B})`, 0, 'Min']);
for (const [a, B] of [[1, -4], [1, 3], [-2, -4], [-2, 3]]) FAMS.push([`(x - (${a}))^4 + (${B})`, a, 'Min']);
for (const B of [4, -3]) FAMS.push([`-x^4 + (${B})`, 0, 'Max']);
for (const B of [40, 0.75]) FAMS.push([`x^6 + (${B})`, 0, 'Min']);
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const readShown = (shownValue, t) => shownValue ? shownValue(String(t)) : (/^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN);
console.log(`种子 ${seed0}；每种函数 ${N} 个随机区间；${FAMS.length} 种函数`);
for (const spec of trees) {
  const [label, tree] = spec.split('=');
  const mod = await import(pathToFileURL(path.join(path.resolve(tree), 'public/lib/scene.js')).href);
  const rand = rng(Number(seed0));
  const zero = () => ({ right: 0, approx: 0, none: 0, wrong: 0 });
  const rows = [], bad = [], seen = new Map();
  const tot = { M: zero(), E: zero() };
  for (const [expr, a, mm] of FAMS) {
    const c = { M: zero(), E: zero() };
    for (let i = 0; i < N; i++) {
      const lo = +(a - 0.05 - rand() * 2.95).toFixed(4), hi = +(a + 0.05 + rand() * 2.95).toFixed(4);
      let s; try { s = mod.buildScene([`f(x) = ${expr}`, `M = ${mm}(f, (${lo}), (${hi}))`, `g = Function(${expr}, (${lo}), (${hi}))`, 'E = Extremum(g, 1)', 'T1 = Text("{x(M)}", (0, 0))', 'T2 = Text("{x(E)}", (0, 1))'], {}); } catch { s = null; }
      for (const [k, name] of [['M', 'T1'], ['E', 'T2']]) {
        const t = s?.objects.find((o) => o.name === name)?.value?.text;
        let cls;
        if (typeof t !== 'string' || t.includes('{') || t === '—' || t === '') cls = 'none';
        else if (/≈/.test(t)) cls = 'approx';
        else { const v = readShown(mod.shownValue, t); cls = v !== null && Math.abs(v - a) < 1e-9 ? 'right' : 'wrong'; }
        c[k][cls]++; tot[k][cls]++;
        if (cls === 'wrong') { seen.set(t, (seen.get(t) || 0) + 1); if (bad.length < 8) bad.push(`${k === 'M' ? mm : 'Extremum'}｜${expr}，[${lo}, ${hi}]：显示「${t}」`); }
      }
    }
    rows.push(`| ${expr} | ${a} | ${c.M.right} / ${c.M.approx} / ${c.M.none} / **${c.M.wrong}** | ${c.E.right} / ${c.E.approx} / ${c.E.none} / **${c.E.wrong}** |`);
  }
  console.log(`\n## ${label}\n\n| 函数 | 真值 x | ${'Min/Max(f, lo, hi)'}：精确且对 / 带“≈” / 没给出 / 认错 | Extremum：精确且对 / 带“≈” / 没给出 / 认错 |\n|---|---|---|---|`);
  console.log(rows.join('\n'));
  const f = (o) => `精确且对 ${o.right}，带“≈” ${o.approx}，没给出 ${o.none}，认错 ${o.wrong}`;
  console.log(`\n合计 ${FAMS.length * N} 个情形。Min/Max：${f(tot.M)}。Extremum：${f(tot.E)}。`);
  if (seen.size) console.log(`认错时显示的字：${[...seen].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([t, n]) => `「${t}」${n} 次`).join('，')}`);
  for (const b of bad) console.log('- ' + b);
}
