// 顺带查：别的数值求解在“病态点”（相切的交点、重根）会不会也把不对的数显示成精确值。
// 用法：node tangent.mjs <种子> <个数> <名字=树> …
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [seed0, n0, ...trees] = process.argv.slice(2);
const N = Number(n0);
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// [名字, (t) => 命令们, 要读的式子, (t) => 真值]
const FAMS = [
  ['抛物线和切线的交点 Intersect(x^2, 2t·x − t^2)', (t) => ['f(x) = x^2', `g(x) = ${2 * t}*x - ${+(t * t).toFixed(4)}`, 'P = Intersect(f, g)'], 'x(P)'],
  ['重根 Root(x^2 − 2t·x + t^2)', (t) => [`f(x) = x^2 - ${2 * t}*x + ${+(t * t).toFixed(4)}`, 'P = Root(f)'], 'x(P)'],
  ['三重根 Root((x − t)^3 展开)', (t) => [`f(x) = x^3 - ${3 * t}*x^2 + ${+(3 * t * t).toFixed(4)}*x - ${+(t * t * t).toFixed(6)}`, 'P = Root(f)'], 'x(P)'],
  ['四次重根 Root((x − t)^4)', (t) => [`f(x) = (x - ${t})^4`, 'P = Root(f)'], 'x(P)'],
  ['圆和切线 Intersect(x^2 + y^2 = t^2, x = t)', (t) => [`c: x^2 + y^2 = ${+(t * t).toFixed(4)}`, `l: x = ${t}`, 'P = Intersect(c, l)'], 'x(P)'],
];
for (const spec of trees) {
  const [label, tree] = spec.split('=');
  const mod = await import(pathToFileURL(path.join(path.resolve(tree), 'public/lib/scene.js')).href);
  const rand = rng(Number(seed0));
  console.log(`\n== ${label}（种子 ${seed0}，每种 ${N} 个 t；t 是 0.5～6 的一位小数或整数）`);
  for (const [name, cmds, expr] of FAMS) {
    const c = { right: 0, approx: 0, none: 0, wrong: 0 }; const bad = [];
    for (let i = 0; i < N; i++) {
      const t = rand() < 0.4 ? 1 + Math.floor(rand() * 6) : +(0.5 + rand() * 5.5).toFixed(1);
      let s; try { s = mod.buildScene([...cmds(t), `T1 = Text("{${expr}}", (0, 0))`], {}); } catch { s = null; }
      const txt = s?.objects.find((o) => o.name === 'T1')?.value?.text;
      let cls;
      if (typeof txt !== 'string' || txt.includes('{') || txt === '—' || txt === '') cls = 'none';
      else if (/≈/.test(txt)) cls = 'approx';
      else { const v = mod.shownValue ? mod.shownValue(txt) : Number(txt); cls = v !== null && Math.abs(v - t) < 1e-9 ? 'right' : 'wrong'; }
      c[cls]++;
      if (cls === 'wrong' && bad.length < 3) bad.push(`t = ${t}：显示「${txt}」`);
    }
    console.log(`${name}：精确且对 ${c.right}，带“≈” ${c.approx}，没给出 ${c.none}，认错 ${c.wrong}${bad.length ? '；例：' + bad.join('；') : ''}`);
  }
}
