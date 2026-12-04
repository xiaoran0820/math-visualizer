// 练习的自动批改：模型做的一遍算“对”，要同时满足
//   1. 输出能解析，命令全部能执行，画得出图，不需要程序补画（和训练数据的标准一样，见 train/README.md），
//      文字和标签里没有没算出来的 {…}（unresolvedText），图上没有能自动查出来的毛病（flaws，见“图上的毛病”一节：
//      文字显示成空的或“—”、区间颠倒、标成最值的点不在图像上或不是极值、答案的 x = c 图里没有、竖线位置不对、
//      layout 里写的点 / 函数值 / 同名的量和图对不上、退化、题目给的坐标符号不满足）；
//   2. 从题目文字里提取的条件全部满足（public/lib/constraints.js 的 extractFacts / verifyFacts，App 自己也用）；
//   3. 题目有答案时，从答案里能确定的东西也满足：答案里的曲线方程要画出来，答案里的点坐标图里要有这个点。
// 一条可核对的条件都没有的题，判不出对错，不拿来学（unverifiable）。
// 原则和 constraints.js 一样：宁可少提取，不可提取错——提取错的条件会把对的图判成错，或者把错的图放进训练数据。
import { normalizeProblemText, parseNum, extractFacts } from '../../public/lib/constraints.js';
import { parseAnalysis, evaluateCommands } from '../../public/lib/pipeline.js';
import { runChecks } from '../../public/lib/checks.js';
import { buildScene } from '../../public/lib/scene.js';

