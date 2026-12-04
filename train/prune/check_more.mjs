// 压缩候选的核对（C1 定的核对输入，2026-12-03，见 eval/LOG.md）里，compare_analyze.mjs（分析）、train/ocr/eval_ocr.mjs（识别）之外的三类：
//   repair     修正：压缩前的模型（--base）对开发集 19 题、练习题 200 道的分析输出里，命令出错或题目条件没满足的，
//              按 App 的做法拼成修正请求（public/lib/pipeline.js 的 repairOnce + api-device.js 的 repair）。原模型 + adapter。
//   solve      解题思路：App 的 7 道示例题 × 5 种（英文界面：英文题、中文题；日文界面：日文题、中文题；中文界面：中文题），原模型，不思考。
//   translate  翻译：压缩前的模型对开发集 19 题的分析结果，按 App 的做法（translate.js 的 buildTranslateRequest）翻成日文、英文，原模型。
// 都用手机上的同一份引擎（llm-cli）、贪心解码（温度 0，每次输出相同）。请求和 App 一样，只有温度改成 0。
//   node train/prune/check_more.mjs <模型根目录> <文件夹名> <repair|solve|translate> [--base <压缩前的文件夹名>] [--dry]
// --base：repair、translate 的输入取自 train/logs/prune/analyze-{dev,practice}-<base>.jsonl（compare_analyze.mjs 的输出），
//         所有候选用同一个 base，输入就是同一批。--dry：只拼请求、打印条数，不调用引擎（不用显卡）。
// 结果：train/logs/prune/<类>-<文件夹名>.jsonl，每行 { id, text, promptTokens, outTokens, seconds }；判定用 judge.mjs。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ANALYZE_SYSTEM_TUNED, REPAIR_SCHEMA, repairUserText, solveSystemFor, solveUserText, translateSystemFor, translateUserText } from '../../public/lib/prompts.js';
import { schemaToGbnf } from '../../public/lib/gbnf.js';
import { parseAnalysis } from '../../public/lib/pipeline.js';
import { describeViolations } from '../../public/lib/constraints.js';
import { buildTranslateRequest, translateSchema } from '../../public/lib/translate.js';
import { examplesFor } from '../../public/examples.js';
import { LOGS, analyzeItems, analyzeOutputs, repairInputs } from './items.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const [root, name, kind] = argv;
const base = argv.includes('--base') ? argv[argv.indexOf('--base') + 1] : null;
const dry = argv.includes('--dry');
if (!root || !name || !['repair', 'solve', 'translate'].includes(kind) || (kind !== 'solve' && !base)) {
  console.error('用法：node train/prune/check_more.mjs <模型根目录> <文件夹名> <repair|solve|translate> [--base <压缩前的文件夹名>] [--dry]');
  process.exit(2);
}

// ---------- 拼请求 ----------
async function requests() {
  if (kind === 'solve') {
    const out = [];
    for (const [ui, langs] of [['en', ['en', 'zh']], ['ja', ['ja', 'zh']], ['zh', ['zh']]]) {
      for (const lang of langs) for (const ex of examplesFor(lang)) {
        // 和 compare_solve.mjs、scripts/solve-lang-check.mjs 一样只给题目文字，不带作图命令
        out.push({ id: `${ui}:${lang}:${ex.id}`, req: { lora: false, messages: [{ role: 'system', content: solveSystemFor(ui) }, { role: 'user', content: solveUserText(ex.problem, undefined, ui) }], maxTokens: 3072, temperature: 0, think: false } });
      }
    }
    return out;
  }
  const out = [];
  if (kind === 'repair') {
    const grammar = schemaToGbnf(REPAIR_SCHEMA);
    for (const r of await repairInputs(base)) {
      const errors = r.cand.errors.map((e) => ({ line: e.line, src: e.src, message: e.message }));
      out.push({ id: r.id, req: { lora: true, messages: [{ role: 'system', content: ANALYZE_SYSTEM_TUNED }, { role: 'user', content: repairUserText(r.item.text, r.cand.commands, errors, describeViolations(r.cand.results)) }], grammar, maxTokens: 1536, temperature: 0 } });
    }
    return out;
  }
  const items = await analyzeItems();
  const dev = analyzeOutputs('dev', base);
  // translate：开发集
  for (const it of items.filter((x) => x.set === 'dev')) {
    const a = parseAnalysis(dev[it.id] ?? '');
    if (!a) continue;
    const tr = buildTranslateRequest(a, a.commands);
    if (tr.empty) continue;
    const schema = translateSchema(tr.payload);
    for (const lang of ['ja', 'en']) {
      out.push({ id: `${lang}:${it.id}`, req: { lora: false, messages: [{ role: 'system', content: translateSystemFor(lang) }, { role: 'user', content: translateUserText(tr.payload, lang) }], grammar: schemaToGbnf(schema), maxTokens: 2048, temperature: 0 } });
    }
  }
  return out;
}

const list = await requests();
if (dry) {
  console.log(`${kind}${base ? `（输入取自 ${base}）` : ''}：${list.length} 个请求`);
  process.exit(0);
}
const tmp = path.join(LOGS, 'tmp');
fs.mkdirSync(tmp, { recursive: true });
const outFile = path.join(LOGS, `${kind}-${name}.jsonl`);
fs.writeFileSync(outFile, '');
let secs = 0;
for (const it of list) {
  const file = path.join(tmp, `${kind}.json`);
  fs.writeFileSync(file, JSON.stringify({ model: name, ...it.req }));
  const res = spawnSync('sh', [path.join(ROOT, 'native', 'local-model', 'tools', 'run.sh'), file], { env: { ...process.env, SHUXING_MODELS_DIR: path.resolve(root) }, encoding: 'utf8', maxBuffer: 1 << 26 });
  const out = res.stdout || '';
  const stat = /提示 (\d+) token \/ ([\d.]+) 秒，输出 (\d+) token \/ ([\d.]+) 秒/.exec(out);
  const text = out.split('\n—— 统计')[0].replace(/\[llama\][^\n]*/g, '');
  const s = stat ? Number(stat[2]) + Number(stat[4]) : null;
  if (s) secs += s;
  fs.appendFileSync(outFile, JSON.stringify({ id: it.id, text, promptTokens: stat ? Number(stat[1]) : null, outTokens: stat ? Number(stat[3]) : null, seconds: s, error: stat ? undefined : out.slice(-300) }) + '\n');
}
console.log(`${name} · ${kind} ${list.length} 个请求（贪心解码${base ? `，输入取自 ${base}` : ''}）：读提示 + 生成共 ${secs.toFixed(0)} 秒 → ${path.relative(ROOT, outFile)}`);
