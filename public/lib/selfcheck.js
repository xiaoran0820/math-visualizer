// 不依赖标准答案的自查：App 做完一道题，没有标准答案也能查出的“图或说明不对”。
// 阶段一写在 train/evolve/selfcheck.js，2026-12-03 第一个窗口原样挪到这里，只改了 import 的路径和这几行注释
// （train/evolve/selfcheck.js 改成转出这个文件）。pipeline.js 的 selfcheck 开关用它，开关默认关。
//
// 规则全部来自 train/practice/verify.mjs 的“图上的毛病”（2026-12-01 逐条核对 398 遍后补的），只取不需要答案的 7 类，
// 另加“{…} 没解析出来”（选项 unresolved，默认关：要不要算问题由用户定，见任务说明阶段二第 4 条）。
// 和 verify.mjs 逐条一致：train/evolve/parity.mjs 在 12-01 练习的全部输出上对照，报出的话一字不差。
// 原则和 verify.mjs 一样：宁可少查，不可误伤（在人工核对为好的 78 遍上一遍也不报）。
//
// 纯函数，不改输入。用法（pipeline.js 里）：
//   const c = evaluateCommands(analysis.commands, extracted);
//   const issues = c.drawable ? selfcheck({ question: text, analysis, scene: c.scene }) : [];
// 每条问题 { id, target, line?, message, ui }：
//   id       empty 文字显示成空或“—” / interval 区间颠倒 / special 标成最值、顶点、零点的点不对 /
//            textPoint 说明里写的点图里没有 / textFn 说明里写的函数值不对 / named 说明里同名的量和图里算的不一致 /
//            degenerate 退化 / sign 题目给的坐标符号不满足 / unresolved 文字里的 {…} 没算出来（选项）
//   target   'commands'：图（作图命令）上的问题，可以和命令报错一起交给修正；
//            'text'：说明（layout / insight）和图对不上——可能是说明错，也可能是图错；修正只改命令，改不了说明（处理见 docs/self-evolve.md）
//   line     相关命令的行号（从 0 开始，和引擎报错的 line 一样）；说不出是哪一行时没有这个字段
//   message  发给模型的中文（永远中文，不跟界面翻译）；中文界面也直接显示它
//   ui       [键, 参数]：日文、英文界面按键换（i18n.js 的 say('selfcheck', ui, message)，文字在 i18n/ja.js、en.js 的 selfcheck.*）
import { buildScene } from './scene.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const closeTo = (a, b, rel = 1e-3) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(b));
const fmt4 = (x) => +x.toFixed(4);
const toCmd = (s) => s.replace(/√\(/g, 'sqrt(').replace(/π/g, 'pi').replace(/·/g, '*').replace(/\s+/g, ' ').trim();
// 用引擎自己算一个式子（verify.mjs 的 valueOf）
const valueOf = (expr) => {
  try {
    const sc = buildScene([`v = ${toCmd(expr)}`], {});
    const v = sc.objects.find((o) => o.name === 'v')?.value;
    return sc.errors.length === 0 && typeof v === 'number' && Number.isFinite(v) ? v : NaN;
  } catch { return NaN; }
};
// 模型写的文字里的数：−、²、³、√3、· 换成引擎认得的写法再算；带字母的不算
const plainNum = (s) => toCmd(String(s).replace(/[−–]/g, '-').replace(/²/g, '^2').replace(/³/g, '^3').replace(/√\s*(\d+(?:\.\d+)?)/g, 'sqrt($1)'));
const numOf = (s) => (/[A-Za-z]/.test(String(s).replace(/sqrt|pi|√|π/g, '')) ? NaN : valueOf(plainNum(s)));
const yOn = (v, x) => ((v.a == null || x >= v.a) && (v.b == null || x <= v.b) ? v.f(x) : NaN);
const funcsOf = (scene) => scene.objects.filter((o) => o.value?.T === 'function' && !o.tags?.has('hidden')).map((o) => o.value);
// 公式（$…$、\(…\) 等，和 markdown.js 的 splitMath 一致）里的花括号是 LaTeX，不算模板
const MATH = /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$[^$]+\$/g;

const issue = (id, target, message, ui, line) => (Number.isInteger(line) && line >= 0 ? { id, target, line, message, ui } : { id, target, message, ui });
const lineOf = (o) => (Number.isInteger(o?.lineNo) && o.lineNo >= 0 ? o.lineNo : undefined);
const lineWith = (commands, needle) => { const i = commands.findIndex((c) => String(c).includes(needle)); return i >= 0 ? i : undefined; };

// 命令里引号中的 {…}（公式 $…$ 里的不算）
function quotedTemplateParts(src) {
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

// 1. 文字和标签里的 {…} 算出来是空的、是“—”（没有值）或 NaN：画面上就是“新图像：y = ”“最大值 —”。
//    把每个 {…} 单独做成一个 Text 再建一次图，用引擎自己的模板和格式化看它显示成什么。
export function emptyTemplateIssues(commands) {
  const parts = [...new Set(commands.flatMap(quotedTemplateParts))].filter((p) => p.trim() && !/["\\]/.test(p));
  if (!parts.length) return [];
  let sc;
  try { sc = buildScene([...commands, ...parts.map((p, i) => `qqchk${i} = Text("{${p}}", (0, 0))`)], {}); } catch { return []; }
  const out = [];
  parts.forEach((p, i) => {
    const t = sc.objects.find((o) => o.name === `qqchk${i}`)?.value?.text;
    if (typeof t !== 'string' || t.includes(`{${p}}`)) return; // 算不出来、原样留着花括号的，归 unresolved
    const line = lineWith(commands, `{${p}}`);
    if (!t.trim()) out.push(issue('empty', 'commands', `文字里的 {${p}} 显示成空的`, ['emptyTemplate', { expr: p }], line));
    else if (/—|NaN|Infinity|undefined/.test(t)) out.push(issue('empty', 'commands', `文字里的 {${p}} 显示成“${t}”`, ['noValue', { expr: p, shown: t }], line));
  });
  return out;
}

// 2. 图中文字里的区间左边大于右边：“值域 [23, 7]”。只看带方括号的（圆括号的 (a, b) 也可能是点）
export function reversedIntervalIssues(scene) {
  const out = [];
  for (const o of scene.objects) {
    const t = o.value?.T === 'text' ? String(o.value.text).replace(MATH, ' ') : '';
    for (const m of t.matchAll(/([[(])\s*≈?\s*(-?\d+(?:\.\d+)?)\s*,\s*≈?\s*(-?\d+(?:\.\d+)?)\s*([\])])/g)) {
      if (m[1] !== '[' && m[4] !== ']') continue;
      if (Number(m[2]) > Number(m[3])) out.push(issue('interval', 'commands', `文字里的区间 ${m[0]} 左边大于右边`, ['reversedInterval', { text: m[0] }], lineOf(o)));
    }
  }
  return out;
}

// 3. 标成“最高点 / 最大值 / 极大值”“最低点 / 最小值 / 极小值”“顶点 / 零点 / 切点”的点要在函数图像上，
//    最值点还要真是极值（左右两边都不更高 / 更低）。图里没有函数，或者点在别的曲线（圆、隐式曲线……）上的，不查。
//    题目问的是某个区间上的最值时，端点处的最值不是极值，只查在不在图像上。
const MAXW = /最高点|最大值|极大值/, MINW = /最低点|最小值|极小值/, ONW = /顶点|零点|切点/;
const isExtremum = (F, x, y, kind) => [-1, 1].every((s) => [1e-3, 1e-2].every((k) => {
  const yy = yOn(F, x + s * k * Math.max(1, Math.abs(x)));
  return !isNum(yy) || kind * (y - yy) >= -1e-9 * Math.max(1, Math.abs(y));
}));
export function specialPointIssues(scene, question = '') {
  const fs = funcsOf(scene);
  if (!fs.length) return [];
  const otherCurves = scene.objects.some((o) => ['curve', 'implicit', 'circle', 'arc', 'polygon'].includes(o.value?.T));
  const onInterval = /区间|∈\s*\[|\\in\s*\[|上的(最大|最小|值域)/.test(question);
  const out = [];
  for (const o of scene.objects) {
    const v = o.value, lab = String(o.labelText || '');
    // “分母零点”是渐近线的位置，本来就不在图像上
    if (v?.T !== 'point' || v.z !== undefined || /分母/.test(lab) || !(MAXW.test(lab) || MINW.test(lab) || ONW.test(lab))) continue;
    const at = { label: lab, x: fmt4(v.x), y: fmt4(v.y) };
    const on = fs.filter((F) => { const y = yOn(F, v.x); return isNum(y) && closeTo(y, v.y); });
    if (!on.length) {
      if (!otherCurves) out.push(issue('special', 'commands', `标成“${lab}”的点 (${at.x}, ${at.y}) 不在函数图像上`, ['specialOffGraph', at], lineOf(o)));
      continue;
    }
    if (/零点/.test(lab) && Math.abs(v.y) > 1e-3) out.push(issue('special', 'commands', `标成“${lab}”的点纵坐标不是 0`, ['zeroNotZero', { label: lab }], lineOf(o)));
    const kind = MAXW.test(lab) ? 1 : MINW.test(lab) ? -1 : 0;
    if (!kind || onInterval) continue;
    if (!on.some((F) => isExtremum(F, v.x, v.y, kind))) {
      out.push(issue('special', 'commands', `标成“${lab}”的点 (${at.x}, ${at.y}) 不是${kind > 0 ? '极大' : '极小'}值点`, ['notExtremum', { ...at, kind: kind > 0 ? 'max' : 'min' }], lineOf(o)));
    }
  }
  return out;
}

// 4. layout / insight 里写的东西要和图对得上：
//    a. 点坐标：前面有点名（A(-4, 8)）或“交点 / 顶点 / 中点 / 切点 / 焦点 / 端点 / 圆心 / 坐标”的 (a, b)，图里要有这个点；
//    b. 函数值：“f(-2) = -11”“f(-6) = 3·(-6)³ + … = -106”，等号后面每一段能算出数的，都要等于图里这个函数在该处的值。
//    只认两个都是确定的数的坐标；带字母、±、嵌套括号的都跳过（宁可少查，不可误伤）。
const POINT = /(?:(?<![A-Za-z])[A-Z][A-Za-z₀-₉0-9']{0,2}|交点|顶点|中点|切点|焦点|端点|圆心|坐标)\s*(?:为|是|[:：=])?\s*(?:\((?:[^()]|\([^()]*\))*\)\s*=\s*)?\(\s*([^,()（）]+?)\s*,\s*([^,()（）]+?)\s*\)/g;
export function textClaimIssues(scene, analysis) {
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
  const fs = funcsOf(scene);
  for (const m of text.matchAll(POINT)) {
    if (/±|[A-Za-z]/.test((m[1] + m[2]).replace(/sqrt|pi/g, ''))) continue;
    const x = numOf(m[1]), y = numOf(m[2]);
    if (!isNum(x) || !isNum(y)) continue;
    if (pts.some((p) => closeTo(p.x, x, 0.01) && closeTo(p.y, y, 0.01))) continue;
    // 写的是函数图像的顶点 / 最高点 / 最低点，而且确实是图里某个函数的极值点：只是没画这个点，不算写错
    if (/顶点|最高点|最低点/.test(m[0]) && fs.some((F) => { const fy = yOn(F, x); return isNum(fy) && closeTo(fy, y, 0.01) && (isExtremum(F, x, fy, 1) || isExtremum(F, x, fy, -1)); })) continue;
    out.push(issue('textPoint', 'text', `文字里写的 ${m[0].trim()} 图里没有这个点`, ['textPointMissing', { text: m[0].trim() }]));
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
      if (isNum(val) && !closeTo(val, y, 0.01)) {
        out.push(issue('textFn', 'text', `文字里写的 ${m[1]}(${m[2].trim()}) = ${seg.trim()}，图里的函数值是 ${fmt4(y)}`,
          ['textFnValue', { f: m[1], x: m[2].trim(), written: seg.trim(), actual: fmt4(y) }]));
        break;
      }
    }
  }
  return out;
}

// 5. 图中文字写“d = {Distance(P, H)}”“AB = {Distance(A, B)}”时，layout / insight 里同名的量（“d = |5·6-6+1|/√26 = 4.798”）
//    每一段能算出数的，都要等于图里算出来的值。有滑块的图不比（值会跟着拖动变）。
export function namedValueIssues(commands, analysis) {
  const text = [analysis?.layout, analysis?.insight].filter(Boolean).join('；').replace(/[−–]/g, '-').replace(/\[/g, '(').replace(/\]/g, ')');
  if (!text) return [];
  const named = [];
  for (const [line, src] of commands.entries()) for (const m of String(src).matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
    // 名字是一个词（d、AB、S1）或者 |AB| 这样的模；“|u + (-2)v|”这种带运算的不算名字
    for (const n of m[1].matchAll(/(?<![A-Za-z0-9_)|])(\|[A-Za-z]{1,3}\||[A-Za-z][A-Za-z0-9_']{0,2})\s*[=≈]\s*\{([^{}]+)\}/g)) named.push({ name: n[1], expr: n[2], line });
  }
  if (!named.length) return [];
  let sc;
  try { sc = buildScene([...commands, ...named.map((n, i) => `qqval${i} = ${n.expr}`)], {}); } catch { return []; }
  if (sc.objects.some((o) => o.role === 'slider')) return [];
  const out = [];
  named.forEach((n, i) => {
    const val = sc.objects.find((o) => o.name === `qqval${i}`)?.value;
    if (!isNum(val)) return;
    const esc = n.name.replace(/[|]/g, '\\|');
    for (const m of text.matchAll(new RegExp(String.raw`(?<![A-Za-z0-9_|])${esc}(?![A-Za-z0-9_'(])\s*=([^，,；;。、\n]+)`, 'g'))) {
      for (const seg of m[1].split('=')) {
        const v = numOf(seg.replace(/由程序.*$/, '').trim());
        if (isNum(v) && !closeTo(v, val, 0.01)) {
          out.push(issue('named', 'text', `文字里写的 ${n.name} = ${seg.trim()}，图里算出来是 ${fmt4(val)}`,
            ['namedValue', { name: n.name, written: seg.trim(), actual: fmt4(val) }], n.line));
          return;
        }
      }
    }
  });
  return out;
}

// 6. 退化：画出来的线段长度为 0，多边形有两个顶点重合
export function degenerateIssues(scene) {
  const out = [];
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
  for (const o of scene.objects) {
    const v = o.value;
    if (o.tags?.has('hidden') || !v) continue;
    if (v.T === 'line' && v.kind === 'segment' && d(v.p, v.q) < 1e-9 * Math.max(1, Math.abs(v.p.x), Math.abs(v.p.y))) {
      out.push(issue('degenerate', 'commands', `线段 ${o.name} 长度为 0`, ['zeroSegment', { name: o.name }], lineOf(o)));
    }
    if (v.T === 'polygon') {
      for (let i = 0; i < v.pts.length; i++) for (let j = i + 1; j < v.pts.length; j++) {
        if (d(v.pts[i], v.pts[j]) < 1e-9 * Math.max(1, Math.abs(v.pts[i].x), Math.abs(v.pts[i].y))) {
          out.push(issue('degenerate', 'commands', `多边形 ${o.name} 有两个顶点重合`, ['polygonDup', { name: o.name }], lineOf(o)));
          i = v.pts.length;
          break;
        }
      }
    }
  }
  return out;
}

// 7. 题目给的符号条件：“A 为横坐标为正的交点”“B 的纵坐标为负”，图里同名的点要满足
export function signIssues(scene, question) {
  const q = String(question || '').replace(/\$/g, ' ');
  const out = [];
  for (const m of q.matchAll(/(?<![A-Za-z])([A-Z])\s*(?:为|是)?\s*(?:的)?\s*(横|纵)坐标为(正|负)/g)) {
    const o = scene.objects.find((x) => x.name === m[1] && x.value?.T === 'point');
    if (!o) continue;
    const c = m[2] === '横' ? o.value.x : o.value.y;
    if (m[3] === '正' ? !(c > 0) : !(c < 0)) {
      out.push(issue('sign', 'commands', `题目要 ${m[1]} 的${m[2]}坐标为${m[3]}，图里是 ${fmt4(c)}`,
        ['signWrong', { name: m[1], axis: m[2] === '横' ? 'x' : 'y', sign: m[3] === '正' ? 'pos' : 'neg', value: fmt4(c) }], lineOf(o)));
    }
  }
  return out;
}

// 8. 文字和标签里的 {…} 没算出来（引用了不存在的名字或函数），画面上原样显示花括号（verify.mjs 的 unresolvedText）
export function unresolvedIssues(scene) {
  const out = [];
  for (const o of scene.objects) {
    for (const s of [o.value?.T === 'text' ? o.value.text : null, o.labelText]) {
      if (s && /\{[^{}]*\}/.test(String(s).replace(MATH, ' '))) {
        out.push(issue('unresolved', 'commands', `文字里的 {…} 没有算出来，画面上原样显示“${s}”`, ['unresolved', { text: String(s) }], lineOf(o)));
      }
    }
  }
  return out;
}

/**
 * 自查一遍作图结果。
 * @param {object} p
 * @param {string} p.question   题目文字（识别后的）
 * @param {object} p.analysis   parseAnalysis 的结果（用 commands、layout、insight）
 * @param {object} p.scene      建好的图（evaluateCommands 的 scene，含程序补画的部分）
 * @param {object} [p.options]  { unresolved: false }：“{…} 没算出来”算不算问题
 * @returns {object[]} 问题清单，顺序和 verify.mjs 的 flaws 一样（图上的在前、说明的在后，最后是 unresolved）
 */
export function selfcheck({ question = '', analysis, scene, options = {} }) {
  const commands = analysis?.commands || [];
  return [
    ...emptyTemplateIssues(commands),
    ...reversedIntervalIssues(scene),
    ...specialPointIssues(scene, question),
    ...textClaimIssues(scene, analysis),
    ...namedValueIssues(commands, analysis),
    ...degenerateIssues(scene),
    ...signIssues(scene, question),
    ...(options.unresolved ? unresolvedIssues(scene) : []),
  ];
}

/** 发给模型的一段话（修正时和命令报错放在一起；只放 target 为 commands 的） */
export function describeForRepair(issues) {
  const cmd = issues.filter((i) => i.target === 'commands');
  if (!cmd.length) return [];
  return cmd.map((i) => (Number.isInteger(i.line) ? `第 ${i.line + 1} 行：${i.message}` : i.message));
}
