// 式子逐点对照（docs/self-evolve.md 9.5；leader 2026-12-03 18:40 第 12 条）。
// 第六版约定 C5：式子类答案（分段函数式、通项、原函数）由模型写，标 `#expr(滑块, 量)`，例如
//   g(x) = If(x <= 4, 2x, 8) #expr(s, y1)
// 意思是“滑块 s 走动时，g(s) 应当等于图里的 y1”。y1 必须由构造量出来。
// 不用答案。
//   1. 先查配对合不合约定：参数是滑块，量是图里的数；量往回找要经过随滑块移动的 Area、Distance 这类命令，并且不能用到式子本身。
//   2. 再让滑块走不少于 20 个位置：均匀 20 个点，加上式子和构造里每个分段点的两侧。
//   3. 每个位置重建整张图，比 g(s) 和 y1。
// 只读 public/lib/scene.js。引擎不认 expr 这个标记，整段忽略，所以现在就能画。
import { buildScene } from '../../../public/lib/scene.js';

// 量东西、或者从别的对象求出点的命令。量的定义往回找，要经过至少一个这样的命令，并且它的参数随滑块移动。
// 只用 If、四则运算、函数求值写出来的（如 y1 = 2s、y1 = f(s)）不算量出来的。
export const MEASURES = ['Area', 'Distance', 'Length', 'Perimeter', 'Angle', 'Slope', 'Radius', 'Integral', 'IntegralBetween', 'Extremum', 'Intersect', 'Root', 'Foot'];
export const MIN_POSITIONS = 20;
export const TOLERANCE = 1e-6; // 差不超过 1e-6 × max(1, |两边|) 算一致
const DELTA = 1e-3; // 分段点两侧各取一个位置，离分段点 1e-3 × 滑块区间长

const LHS = /^\s*([A-Za-z_][A-Za-z0-9_]*'*)\s*(?:\(\s*([a-z](?:\s*,\s*[a-z])*)\s*\))?\s*(?:=|:)(?!=)/;
// 标识符：前面不能紧挨字母或下划线，可以紧挨数字（2s 是 2·s）
const IDENT = /(?<![A-Za-z_])[A-Za-z_][A-Za-z0-9_]*'*/g;
const NUM = String.raw`-?\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?`;
const CMP = String.raw`<=|>=|<|>|≤|≥`;

// 第一个不在引号里的 # 之前是定义，之后是标记（和 scene.js 的 extractTags 同样的切法）
function splitTags(src) {
  let inStr = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === '“' || c === '”') inStr = !inStr;
    if (c === '#' && !inStr) return [src.slice(0, i), src.slice(i)];
  }
  return [src, ''];
}
const dropStrings = (s) => s.replace(/"[^"]*"|“[^”]*”/g, ' ');

/** 一条命令 → { name, params, body }（body 是等号右边、去掉标记和字符串以后的文字） */
function parseDef(src) {
  const [def] = splitTags(String(src));
  const m = LHS.exec(def);
  if (!m) return { name: null, params: [], body: dropStrings(def) };
  return { name: m[1], params: m[2] ? m[2].split(',').map((x) => x.trim()) : [], body: dropStrings(def.slice(m[0].length)) };
}

/** 从命令里找出所有 `#expr(参数, 量)`。没写括号的也列出来（args 为 null），配对检查会报“没写对照” */
export function findExprTags(commands) {
  const out = [];
  commands.forEach((src, line) => {
    const [, tail] = splitTags(String(src));
    const m = /#\s*expr\b\s*(?:[(（]\s*([^,，)）]*?)\s*[,，]\s*([^)）]*?)\s*[)）])?/i.exec(tail);
    if (!m) return;
    out.push({ line, src: String(src), ...parseDef(src), args: m[1] !== undefined && m[1] && m[2] ? { param: m[1], quantity: m[2] } : null });
  });
  return out;
}

