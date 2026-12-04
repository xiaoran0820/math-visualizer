// 第二档多语言：把模型写的题意分析（title、knowns、goal、layout、insight）和图上的文字标签翻成界面语言。
// 作图、核对、修正全程用模型写的中文原文（微调模型是用中文训练的，评测数字也建立在中文上），
// 画完以后另外调一次模型只做翻译，所以作图准确率不受影响。翻译出来的文字每一处都要过这几道检查，不过就退回中文：
//   1. 原文的数学式 $…$ 原样保留（空白不计；$DE$ 这样很短的可以去掉 $；给原文没加 $ 的式子加上 $ 也行，但内容要能在原文里找到）；
//   2. 原文里的数字一个不少（x² 和 x^2 算同样的数字；英文写成 five、first 也算）；
//   3. 标签里的实时表达式 {…}（例如 {Distance(D, E)}）先换成 ⟦1⟧ ⟦2⟧ 送去翻译，回来时每个占位符恰好出现一次、
//      在不在公式里和原文一样（公式里的 {…} 不会被计算）、也没有多出花括号（多出的 {…} 会被当成表达式去算）才填回；
//   4. 译文确实是目标语言：模型（尤其手机上的 2B）常把整句中文照抄下来、中日混杂，或者在英文里夹汉字（见 checkLang）。
// 模型写 LaTeX 时常不给反斜杠加转义（\triangle 被 JSON 读成制表符），解析前先修正（见 parseTranslation）。
// 标签只改文字本身，坐标和命令不变，所以换上译文后图形、核对结果都和原来一样（有测试逐条比对）。
import { restoreEscapes, collapseMathBackslashes } from './expr.js';

export const TRANSLATE_FIELDS = ['title', 'knowns', 'goal', 'layout', 'insight'];
const CJK = /[぀-ヿ㐀-鿿豈-﫿]/;
export const hasCjk = (s) => CJK.test(String(s ?? ''));

// ---------------- 命令里的文字 ----------------
// 字符串字面量 "…" 或 “…”，规则和 expr.js 的词法一致：\" 和 \\ 是转义；“ 开头的可以用 ” 或 " 结束
function stringSpans(line) {
  const spans = [];
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (c !== '"' && c !== '“') { i++; continue; }
    const close = c === '"' ? '"' : '”';
    let j = i + 1, s = '';
    while (j < line.length && line[j] !== close && !(close === '”' && line[j] === '"')) {
      if (line[j] === '\\' && j + 1 < line.length && (line[j + 1] === '"' || line[j + 1] === '\\')) { s += line[j + 1]; j += 2; continue; }
      s += line[j++];
    }
    if (j >= line.length) break; // 没有结束引号：引擎会报错，这里不动它
    spans.push({ start: i, end: j + 1, text: s });
    i = j + 1;
  }
  return spans;
}

