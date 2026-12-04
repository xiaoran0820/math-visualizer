// 老师模型试跑：在一份固定题单（train/teacher/pick.mjs 抽的练习题，train 划分）上让模型做题，自动批改，存下来等人工核对。
//   node train/teacher/run.mjs --model qwen3.5:4b-q4_K_M [--ids train/teacher/ids-120.txt] [--k 4] [--temp 0.7]
//        [--best3 2] [--best3-when always|unsolved] [--limit 10] [--resume <文件>] [--dry]
// Ollama 要先在运行（train/teacher/run.sh 会管）。用 App 自己的服务端（src/app.js），系统提示按模型名自动选：
// 名字里有 shuxing 的用短提示，其他（原版 2B、4B）用长提示——和 App 里换模型时一样。
//
// 每道题：
//   1. 直接作答 K 遍（温度 0.7，和 12-01 练习一样）；
//   2. App 的完整流程（best3：核对条件、修正一次、最多重新生成两次）做 N 遍。--best3-when always（默认）每道题都做，
//      用来量“App 做对的比例”；unsolved 只在直接作答都没判对时做，和 train/practice/attempt.mjs 一样。
// 记录格式和 attempt.mjs 相同（train/teacher/layers.mjs、train/practice/review.mjs 可以直接用），多两样：
//   - 每行有 model；
//   - 完整流程的行另存 appOutput（App 给用户看的那一版：模型的命令加程序补画）和它的批改 appVerdict。
//     output 仍是模型自己写的命令（不含程序补画），和 attempt.mjs 一样，拿去训练只能用这一份。
// 输出 train/teacher/runs/<模型>-<时间>.jsonl，旁边 .meta.json 记参数。不对外发布。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../src/app.js';
import { createApi } from '../../public/lib/api.js';
import { extractFacts } from '../../public/lib/constraints.js';
import { runPipeline, PIPELINE_PRESETS } from '../../public/lib/pipeline.js';
import { isTunedModel } from '../../public/lib/prompts.js';
import { checksFromAnswer, numbersFromAnswer, judge } from '../practice/verify.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const model = arg('model', '');
if (!model) { console.error('要指定 --model（例如 qwen3.5:4b-q4_K_M）'); process.exit(1); }
const idsFile = path.resolve(arg('ids', path.join(ROOT, 'train', 'teacher', 'ids-120.txt')));
const K = Number(arg('k', 4)), TEMP = Number(arg('temp', 0.7)), BEST3 = Number(arg('best3', 2)), LIMIT = Number(arg('limit', 0));
const WHEN = arg('best3-when', 'always');
if (!['always', 'unsolved'].includes(WHEN)) { console.error('--best3-when 只能是 always 或 unsolved'); process.exit(1); }
const resume = arg('resume', '');
const DRY = argv.includes('--dry');

// 题目：只认练习题的 train 划分；题单里混进别的题号就停
const all = new Map(fs.readFileSync(path.join(ROOT, 'train', 'real', 'practice', 'problems.jsonl'), 'utf8').split('\n').filter((l) => l.trim())
  .map((l) => JSON.parse(l)).filter((p) => p.split === 'train').map((p) => [p.id, p]));