const evalNum = (s) => {
  const [a, b] = s.split('/').map((x) => Number(x.trim()));
  return b === undefined ? a : a / b;
};
/** 文字里 v 和数比较的地方（v <= 4、4 > v……）的那些数 */
function breakpointsOf(body, v) {
  const out = [];
  const esc = v.replace(/[.*+?^${}()|[\]\\']/g, '\\$&');
  for (const m of body.matchAll(new RegExp(String.raw`(?<![A-Za-z_])${esc}(?![A-Za-z0-9_'])\s*(?:${CMP})\s*(${NUM})`, 'g'))) out.push(evalNum(m[1]));
  for (const m of body.matchAll(new RegExp(String.raw`(${NUM})\s*(?:${CMP})\s*${esc}(?![A-Za-z0-9_'])`, 'g'))) out.push(evalNum(m[1]));
  return out.filter(Number.isFinite);
}

// 一个函数调用的参数文字：从左括号起配平
function callArgs(body, open) {
  let depth = 0;
  for (let i = open; i < body.length; i++) {
    if (body[i] === '(') depth++;
    else if (body[i] === ')' && --depth === 0) return body.slice(open + 1, i);
  }
  return body.slice(open + 1);
}

/** 图里的依赖关系：名字 → 定义里直接用到的对象名 */
function dependencyGraph(scene) {
  const names = new Set(scene.objects.map((o) => o.name));
  const defs = new Map();
  for (const o of scene.objects) {
    const d = parseDef(o.src || '');
    const own = new Set(d.params);
    const deps = new Set([...d.body.matchAll(IDENT)].map((m) => m[0]).filter((x) => names.has(x) && x !== o.name && !own.has(x)));
    defs.set(o.name, { ...d, deps });
  }
  const closure = (name) => {
    const seen = new Set();
    const stack = [name];
    while (stack.length) for (const d of defs.get(stack.pop())?.deps || []) if (!seen.has(d)) { seen.add(d); stack.push(d); }
    return seen;
  };
  return { defs, closure, names };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const fmt = (v) => (isNum(v) ? String(Number(v.toFixed(4))) : String(v));

/**
 * 对一组命令里的每个 `#expr` 做逐点对照。
 * @returns {Array<{ line, name, slider, quantity, status: 'consistent'|'inconsistent'|'unchecked'|'bad-pairing', reason?, positions, compared, mismatches, first?, breakpoints, message }>}
 */
export function exprcheck(commands, { minPositions = MIN_POSITIONS } = {}) {
  const tags = findExprTags(commands);
  if (!tags.length) return [];
  const scene = buildScene(commands, {});
  const { defs, closure, names } = dependencyGraph(scene);
  return tags.map((t) => {
    const base = { line: t.line, name: t.name, slider: t.args?.param ?? null, quantity: t.args?.quantity ?? null, positions: 0, compared: 0, mismatches: 0 };
    const bad = (reason) => ({ ...base, status: 'bad-pairing', reason, message: `式子是模型写的，没有核对：${reason}` });
    if (!t.args) return bad('没写拿哪个滑块、和图里哪个量对照');
    const { param, quantity } = t.args;
    const sl = scene.byName.get(param);
    if (!sl || !sl.slider) return bad(`${param} 不是图里的滑块`);
    const q = scene.byName.get(quantity);
    if (!q || q.kind !== 'number') return bad(`${quantity} 不是图里的数`);
    const f = t.name && scene.byName.get(t.name);
    if (!f || !['function', 'number'].includes(f.kind)) return bad(`式子 ${t.name ?? t.src} 没有画出来`);
    // 量：不能用到式子本身；往回找要经过随滑块移动的“量东西”的命令
    const qDeps = closure(quantity);
    if (qDeps.has(t.name)) return bad(`对照的量 ${quantity} 用到了式子 ${t.name} 本身`);
    const moves = (x) => x === param || closure(x).has(param);
    const measured = [quantity, ...qDeps].some((n) => {
      const body = defs.get(n)?.body || '';
      for (const m of body.matchAll(new RegExp(String.raw`(?<![A-Za-z_])(${MEASURES.join('|')})\s*\(`, 'g'))) {
        const args = callArgs(body, m.index + m[0].length - 1);
        if ([...args.matchAll(IDENT)].some((a) => names.has(a[0]) && moves(a[0]))) return true;
      }
      return false;
    });
    if (!measured) return bad(`对照的量 ${quantity} 不是由构造量出来的（往回找，没有经过随 ${param} 移动的 ${MEASURES.slice(0, 4).join('、')} 这类命令）`);
    if (f.kind === 'number' && !closure(t.name).has(param)) return bad(`式子 ${t.name} 不随 ${param} 变`);

    // 取位置：均匀 minPositions 个点（含两端），加上式子和构造里分段点的两侧
    const { min, max } = sl.slider;
    const fDef = defs.get(t.name);
    const fVar = f.kind === 'function' ? fDef.params[0] : param;
    const bpFormula = fVar ? breakpointsOf(fDef.body, fVar) : [];
    const bpBuild = [quantity, ...qDeps].flatMap((n) => breakpointsOf(defs.get(n)?.body || '', param));
    const delta = DELTA * (max - min);
    const pos = [];
    for (let i = 0; i < minPositions; i++) pos.push(min + ((max - min) * i) / (minPositions - 1));
    for (const c of [...bpFormula, ...bpBuild]) pos.push(c - delta, c + delta);
    const positions = [...new Set(pos.filter((v) => v >= min - 1e-12 && v <= max + 1e-12).map((v) => Math.min(max, Math.max(min, v))))]
      .sort((a, b) => a - b)
      .filter((v, i, a) => i === 0 || v - a[i - 1] > 1e-9);

    // 每个位置重建整张图：式子在这一点的值用一条辅助命令算（名字避开图里已有的）
    let helper = 'exprcheckv';
    while (names.has(helper)) helper += 'x';
    const call = f.kind === 'function' ? `${helper} = ${t.name}(${param})` : `${helper} = ${t.name}`;
    const rows = positions.map((at) => {
      const sc = buildScene([...commands, call], { [param]: at });
      const e = sc.byName.get(helper)?.value, m = sc.byName.get(quantity)?.value;
      const comparable = isNum(e) && isNum(m);
      return { at, expr: e, measured: m, comparable, same: comparable && Math.abs(e - m) <= TOLERANCE * Math.max(1, Math.abs(e), Math.abs(m)) };
    });
    const compared = rows.filter((r) => r.comparable);
    const wrong = compared.filter((r) => !r.same);
    const out = { ...base, positions: rows.length, compared: compared.length, mismatches: wrong.length, breakpoints: { formula: bpFormula, construction: [...new Set(bpBuild)] }, rows };
    if (wrong.length) {
      const w = wrong[0];
      return { ...out, status: 'inconsistent', first: { at: w.at, expr: w.expr, measured: w.measured }, message: `式子是模型写的，${param} = ${fmt(w.at)} 时式子是 ${fmt(w.expr)}，图里量出 ${fmt(w.measured)}` };
    }
    if (compared.length < minPositions) return { ...out, status: 'unchecked', message: `式子是模型写的，没有核对：只有 ${compared.length} 个位置对照得了（要不少于 ${minPositions} 个）` };
    return { ...out, status: 'consistent', message: `式子是模型写的，在 ${compared.length} 个位置上和图里量出的值一致` };
  });
}
