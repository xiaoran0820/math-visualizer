// 压缩核对（C1）共用的题目清单和请求、判定规则：check_more.mjs、judge.mjs 都从这里取，保证两边用的是同一批。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAnalysis, evaluateCommands } from '../../public/lib/pipeline.js';
import { extractFacts } from '../../public/lib/constraints.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LOGS = path.join(ROOT, 'train', 'logs', 'prune');
export const readJsonl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));

// 预留题（docs/team/reserved-ids.txt）：不练、不进训练、不逐题看。名单读不到或少于 500 道就抛错，调用的脚本随即停下。
export function loadReserved(file = path.join(ROOT, 'docs', 'team', 'reserved-ids.txt')) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { throw new Error(`读不到预留题名单 ${path.relative(ROOT, file)}（${e.code ?? e.message}）`); }
  const ids = new Set(text.split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#')));
  if (ids.size < 500) throw new Error(`预留题名单 ${path.relative(ROOT, file)} 只有 ${ids.size} 道，少于 500 道`);
  return ids;
}

// 练习题：题库、高考训练题各取文件里最前面的 100 道，再去掉预留题。
// 2026-12-04 起去掉（leader 12-03 第 27 条之后任务一自查的结果）：这 200 道里有 47 道预留题（题库 8、高考 39），
// C2 那次没去掉，用的是 200 道；现在是 153 道。只去掉、不补，剩下的是 C2 那批的子集。
export function practiceItems() {
  const reserved = loadReserved();
  const all = readJsonl(path.join(ROOT, 'train', 'real', 'practice', 'problems.jsonl')).filter((p) => p.split === 'train');
  return ['bank', 'gaokao'].flatMap((s) => all.filter((p) => p.source === s).slice(0, 100)).filter((p) => !reserved.has(p.id));
}

// 分析的题目：开发集 19 题 + 练习题（practiceItems，现在 153 道），和 compare_analyze.mjs 同一批
export async function analyzeItems() {
  const dev = (await import(path.join(ROOT, 'eval', 'problems.js'))).PROBLEMS.map((p) => ({ set: 'dev', id: p.id, text: p.text, checks: p.checks }));
  const practice = practiceItems().map((p) => ({ set: 'practice', id: p.id, text: p.question, problem: p }));
  return [...dev, ...practice];
}

// compare_analyze.mjs 的输出：{ id → 原始输出文字 }
export const analyzeOutputs = (set, name) => Object.fromEntries(readJsonl(path.join(LOGS, `analyze-${set}-${name}.jsonl`)).map((r) => [r.id, r.text]));

// 修正的输入：压缩前的模型（base）的分析输出里，命令出错或题目条件没满足的（和 App 的 pipeline 一样：解析不了的不修正，直接重新生成）
export async function repairInputs(base) {
  const items = await analyzeItems();
  const outs = { dev: analyzeOutputs('dev', base), practice: analyzeOutputs('practice', base) };
  const list = [];
  for (const it of items) {
    const a = parseAnalysis(outs[it.set][it.id] ?? '');
    if (!a || !a.commands.length) continue;
    const extracted = extractFacts(it.text);
    const cand = evaluateCommands(a.commands, extracted);
    if (!cand.errors.length && cand.sat >= cand.total) continue;
    list.push({ id: `${it.set}:${it.id}`, item: it, analysis: a, extracted, cand });
  }
  return list;
}

// 解题思路的答案规则：和 compare_solve.mjs、scripts/solve-lang-check.mjs 相同（2026-11-21 人工逐条核对后收紧的版本）
const LE = '(?:\\\\le(?:qslant)?|≤)';
const CASE = '[,&(]*(?:\\\\text\\{(?:if|for)\\})?\\(?';
const ANSWERS = {
  quadratic: [new RegExp(`3-a\\^2${CASE}0${LE}a${LE}2`), new RegExp(`7-4a${CASE}a>2`), new RegExp(`(?:^|[{}\\\\])3${CASE}a<0`)],
  isosceles: [/12\}\{5\}|12\/5|2\.4/],
  cube: [/\\sqrt\{10\}\}\{10\}|√10\/10|\\d?frac\{1\}\{\\sqrt\{10\}\}/],
  'moving-point': [new RegExp(`2x${CASE}0${LE}x${LE}4`), new RegExp(`(?:\\\\\\\\|y=)8${CASE}4<x`)],
  ellipse: [/24\}\{7\}|24\/7/],
  meeting: [/(?<!\d)3\**(?:小时|時間|hours?|h)/i, /210/],
  sphere: [/12\\pi|12π/],
};
export function solveCorrect(exampleId, text) {
  const i = text.search(/答案|答え|Answer/i);
  const tail = (i >= 0 ? text.slice(i) : '').replace(/\s+/g, '');
  return (ANSWERS[exampleId] || []).every((re) => re.test(tail));
}
