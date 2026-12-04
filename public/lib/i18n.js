// 界面多语言（中文 / 日文 / 英文）。只管“给人看的文字”：
//   - 页面上的按钮、提示、帮助、报错；
//   - 作图引擎、核对条件、服务端、手机原生插件给出的说明（它们自己只写中文原文，另带一个 [键, 参数]，
//     这里按键换成当前语言；中文界面直接显示原文，所以中文界面和以前一字不差）。
// 不管发给模型的文字：识别、分析、修正的提示词，以及发回给模型的报错和核对结果，永远是中文原文——
// 数形的微调模型是用中文提示词训练的，评测数字也建立在这些文字上（见 eval/LOG.md 2026-11-20 多语言一节）。
// 解题思路是例外：它用原模型、不在评测里，按界面语言写（prompts.js 的 solveSystemFor）。
import zh from './i18n/zh.js';
import ja from './i18n/ja.js';
import en from './i18n/en.js';

export const LANGS = ['zh', 'ja', 'en'];
export const CATALOGS = { zh, ja, en };
const HTML_LANG = { zh: 'zh-CN', ja: 'ja', en: 'en' };

let current = 'zh';
export const getLang = () => current;
export const htmlLang = (lang = current) => HTML_LANG[lang] || 'zh-CN';

// 系统语言 → 界面语言：按偏好顺序找第一个认识的（中文含繁体 → zh，日文 → ja，英文 → en）；都不认识时用英文
export function detectLang(preferred) {
  for (const raw of preferred || []) {
    const l = String(raw || '').toLowerCase();
    if (l.startsWith('zh')) return 'zh';
    if (l.startsWith('ja')) return 'ja';
    if (l.startsWith('en')) return 'en';
  }
  return 'en';
}

// 决定界面语言。setting：设置里存的值（'auto' 或 'zh' / 'ja' / 'en'）；'auto' 或认不出的值按系统语言
export function resolveLang(setting, preferred) {
  return LANGS.includes(setting) ? setting : detectLang(preferred);
}

export function setLang(lang) {
  current = LANGS.includes(lang) ? lang : 'zh';
  if (typeof document !== 'undefined') document.documentElement.lang = htmlLang(current);
  return current;
}

const fill = (s, params) => String(s).replace(/\{(\w+)\}/g, (m, k) => (params && params[k] !== undefined && params[k] !== null ? String(params[k]) : m));

// 取一条文字：当前语言没有时退回中文；值可以是带 {参数} 的字符串，也可以是函数（英文的单复数等）
export function t(key, params = {}, lang = current) {
  const v = CATALOGS[lang]?.[key] ?? zh[key];
  if (v === undefined) return key;
  return typeof v === 'function' ? v(params, HELPERS[lang] || HELPERS.zh) : fill(v, params);
}

// 数字的写法和 checks.js 的 fmtNum 一致（整数原样，小数最多两位；有测试对照）
const fmt = (x, d = 2) => (Number.isInteger(x) ? String(x) : Number(Number(x).toFixed(d)).toString());

// 列表、标点在不同语言里的写法
const HELPERS = {
  zh: { list: (a) => a.join('、'), sep: '，', semi: '；', fmt },
  ja: { list: (a) => a.join('、'), sep: '、', semi: '／', fmt },
  en: { list: (a) => a.join(', '), sep: ', ', semi: '; ', fmt },
};

// 用符号写的条件，各语言写法相同（和 checks.js 的 describeCheck 一致）
function symbolicFact(c) {
  const seg = (p) => p.join('');
  switch (c.type) {
    case 'dist': return `${c.a}${c.b} = ${c.valueText || fmt(c.value)}`;
    case 'equal': return c.segs.map(seg).join(' = ');
    case 'angle': return `∠${c.pts.join('')} = ${fmt(c.deg)}°`;
    case 'perp': return `${seg(c.l1)} ⊥ ${seg(c.l2)}`;
    case 'parallel': return `${seg(c.l1)} ∥ ${seg(c.l2)}`;
    case 'at': return `${c.p}(${[c.x, c.y, c.z].filter((v) => v !== undefined).map((v) => fmt(v)).join(', ')})`;
    default: return null;
  }
}

// 题型：模型按中文题型名输出（prompts.js 的 CATEGORIES），界面按当前语言显示
const CATEGORY_IDS = {
  函数: 'function', 平面几何: 'plane', 解析几何: 'analytic', 立体几何: 'solid', 代数方程: 'equation', 不等式: 'inequality',
  数列: 'sequence', 三角函数: 'trig', 向量: 'vector', 概率统计: 'probability', 应用题: 'word', 其他: 'other',
};
export const categoryText = (cat, lang = current) => (CATEGORY_IDS[cat] ? t(`cat.${CATEGORY_IDS[cat]}`, {}, lang) : String(cat ?? ''));

// ---------------- 程序给出的说明：按 [键, 参数] 换成当前语言 ----------------
// prefix：'check'（核对结果）、'scene'（作图命令的报错）、'err'（服务端 / 手机插件的报错）、'fact'（题目条件、程序补画的内容）
// ui 缺失、或当前语言没有这个键时，显示中文原文 fallback。
export function say(prefix, ui, fallback = '', lang = current) {
  if (lang === 'zh' || !Array.isArray(ui)) return fallback;
  const [key, params] = ui;
  if (key === 'raw') return params?.text ?? fallback;
  const v = CATALOGS[lang]?.[`${prefix}.${key}`];
  if (v === undefined) return fallback;
  return typeof v === 'function' ? v(params || {}, { ...HELPERS[lang], say: (p, u, f) => say(p, u, f, lang) }) : fill(v, params);
}

// 题目条件的写法：中文界面用 desc 原文；其它语言按条件的类型描述（AB = 5 这类符号写法各语言相同）
export function factText(fact, lang = current) {
  if (!fact) return '';
  if (lang === 'zh') return fact.desc;
  if (fact.ui) return say('fact', fact.ui, fact.desc, lang);
  const c = fact.check || {};
  const sym = symbolicFact(c);
  if (sym !== null) return sym;
  const v = CATALOGS[lang]?.[`fact.${c.type}`];
  if (v === undefined) return fact.desc;
  return typeof v === 'function' ? v(c, { ...HELPERS[lang], fact: (x) => factText({ check: x, desc: '' }, lang) }) : v;
}

// 程序补画的内容（constraints.js 的 completeFigure 给出的 added）
export const addedText = (item, lang = current) => (lang === 'zh' || !item?.ui ? item?.desc ?? '' : say('fact', item.ui, item.desc, lang));

// 报错的写法：服务端、手机插件、作图流程给出的错误带 key（和 params）时换成当前语言，否则用原文
export function errorText(e, lang = current) {
  if (!e) return '';
  const msg = e.message || String(e);
  if (lang === 'zh' || !e.key) return msg;
  return say('err', [e.key, e.params || {}], msg, lang);
}

// ---------------- 页面上的静态文字 ----------------
// index.html 里：data-i18n（文字）、data-i18n-html（带 <b>、<code> 的文字）、
// data-i18n-title / data-i18n-placeholder / data-i18n-aria-label（属性）
export function applyDom(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml);
  for (const [attr, prop] of [['title', 'i18nTitle'], ['placeholder', 'i18nPlaceholder'], ['aria-label', 'i18nAriaLabel']]) {
    for (const el of root.querySelectorAll(`[data-i18n-${attr}]`)) el.setAttribute(attr, t(el.dataset[prop]));
  }
}
