// 练习：让模型把每道题做几遍，每一遍自动批改（train/practice/verify.mjs），记下结果——拒绝采样的第一步。
//   node train/practice/attempt.mjs --model shuxing-2b-v3 --k 4 --temp 0.7 [--best3 2] [--limit 60] [--seed 1] [--only bank|gaokao] [--verifiable] [--resume <文件>]
// 用 App 自己的服务端（和评测一样，系统提示、题目写法、输出格式、长度上限都相同）；Ollama 要先在运行（train/practice/run.sh 会管）。
// --verifiable：只做能自动批改的题（题目或答案里能提取到条件）。--limit：题目按种子打乱后取前 limit 道，两个来源各一半。
// --best3 N：直接作答 K 遍都没判对的题，再用 App 的完整流程（best3：核对条件、修正一次、最多重新生成两次）做最多 N 遍，判对就停。
//   批改的是流程最后选出的那一版里模型自己写的命令（不含程序补画），和直接作答同一个标准；修正后的命令也是模型写的，可以拿去训练。
// --resume 文件：接着没跑完的文件做；做完的题（有 summary 行）跳过，做到一半的题删掉重做。
// 输出 train/real/practice/attempts/<模型>-<时间>.jsonl（不对外发布）：每一遍的原始输出和批改结果（kind: direct / best3），
// 每道题做完写一行 kind: summary；进度和汇总打到标准输出。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../src/app.js';
import { createApi } from '../../public/lib/api.js';
import { extractFacts } from '../../public/lib/constraints.js';
import { runPipeline, PIPELINE_PRESETS } from '../../public/lib/pipeline.js';
import { checksFromAnswer, numbersFromAnswer, judge } from './verify.mjs';
import { rng, shuffle } from '../gen/util.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const model = arg('model', 'shuxing-2b-v3');
const K = Number(arg('k', 4)), TEMP = Number(arg('temp', 0.7)), LIMIT = Number(arg('limit', 0)), SEED = Number(arg('seed', 1));
const BEST3 = Number(arg('best3', 0));
const only = arg('only', '');
const resume = arg('resume', '');

