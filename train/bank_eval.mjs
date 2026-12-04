// 第五版衡量的第二个数字（办法 2026-12-01 17:03 定在 eval/LOG.md，这个脚本 2026-12-03 在看任何第五版结果之前写好）：
// 题库测试集里能严格批改的 54 道（eval/bank-split.json 的 test 80 道里，答案能提取出曲线、点或不是 0/±1/±2 的数的那些，
// 和 train/practice/attempt.mjs 的 --verifiable 同一个条件，不调用模型就定下）。
// 用 App 的完整流程（best3：和 App、scripts/eval.js 同一个 runPipeline，经过本项目的接口），每题跑 N 轮；
// 用 train/practice/verify.mjs 的严格批改判 App 最后给出的图（含程序补画）：
//   最后那一版的命令（模型写的 + 程序补画的，就是 App 画在屏幕上的）连同它的说明字段写回 JSON，交给 judge()。
//   程序已经补过，judge() 里再补一次通常什么也不加；万一又加了（补画不是一步到位），照 judge() 的规则算错，并记下次数。
// 另外记一份“只看模型自己写的命令”的判定（和 attempt.mjs 的 best3 一样），只作参考。
//   node train/bank_eval.mjs --model shuxing-2b-v3 --set test [--runs 2]
//   node train/bank_eval.mjs --model shuxing-2b-v3 --set train --limit 8 --show     # 试通：练习题（train 划分，可以逐题看）
// --set test：题库测试集，只看汇总（结果文件里有逐题结果，不要打开）；--show 只对 train 生效。
// Ollama 要先在运行、模型要先建好（train/v5-eval.sh 会管）。
// 输出：eval/results/bank-<set>-<模型>-<时间>.json（格式和 scripts/eval.js 的结果相同：results[0].rows[] 每行有 id、run、correct），
// 标准输出只打汇总。按题配对比较用 train/paired.mjs。
//
// 每题次还存下完整输出（2026-12-03 加，leader 19:35 第 15 条）。以前只存判定，没法盲评，批改改了也没法重判：
//   output         交给 judge() 判“完全正确”的那一份 JSON 原文：最后那一版的说明字段 + App 画在屏幕上的命令（含程序补画）。
//                  批改改了以后，拿它重判就行，不用再跑模型。
//   modelCommands  这一版里模型自己写的命令（不含程序补画）。把 output 里的 commands 换成它，就是“只看模型写的命令”判的那一份。
//   addedCommands  程序补画的命令。
//   tries          这一题次里每一次分析、修正的结果：说明字段（fields）和模型写的命令（commands）；解析不出来的标 invalid。
//   attempts       流程自己的记录（每一次的温度、耗时、命令错误数、题目条件满足几条等，和 scripts/eval.js 存的一样）。
//   judged、judgedModel  judge() 给的细节：命令错误数、补画数、毛病、题目条件、答案的曲线和点、答案的数对上几个。
// 所以 --set test 的结果文件里有测试集每一题次的完整输出：仍然只看汇总，不要打开。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { createApi } from '../public/lib/api.js';
import { runPipeline, PIPELINE_PRESETS } from '../public/lib/pipeline.js';
import { extractFacts } from '../public/lib/constraints.js';
import { checksFromAnswer, numbersFromAnswer, judge } from './practice/verify.mjs';
import { rng, shuffle } from './gen/util.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const safeJudge = (p, out) => { try { return judge(p, out, p.cache); } catch (e) { return { verdict: 'judge-error', judgeError: [e.key, e.message].filter(Boolean).join(' ') }; } };
const detail = ({ verdict, analysis, ...rest }) => rest; // judge() 的细节：判定另存，分析就是 output 本身
const fieldsOf = ({ commands, ...rest } = {}) => rest;