// Table(…)、Row(…) 里不带引号的格子（和 scene.js 的 splitCells 切法一致：括号、引号里的逗号不算）
function cellSpans(line) {
  const m = /^(\s*(?:[A-Za-z_]\w*'*\s*=\s*)?)(Row|Table)\s*\(/.exec(line);
  if (!m) return [];
  const open = m[0].length; // “(” 后面
  let close = -1, depth = 0, quote = null;
  for (let k = open; k < line.length; k++) {
    const ch = line[k];
    if (quote) { if (ch === quote || (quote === '“' && ch === '”')) quote = null; continue; }
    if (ch === '"' || ch === '“') { quote = ch; continue; }
    if ('([{（'.includes(ch)) depth++;
    else if (')]}）'.includes(ch)) { if (depth === 0) { close = k; break; } depth--; }
  }
  if (close < 0) return [];
  const spans = [];
  let start = open;
  depth = 0; quote = null;
  const push = (end) => {
    const raw = line.slice(start, end);
    const lead = raw.length - raw.trimStart().length, trail = raw.length - raw.trimEnd().length;
    const s = start + lead, e = end - trail;
    const text = line.slice(s, e);
    // 带引号的格子（整格或其中一段）由 stringSpans 处理，这里跳过，免得两处范围重叠
    if (text && !/["“”]/.test(text)) spans.push({ start: s, end: e, text });
  };
  for (let k = open; k < close; k++) {
    const ch = line[k];
    if (quote) { if (ch === quote || (quote === '“' && ch === '”')) quote = null; continue; }
    if (ch === '"' || ch === '“') { quote = ch; continue; }
    if ('([{（'.includes(ch)) depth++;
    else if (')]}）'.includes(ch)) depth = Math.max(0, depth - 1);
    else if ((ch === ',' || ch === '，') && depth === 0) { push(k); start = k + 1; }
  }
  push(close);
  return spans;
}

/**
 * 命令里要翻译的文字：带汉字或假名的字符串字面量（点的标签、Text、Brace），以及表格里带汉字的格子。
 * @returns {Array<{ line: number, start: number, end: number, text: string, kind: 'str'|'cell' }>}
 */
export function labelSlots(commands) {
  const slots = [];
  (commands || []).forEach((raw, line) => {
    const s = String(raw);
    for (const sp of stringSpans(s)) if (hasCjk(sp.text)) slots.push({ line, ...sp, kind: 'str' });
    for (const sp of cellSpans(s)) if (hasCjk(sp.text)) slots.push({ line, ...sp, kind: 'cell' });
  });
  return slots;
}

const quote = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

// 把译文填回命令：texts[i] 对应 slots[i]；null 表示保留原文。格子写成带引号的文字（译文里可能有逗号）
export function applyLabels(commands, slots, texts) {
  const out = (commands || []).map(String);
  const byLine = new Map();
  slots.forEach((sl, i) => { if (typeof texts[i] === 'string') (byLine.get(sl.line) || byLine.set(sl.line, []).get(sl.line)).push([sl, texts[i]]); });
  for (const [line, list] of byLine) {
    let s = out[line];
    for (const [sl, text] of list.sort((a, b) => b[0].start - a[0].start)) s = s.slice(0, sl.start) + quote(text) + s.slice(sl.end);
    out[line] = s;
  }
  return out;
}

// ---------------- 保护公式和实时表达式 ----------------
// {…}（可以嵌套）换成 ⟦1⟧、⟦2⟧…
export function protect(text) {
  const tokens = [];
  let out = '', depth = 0, cur = '';
  for (const ch of String(text)) {
    if (depth === 0) {
      if (ch === '{') { depth = 1; cur = '{'; } else out += ch;
      continue;
    }
    cur += ch;
    if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) { tokens.push(cur); out += `⟦${tokens.length}⟧`; cur = ''; }
  }
  if (depth > 0) out += cur; // 括号没配对：原样留着
  return { text: out, tokens };
}

// 占位符恰好各出现一次才填回，否则返回 null（这条标签保留原文）
export function restore(text, tokens) {
  const found = [...String(text).matchAll(/⟦(\d+)⟧/g)].map((m) => Number(m[1]));
  if (found.length !== tokens.length || tokens.some((_, i) => found.filter((k) => k === i + 1).length !== 1)) return null;
  return String(text).replace(/⟦(\d+)⟧/g, (m, k) => tokens[Number(k) - 1]);
}

const braces = (s) => (String(s).match(/[{}]/g) || []).join('');
const MATH = /\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g;
const mathRaw = (s) => [...String(s ?? '').matchAll(MATH)].map((m) => m[0]);
// 公式和占位符以外的文字
const prose = (s) => String(s ?? '').replace(MATH, ' ').replace(/⟦\d+⟧/g, ' ');
// 上标、下标写成 ^、_，全角数字换成半角（模型常把 x² 写成 x^2；5² 不能当成 52）
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', SUB = '₀₁₂₃₄₅₆₇₈₉';
const scripts = (s) => String(s ?? '')
  .replace(/[⁰¹²³⁴-⁹]/g, (c) => `^${SUP.indexOf(c)}`)
  .replace(/[₀-₉]/g, (c) => `_${SUB.indexOf(c)}`)
  .replace(/ₙ/g, '_n')
  .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
// 英文里写成单词的小数字（five、first）按数字算：英文习惯这样写，意思不变
const EN_NUMBER = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const numbers = (s) => (scripts(s).replace(/\b[A-Za-z]+\b/g, (w) => (Object.hasOwn(EN_NUMBER, w.toLowerCase()) ? ` ${EN_NUMBER[w.toLowerCase()]} ` : w))
  .match(/\d+(?:\.\d+)?/g) || []).sort();

// 式子比较用的写法：去掉 $、空白、括号和下标符号，常见的 LaTeX 命令换成符号
// （x² 和 $x^2$、√(5²-3²) 和 $\sqrt{5^2-3^2}$、y4 和 $y_4$、pi/2 和 $\frac{\pi}{2}$ 都算一样）
const TEX_SYMBOL = {
  sqrt: '√', perp: '⊥', bot: '⊥', cdot: '·', times: '×', div: '÷', le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥', ne: '≠', neq: '≠',
  pi: 'π', theta: 'θ', alpha: 'α', beta: 'β', gamma: 'γ', omega: 'ω', lambda: 'λ', mu: 'μ', sigma: 'σ', varphi: 'φ', phi: 'φ', Delta: 'Δ', delta: 'δ',
  angle: '∠', triangle: '△', odot: '⊙', infty: '∞', pm: '±', circ: '°', parallel: '∥', sim: '∼', cong: '≅', in: '∈', to: '→', rightarrow: '→', Rightarrow: '⇒', cdots: '⋯', ldots: '…',
  log: 'log', ln: 'ln', sin: 'sin', cos: 'cos', tan: 'tan', max: 'max', min: 'min', lim: 'lim',
};
const TEX_WRAP = /\\(?:text|textrm|textbf|mathrm|mathbf|mathit|operatorname|boxed|displaystyle)\s*\{([^{}]*)\}/g;
function mathKey(s) {
  let t = scripts(String(s).replace(/\$/g, ''));
  for (let k = 0; k < 3; k++) t = t.replace(TEX_WRAP, '$1').replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2');
  t = t.replace(/\\([A-Za-z]+)/g, (m, name) => (Object.hasOwn(TEX_SYMBOL, name) ? TEX_SYMBOL[name] : '')).replace(/\\[,;:! ]/g, '');
  return t.replace(/\^°/g, '°').replace(/−/g, '-').replace(/\bpi\b/g, 'π').replace(/[\s{}()（）_]/g, '');
}

// 公式保住了没有：原文的每个 $…$ 在译文里都要原样出现（空白不计），只有三种例外——
//   原文很短的式子（$DE$、$1$）译文去掉了 $，这几个字母、数字还在；
//   原文一个公式里的并列项（$h, k$）译文拆成了几个公式（$h$ and $k$）；
//   译文给原文没加 $ 的式子加上了 $（x^2-2x-3=0 → $x^2-2x-3=0$），加上的式子要能在原文的文字里找到。
function mathKept(src, dst) {
  // 原文（模型作图时写的说明）在应用里已经由 parseAnalysis 修过反斜杠；比较前按同一套规则再修一遍，
  // 直接读存下的模型输出时（评测、测试）也一样，免得好译文因为原文的转义问题被挡
  const key = (m) => collapseMathBackslashes(restoreEscapes(m)).replace(/\s+/g, '');
  const extra = mathRaw(dst);
  const missing = [];
  for (const m of mathRaw(src)) {
    const i = extra.findIndex((x) => key(x) === key(m));
    if (i >= 0) extra.splice(i, 1); else missing.push(m);
  }
  let rest = prose(dst);
  for (const m of missing) {
    const inner = m.replace(/^\$+|\$+$/g, '').trim();
    if (/^[A-Za-z0-9]{1,3}$/.test(inner)) {
      const re = new RegExp(`(^|[^A-Za-z0-9])${inner}(?![A-Za-z0-9])`);
      if (!re.test(rest)) return false;
      rest = rest.replace(re, '$1 ');
      continue;
    }
    // 原文一个公式里的并列项（$h, k$、$f(x), g(x)$）译文拆成了几个公式：每一项都要在
    const items = inner.split(/\s*[,，]\s*/);
    if (items.length < 2) return false;
    for (const it of items) {
      const i = extra.findIndex((x) => key(x) === key(`$${it}$`));
      if (i < 0) return false;
      extra.splice(i, 1);
    }
  }
  const srcText = mathKey(String(src ?? '').replace(MATH, ' ')); // 保留占位符：标签里加上 $ 的式子可能带着它
  return extra.every((m) => { const k = mathKey(m); return !!k && srcText.includes(k); });
}

// 每个占位符在不在公式里：标签里公式中的 {…} 不会被计算，所以译文不能把占位符挪进或挪出公式
function placesInMath(text) {
  const s = String(text);
  const spans = [...s.matchAll(MATH)].map((m) => [m.index, m.index + m[0].length]);
  return [...s.matchAll(/⟦(\d+)⟧/g)].map((m) => `${m[1]}:${spans.some(([a, b]) => m.index > a && m.index < b)}`).sort().join(',');
}

// 译文是否保住了原文的数学式和数字（返回不通过的原因，通过时返回空字符串）
export function checkKeeps(src, dst) {
  if (typeof dst !== 'string' || !dst.trim()) return 'empty';
  if (!mathKept(src, dst)) return 'math';
  const nb = numbers(dst);
  for (const n of numbers(src)) { const i = nb.indexOf(n); if (i < 0) return 'number'; nb.splice(i, 1); }
  return '';
}

// ---------------- 译文是不是目标语言 ----------------
// 公式（$…$）和占位符以外的文字：
//   en：不能有汉字、假名；
//   ja：不能有日文里不用的简体字（线、对、边…）和中文语序的“求 X”；原文有 6 个以上汉字时译文要有假名（整句照抄的中文挡在这里）；
//       不能多出原文没有的英文单词（4 个字母以上，例如“三角形の median”）。
const SIMPLIFIED_ONLY = /[这们时为个说对图题设该则过还应须项现际结论线顶边积长离圆两关后间轴标纵证么样从动运变换联组值级计认识读种类宽极单调递增减导统频红蓝绿黑带于是并让给哪吗呢无发开处绝质满范围实问步骤观规韦达椭抛缩转补邻锐钝锥棱渐总归]/;
// 中文的“求 X”（日文是“X を求める”，“求”后面跟着送假名）
const CHINESE_QIU = /(^|[。；;：:、，,\s])求(?=[\s$（(]|[㐀-鿿])/;
const HAN = /[㐀-鿿豈-﫿]/g;
export function checkLang(src, dst, lang) {
  const p = prose(dst);
  if (lang === 'en') return CJK.test(p) ? 'lang' : '';
  if (lang !== 'ja') return '';
  if (SIMPLIFIED_ONLY.test(p) || CHINESE_QIU.test(p)) return 'lang';
  if ((prose(src).match(HAN) || []).length >= 6 && !/[ぁ-ヿ]/.test(p)) return 'lang';
  const known = new Set((prose(src).match(/[A-Za-z]{4,}/g) || []).map((w) => w.toLowerCase()));
  return (p.match(/[A-Za-z]{4,}/g) || []).some((w) => !known.has(w.toLowerCase())) ? 'lang' : '';
}

// 英文译文里残留的全角标点换成英文标点；公式只修多余的反斜杠（\\sin 会显示成换行加 sin，见 collapseMathBackslashes）
const FULL_WIDTH = { '，': ', ', '、': ', ', '；': '; ', '：': ': ', '。': '. ', '！': '! ', '？': '? ', '（': ' (', '）': ') ' };
function polish(s, lang) {
  if (typeof s !== 'string') return s;
  return s.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]*\$)/)
    .map((part, i) => (i % 2 ? collapseMathBackslashes(part) : lang !== 'en' ? part
      : part.replace(/[，、；：。！？（）]/g, (c) => FULL_WIDTH[c]).replace(/[ \t]{2,}/g, ' ').replace(/ +([,.;:!?)])/g, '$1').replace(/\( +/g, '(')))
    .join('').trim();
}

// ---------------- 解析模型的输出 ----------------
// 模型常把 LaTeX 的反斜杠直接写进 JSON 字符串（\triangle、\frac、\sqrt），没有写成 \\：
// \t \f \b \r 会被当成控制字符（译文里出现“	riangle”），\s \p 之类会让整段 JSON 解析失败。解析前先改回字面的反斜杠。
const LATEX_AFTER_N = /^n(?:abla|eq|e|ot|otin|u|i|eg|mid|leq|geq|parallel|subseteq)(?![A-Za-z])/;
export function fixLatexEscapes(text) {
  const s = String(text ?? '');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== '\\') { out += c; continue; }
    const rest = s.slice(i + 1);
    const n = rest[0];
    if (n === '\\' || n === '"' || n === '/') { out += c + n; i++; continue; } // 本来就合法的转义
    const literal = n === undefined ? false
      : n === 'b' || n === 'f' ? true // 退格、换页不会是本意
      : n === 't' || n === 'r' ? /^.[A-Za-z]/.test(rest) // \theta、\times、\rightarrow；单独的 \t \r 照旧
      : n === 'n' ? LATEX_AFTER_N.test(rest) // \neq、\not；其余的 \n 是换行
      : n === 'u' ? !/^u[0-9a-fA-F]{4}/.test(rest) // \underline；\u4e2d 这样的照旧
      : true; // 其它字母、符号在 JSON 里都不合法
    out += literal ? '\\\\' : c;
  }
  return out;
}

