// 不依赖答案的“所求有没有算”：四个信号（leader 2026-12-03 17:50 任务二第 2 条）。
// 量法和结果见 analyze.mjs 的“所求有没有算”一节、docs/self-evolve.md 2.5。只依赖 public/lib 里的引擎，
// 将来要进 App 时可以原样挪过去（现在 App 没用它们）。
//   1 noComputed：图里没有任何程序算出的量（keynums.mjs 的关键数为空），而题目是在求东西
//   2 noResult：没有任何对象标了 #result
//   3 constResult：标了 #result 的数或点是直接写的（定义单独拿出来、在空白的图里也算得出，即不依赖别的对象）
//   3′ constOwn：3 里面，定义里还写了不在题目里的数（也不是 0、±1、±2）的。任务四约定草稿（docs/v6-contract.md 0.1）
//      允许“输入是题目给的数”的式子（如 S = 4*pi*3^2，3 是题目给的），这一种按 3 会报、按 3′ 不报。看过 3 的误伤以后才加的变体
//   4 ownText：图中文字（Text 和标签里 {…} 外面的部分）、layout、insight 里有模型自己写的数
//      （不在题目里，也不是 0、±1、±2；和分析三、keynums.mjs 的口径一样）
//   cmdOwn（12-04 加，leader 第 40 条“命令里的数”，口径丁）：命令里写了不在题目里的数。取命令里引号外的数和引号里 {…} 里的数，
//      去掉摆位置、作图范围、数值起点的参数（Text 的位置、Function 的定义域、Slider 的参数、Root 和 Extremum 第 2 个起的参数、
//      Intersect 第 3 个参数）和写了 #expr 的行（式子类答案的数由 C5 的逐点对照查）；名字里的数字（a6、x1、log10）、#标记不算；
//      “有信息的数”和上面同一口径。报出来不直接判不合约定：写的人在 note 里写明是哪条公式的算合，没写的算不合（要人看 note）。
//      量法和结果见 train/evolve/cmdnums.mjs、docs/team/report-2-evolve.md“第 36 条”。只多返回 cmdOwn、cmdNums 两个字段，
//      原有的字段一个不变；SIGNALS（分析表用的）没加它。
import { buildScene } from '../../../public/lib/scene.js';
import { restoreEscapes } from '../../../public/lib/expr.js';
import { normalizeProblemText } from '../../../public/lib/constraints.js';
import { questionNumbers, near, templateParts } from './keynums.mjs';

const NUM_RE = /-?\d+(?:\.\d+)?/g;
const numsIn = (s) => [...String(s ?? '').matchAll(NUM_RE)].map((m) => Number(m[0])).filter(Number.isFinite);

/** 题目是不是在求东西（数、点、方程、范围、选哪一项……）。只要证明、不求别的题不算。 */
export function asksValue(question) {
  const q = normalizeProblemText(question);
  if (!/证明|求证/.test(q)) return true;
  return /求(?!证)|多少|范围|最大|最小|[（(]\s*[)）]|_{2,}|[?？]/.test(q);
}

