// 每一遍练习输出的“特征”：现在的自动批改（verify.mjs，要用答案）、各条图上毛病的检查各自查出了什么、
// 图里算出的关键数、人工核对结论。三项离线分析和进化流程的“自动批改”一步都从这里取。
import * as V from '../../practice/verify.mjs';
import { evaluateOutput, problemCache, keyOf } from './data.mjs';
import { keyNumbers } from './keynums.mjs';
import { askedSignals } from './asked.mjs';

// verify.mjs 的 8 类“图上的毛病”，按报出来的话拆成 10 组（同一个函数查两件事的分开算）
export const FLAW_GROUPS = [
  { id: 'empty', name: '文字显示成空或“—”', needsAnswer: false, run: (a, c) => V.emptyTemplates(a.commands) },
  { id: 'interval', name: '区间左边大于右边', needsAnswer: false, run: (a, c) => V.reversedIntervals(c.scene) },
  { id: 'special', name: '标成最值/顶点/零点的点不对', needsAnswer: false, run: (a, c, p) => V.badSpecialPoints(c.scene, p.question) },
  { id: 'answerX', name: '答案的 x = c 图里没有', needsAnswer: true, run: (a, c, p) => V.answerXFlaws(c.scene, p).filter((m) => m.startsWith('答案里')) },
  { id: 'vertical', name: '竖线和答案、题目的 x = c 对不上', needsAnswer: true, run: (a, c, p) => V.answerXFlaws(c.scene, p).filter((m) => m.startsWith('竖线')) },
  { id: 'textPoint', name: 'layout/insight 写的点图里没有', needsAnswer: false, run: (a, c) => V.textClaimFlaws(c.scene, a).filter((m) => m.endsWith('图里没有这个点')) },
  { id: 'textFn', name: 'layout/insight 写的函数值不对', needsAnswer: false, run: (a, c) => V.textClaimFlaws(c.scene, a).filter((m) => !m.endsWith('图里没有这个点')) },
  { id: 'named', name: '文字里同名的量和图里算的不一致', needsAnswer: false, run: (a) => V.namedValueFlaws(a.commands, a) },
  { id: 'degenerate', name: '退化（线段长 0、多边形顶点重合）', needsAnswer: false, run: (a, c) => V.degenerate(c.scene) },
  { id: 'sign', name: '题目给的坐标符号不满足', needsAnswer: false, run: (a, c, p) => V.signFlaws(c.scene, p.question) },
];

/**
 * @param {object} p 题目
 * @param {object} r 练习输出的一行（id、kind、k、output…）
 * @param {Map} verdicts 人工核对结论
 */
export function attemptFeatures(p, r, verdicts) {
  const h = verdicts.get(keyOf(r.id, r.kind, r.k));
  const base = { id: r.id, source: r.source, kind: r.kind, k: r.k, human: h ? { ok: !!h.ok, cat: h.cat } : null };
  if (r.error) return { ...base, parse: false, judge: 'error' };
  let j;
  try { j = V.judge(p, r.output, problemCache(p)); } catch (e) { j = { verdict: 'judge-error' }; }
  let ev;
  try { ev = evaluateOutput(p, r.output); } catch { ev = null; }
  if (!ev) return { ...base, parse: false, judge: j.verdict };
  const { analysis: a, c } = ev;
  const flaws = {};
  if (c.drawable) for (const g of FLAW_GROUPS) { const m = g.run(a, c, p); if (m.length) flaws[g.id] = m; }
  const keys = keyNumbers(a.commands, c.scene, p.question);
  return {
    ...base, parse: true, judge: j.verdict,
    drawable: c.drawable, errors: c.errors.length, added: c.added.length, sat: c.sat, total: c.total,
    unresolved: V.unresolvedText(c.scene).length,
    answer: j.answer, numbers: j.numbers ? { hit: j.numbers.hit, total: j.numbers.total } : null,
    flaws, keys,
    // 2026-12-03 17:50 起加的两项（前面的字段不变）：题目里提取到几条条件（界面口径要用）；“所求有没有算”的四个信号
    facts: problemCache(p).extracted.facts.length,
    asked: askedSignals({ question: p.question, analysis: a, scene: c.scene, keys }),
  };
}

// 界面口径（任务四 16:27 的定义，leader 17:50 定名“误放（界面口径）”）：图下方显示“核对题目条件 n/n 全部满足”——
// 题目里提取到至少一条条件，算进去的条件全部满足（全是“无法核对”时显示 0/0，也算）。和 train/teacher/layers.mjs 的 appPass 一样。
export const uiPass = (f) => f.parse && f.facts > 0 && f.sat === f.total;
// 界面什么核对结果也不显示：题目里一条条件也提取不到
export const uiNone = (f) => f.parse && f.facts === 0;

// 流程停手（leader 17:50 定名，以前叫“App 说通过”）：流程认为“全部满足”就不再修——能画、命令没有错、题目条件全满足
// （isPerfect，用补全后的图；一条可核对的条件都没有也算）
export const appPerfect = (f) => f.parse && f.drawable && f.errors === 0 && f.sat === f.total;
// 训练数据的“干净”：再加上不要程序补画、文字里没有没算出来的 {…}
export const clean = (f) => appPerfect(f) && f.added === 0 && f.unresolved === 0;
export const flawIds = (f, { answerFree = false } = {}) => Object.keys(f.flaws || {}).filter((id) => !answerFree || !FLAW_GROUPS.find((g) => g.id === id).needsAnswer);

// 查“说明文字和图对不上”的三组；其余不依赖答案的组查的是图（作图命令）本身
export const TEXT_GROUPS = ['textPoint', 'textFn', 'named'];
/** 不依赖答案的自查查出了什么：{ any, commands（图上的问题）, textOnly（只有说明和图对不上） } */
export function selfFlags(f) {
  const ids = flawIds(f, { answerFree: true });
  const commands = ids.some((id) => !TEXT_GROUPS.includes(id));
  return { ids, any: ids.length > 0, commands, textOnly: ids.length > 0 && !commands };
}

/** 只看答案：'match' 答案里能核对的全部对上；'miss' 有对不上的；'none' 答案里没有能核对的东西 */
export function ansStatus(f) {
  const A = f.answer || { sat: 0, total: 0 }, N = f.numbers || { hit: 0, total: 0 };
  if (!A.total && !N.total) return 'none';
  return A.sat === A.total && N.hit === N.total ? 'match' : 'miss';
}

/**
 * 这一遍真对还是真错（“做题全对”的标准：图符合题意、图里算出了题目要的答案、说明没有错）：
 *   人工核对过的按人工结论；没核对过的，画不出、命令有错、题目条件不满足、答案里能核对的东西对不上，一定不对，记 'bad'；
 *   其余不知道，记 'unknown'（比例给上下界：下界把不知道的全当对，上界全当错）。
 * 不用自查的结果来定真假（那正是要量的东西）。
 */
export function truthOf(f) {
  if (f.human) return f.human.ok ? 'good' : 'bad';
  if (!f.parse || !f.drawable || f.errors > 0 || f.sat < f.total || ansStatus(f) === 'miss') return 'bad';
  return 'unknown';
}
