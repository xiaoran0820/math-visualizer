// 逐级看 refineStationary 在一个例子上怎么走：node trace-case.mjs <树> '<式子>' lo hi max|min
import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [tree, expr, loS, hiS, kind] = process.argv.slice(2);
const E = await import(pathToFileURL(path.resolve(tree, 'public/lib/scene.js')).href);
const C = await import(pathToFileURL(path.resolve(path.dirname(process.argv[1]), 'refine-copy.mjs')).href);
const lo = Number(loS), hi = Number(hiS), mm = kind === 'max' ? 'Max' : 'Min', sign = kind === 'max' ? 1 : -1;
const s = E.buildScene([`f(x) = ${expr}`, `M = ${mm}(f, (${lo}), (${hi}))`, `g = Function(${expr}, (${lo}), (${hi}))`, 'E = Extremum(g, 1)', 'Text("{x(M)} | {x(E)}")'], {});
console.log('引擎给的：', s.objects.filter((o) => o.value?.T === 'text').map((o) => o.value.text).join(''), ' M.x =', s.values.M?.x, ' E.x =', s.values.E?.x);
const fobj = s.values.f; const f = fobj.f; const g = (x) => { const v = f(x); return typeof v === 'number' ? sign * v : NaN; };
// 照 extremeOn 的做法找采样格：4000 格，取最高的采样点
const n = 4000, h = (hi - lo) / n; let bi = 1, bv = -Infinity;
for (let i = 1; i < n; i++) { const v = g(lo + i * h); if (v > bv) { bv = v; bi = i; } }
const cl = lo + (bi - 1) * h, ch = lo + (bi + 1) * h;
const [x0, v0] = C.goldenMax(g, cl, ch);
console.log(`最高的采样点 i = ${bi}，x = ${lo + bi * h}，值 ${bv}；黄金分割给 x0 = ${x0}，值 ${v0}（采样点的值 ${bv}，${v0 >= bv ? '用黄金分割的点，细化' : '用采样点，不细化'}）`);
console.log(C.trace(g, x0, cl, ch));
console.log('引擎自己的 refineStationary：', E.refineStationary ? E.refineStationary(g, x0, cl, ch) : '没有这个函数');