let items = fs.readFileSync(path.join(ROOT, 'train', 'real', 'practice', 'problems.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  .filter((p) => p.split === 'train' && (!only || p.source === only))
  .map((p) => ({ ...p, cache: { extracted: extractFacts(p.question), answerChecks: checksFromAnswer(p.answer), answerNumbers: numbersFromAnswer(p.answer) } }));
// 能判对的题：答案里有曲线方程、点的坐标，或者不是 0/±1/±2 的数（只有题目条件的判不了对，见 verify.mjs）
if (argv.includes('--verifiable')) items = items.filter((p) => p.cache.answerChecks.length || p.cache.answerNumbers.some((n) => n.distinctive));
const r = rng(SEED);
if (LIMIT) {
  const groups = [...new Set(items.map((p) => p.source))].map((s) => shuffle(r, items.filter((p) => p.source === s)));
  const per = Math.ceil(LIMIT / groups.length);
  items = groups.flatMap((g) => g.slice(0, per)).slice(0, LIMIT);
}

const server = await new Promise((res) => { const s = createApp({ maxConcurrent: 2 }).listen(0, '127.0.0.1', () => res(s)); });
const api = createApi({ baseUrl: `http://127.0.0.1:${server.address().port}` });
async function generate(text, temperature) {
  let out = '', stats = null, error = null;
  await api.analyze({ text, model, temperature }, undefined, (ev) => {
    if (ev.t === 'delta') out += ev.v;
    else if (ev.t === 'done') stats = ev.stats;
    else if (ev.t === 'error') error = ev.message;
  });
  return { out, stats, error };
}
// 批改时引擎抛出异常（2026-12-01：函数式子里的 Translate 作用在不能平移的对象上，算画面范围时抛错，整个练习退出）：
// 记成 judge-error（不算对），输出照常存下，方便之后复现
function safeJudge(p, out) {
  try { return judge(p, out, p.cache); } catch (e) { return { verdict: 'judge-error', judgeError: [e.key, e.message].filter(Boolean).join(' ') }; }
}
// App 的完整流程跑一遍，返回最后选出的那一版：模型自己写的命令（不含程序补画），写回和直接作答一样的 JSON
async function pipelineOnce(text) {
  const res = await runPipeline({ text, model, api, options: PIPELINE_PRESETS.best3 });
  return { out: JSON.stringify({ ...res.best.analysis, commands: res.best.modelCommands }), calls: res.calls, from: res.best.source, budgetHit: res.budgetHit };
}

// 汇总：直接作答按遍数统计；每道题的结果看 summary 行
const sum = {};
const blank = () => ({ problems: 0, attempts: 0, correct: 0, wrong: 0, mismatch: 0, unverifiable: 0, 'parse-fail': 0, error: 0, solvedDirect: 0, best3Problems: 0, best3Runs: 0, best3Calls: 0, solvedBest3: 0 });
function tally(row) {
  const s = (sum[row.source] ||= blank());
  if (row.kind === 'summary') {
    s.problems++;
    if (row.solvedDirect) s.solvedDirect++;
    if (row.best3Runs) s.best3Problems++;
    if (row.solvedBest3) s.solvedBest3++;
  } else if (row.kind === 'best3') {
    s.best3Runs++;
    s.best3Calls += row.calls || 0;
  } else {
    s.attempts++;
    s[row.verdict] = (s[row.verdict] || 0) + 1;
  }
}

const dir = path.join(ROOT, 'train', 'real', 'practice', 'attempts');
fs.mkdirSync(dir, { recursive: true });
let file, done = new Set();
if (resume) {
  file = path.resolve(resume);
  const rows = [];
  for (const l of (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '').split('\n')) {
    if (!l.trim()) continue;
    try { rows.push(JSON.parse(l)); } catch { /* 中断时写了一半的行 */ }
  }
  done = new Set(rows.filter((x) => x.kind === 'summary').map((x) => x.id));
  const keep = rows.filter((x) => done.has(x.id));
  fs.writeFileSync(file, keep.map((x) => JSON.stringify(x) + '\n').join(''));
  keep.forEach(tally);
} else {
  file = path.join(dir, `${model}-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.jsonl`);
}
const write = (row) => { fs.appendFileSync(file, JSON.stringify(row) + '\n'); tally(row); };

const todo = items.filter((p) => !done.has(p.id));
const t0 = Date.now();
console.log(`练习：${model}，${items.length} 道题（这次做 ${todo.length} 道），每道直接作答 ${K} 遍（温度 ${TEMP}）` +
  `${BEST3 ? `，都没做对的再用 App 的完整流程做最多 ${BEST3} 遍` : ''} → ${path.relative(ROOT, file)}`);
for (const [i, p] of todo.entries()) {
  let solvedDirect = false, solvedBest3 = false, runs = 0;
  for (let k = 0; k < K; k++) {
    const t1 = Date.now();
    let g;
    try { g = await generate(p.question, TEMP); } catch (e) { g = { out: '', error: e.message }; }
    const j = g.error ? { verdict: 'error' } : safeJudge(p, g.out);
    if (j.verdict === 'correct') solvedDirect = true;
    write({ id: p.id, source: p.source, kind: 'direct', k, temp: TEMP, seconds: (Date.now() - t1) / 1000, verdict: j.verdict, facts: j.facts, answer: j.answer, numbers: j.numbers, errors: j.errors, added: j.added, error: g.error || undefined, judgeError: j.judgeError, output: g.out });
  }
  for (let k = 0; BEST3 && !solvedDirect && !solvedBest3 && k < BEST3; k++) {
    runs++;
    const t1 = Date.now();
    let g;
    try { g = await pipelineOnce(p.question); } catch (e) { g = { out: '', calls: 0, error: [e.key, e.message].filter(Boolean).join(' ') }; }
    const j = g.error ? { verdict: 'error' } : safeJudge(p, g.out);
    if (j.verdict === 'correct') solvedBest3 = true;
    write({ id: p.id, source: p.source, kind: 'best3', k, seconds: (Date.now() - t1) / 1000, calls: g.calls, from: g.from, budgetHit: g.budgetHit || undefined, verdict: j.verdict, facts: j.facts, answer: j.answer, numbers: j.numbers, errors: j.errors, added: j.added, error: g.error || undefined, judgeError: j.judgeError, output: g.out });
  }
  write({ id: p.id, source: p.source, kind: 'summary', solvedDirect, solvedBest3, best3Runs: runs });
  if ((i + 1) % 10 === 0 || i + 1 === todo.length) {
    const t = Object.values(sum).reduce((a, s) => ({ p: a.p + s.problems, d: a.d + s.solvedDirect, b: a.b + s.solvedBest3 }), { p: 0, d: 0, b: 0 });
    const min = (Date.now() - t0) / 60000;
    const left = ((todo.length - i - 1) * min) / (i + 1);
    console.log(`${new Date().toTimeString().slice(0, 5)} 完成 ${t.p}/${items.length} 题：直接作答做对 ${t.d}，用完整流程才做对 ${t.b}；这次用时 ${min.toFixed(1)} 分钟，预计还要 ${left.toFixed(0)} 分钟`);
  }
}
server.close();
const pc = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
console.log('\n| 来源 | 题数 | 直接作答遍数 | 做对 | 做错 | 答案的数对不上 | 判不出 | 解析失败 | 出错 | 每遍做对的比例 | 直接作答做对的题 | 用完整流程的题 | 完整流程遍数（调用模型） | 用完整流程才做对的题 | 合计做对的题 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const [src, s] of Object.entries(sum)) {
  console.log(`| ${src} | ${s.problems} | ${s.attempts} | ${s.correct} | ${s.wrong} | ${s.mismatch} | ${s.unverifiable} | ${s['parse-fail']} | ${s.error + (s['judge-error'] || 0)}${s['judge-error'] ? `（批改时引擎出错 ${s['judge-error']}）` : ''} | ${pc(s.correct, s.attempts)} | ${s.solvedDirect}（${pc(s.solvedDirect, s.problems)}） | ${s.best3Problems} | ${s.best3Runs}（${s.best3Calls} 次） | ${s.solvedBest3} | ${s.solvedDirect + s.solvedBest3}（${pc(s.solvedDirect + s.solvedBest3, s.problems)}） |`);
}