// 和 scene.js 的 extractTags、LHS_RE、「A(2, 3)」短写一致：取出一行命令等号右边的定义（去掉 #标记 和末尾的标签）
const LHS_RE = /^([A-Za-z_Ͱ-Ͽ][A-Za-z0-9_Ͱ-Ͽ]*'*)\s*(?:\(\s*([a-z](?:\s*,\s*[a-z])*)\s*\))?\s*(=|:)(?!=)\s*/;
function cutTags(src) {
  let inStr = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === '“' || c === '”') inStr = !inStr;
    if (c === '#' && !inStr) return src.slice(0, i).trim();
  }
  return src;
}
export function definitionOf(src) {
  let s = cutTags(restoreEscapes(String(src)).trim());
  const short = /^([A-Z][A-Za-z0-9_]*'*)\s*(\(.*\))\s*((["“].*)?)$/.exec(s);
  if (short && short[2].includes(',') && !short[2].includes('=')) s = `${short[1]} = ${short[2]}`;
  const m = LHS_RE.exec(s);
  if (!m || m[2]) return null; // 没有名字，或者是函数定义 f(x) = …
  return s.slice(m[0].length).replace(/\s*["“][\s\S]*$/, '').trim() || null;
}

/** 这个对象的定义单独拿出来，在空白的图里也算得出（只有常数，不依赖别的对象） */
export function standsAlone(o) {
  if (o.role === 'slider') return true;
  const rhs = definitionOf(o.src);
  if (!rhs) return false;
  try {
    const sc = buildScene([`qqalone = ${rhs}`], {});
    const x = sc.objects.find((q) => q.name === 'qqalone');
    return !sc.errors.length && !!x && x.value !== null && x.value !== undefined;
  } catch { return false; }
}

const isNumOrPoint = (o) => typeof o.value === 'number' || o.value?.T === 'point';

// ---------- 命令里的数（cmdOwn） ----------
const LETTER = /[A-Za-zͰ-Ͽ]/;
const CMD_NUM_RE = /(?<![A-Za-z_Ͱ-Ͽ\d.])(?:\d+(?:\.\d+)?|\.\d+)/g; // 名字里的数字（a6、x1、log10）前面是字母，不算

/** 一行命令拆成：引号外的代码（# 标记以前）、引号里的文字。引号的认法和 scene.js 的 extractTags 一样（" “ ” 都当开关） */
export function splitLine(line) {
  const s = restoreEscapes(String(line)).trim();
  let code = '', cur = null;
  const strs = [];
  for (const c of s) {
    if (c === '"' || c === '“' || c === '”') {
      if (cur === null) cur = ''; else { strs.push(cur); cur = null; }
      code += ' ';
      continue;
    }
    if (cur !== null) { cur += c; continue; }
    if (c === '#') break;
    code += c;
  }
  if (cur !== null) strs.push(cur);
  return { s, code, strs };
}

/** 一段代码里的数：{ tok, v, glued（后面直接跟字母，如 5x、2pi）, pos } */
function numbersOf(code) {
  const out = [];
  for (const m of code.matchAll(CMD_NUM_RE)) {
    const next = code.slice(m.index + m[0].length);
    const sci = /^[eE][-+]?\d/.test(next);
    out.push({ tok: m[0], v: Number(m[0]), glued: !sci && LETTER.test(next[0] || ''), pos: m.index });
  }
  return out;
}

// 这些命令的这几个参数是摆位置、作图范围、数值起点，不是所求的算式（从第几个参数起，从 0 数）
const LAYOUT_ARGS = { Text: 1, Function: 1, Slider: 0, Root: 1, Extremum: 1, Intersect: 2 };
/** 代码里属于上面那些参数的字符区间 [起, 止) */
function layoutSpans(code) {
  const spans = [];
  for (const m of code.matchAll(/(?<![A-Za-z0-9_])([A-Z][A-Za-z]*)\s*\(/g)) {
    const from = LAYOUT_ARGS[m[1]];
    if (from === undefined) continue;
    let depth = 1, arg = 0, start = m.index + m[0].length;
    for (let i = start; i < code.length && depth; i++) {
      const ch = code[i];
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') { depth--; if (!depth && arg >= from) spans.push([start, i]); }
      else if (ch === ',' && depth === 1) { if (arg >= from) spans.push([start, i]); arg++; start = i + 1; }
    }
  }
  return spans;
}

/**
 * 一行命令里模型写的数：引号外的代码，加上引号里 {…} 的部分（$…$ 里的花括号不算，和 keynums.mjs 一样）。
 * 每个数：tok、v、glued、where（'命令' 或 '文字{…}'）、layout（在摆位置、作图范围、数值起点的参数里）、expr（这一行写了 #expr）、
 * nth（同一行里第几次出现这个写法）
 */
export function lineNumbers(line) {
  const { code, strs } = splitLine(line);
  const spans = layoutSpans(code);
  const expr = /#\s*expr\b/.test(String(line));
  const toks = numbersOf(code).map((t) => ({ ...t, where: '命令', layout: spans.some(([a, b]) => t.pos >= a && t.pos < b), expr }));
  for (const s of strs) for (const p of templateParts(s).parts) toks.push(...numbersOf(p).map((t) => ({ ...t, where: '文字{…}', layout: false, expr })));
  const seen = new Map();
  return toks.map((t) => { const n = (seen.get(t.tok) || 0) + 1; seen.set(t.tok, n); return { ...t, nth: n }; });
}

/** 口径丁报出的数：[{ line（从 1 数）, tok, where }]；informative 是“有信息的数”的判断。commands 不是数组时当没有命令（原来的信号不读它，这里也不能因为它报错） */
export function commandNumbers(commands, informative) {
  const out = [];
  (Array.isArray(commands) ? commands : []).forEach((line, i) => {
    for (const t of lineNumbers(line)) if (!t.layout && !t.expr && informative(t.v)) out.push({ line: i + 1, tok: t.tok, where: t.where });
  });
  return out;
}

/**
 * @param {{ question: string, analysis: object, scene: object, keys: { computed: number[], literal: number[] } }} x
 *   keys 是 keynums.mjs 的 keyNumbers(commands, scene, question)
 */
export function askedSignals({ question, analysis, scene, keys }) {
  const given = questionNumbers(question);
  const informative = (v) => Number.isFinite(v) && !(Number.isInteger(v) && Math.abs(v) <= 2) && !given.some((g) => near(Math.abs(v), g));
  const results = scene.objects.filter((o) => o.tags?.has('result') && !o.broken);
  const constant = results.filter((o) => isNumOrPoint(o) && standsAlone(o));
  const constantOwn = constant.filter((o) => o.role === 'slider' || numsIn(definitionOf(o.src)).some(informative));
  const textOwn = [analysis.layout, analysis.insight].flatMap(numsIn).filter(informative);
  const asks = asksValue(question);
  const cmdNums = commandNumbers(analysis.commands, informative);
  return {
    asks,
    noComputed: asks && !(keys.computed || []).length,
    noResult: !results.length,
    constResult: constant.length > 0,
    constOwn: constantOwn.length > 0,
    ownText: (keys.literal || []).length + textOwn.length > 0,
    results: results.length,
    constant: constant.map((o) => o.name),
    ownFigure: (keys.literal || []).length, ownLayout: textOwn.length,
    cmdOwn: cmdNums.length > 0,
    cmdNums,
  };
}

export const SIGNALS = [
  ['noComputed', '1 图里没有程序算出的量'],
  ['noResult', '2 没有任何 #result'],
  ['constResult', '3 #result 是直接写的数'],
  ['ownText', '4 文字里有模型自己写的数'],
];
