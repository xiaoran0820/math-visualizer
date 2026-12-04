// 练习用的题目，整理成同一种格式（2026-11-20）：
//   - 本地题库（你用 ChatGPT 生成，train/real/inbox/）：eval/bank-split.json 里的训练候选 800 道练习用，测试题 80 道只做测试；
//   - 高考题（GAOKAO-Bench，2010–2022 全国卷数学，Apache-2.0，train/real/web/gaokao-bench/）：练习用；
//   - 京大题（KUM-Bench，2023、2024 年，train/real/web/kum-bench/）：只做测试（日文真题，评测里的京大是 2025–26 年）。
// 去掉和评测题、题库测试题太像的练习题（字的三元组重合超过一半，和 train/gen/build.js 同一个标准）；
// 高考文理两卷相同的题只留一道（重合 90% 以上）。
// 输出在 train/real/practice/（不对外发布）：problems.jsonl；report.json 只有统计。
//   node train/practice/sources.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROBLEMS } from '../../eval/problems.js';
import { HOLDOUT } from '../../eval/holdout.js';
import { FRESH } from '../../eval/fresh.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REAL = path.join(ROOT, 'train', 'real');
const OUT = path.join(REAL, 'practice');

const grams = (s) => { const t = String(s).replace(/\s+/g, ''); const g = new Set(); for (let i = 0; i + 3 <= t.length; i++) g.add(t.slice(i, i + 3)); return g; };
const jaccard = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n || 1); };
const readJsonl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

// ---------- 评测题：开发集、保留集、新题型集、两组过去问（没有原文，用识别出的文字） ----------
const EXAM_OCR = ['qwen3.5_2b-q4_K_M', 'phone-base'].map((d) => path.join(ROOT, 'eval', 'exam', 'ocr', d));
const EVAL = [...PROBLEMS, ...HOLDOUT, ...FRESH].map((p) => p.text)
  .concat(EXAM_OCR.flatMap((dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).text) : [])))
  .map(grams);

// ---------- 本地题库 ----------
const bank = readJsonl(path.join(REAL, 'inbox', '高中数学题库_10000题.jsonl'));
const split = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'bank-split.json'), 'utf8'));
const byId = Object.fromEntries(bank.map((p) => [p.id, p]));
const bankItem = (p, s) => ({ id: `bank-${p.id}`, source: 'bank', split: s, lang: 'zh', topic: p.topic, family: p.family_id, difficulty: p.difficulty, question: p.question, answer: p.answer, answerKind: 'short' });
const items = [];
for (const id of split.test) items.push(bankItem(byId[id], 'test'));
const BANK_TEST = split.test.map((id) => grams(byId[id].question));

// ---------- 高考题 ----------
const GK = path.join(REAL, 'web', 'gaokao-bench');
const stripNo = (q) => String(q).replace(/^\s*\d+\s*[.．、]\s*[（(]\s*\d+\s*分\s*[)）]\s*/, '').trim();
// 选择题：把选项拆出来，答案字母换成选项内容（拆不出来时只留字母）
function options(q) {
  const at = [];
  let from = 0;
  for (const L of ['A', 'B', 'C', 'D']) {
    const m = new RegExp(`(?:^|[\\s(（])${L}\\s*[.．、]`, 'g');
    m.lastIndex = from;
    const r = m.exec(q);
    if (!r) return null;
    at.push({ L, start: r.index, body: r.index + r[0].length });
    from = r.index + r[0].length;
  }
  return Object.fromEntries(at.map((o, i) => [o.L, q.slice(o.body, i + 1 < at.length ? at[i + 1].start : undefined).trim()]));
}
const TYPES = [['MCQs', 'choice'], ['Fill-in-the-Blank', 'fill'], ['Open-ended_Questions', 'open']];
const gk = [];
for (const paper of ['I', 'II']) {
  for (const [file, type] of TYPES) {
    const f = path.join(GK, `2010-2022_Math_${paper}_${file}.json`);
    for (const e of JSON.parse(fs.readFileSync(f, 'utf8')).example) {
      const question = stripNo(e.question);
      let answer = Array.isArray(e.answer) ? e.answer.join('') : String(e.answer).trim();
      let answerKind = type === 'open' ? 'solution' : 'short';
      if (type === 'choice') {
        const o = options(question);
        answerKind = 'choice';
        if (o && [...answer].every((L) => o[L])) answer = `${answer}：${[...answer].map((L) => o[L]).join('；')}`;
      }
      gk.push({ id: `gk-${paper}-${type}-${e.index}`, source: 'gaokao', split: 'train', lang: 'zh', year: Number(e.year), paper: e.category, type, question, answer, answerKind });
    }
  }
}

// ---------- 京大题（只做测试） ----------
const kum = JSON.parse(fs.readFileSync(path.join(REAL, 'web', 'kum-bench', 'rows.json'), 'utf8')).rows.map(({ row }) => ({
  id: `kum-${row.year}-${/理/.test(row.field_of_study) ? 'r' : 'b'}-${row.problem_number}`, source: 'kum', split: 'test', lang: 'ja', year: Number(row.year),
  field: row.field_of_study, type: row.problem_type, question: String(row.question).trim(), answer: String(row.reference_answer).trim(), answerKind: 'solution',
}));

// ---------- 去重、去掉和评测题太像的 ----------
const report = { bankTrain: { kept: 0, nearEval: 0, nearBankTest: 0 }, gaokao: { total: gk.length, kept: 0, sameAsOtherPaper: 0, nearEval: 0, nearBankTest: 0 }, kum: { total: kum.length, nearTrain: 0 } };
const trainGrams = [];
for (const id of split.train) {
  const p = byId[id], g = grams(p.question);
  if (EVAL.some((e) => jaccard(g, e) > 0.5)) { report.bankTrain.nearEval++; continue; }
  if (BANK_TEST.some((e) => jaccard(g, e) > 0.5)) { report.bankTrain.nearBankTest++; continue; }
  items.push(bankItem(p, 'train')); trainGrams.push(g); report.bankTrain.kept++;
}
const keptGk = [];
for (const it of gk) {
  const g = grams(it.question);
  if (keptGk.some((k) => jaccard(g, k.g) >= 0.9)) { report.gaokao.sameAsOtherPaper++; continue; }
  if (EVAL.some((e) => jaccard(g, e) > 0.5)) { report.gaokao.nearEval++; continue; }
  if (BANK_TEST.some((e) => jaccard(g, e) > 0.5)) { report.gaokao.nearBankTest++; continue; }
  keptGk.push({ g }); items.push(it); trainGrams.push(g); report.gaokao.kept++;
}
for (const it of kum) {
  const g = grams(it.question);
  if (trainGrams.some((t) => jaccard(g, t) > 0.5)) report.kum.nearTrain++;
  items.push(it);
}
report.counts = items.reduce((m, it) => { const k = `${it.source}-${it.split}`; m[k] = (m[k] || 0) + 1; return m; }, {});
report.gaokaoChoiceParsed = items.filter((it) => it.answerKind === 'choice' && it.answer.includes('：')).length + ' / ' + items.filter((it) => it.answerKind === 'choice').length;

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'problems.jsonl'), items.map((it) => JSON.stringify(it)).join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1) + '\n');
console.log(JSON.stringify(report, null, 1));