// 解析翻译结果（JSON）；不是 JSON 时返回 null
export function parseTranslation(text) {
  try { return JSON.parse(fixLatexEscapes(text)); } catch { return null; }
}

// ---------------- 请求和结果 ----------------
/**
 * 准备一次翻译：只送需要翻译的东西（带汉字、假名的字段和标签）。
 * @returns {{ payload: object, slots: Array, tokens: Array<string[]>, empty: boolean }}
 */
export function buildTranslateRequest(analysis, commands) {
  const a = analysis || {};
  const payload = {};
  for (const k of TRANSLATE_FIELDS) {
    const v = a[k];
    if (Array.isArray(v) ? v.some(hasCjk) : hasCjk(v)) payload[k] = Array.isArray(v) ? v.map(String) : String(v);
  }
  const slots = labelSlots(commands);
  const tokens = [];
  if (slots.length) {
    payload.labels = slots.map((sl) => { const p = protect(sl.text); tokens.push(p.tokens); return p.text; });
  }
  return { payload, slots, tokens, empty: !Object.keys(payload).length };
}

// 输出格式：和送去的一模一样的结构，数组个数相同；长度上限按原文放宽（英文比中文长 2～3 倍）
export function translateSchema(payload) {
  const properties = {};
  const cap = (s) => Math.min(2000, Math.max(80, [...String(s)].length * 5));
  for (const [k, v] of Object.entries(payload)) {
    properties[k] = Array.isArray(v)
      ? { type: 'array', items: { type: 'string', maxLength: Math.max(...v.map(cap)) }, minItems: v.length, maxItems: v.length }
      : { type: 'string', maxLength: cap(v) };
  }
  return { type: 'object', properties, required: Object.keys(payload), additionalProperties: false };
}