let ids = fs.readFileSync(idsFile, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const bad = ids.filter((id) => !all.has(id));
if (bad.length) { console.error(`题单里有不是练习题（train 划分）的题号：${bad.slice(0, 5).join('、')}${bad.length > 5 ? ' 等' : ''}`); process.exit(1); }
// 预留题（docs/team/reserved-ids.txt）不练：题单里混进一道就停
const reserved = new Set(fs.readFileSync(path.join(ROOT, 'docs', 'team', 'reserved-ids.txt'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));
if (reserved.size < 500) { console.error(`预留题清单只读到 ${reserved.size} 个题号，不对（应为 595）`); process.exit(1); }
const hitReserved = ids.filter((id) => reserved.has(id));
if (hitReserved.length) { console.error(`题单里混进了预留题：${hitReserved.slice(0, 5).join('、')}${hitReserved.length > 5 ? ' 等' : ''}`); process.exit(1); }
if (LIMIT) ids = ids.slice(0, LIMIT);
const items = ids.map((id) => { const p = all.get(id); return { ...p, cache: { extracted: extractFacts(p.question), answerChecks: checksFromAnswer(p.answer), answerNumbers: numbersFromAnswer(p.answer) } }; });

const prompt = isTunedModel(model) ? '短提示（微调过的模型）' : '长提示（原版模型）';
const calls = items.length * (K + BEST3 * (WHEN === 'always' ? 1 : 0.8) * 2.5);
console.log(`老师试跑：${model}（${prompt}），${items.length} 道题，每道直接作答 ${K} 遍（温度 ${TEMP}）、完整流程 ${BEST3} 遍（${WHEN === 'always' ? '每道都做' : '直接作答没判对才做'}），约 ${Math.round(calls)} 次调用模型`);
if (DRY) process.exit(0);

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
function safeJudge(p, out) {
  try { return judge(p, out, p.cache); } catch (e) { return { verdict: 'judge-error', judgeError: [e.key, e.message].filter(Boolean).join(' ') }; }
}
// App 的完整流程跑一遍：output 是模型自己写的命令（同 attempt.mjs），appOutput 是 App 给用户看的那一版（含程序补画）
async function pipelineOnce(text) {
  const res = await runPipeline({ text, model, api, options: PIPELINE_PRESETS.best3 });
  const b = res.best;
  return {
    out: JSON.stringify({ ...b.analysis, commands: b.modelCommands }),
    appOut: JSON.stringify({ ...b.analysis, commands: b.commands }),
    calls: res.calls, from: b.source, budgetHit: res.budgetHit,
  };
}
const pick = (j) => ({ verdict: j.verdict, facts: j.facts, answer: j.answer, numbers: j.numbers, errors: j.errors, added: j.added, judgeError: j.judgeError });

const runsDir = path.join(ROOT, 'train', 'teacher', 'runs');
fs.mkdirSync(runsDir, { recursive: true });
let file, done = new Set();
if (resume) {
  file = path.resolve(resume);
  const rows = [];
  for (const l of (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '').split('\n')) {
    if (!l.trim()) continue;
    try { rows.push(JSON.parse(l)); } catch { /* 中断时写了一半的行 */ }
  }
  done = new Set(rows.filter((x) => x.kind === 'summary').map((x) => x.id));
  fs.writeFileSync(file, rows.filter((x) => done.has(x.id)).map((x) => JSON.stringify(x) + '\n').join(''));
} else {
  file = path.join(runsDir, `${model.replace(/[^\w.-]+/g, '_')}-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.jsonl`);
  fs.writeFileSync(file.replace(/\.jsonl$/, '.meta.json'), JSON.stringify({ model, prompt, ids: path.relative(ROOT, idsFile), problems: items.length, k: K, temp: TEMP, best3: BEST3, best3When: WHEN, started: new Date().toISOString() }, null, 2) + '\n');
}
const write = (row) => fs.appendFileSync(file, JSON.stringify(row) + '\n');

const todo = items.filter((p) => !done.has(p.id));
const t0 = Date.now();
let nDirect = 0, nApp = 0, nAppRuns = 0;
console.log(`→ ${path.relative(ROOT, file)}（这次做 ${todo.length} 道）`);
for (const [i, p] of todo.entries()) {
  let solvedDirect = false, solvedBest3 = false, runs = 0;
  for (let k = 0; k < K; k++) {
    const t1 = Date.now();
    let g;
    try { g = await generate(p.question, TEMP); } catch (e) { g = { out: '', error: e.message }; }
    const j = g.error ? { verdict: 'error' } : safeJudge(p, g.out);
    if (j.verdict === 'correct') solvedDirect = true;
    write({ id: p.id, source: p.source, model, kind: 'direct', k, temp: TEMP, seconds: (Date.now() - t1) / 1000, ...pick(j), error: g.error || undefined, output: g.out });
  }
  for (let k = 0; k < BEST3 && (WHEN === 'always' || (!solvedDirect && !solvedBest3)); k++) {
    runs++;
    const t1 = Date.now();
    let g;
    try { g = await pipelineOnce(p.question); } catch (e) { g = { out: '', appOut: '', calls: 0, error: [e.key, e.message].filter(Boolean).join(' ') }; }
    const j = g.error ? { verdict: 'error' } : safeJudge(p, g.out);
    const ja = g.error ? { verdict: 'error' } : safeJudge(p, g.appOut);
    if (j.verdict === 'correct') solvedBest3 = true;
    nAppRuns++;
    if (ja.verdict === 'correct') nApp++;
    write({ id: p.id, source: p.source, model, kind: 'best3', k, seconds: (Date.now() - t1) / 1000, calls: g.calls, from: g.from, budgetHit: g.budgetHit || undefined,
      ...pick(j), appVerdict: ja.verdict, appFacts: ja.facts, appNumbers: ja.numbers, error: g.error || undefined, output: g.out, appOutput: g.appOut });
  }
  if (solvedDirect) nDirect++;
  write({ id: p.id, source: p.source, model, kind: 'summary', solvedDirect, solvedBest3, best3Runs: runs });
  if ((i + 1) % 5 === 0 || i + 1 === todo.length) {
    const min = (Date.now() - t0) / 60000;
    console.log(`${new Date().toTimeString().slice(0, 5)} 完成 ${i + 1}/${todo.length} 道：直接作答自动判对的题 ${nDirect}，App 那一版自动判对 ${nApp}/${nAppRuns} 遍；用时 ${min.toFixed(1)} 分钟，预计还要 ${(((todo.length - i - 1) * min) / (i + 1)).toFixed(0)} 分钟`);
  }
}
server.close();
console.log(`\n做完了。自动判对只是上限，要人工核对（见 train/teacher/README.md 第 3 步）：\n  node train/teacher/summary.mjs ${path.relative(ROOT, file)}`);
