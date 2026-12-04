const ULP = Number.EPSILON;
function goldenMax(g, lo, hi) {
  // g 没定义处当 −∞；返回找的过程中最好的点 [x, g(x)]。
  // 不取最后的中点：区间里有奇点时（tan x 在 π/2），最后的小区间会跨在奇点两边，中点可能落在另一边。
  const r = (Math.sqrt(5) - 1) / 2, G2 = (x) => { const v = g(x); return Number.isFinite(v) ? v : -Infinity; };
  let c = hi - r * (hi - lo), d = lo + r * (hi - lo), gc = G2(c), gd = G2(d);
  let bx = gc >= gd ? c : d, bv = Math.max(gc, gd);
  for (let i = 0; i < 120 && Math.abs(hi - lo) > 1e-12 * (1 + Math.abs(lo)); i++) {
    if (gc > gd) { hi = d; d = c; gd = gc; c = hi - r * (hi - lo); gc = G2(c); if (gc > bv) { bv = gc; bx = c; } }
    else { lo = c; c = d; gc = gd; d = lo + r * (hi - lo); gd = G2(d); if (gd > bv) { bv = gd; bx = d; } }
  }
  const x = (lo + hi) / 2, v = G2(x);
  return v >= bv ? [x, v] : [bx, bv];
}
function slopeAt(g, x, d) {
  // 五点中心差分，步长 d 和 d/2 各算一次，Richardson 外推消掉 d⁴ 那一项（六次以内的多项式没有截断误差）
  const D = (h) => (g(x - 2 * h) - 8 * g(x - h) + 8 * g(x + h) - g(x + 2 * h)) / (12 * h);
  return (16 * D(d / 2) - D(d)) / 15;
}
// 步长 d 下导数为 0 的点：两端导数的符号要像最大值点（左升右降，都比噪声大），然后对符号二分；做不了返回 null
function slopeRoot(g, lo, hi, d, noise) {
  const sl = slopeAt(g, lo, d), sh = slopeAt(g, hi, d);
  if (!(sl > noise && sh < -noise)) return null;
  let a = lo, b = hi;
  for (let i = 0; i < 200 && b - a > 1e-15 * Math.max(1, Math.abs(a)); i++) {
    const m = (a + b) / 2;
    if (m <= a || m >= b) break;
    const s = slopeAt(g, m, d);
    if (!Number.isFinite(s)) return null;
    if (s > 0) a = m; else b = m;
  }
  return { x: (a + b) / 2, curv: (sl - sh) / (hi - lo) };
}
function evalNoise(g, x) {
  const at = (step) => { const vs = []; for (let j = -8; j <= 8; j++) vs.push(g(x + j * step)); return vs.every(Number.isFinite) ? vs : null; };
  const near = at(4 * ULP * Math.max(Math.abs(x), 1e-300));
  if (!near) return null;
  const mean = near.reduce((s, v) => s + v, 0) / 17;
  let noise = Math.max(Math.sqrt(near.reduce((s, v) => s + (v - mean) ** 2, 0) / 16), ULP * Math.max(1, Math.abs(mean)));
  const wide = at(1e-9 * Math.max(1, Math.abs(x)));
  if (wide) {
    // j = −8…8 对称，1、j、j² − 24 两两正交，系数各自算（Σj² = 408，Σ(j² − 24)² = 7752）
    const a = wide.reduce((s, v) => s + v, 0) / 17;
    let b = 0, c = 0;
    for (let j = -8; j <= 8; j++) { b += wide[j + 8] * j; c += wide[j + 8] * (j * j - 24); }
    b /= 408; c /= 7752;
    let rss = 0;
    for (let j = -8; j <= 8; j++) rss += (wide[j + 8] - a - b * j - c * (j * j - 24)) ** 2;
    const wideSd = Math.sqrt(rss / 14);
    if (wideSd > 1e-12 * Math.max(1, Math.abs(mean))) return null;
    noise = Math.max(noise, wideSd);
  }
  return noise;
}
export function trace(g, x, lo, hi) {
  const gx = g(x), noise = evalNoise(g, x);
  const rows = [`x0 = ${x}，g(x0) = ${gx}，噪声 = ${noise}，格子 [${lo}, ${hi}]`];
  const levels = []; let pick = null;
  for (let k = 0; k < 9 && pick === null; k++) {
    const d = 0.05 * Math.max(1, Math.abs(x)) / 4 ** k;
    const r = slopeRoot(g, lo, hi, d, 64 * ULP * Math.max(1, Math.abs(gx)) / d);
    levels.push(r ? { x: r.x, sigma: 2 * noise / (d * r.curv) } : null);
    const [p, q] = levels.slice(-2);
    const ok = levels.length >= 2 && p && q && Math.abs(p.x - q.x) <= 4 * (p.sigma + q.sigma);
    rows.push(`  第 ${k} 级 d = ${d.toExponential(3)}：` + (r ? `根 ${r.x}，σ = ${(2 * noise / (d * r.curv)).toExponential(2)}` + (p && q && levels.length >= 2 ? `，和上一级差 ${Math.abs(p.x - q.x).toExponential(2)}（容许 ${(4 * (p.sigma + q.sigma)).toExponential(2)}）${ok ? ' → 收' : ''}` : '') : '做不了'));
    if (ok) pick = q.x;
  }
  if (pick !== null) { const gr = g(pick); rows.push(`  收的点 ${pick}，g = ${gr}，g(x0) − 容许 = ${gx - 16 * ULP * Math.max(1, Math.abs(gx)) - 8 * noise}，挪了 ${Math.abs(pick - x).toExponential(2)}（半格 ${((hi - lo) / 2).toExponential(2)}）`); }
  return rows.join('\n');
}
export { goldenMax, evalNoise };