// 答案里出现这些词，说明是范围、区间、分情况或者多个答案——圆括号可能是开区间，方程可能不止一个，都不提取
// （“最大值 11 + 8√2，最小值 11 − 8√2”这种是确定的数，不算含糊；“在 (0, 1) 上单调递增”是区间，算含糊）
const AMBIGUOUS = /或|区间|范围|取值|单调|递增|递减|∪|∞|≤|≥|<|>|≠|不存在|无解|任意|所有|恒|证明|略/;
// 2√(13) 规范化后可能是“2 √(13)”，中间带空格（2026-12-01 核对：双曲线焦点 (0, ±2√13) 因此没被核对，画在 x 轴上也判对了）
const NUM = String.raw`(?:-|±)?\s*(?:\d*\s*√\(\s*\d+\s*\)|\(\s*-?[\d.]+\s*\)\s*/\s*\(\s*[\d.]+\s*\)|[\d.]+\s*/\s*[\d.]+|\d+(?:\.\d+)?)`;
const toCmd = (s) => s.replace(/√\(/g, 'sqrt(').replace(/π/g, 'pi').replace(/·/g, '*').replace(/\s+/g, ' ').trim();
// 答案的预处理：x^{2} 先写成 x^2（constraints.js 先处理分数、后处理指数，分子里有 ^{2} 的分数会转换不了）；\pm 写成 ±
const prepAnswer = (raw) => raw.replace(/\^\{([^{}]*)\}/g, (m, e) => (/^[\w.]+$/.test(e) ? `^${e}` : `^(${e})`)).replace(/\\pm\s*/g, '±');
// 数：整数、小数、分数 (a)/(b)、根式 √(3)、2√(3)，可以带负号
function num(t) {
  let s = String(t).replace(/\s+/g, '').replace(/^±/, ''), sign = 1; // ± 由调用的地方展开成正负两个
  if (s.startsWith('-')) { sign = -1; s = s.slice(1); }
  const f = /^\(?([\d.]+)\)?\/\(?([\d.]+)\)?$/.exec(s);
  if (f) return sign * (Number(f[1]) / Number(f[2]));
  const p = parseNum(s.replace(/√\((\d+)\)/g, '√$1'));
  return p ? sign * p.value : NaN;
}

/** 从答案里提取核对条件（只认很确定的两种：曲线方程、点的坐标） */
export function checksFromAnswer(answer) {
  let raw = String(answer || '');
  if (!raw.trim() || raw.length > 200) return []; // 完整解答过程太长，里面的式子不一定是最终答案
  raw = prepAnswer(raw);
  const s = normalizeProblemText(raw);
  if (AMBIGUOUS.test(s)) return [];
  const checks = [];
  // 1. 曲线方程：只含 x、y、数字和运算符，正好一个等号（如 x^2/16 + y^2/8 = 1、y^2 = 4x、(x-1)^2 + (y+2)^2 = 4）
  for (const part of s.split(/[，,；;。\n]|和|及/)) {
    const eq0 = part.replace(/^.*?(?:方程|解析式|轨迹)?(?:为|是|:|：)/, '').replace(/^\s*渐近线\s*/, '').trim();
    // 带一个 ± 的（渐近线 y = ±(2)/(3)x）是两条曲线，都要画出来
    for (const eq of (eq0.match(/±/g) || []).length === 1 ? [eq0.replace('±', '+'), eq0.replace('±', '-')] : [eq0]) {
      if (!/^[-+*/^().\dxy√π·\s=]+$/.test(eq)) continue;
      if ((eq.match(/=/g) || []).length !== 1 || !/x/.test(eq) || !/y/.test(eq)) continue;
      const [l, r] = eq.split('=').map((t) => t.trim());
      if (!l || !r) continue;
      checks.push({ type: 'curve', src: toCmd(eq.replace(/=\s*\+/, '=')) });
    }
  }
  // 2. 点的坐标：答案里要有点名（A(1, 2)）或“坐标 / 交点 / 顶点 / 切点 / 焦点 / 中点 / 圆心”，免得把开区间当成点；
  //    有了这些词，后面用“和”“、”连着写的几个坐标都算点（如“交点坐标为 (1,2) 和 (3,-4)”）
  const pair = new RegExp(String.raw`\(\s*(${NUM})\s*,\s*(${NUM})\s*\)`, 'g');
  if (/(?:^|[^A-Za-z])[A-Z][A-Z0-9']?\s*\(|坐标|交点|顶点|切点|焦点|中点|端点|圆心/.test(s)) {
    for (const m of s.matchAll(pair)) {
      const x = num(m[1]), y = num(m[2]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      // (49/2, ±49) 是两个点
      for (const sx of /^\s*±/.test(m[1]) ? [1, -1] : [1]) for (const sy of /^\s*±/.test(m[2]) ? [1, -1] : [1]) checks.push({ type: 'point', at: [sx * x, sy * y] });
    }
  }
  const seen = new Set();
  return checks.filter((c) => { const k = JSON.stringify(c); if (seen.has(k)) return false; seen.add(k); return true; });
}

// ---------- 答案里的数，和图里算出来的数 ----------
// 答案里的数：去掉方程、坐标（由上面两种条件核对），剩下的每个式子（68/3、11 + 8√2、-3/5、104°、2π/3）用引擎自己算。
// 0、±1、±2 这类整数太容易碰巧对上，只算“弱”的证据。
const ATOM = String.raw`(?:\d+(?:\.\d+)?|π|√\(\s*[\d.]+\s*\)|\((?:[^()]|\([^()]*\))*\))`;
const EXPR = new RegExp(String.raw`[-+]?\s*${ATOM}(?:\s*[-+*/^·]?\s*${ATOM})*`, 'g');
const valueOf = (expr) => {
  try {
    const sc = buildScene([`v = ${toCmd(expr)}`], {});
    const v = sc.objects.find((o) => o.name === 'v')?.value;
    return sc.errors.length === 0 && typeof v === 'number' && Number.isFinite(v) ? v : NaN;
  } catch { return NaN; }
};
export function numbersFromAnswer(answer) {
  let raw = String(answer || '');
  if (!raw.trim() || raw.length > 200) return [];
  raw = prepAnswer(raw);
  let s = normalizeProblemText(raw);
  if (AMBIGUOUS.test(s)) return [];
  s = s.replace(/[^，,；;。\n]*[xy][^，,；;。\n]*=[^，,；;。\n]*/g, ' ') // 方程
    .replace(new RegExp(String.raw`\(\s*${NUM}\s*,\s*${NUM}\s*\)`, 'g'), ' '); // 坐标
  const out = [];
  for (const m of s.matchAll(EXPR)) {
    const e = m[0].trim();
    if (!/[\dπ]/.test(e)) continue;
    const v = valueOf(e);
    if (Number.isFinite(v) && !out.some((o) => Math.abs(o.v - v) < 1e-9)) out.push({ v, text: e, distinctive: !(Number.isInteger(v) && Math.abs(v) <= 2) });
  }
  return out;
}
// 图里算出来的数：文字里显示的数（{…} 算出来的，保留两位小数）、标签、算出来的数值对象（不含滑块）、标了 #result 的点和角
// 表格（Row）里的数（2026-12-03 任务四加，leader 17:50 第 5 条、18:40 第 1 条）。以前不读表格：分布列、条件概率这类
// 把答案算在表格里的输出，会被判成“答案的数对不上”（开发集条件概率那题 6 题次就是这样）。
// 分三档（选项 tables，命令行用环境变量 VERIFY_TABLES）：
//   - 默认（true）：只认两种行，别的行不算——
//       1. 标了 #result 的行：整格是数的格子都算（第六版约定：分布列这类答案整行标 #result）；
//       2. “标签 | 值”两格的行：第一格不是数（是标签）、第二格整格是数，算第二格，如 [P(第二次红|第一次红) | 1/2]。
//   - 'all'（VERIFY_TABLES=all）：每格都读，文字格里的数字也算。召回高、误判多，只在挑候选题、之后逐条人工看时用。
//   - false（VERIFY_TABLES=0）：不读表格，就是旧判法，结果和改之前逐遍一样。
// 为什么默认不全读：12-01 练习照 'all' 读，新判对 85 遍，人工逐条看只有 18 遍是表格真把所求显示出来了；其余是编号行
// （k = 1…8 里正好有答案 4）、把四个选项的值列一遍、枚举表、文字格里的数字（p1、“C. 10001”）。默认档新判对 11 遍，10 遍是真的。
// 见 eval/LOG.md 12-03 19:05 那条。
// 格子是引擎按 fmtCell 格式化好的字符串：整数、有限小数、分数 p/q、“≈小数”，整格是数才算（3/8 算 0.375）。
const CELL = /^\s*(?:≈\s*)?(-?\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?\s*$/;
export function cellNumber(cell) {
  const m = CELL.exec(String(cell ?? ''));
  if (!m) return null;
  const v = m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1]);
  return Number.isFinite(v) ? v : null;
}
export function tableNumbers(obj) {
  const cells = obj?.value?.T === 'row' ? obj.value.cells || [] : [];
  if (obj.tags?.has('result')) return cells.map(cellNumber).filter((v) => v !== null);
  if (cells.length === 2 && cellNumber(cells[0]) === null && String(cells[0]).trim() && cellNumber(cells[1]) !== null) return [cellNumber(cells[1])];
  return [];
}
function allCellNumbers(cells) {
  return (cells || []).flatMap((c) => {
    const v = cellNumber(c);
    return v !== null ? [v] : [...String(c ?? '').matchAll(/-?\d+(?:\.\d+)?/g)].map((x) => Number(x[0])).filter(Number.isFinite);
  });
}
const TABLES_ENV = typeof process !== 'undefined' ? process.env?.VERIFY_TABLES : undefined;
const TABLES_DEFAULT = TABLES_ENV === '0' ? false : TABLES_ENV === 'all' ? 'all' : true;
export function figureNumbers(scene, { tables = TABLES_DEFAULT } = {}) {
  const out = [];
  for (const o of scene.objects) {
    if (o.tags?.has('hidden')) continue;
    const v = o.value;
    for (const t of [v?.T === 'text' ? v.text : null, o.labelText]) if (t) for (const m of String(t).matchAll(/-?\d+(?:\.\d+)?/g)) out.push(Number(m[0]));
    if (tables && v?.T === 'row') out.push(...(tables === 'all' ? allCellNumbers(v.cells) : tableNumbers(o)));
    if (o.role === 'slider') continue;
    if (o.kind === 'number' && typeof v === 'number') out.push(v);
    if (o.tags?.has('result')) {
      if (v?.T === 'point') out.push(v.x, v.y, ...(v.z !== undefined ? [v.z] : []));
      else if (v?.T === 'angle') out.push(v.deg);
      else if (v?.T === 'integral') out.push(v.value);
    }
  }
  return out.filter(Number.isFinite);
}
const near = (a, b) => Math.abs(a - b) <= 0.006 + 1e-4 * Math.abs(a); // 文字里的数保留两位小数

// 答案是 y = …（只含 x）时，再严格核对一遍：图里要有一条直线或函数，在 x = -5…5 上和它的值几乎相同。
// App 的曲线核对是给作图用的，容差按“离曲线的距离”算：斜率很大的两条直线（y = 127 − 27x 和 y = 114 − 24x）
// 在画面上离得很近，会被当成同一条（2026-11-20 试练：拐点在 x = 5，模型画了 x = 4 处的切线，被判成对）。
function explicitOk(scene, src) {
  const m = /^\s*y\s*=([^=]*)$/.exec(src);
  if (!m || /y/.test(m[1])) return true; // 不是 y = f(x) 的形式，只用原来的核对
  let ref;
  try { ref = buildScene([`h(x) = ${m[1]}`], {}).objects.find((o) => o.name === 'h')?.value; } catch { return true; }
  if (!ref || ref.T !== 'function') return true;
  const xs = [-5, -3, -1, 0, 1, 2, 3, 5].filter((x) => Number.isFinite(ref.f(x)));
  if (xs.length < 3) return true;
  const yAt = (v, x) => {
    if (v.T === 'function') return (v.a === null || x >= v.a) && (v.b === null || x <= v.b) ? v.f(x) : NaN;
    if (v.T === 'line' && Math.abs(v.q.x - v.p.x) > 1e-12) return v.p.y + ((x - v.p.x) * (v.q.y - v.p.y)) / (v.q.x - v.p.x);
    return NaN;
  };
  return scene.objects.some((o) => {
    const v = o.value;
    if (!v || (v.T !== 'function' && v.T !== 'line')) return false;
    return xs.every((x) => { const y = yAt(v, x), r = ref.f(x); return Number.isFinite(y) && Math.abs(y - r) <= 1e-3 * Math.max(1, Math.abs(r)); });
  });
}

// 文字和标签里的 {…} 是要算的式子；引用了不存在的名字或函数时，引擎不报错，原样显示花括号，
// 画面上就是“直线方程 {Equation(l)}”“切线斜率 {k}”。公式（$…$、\(…\) 等，和 markdown.js 的 splitMath 一致）里的花括号是 LaTeX，不算。
// 2026-12-01 正式练习：判对的 531 遍里有 24 遍这样；训练数据 v2–v4 一条都没有。
const MATH = /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$[^$]+\$/g;
export function unresolvedText(scene) {
  const out = [];
  for (const o of scene.objects) {
    for (const s of [o.value?.T === 'text' ? o.value.text : null, o.labelText]) {
      if (s && /\{[^{}]*\}/.test(String(s).replace(MATH, ' '))) out.push(`${o.name}: ${s}`);
    }
  }
  return out;
}

// ---------- 图上的毛病（2026-12-01 逐条核对后补的，见 eval/LOG.md 22:18 那条和之后一条） ----------
// 逐条核对了 398 遍判对的输出：批改选中的那一遍有 75% 其实不对。下面几条能自动查出其中一部分，
// 在核对通过的 78 遍上一遍也不误伤（误伤就不加）。查不出的（layout 里的中间计算、insight 里不成立的话、用错词）仍要人看。
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const closeTo = (a, b, rel = 1e-3) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(b));
// 模型写的文字里的数：−、²、³、√3、· 换成引擎认得的写法再算
const plainNum = (s) => toCmd(String(s).replace(/[−–]/g, '-').replace(/²/g, '^2').replace(/³/g, '^3').replace(/√\s*(\d+(?:\.\d+)?)/g, 'sqrt($1)'));
const numOf = (s) => (/[A-Za-z]/.test(String(s).replace(/sqrt|pi|√|π/g, '')) ? NaN : valueOf(plainNum(s)));
const yOn = (v, x) => ((v.a == null || x >= v.a) && (v.b == null || x <= v.b) ? v.f(x) : NaN);
const funcsOf = (scene) => scene.objects.filter((o) => o.value?.T === 'function' && !o.tags?.has('hidden')).map((o) => o.value);

// 1. 文字和标签里的 {…} 算出来是空的、是“—”（没有值）或 NaN：画面上就是“新图像：y = ”“切线 ”“最大值 —”。
//    办法：把每个 {…} 单独做成一个 Text 再建一次图，用引擎自己的模板和格式化看它显示成什么。
function templateParts(src) {
  const parts = [];
  for (const m of String(src).matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
    const s = m[1];
    let inMath = false;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '$') { inMath = !inMath; continue; }
      if (s[i] !== '{' || inMath) continue;
      let depth = 1, j = i + 1;
      while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      if (depth) break;
      parts.push(s.slice(i + 1, j - 1));
      i = j - 1;
    }
  }
  return parts;
}
export function emptyTemplates(commands) {
  const parts = [...new Set(commands.flatMap(templateParts))].filter((p) => p.trim() && !/["\\]/.test(p));
  if (!parts.length) return [];
  let sc;
  try { sc = buildScene([...commands, ...parts.map((p, i) => `qqchk${i} = Text("{${p}}", (0, 0))`)], {}); } catch { return []; }
  const out = [];
  parts.forEach((p, i) => {
    const t = sc.objects.find((o) => o.name === `qqchk${i}`)?.value?.text;
    if (typeof t !== 'string' || t.includes(`{${p}}`)) return; // 算不出来、原样留着花括号的，由 unresolvedText 管
    if (!t.trim()) out.push(`文字里的 {${p}} 显示成空的`);
    else if (/—|NaN|Infinity|undefined/.test(t)) out.push(`文字里的 {${p}} 显示成“${t}”`);
  });
  return out;
}

// 2. 图中文字里的区间左边大于右边：“值域 [23, 7]”。只看带方括号的（圆括号的 (a, b) 也可能是点）
export function reversedIntervals(scene) {
  const out = [];
  for (const o of scene.objects) {
    const t = o.value?.T === 'text' ? String(o.value.text).replace(MATH, ' ') : '';
    for (const m of t.matchAll(/([[(])\s*≈?\s*(-?\d+(?:\.\d+)?)\s*,\s*≈?\s*(-?\d+(?:\.\d+)?)\s*([\])])/g)) {
      if (m[1] !== '[' && m[4] !== ']') continue;
      if (Number(m[2]) > Number(m[3])) out.push(`文字里的区间 ${m[0]} 左边大于右边`);
    }
  }
  return out;
}

// 3. 标成“最高点 / 最大值 / 极大值”“最低点 / 最小值 / 极小值”“顶点 / 零点 / 切点”的点要在函数图像上，
//    最值点还要真是极值（左右两边都不更高 / 更低）。图里没有函数，或者点在别的曲线（圆、隐式曲线……）上的，不查。
//    题目问的是某个区间上的最值时，端点处的最值不是极值，只查在不在图像上。
const MAXW = /最高点|最大值|极大值/, MINW = /最低点|最小值|极小值/, ONW = /顶点|零点|切点/;
// (x, y) 是不是函数 F 的极大值点（kind = 1）/ 极小值点（kind = -1）：左右各取两个小步，都不更高 / 更低；定义域外的一侧不看
const isExtremum = (F, x, y, kind) => [-1, 1].every((s) => [1e-3, 1e-2].every((k) => {
  const yy = yOn(F, x + s * k * Math.max(1, Math.abs(x)));
  return !isNum(yy) || kind * (y - yy) >= -1e-9 * Math.max(1, Math.abs(y));
}));
export function badSpecialPoints(scene, question = '') {
  const fs = funcsOf(scene);
  if (!fs.length) return [];
  const otherCurves = scene.objects.some((o) => ['curve', 'implicit', 'circle', 'arc', 'polygon'].includes(o.value?.T));
  const onInterval = /区间|∈\s*\[|\\in\s*\[|上的(最大|最小|值域)/.test(question);
  const out = [];
  for (const o of scene.objects) {
    const v = o.value, lab = String(o.labelText || '');
    // “分母零点”是渐近线的位置，本来就不在图像上
    if (v?.T !== 'point' || v.z !== undefined || /分母/.test(lab) || !(MAXW.test(lab) || MINW.test(lab) || ONW.test(lab))) continue;
    const on = fs.filter((F) => { const y = yOn(F, v.x); return isNum(y) && closeTo(y, v.y); });
    if (!on.length) {
      if (!otherCurves) out.push(`标成“${lab}”的点 (${+v.x.toFixed(4)}, ${+v.y.toFixed(4)}) 不在函数图像上`);
      continue;
    }
    if (/零点/.test(lab) && Math.abs(v.y) > 1e-3) out.push(`标成“${lab}”的点纵坐标不是 0`);
    const kind = MAXW.test(lab) ? 1 : MINW.test(lab) ? -1 : 0;
    if (!kind || onInterval) continue;
    if (!on.some((F) => isExtremum(F, v.x, v.y, kind))) out.push(`标成“${lab}”的点 (${+v.x.toFixed(4)}, ${+v.y.toFixed(4)}) 不是${kind > 0 ? '极大' : '极小'}值点`);
  }
  return out;
}

// 4. 答案里的 x = c（“对称轴 x = -4”“x = 7”“准线 x = -15/2”）：图里要有横坐标为 c 的点、竖线 x = c，或者文字里写出 c；
//    图里画的竖直直线（不含线段）只能在答案或题目里出现过的 x = c 上（核对时多次看到对称轴、准线画错位置）。
export function xValues(text) {
  let raw = String(text || '');
  if (!raw.trim() || raw.length > 400) return [];
  const s = normalizeProblemText(prepAnswer(raw));
  const out = [];
  // 写成集合的：x∈{-9, 5, 7}（规范化后花括号没了，成了“x\in -9,5,7”）
  for (const m of s.matchAll(/(?<![A-Za-z0-9_')\]])x\s*(?:\\in|∈)\s*\{?\s*(-?[\d.]+(?:\s*,\s*-?[\d.]+)+)\s*\}?\s*(?=$|[；;。，\s])/g)) {
    for (const t of m[1].split(',')) { const c = Number(t.trim()); if (isNum(c) && !out.some((d) => closeTo(d, c))) out.push(c); }
  }
  for (const part of s.split(/[，,；;。\n、]/)) {
    if (/[≤≥<>≠]/.test(part)) continue;
    // 前面紧挨着字母的不算（“sin x = 8/17”“cos x = 15/17”说的是三角函数值，不是 x）
    for (const m of part.matchAll(/(?<![A-Za-z0-9_')\]]\s*)x\s*=\s*(±?)\s*([^=]*)/g)) {
      const e = new RegExp(String.raw`^[-+]?\s*${ATOM}(?:\s*[-+*/^·]?\s*${ATOM})*`).exec(m[2].trim());
      if (!e) continue;
      const rest = m[2].trim().slice(e[0].length);
      if (/^\s*[A-Za-z(]/.test(rest)) continue; // x = 2k + 1、x = 2a 之类，不是确定的数
      const c = valueOf(e[0]);
      if (!isNum(c)) continue;
      for (const sg of m[1] ? [1, -1] : [1]) if (!out.some((d) => closeTo(d, sg * c))) out.push(sg * c);
    }
  }
  return out;
}
const isVertical = (v) => v?.T === 'line' && Math.abs(v.p.x - v.q.x) <= 1e-9 * Math.max(1, Math.abs(v.p.x));
export function answerXFlaws(scene, problem) {
  const X = xValues(problem.answer);
  if (!X.length) return [];
  const Q = xValues(problem.question);
  const out = [];
  const pts = scene.objects.filter((o) => o.value?.T === 'point' && !o.tags?.has('hidden')).map((o) => o.value);
  const verticals = scene.objects.filter((o) => isVertical(o.value) && !o.tags?.has('hidden')).map((o) => o.value);
  const textNums = scene.objects.flatMap((o) => [o.value?.T === 'text' ? o.value.text : null, o.labelText])
    .filter(Boolean).flatMap((t) => [...String(t).matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0])));
  for (const c of X) {
    const shown = pts.some((p) => closeTo(p.x, c)) || verticals.some((l) => closeTo(l.p.x, c)) || textNums.some((n) => near(c, n));
    if (!shown) out.push(`答案里的 x = ${+c.toFixed(4)} 图里没有（没有这个横坐标的点、竖线或文字）`);
  }
  // 函数在这里没有定义或趋于无穷（竖直渐近线），或者竖线穿过图里已有的点（比如过某点作的竖线），都不算画错
  const asymptote = (x0) => funcsOf(scene).some((F) => [1e-7, 1e-6].some((h) => [x0 - h, x0 + h].some((x) => Math.abs(yOn(F, x)) > 1e5)));
  for (const l of verticals) {
    if (l.kind === 'segment' || l.kind === 'ray') continue;
    const x0 = l.p.x;
    if ([...X, ...Q].some((c) => closeTo(x0, c)) || pts.some((p) => closeTo(p.x, x0)) || asymptote(x0)) continue;
    out.push(`竖线 x = ${+x0.toFixed(4)} 和答案、题目里的 x = … 都对不上`);
  }
  return out;
}

// 5. layout / insight 里写的东西要和图对得上：
//    a. 点坐标：前面有点名（A(-4, 8)）或“交点 / 顶点 / 中点 / 切点 / 焦点 / 端点 / 圆心 / 坐标”的 (a, b)，图里要有这个点；
//    b. 函数值：“f(-2) = -11”“f(-6) = 3·(-6)³ + … = -106”，等号后面每一段能算出数的，都要等于图里这个函数在该处的值。
//    只认两个都是确定的数的坐标；带字母、±、嵌套括号的都跳过（宁可少查，不可误伤）。
export function textClaimFlaws(scene, analysis) {
  const text = [analysis?.layout, analysis?.insight].filter(Boolean).join('；').replace(/[−–]/g, '-');
  if (!text) return [];
  const out = [];
  const pts = [];
  for (const o of scene.objects) {
    const v = o.value;
    if (!v || v.z !== undefined) continue;
    if (v.T === 'point') pts.push(v);
    else if (v.T === 'line' && v.kind === 'segment') pts.push(v.p, v.q); // 直线的 p、q 只是线上随便两点，不算
    else if (v.T === 'polygon') pts.push(...v.pts);
    else if (v.T === 'circle' || v.T === 'arc' || v.T === 'sector') pts.push(v.c);
  }
  // 点名或“交点 / 顶点 / 中点……”后面的 (a, b)；中间可以先写一个算式再等于它：“中点 ((8+7)/2, (-4+0)/2)=(7.5, -2)”
  const POINT = /(?:(?<![A-Za-z])[A-Z][A-Za-z₀-₉0-9']{0,2}|交点|顶点|中点|切点|焦点|端点|圆心|坐标)\s*(?:为|是|[:：=])?\s*(?:\((?:[^()]|\([^()]*\))*\)\s*=\s*)?\(\s*([^,()（）]+?)\s*,\s*([^,()（）]+?)\s*\)/g;
  const fs = funcsOf(scene);
  for (const m of text.matchAll(POINT)) {
    if (/±|[A-Za-z]/.test((m[1] + m[2]).replace(/sqrt|pi/g, ''))) continue;
    const x = numOf(m[1]), y = numOf(m[2]);
    if (!isNum(x) || !isNum(y)) continue;
    if (pts.some((p) => closeTo(p.x, x, 0.01) && closeTo(p.y, y, 0.01))) continue;
    // 写的是函数图像的顶点 / 最高点 / 最低点，而且确实是图里某个函数的极值点：只是没画这个点，不算写错
    if (/顶点|最高点|最低点/.test(m[0]) && fs.some((F) => { const fy = yOn(F, x); return isNum(fy) && closeTo(fy, y, 0.01) && (isExtremum(F, x, fy, 1) || isExtremum(F, x, fy, -1)); })) continue;
    out.push(`文字里写的 ${m[0].trim()} 图里没有这个点`);
  }
  const fnByName = new Map(scene.objects.filter((o) => o.value?.T === 'function').map((o) => [o.name, o.value]));
  const strip = (s) => { let t = s.trim(); while (t.endsWith(')') && (t.match(/\(/g) || []).length < (t.match(/\)/g) || []).length) t = t.slice(0, -1).trim(); return t; };
  for (const m of text.matchAll(/(?<![A-Za-z])([a-zA-Z])\s*\(\s*([^()=,]+?)\s*\)\s*=([^，,；;。、\n]+)/g)) { // “f(1)=15、f(6)=50”按顿号分开
    const F = fnByName.get(m[1]);
    const x = numOf(m[2]);
    if (!F || !isNum(x)) continue;
    const y = yOn(F, x);
    if (!isNum(y)) continue;
    for (const seg of m[3].split('=')) {
      const val = numOf(strip(seg.replace(/由程序.*$/, '')));
      if (isNum(val) && !closeTo(val, y, 0.01)) { out.push(`文字里写的 ${m[1]}(${m[2].trim()}) = ${seg.trim()}，图里的函数值是 ${+y.toFixed(4)}`); break; }
    }
  }
  return out;
}

// 6. 图中文字写“d = {Distance(P, H)}”“AB = {Distance(A, B)}”时，layout / insight 里同名的量（“d = |5·6-6+1|/√26 = 4.798”）
//    每一段能算出数的，都要等于图里算出来的值（点到直线距离那一族，layout 的结果几乎每遍都写错）
export function namedValueFlaws(commands, analysis) {
  const text = [analysis?.layout, analysis?.insight].filter(Boolean).join('；').replace(/[−–]/g, '-').replace(/\[/g, '(').replace(/\]/g, ')');
  if (!text) return [];
  const named = [];
  for (const src of commands) for (const m of String(src).matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
    // 名字是一个词（d、AB、S1）或者 |AB| 这样的模；“|u + (-2)v|”这种带运算的不算名字
    for (const n of m[1].matchAll(/(?<![A-Za-z0-9_)|])(\|[A-Za-z]{1,3}\||[A-Za-z][A-Za-z0-9_']{0,2})\s*[=≈]\s*\{([^{}]+)\}/g)) named.push({ name: n[1], expr: n[2] });
  }
  if (!named.length) return [];
  let sc;
  try { sc = buildScene([...commands, ...named.map((n, i) => `qqval${i} = ${n.expr}`)], {}); } catch { return []; }
  // 有滑块的图，值会跟着拖动变，文字里写的可能是另一个位置的值，不比
  if (sc.objects.some((o) => o.role === 'slider')) return [];
  const out = [];
  named.forEach((n, i) => {
    const val = sc.objects.find((o) => o.name === `qqval${i}`)?.value;
    if (!isNum(val)) return;
    const esc = n.name.replace(/[|]/g, '\\|');
    for (const m of text.matchAll(new RegExp(String.raw`(?<![A-Za-z0-9_|])${esc}(?![A-Za-z0-9_'(])\s*=([^，,；;。、\n]+)`, 'g'))) {
      for (const seg of m[1].split('=')) {
        const v = numOf(seg.replace(/由程序.*$/, '').trim());
        if (isNum(v) && !closeTo(v, val, 0.01)) { out.push(`文字里写的 ${n.name} = ${seg.trim()}，图里算出来是 ${+val.toFixed(4)}`); return; }
      }
    }
  });
  return out;
}

// 7. 退化：画出来的线段长度为 0，多边形有两个顶点重合（核对时见过梯形的两个顶点写成同一点，塌成三角形）
export function degenerate(scene) {
  const out = [];
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
  for (const o of scene.objects) {
    const v = o.value;
    if (o.tags?.has('hidden') || !v) continue;
    if (v.T === 'line' && v.kind === 'segment' && d(v.p, v.q) < 1e-9 * Math.max(1, Math.abs(v.p.x), Math.abs(v.p.y))) out.push(`线段 ${o.name} 长度为 0`);
    if (v.T === 'polygon') {
      for (let i = 0; i < v.pts.length; i++) for (let j = i + 1; j < v.pts.length; j++) {
        if (d(v.pts[i], v.pts[j]) < 1e-9 * Math.max(1, Math.abs(v.pts[i].x), Math.abs(v.pts[i].y))) { out.push(`多边形 ${o.name} 有两个顶点重合`); i = v.pts.length; break; }
      }
    }
  }
  return out;
}

// 8. 题目给的符号条件：“A 为横坐标为正的交点”“B 的纵坐标为负”，图里同名的点要满足
//    （核对时一族椭圆题都把 A 取成了横坐标为负的交点，面积因为对称碰巧相等）
export function signFlaws(scene, question) {
  const q = String(question || '').replace(/\$/g, ' ');
  const out = [];
  for (const m of q.matchAll(/(?<![A-Za-z])([A-Z])\s*(?:为|是)?\s*(?:的)?\s*(横|纵)坐标为(正|负)/g)) {
    const o = scene.objects.find((x) => x.name === m[1] && x.value?.T === 'point');
    if (!o) continue;
    const c = m[2] === '横' ? o.value.x : o.value.y;
    if (m[3] === '正' ? !(c > 0) : !(c < 0)) out.push(`题目要 ${m[1]} 的${m[2]}坐标为${m[3]}，图里是 ${+c.toFixed(4)}`);
  }
  return out;
}

/**
 * 批改一遍：text 是模型的原始输出。返回 { verdict, ... }
 * verdict：
 *   'correct'       命令干净、题目条件全满足、答案里能核对的全部对上，而且至少有一条“强”的答案核对
 *                   （答案的曲线、答案的点、或者不是 0/±1/±2 的数）——只有这一种拿去训练；
 *   'wrong'         命令出错 / 画不出 / 要程序补画 / 文字里有没算出来的 {…} / 图上有毛病（flaws，见上面 1～5）/
 *                   题目条件不满足 / 答案的曲线或点不对；
 *   'mismatch'      答案里的数在图里找不全（图里没算出来，或者算出来的不一样），判不出对，不拿去训练；
 *   'unverifiable'  只有题目条件可核对（2026-11-20 试练抽查：这样判对的 8 个里只有 2 个真对），不拿去训练；
 *   'parse-fail'    输出不是能用的 JSON。
 */
export function judge(problem, text, cache = {}, opts = {}) {
  const extracted = cache.extracted ?? extractFacts(problem.question);
  const answerChecks = cache.answerChecks ?? checksFromAnswer(problem.answer);
  const answerNums = cache.answerNumbers ?? numbersFromAnswer(problem.answer);
  const a = parseAnalysis(text);
  if (!a || !a.commands.length) return { verdict: 'parse-fail' };
  const c = evaluateCommands(a.commands, extracted);
  const ans = answerChecks.map((ch) => {
    const r = runChecks(c.scene, [ch])[0];
    return ch.type === 'curve' ? { ...r, ok: r.ok && explicitOk(c.scene, ch.src) } : r;
  });
  const fig = answerNums.length ? figureNumbers(c.scene, opts) : [];
  const numHit = answerNums.filter((n) => fig.some((f) => near(n.v, f)));
  const unresolved = unresolvedText(c.scene);
  const flaws = c.drawable ? [
    ...emptyTemplates(a.commands), ...reversedIntervals(c.scene), ...badSpecialPoints(c.scene, problem.question),
    ...answerXFlaws(c.scene, problem), ...textClaimFlaws(c.scene, a), ...namedValueFlaws(a.commands, a),
    ...degenerate(c.scene), ...signFlaws(c.scene, problem.question),
  ] : [];
  const clean = c.drawable && c.errors.length === 0 && c.added.length === 0 && unresolved.length === 0 && flaws.length === 0;
  const numbersOk = answerNums.length > 0 && numHit.length === answerNums.length;
  const strong = ans.filter((r) => r.ok).length + (numbersOk && answerNums.some((n) => n.distinctive) ? 1 : 0);
  let verdict;
  if (!clean || c.sat < c.total || ans.some((r) => !r.ok)) verdict = 'wrong';
  else if (answerNums.length && !numbersOk) verdict = 'mismatch';
  else verdict = strong > 0 ? 'correct' : 'unverifiable';
  return {
    verdict, analysis: a, errors: c.errors.length, added: c.added.length, drawable: c.drawable, unresolved: unresolved.length, flaws,
    facts: { sat: c.sat, total: c.total }, answer: { sat: ans.filter((r) => r.ok).length, total: ans.length },
    numbers: { hit: numHit.length, total: answerNums.length, values: answerNums.map((n) => n.text) },
  };
}