// 一题跑一轮：App 的完整流程 + 严格批改，返回结果文件里的一行（main 用；也给不调模型的测试用）
export async function evalOne(p, k, { model, api }) {
  const t1 = Date.now();
  const r = { id: p.id, run: k };
  const tries = [];
  const onEvent = (ev) => {
    if (ev.type !== 'analyze-done' && ev.type !== 'repair-done') return;
    const kind = ev.type === 'analyze-done' ? 'analyze' : 'repair', c = ev.candidate;
    tries.push(c ? { kind, attempt: ev.attempt, accepted: ev.accepted, fields: fieldsOf(c.analysis), commands: c.modelCommands } : { kind, attempt: ev.attempt, accepted: ev.accepted, invalid: true });
  };
  try {
    const res = await runPipeline({ text: p.question, model, api, options: PIPELINE_PRESETS.best3, onEvent });
    const b = res.best;
    const output = JSON.stringify({ ...b.analysis, commands: b.commands });
    const fin = safeJudge(p, output);
    const own = safeJudge(p, JSON.stringify({ ...b.analysis, commands: b.modelCommands }));
    Object.assign(r, { verdict: fin.verdict, verdictModel: own.verdict, correct: fin.verdict === 'correct', programAdded: b.added.length, addedAgain: fin.added || 0, calls: res.calls, from: b.source, budgetHit: res.budgetHit || undefined, judgeError: fin.judgeError });
    Object.assign(r, { output, modelCommands: b.modelCommands, addedCommands: b.added.map((a) => a.src ?? a), tries, attempts: res.attempts, judged: detail(fin), judgedModel: detail(own) });
  } catch (e) {
    Object.assign(r, { verdict: 'error', correct: false, error: [e.key, e.message].filter(Boolean).join(' ') });
    if (tries.length) r.tries = tries;
  }
  r.seconds = (Date.now() - t1) / 1000;
  return r;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

async function main() {
  const argv = process.argv.slice(2);
  const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
  const model = arg('model', '');
  const setName = arg('set', 'test');
  const RUNS = Math.max(1, Number(arg('runs', 2)) || 1);
  const LIMIT = Number(arg('limit', 0));
  const show = argv.includes('--show') && setName === 'train';
  if (!model || !['test', 'train'].includes(setName)) { console.error('用法：node train/bank_eval.mjs --model <模型> --set test|train [--runs 2] [--limit N] [--show]'); process.exit(2); }

  let items = fs.readFileSync(path.join(ROOT, 'train', 'real', 'practice', 'problems.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    .filter((p) => p.source === 'bank' && p.split === setName)
    .map((p) => ({ ...p, cache: { extracted: extractFacts(p.question), answerChecks: checksFromAnswer(p.answer), answerNumbers: numbersFromAnswer(p.answer) } }))
    .filter((p) => p.cache.answerChecks.length || p.cache.answerNumbers.some((n) => n.distinctive));
  if (setName === 'test' && items.length !== 54) { console.error(`题库测试集能严格批改的应该是 54 道，现在是 ${items.length} 道，停止`); process.exit(1); }
  if (LIMIT) items = shuffle(rng(Number(arg('seed', 1))), items).slice(0, LIMIT);

  const server = await new Promise((res) => { const s = createApp({ maxConcurrent: 4 }).listen(0, '127.0.0.1', () => res(s)); });
  const api = createApi({ baseUrl: `http://127.0.0.1:${server.address().port}` });

  // 预热（加载模型），和 scripts/eval.js 一样
  try { await api.analyze({ text: '求 1 + 1 的值。', model }, undefined, () => {}); } catch (e) { console.error(`预热失败：${e.message}`); server.close(); process.exit(1); }

  const rows = [];
  const t0 = Date.now();
  for (const p of items) for (let k = 1; k <= RUNS; k++) {
    const r = await evalOne(p, k, { model, api });
    rows.push(r);
    if (show) console.log(`  ${p.id}#${k} ${r.verdict}（只看模型写的：${r.verdictModel ?? '—'}；程序补画 ${r.programAdded ?? '—'}，再补 ${r.addedAgain ?? '—'}；调用 ${r.calls ?? '—'} 次，${r.seconds.toFixed(1)} 秒）${r.error ? ' ' + r.error : ''}`);
  }
  server.close();

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const file = path.join(ROOT, 'eval', 'results', `bank-${setName}-${model.replace(/[^\w.-]+/g, '_')}-${stamp}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ date: new Date().toISOString(), set: `bank-${setName}`, problems: items.map((p) => p.id), pipelines: ['best3'], runs: RUNS, results: [{ model, rows }] }, null, 1));

  const n = rows.length, ok = rows.filter((r) => r.correct).length;
  const cnt = (f) => rows.filter(f).length;
  const vd = {};
  for (const r of rows) vd[r.verdict] = (vd[r.verdict] || 0) + 1;
  const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
  console.log(`| ${model} | best3 | 题库${setName === 'test' ? '测试集' : '练习题'} ${items.length} 道 × ${RUNS} 轮 | 完全正确 ${ok}/${n}（${Math.round((ok / n) * 100)}%） | 只看模型写的命令 ${cnt((r) => r.verdictModel === 'correct')}/${n} | 用了程序补画 ${cnt((r) => r.programAdded > 0)} 题次（再补又加了 ${cnt((r) => r.addedAgain > 0)}） | 判定 ${Object.entries(vd).map(([k, v]) => `${k} ${v}`).join('、')} | 平均调用 ${avg(rows.filter((r) => r.calls).map((r) => r.calls)).toFixed(2)} | 平均耗时 ${avg(rows.map((r) => r.seconds)).toFixed(1)} 秒 | 共 ${((Date.now() - t0) / 60000).toFixed(1)} 分钟 |`);
  console.log(`结果已写入 ${path.relative(ROOT, file)}`);
}
