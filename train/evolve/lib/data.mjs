// 进化流程共用：读练习题、练习输出、人工核对结论；按 App 的方式解析和建图。
// 只读 train/real/practice/ 下的文件（不公开），不改它们。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAnalysis, evaluateCommands } from '../../../public/lib/pipeline.js';
import { extractFacts } from '../../../public/lib/constraints.js';
import { checksFromAnswer, numbersFromAnswer } from '../../practice/verify.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const PRACTICE = path.join(ROOT, 'train', 'real', 'practice');
// 12-01 正式练习（948 道、5,258 遍）和它的人工核对结论（398 遍）
export const BASE = 'shuxing-2b-v3-2026-12-01T08-03-37';
export const attemptsFile = (base = BASE) => path.join(PRACTICE, 'attempts', `${base}.jsonl`);
export const verdictsFile = (base = BASE) => path.join(PRACTICE, 'review', `${base}.verdicts.jsonl`);

export const jsonl = (file) => fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
export const writeJsonl = (file, rows) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
};
export const rel = (p) => path.relative(ROOT, p);

/** 题号 → 题目（question、answer、source、split…） */
export function loadProblems() {
  return new Map(jsonl(path.join(PRACTICE, 'problems.jsonl')).map((p) => [p.id, p]));
}

/** 练习输出里的每一遍（不含 summary 行），按文件里的顺序：每道题先直接作答 k = 0…3，后完整流程 k = 0…1 */
export function loadAttempts(file = attemptsFile()) {
  return jsonl(file).filter((r) => r.kind !== 'summary').map((r) => ({ ...r, kind: r.kind || 'direct' }));
}

export const keyOf = (id, kind, k) => `${id}|${kind}|${k}`;
export const which = (r) => `${r.kind}#${r.k}`;

/** 人工核对结论：keyOf(id, kind, k) → { ok, cat, reason } */
export function loadVerdicts(file = verdictsFile()) {
  if (!fs.existsSync(file)) return new Map();
  return new Map(jsonl(file).map((v) => [keyOf(v.id, v.kind, v.k), v]));
}

// 每道题只算一次：题目条件、答案里能核对的东西（verify.mjs 的 judge 用同样的 cache）
const cacheOf = new Map();
export function problemCache(p) {
  if (!cacheOf.has(p.id)) cacheOf.set(p.id, { extracted: extractFacts(p.question), answerChecks: checksFromAnswer(p.answer), answerNumbers: numbersFromAnswer(p.answer) });
  return cacheOf.get(p.id);
}

/** 按 App 的方式解析一遍输出、补全、建图、核对题目条件；输出不能用时返回 null */
export function evaluateOutput(p, output) {
  const analysis = parseAnalysis(output);
  if (!analysis || !analysis.commands.length) return null;
  const c = evaluateCommands(analysis.commands, problemCache(p).extracted);
  return { analysis, c };
}

export const pct = (a, b, d = 0) => (b ? `${((a / b) * 100).toFixed(d)}%` : '—');