/**
 * 把模型给的译文套回去。每个字段、每条标签单独检查，不通过的保留中文原文。
 * lang 是目标语言（'ja' / 'en'），用来检查译文是不是这种语言。
 * report.why 按原因计数：empty（没给）、count（数组个数不对）、math、number、lang、brace、placeholder、clash（见上面各条规则）。
 * @returns {{ analysis: object, commands: string[], report: { fields: number, fieldsKept: string[], labels: number, labelsKept: number, why: object } }}
 */
export function applyTranslation(analysis, commands, req, result, lang) {
  const a = { ...(analysis || {}) };
  const report = { fields: 0, fieldsKept: [], labels: 0, labelsKept: 0, why: {} };
  const miss = (why) => { report.why[why] = (report.why[why] || 0) + 1; };
  const judge = (src, dst) => (typeof dst !== 'string' || !dst.trim() ? 'empty' : checkKeeps(src, dst) || checkLang(src, dst, lang));
  const r = result && typeof result === 'object' ? result : {};
  for (const k of TRANSLATE_FIELDS) {
    if (!(k in req.payload)) continue;
    const src = req.payload[k];
    if (Array.isArray(src)) {
      const dst = Array.isArray(r[k]) && r[k].length === src.length ? r[k] : null;
      a[k] = src.map((s, i) => {
        report.fields++;
        const d = dst ? polish(dst[i], lang) : null;
        const why = dst ? judge(s, d) : 'count';
        if (!why) return d;
        report.fieldsKept.push(`${k}[${i}]`);
        miss(why);
        return s;
      });
    } else {
      report.fields++;
      const d = polish(r[k], lang);
      const why = judge(src, d);
      if (!why) a[k] = d;
      else { report.fieldsKept.push(k); miss(why); }
    }
  }
  let cmds = (commands || []).map(String);
  if (req.slots.length) {
    const dst = Array.isArray(r.labels) && r.labels.length === req.slots.length ? r.labels : null;
    const texts = req.slots.map((sl, i) => {
      report.labels++;
      const raw = dst && typeof dst[i] === 'string' ? dst[i] : null;
      // 标签里的 {…} 是实时表达式：译文不能多出花括号（否则会被当成表达式去算），原有的由占位符换回
      let why = !dst ? 'count' : raw === null || !raw.trim() ? 'empty' : braces(raw) !== braces(req.payload.labels[i]) ? 'brace' : '';
      const t = why ? null : restore(raw, req.tokens[i]);
      if (!why && (t === null || placesInMath(raw) !== placesInMath(req.payload.labels[i]))) why = 'placeholder';
      const one = why ? '' : polish(t.replace(/\s*[\r\n]+\s*/g, ' '), lang); // 一条命令是一行
      // 格子写成带引号的文字，里面的 { } 会被当成实时表达式，所以格子的译文不能带花括号
      if (!why) why = sl.kind === 'cell' && /[{}]/.test(one) ? 'brace' : judge(sl.text, one);
      if (!why) return one;
      report.labelsKept++;
      miss(why);
      return null;
    });
    let out = applyLabels(cmds, req.slots, texts);
    // 原本不同的命令译完变得一模一样（例如“红”“黄”都译成 red）：作图引擎会把后一条当重复跳过，表格少一行。这些行保留原文
    const groups = new Map();
    out.forEach((c, i) => { const k = c.trim(); if (k) (groups.get(k) || groups.set(k, []).get(k)).push(i); });
    const clash = new Set();
    for (const idx of groups.values()) if (new Set(idx.map((i) => cmds[i].trim())).size > 1) idx.forEach((i) => clash.add(i));
    if (clash.size) {
      req.slots.forEach((sl, i) => { if (clash.has(sl.line) && texts[i] !== null) { texts[i] = null; report.labelsKept++; miss('clash'); } });
      out = applyLabels(cmds, req.slots, texts);
    }
    cmds = out;
  }
  return { analysis: a, commands: cmds, report };
}
