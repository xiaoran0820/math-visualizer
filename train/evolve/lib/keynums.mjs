// 图里算出的“关键数”：同一道题几遍作答互相比，用来看自洽（不需要标准答案）。
//   - 程序算的：文字、标签里 {…} 显示出来的数；有名字的数值对象（不含滑块）；标了 #result 的点的坐标、角的度数、
//     线段的长度、积分的值；
//   - 模型自己写进文字、标签里的数（{…} 外面的）单独记，默认不参与比较（那是模型心算的，不是“图里算出的”）。
// 题目里已经给出的数（已知数据）、0 和 ±1、±2 这类太容易碰巧相同的整数，不算“有信息的数”。
import { buildScene } from '../../../public/lib/scene.js';
import { normalizeProblemText } from '../../../public/lib/constraints.js';

const NUM_RE = /-?\d+(?:\.\d+)?/g;
const numsIn = (s) => [...String(s ?? '').matchAll(NUM_RE)].map((m) => Number(m[0])).filter(Number.isFinite);
export const near = (a, b) => Math.abs(a - b) <= 0.006 + 1e-4 * Math.abs(a); // 文字里的数保留两位小数（和 verify.mjs 一致）

// 字符串里 {…} 的部分（公式 $…$ 里的花括号是 LaTeX，不算；和引擎的 compileTemplate 一致）
export function templateParts(s) {
  const parts = [];
  let rest = '', inMath = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '$') { inMath = !inMath; rest += s[i]; continue; }
    if (s[i] !== '{' || inMath) { rest += s[i]; continue; }
    let depth = 1, j = i + 1;
    while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
    if (depth) { rest += s.slice(i); break; }
    parts.push(s.slice(i + 1, j - 1));
    i = j - 1;
  }
  return { parts, rest };
}
const quoted = (src) => [...String(src).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);

/** 题目里出现的数（已知数据），含 a/b 分数的值 */
export function questionNumbers(question) {
  const s = normalizeProblemText(question);
  const out = numsIn(s).map(Math.abs);
  for (const m of s.matchAll(/\(\s*(\d+(?:\.\d+)?)\s*\)\s*\/\s*\(\s*(\d+(?:\.\d+)?)\s*\)|(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g)) {
    const a = Number(m[1] ?? m[3]), b = Number(m[2] ?? m[4]);
    if (b) out.push(a / b);
  }
  return out;
}

/**
 * @returns {{ computed: number[], literal: number[] }} 都已去掉题目里的数和 0、±1、±2
 */
export function keyNumbers(commands, scene, question) {
  const given = questionNumbers(question);
  const informative = (v) => Number.isFinite(v) && !(Number.isInteger(v) && Math.abs(v) <= 2) && !given.some((g) => near(Math.abs(v), g));
  const computed = [], literal = [], parts = [];
  for (const o of scene.objects) {
    if (o.tags?.has('hidden') || o.broken) continue;
    const v = o.value;
    // 文字和标签：{…} 单独算（下面一次建图），{…} 外面的数是模型自己写的
    const strs = [];
    if (v?.T === 'text') strs.push(...quoted(o.src).slice(0, 1));
    if (o.label) strs.push(o.label);
    for (const s of strs) {
      const t = templateParts(s);
      parts.push(...t.parts.filter((p) => p.trim() && !/["\\]/.test(p)));
      literal.push(...numsIn(t.rest)); // {…} 外面的数（含公式里的）都是模型自己写的
    }
    if (o.role === 'slider') continue;
    if (o.kind === 'number' && typeof v === 'number') computed.push(v);
    if (o.tags?.has('result') && v) {
      if (v.T === 'point') computed.push(v.x, v.y, ...(v.z !== undefined ? [v.z] : []));
      else if (v.T === 'angle') computed.push(v.deg);
      else if (v.T === 'integral') computed.push(v.value);
      else if (v.T === 'line' && v.kind === 'segment') computed.push(Math.hypot(v.p.x - v.q.x, v.p.y - v.q.y, (v.p.z || 0) - (v.q.z || 0)));
    }
  }
  const uniq = [...new Set(parts)];
  if (uniq.length) {
    let sc = null;
    try { sc = buildScene([...commands, ...uniq.map((p, i) => `qqkey${i} = Text("{${p}}", (0, 0))`)], {}); } catch { sc = null; }
    if (sc) uniq.forEach((p, i) => {
      const t = sc.objects.find((o) => o.name === `qqkey${i}`)?.value?.text;
      if (typeof t === 'string' && !t.includes('{')) computed.push(...numsIn(t));
    });
  }
  const clean = (xs) => xs.filter(informative).reduce((acc, x) => (acc.some((y) => near(x, y)) ? acc : [...acc, x]), []);
  return { computed: clean(computed), literal: clean(literal) };
}

/** 两遍是否“一致”：至少有一个有信息的数相同 */
export const agree = (a, b) => a.some((x) => b.some((y) => near(x, y)));

/**
 * 自洽：每一遍和同一道题的“直接作答”（别的几遍）比，有几遍和它一致。完整流程的输出也和这几遍直接作答比。
 * 自己没有有信息的数时记 0。
 * @param {object[]} feats 特征（features.mjs 的输出）
 * @param {(f) => string} keyOf 一遍的键
 * @returns {Map<string, { n: number, of: number, informative: boolean }>}
 */
export function agreementCounts(feats, keyOf) {
  const byId = new Map();
  for (const f of feats) { if (!byId.has(f.id)) byId.set(f.id, []); byId.get(f.id).push(f); }
  const out = new Map();
  for (const fs of byId.values()) {
    const direct = fs.filter((f) => f.kind === 'direct');
    for (const f of fs) {
      const mine = f.keys?.computed || [];
      const others = direct.filter((g) => g !== f);
      const n = mine.length ? others.filter((g) => agree(mine, g.keys?.computed || [])).length : 0;
      out.set(keyOf(f), { n, of: others.length, informative: mine.length > 0 });
    }
  }
  return out;
}
