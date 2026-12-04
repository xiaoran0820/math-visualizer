// 用现在的批改（verify.mjs）重新批改已经做过的练习（不用再调用模型），并列出判对的题，方便人工逐条核对。
//   node train/practice/rejudge.mjs train/real/practice/attempts/<文件>.jsonl [--show]
// 直接作答（kind: direct；11-20 的旧文件没有 kind，都是直接作答）和 App 完整流程（kind: best3）分开统计；summary 行跳过。
// --show：每道判对的题列出第一遍判对的命令（练习题，不是评测题，可以逐题看）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge } from './verify.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const file = process.argv[2];
const items = Object.fromEntries(fs.readFileSync(path.join(ROOT, 'train', 'real', 'practice', 'problems.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((p) => [p.id, p]));
const rows = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).filter((x) => x.kind !== 'summary');
const sum = {}, first = new Map();
for (const r of rows) {
  const kind = r.kind || 'direct';
  const p = items[r.id];
  let j;
  try { j = r.error ? { verdict: 'error' } : judge(p, r.output); } catch (e) { j = { verdict: 'judge-error', judgeError: e.message }; }
  const s = (sum[r.source] ||= { problems: new Set(), attempts: 0, best3Runs: 0, solvedDirect: new Set(), solvedBest3: new Set() });
  s.problems.add(r.id);
  if (kind === 'direct') { s.attempts++; s[j.verdict] = (s[j.verdict] || 0) + 1; } else s.best3Runs++;
  if (j.verdict === 'correct') {
    (kind === 'direct' ? s.solvedDirect : s.solvedBest3).add(r.id);
    if (!first.has(r.id)) first.set(r.id, { r, j, kind });
  }
}
console.log('| 来源 | 题数 | 直接作答遍数 | 做对 | 做错 | 答案的数对不上 | 判不出 | 每遍做对的比例 | 直接作答做对的题 | 完整流程遍数 | 只靠完整流程做对的题 | 合计做对的题 |\n|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const [src, s] of Object.entries(sum)) {
  const onlyBest3 = [...s.solvedBest3].filter((id) => !s.solvedDirect.has(id)).length;
  const all = s.solvedDirect.size + onlyBest3;
  console.log(`| ${src} | ${s.problems.size} | ${s.attempts} | ${s.correct || 0} | ${s.wrong || 0} | ${s.mismatch || 0} | ${s.unverifiable || 0} | ${s.attempts ? Math.round(((s.correct || 0) / s.attempts) * 100) : 0}% | ${s.solvedDirect.size}（${Math.round((s.solvedDirect.size / s.problems.size) * 100)}%） | ${s.best3Runs} | ${onlyBest3} | ${all}（${Math.round((all / s.problems.size) * 100)}%） |`);
}
if (process.argv.includes('--show')) {
  for (const { r, j, kind } of first.values()) {
    const p = items[r.id];
    console.log(`\n=== ${r.id}（${p.source}${p.type ? '·' + p.type : ''}，${kind === 'direct' ? '直接作答' : '完整流程'}）题目条件 ${j.facts.sat}/${j.facts.total}，答案的曲线/点 ${j.answer.sat}/${j.answer.total}，答案的数 ${j.numbers.hit}/${j.numbers.total} ${JSON.stringify(j.numbers.values)}`);
    console.log('题目：' + p.question.replace(/\s+/g, ' ').slice(0, 170));
    console.log('答案：' + String(p.answer).replace(/\s+/g, ' ').slice(0, 100));
    console.log('命令：' + j.analysis.commands.join(' ｜ ').slice(0, 420));
  }
}
