// 修剪模型的核对：用手机上的同一份引擎（llm-cli），贪心解码（温度 0，每次输出相同）做“分析题意”，存下输出，
// 之后用 compare.mjs 和原模型逐字比较。请求和 App、cli_eval.mjs 相同：第三版 adapter.gguf + 短系统提示 + 输出格式语法。
//   node train/prune/compare_analyze.mjs <模型根目录> <模型文件夹名> <dev|practice>
// dev：开发集 19 题；practice：练习题库的训练题里，题库、高考各取文件里最前面的 100 道（规则看结果前定下），
//   2026-12-04 起再去掉预留题，现在 153 道（items.mjs 的 practiceItems；预留题名单读不到或少于 500 道就停）。
// 结果：train/logs/prune/analyze-<题集>-<文件夹名>.jsonl
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ANALYZE_SYSTEM_TUNED, ANALYSIS_SCHEMA, analyzeUserText } from '../../public/lib/prompts.js';
import { schemaToGbnf } from '../../public/lib/gbnf.js';
import { practiceItems } from './items.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const [root, name, setName] = process.argv.slice(2);
let items;
if (setName === 'dev') {
  items = (await import(path.join(ROOT, 'eval', 'problems.js'))).PROBLEMS.map((p) => ({ id: p.id, text: p.text }));
} else if (setName === 'practice') {
  try { items = practiceItems().map((p) => ({ id: p.id, text: p.question })); } catch (e) { console.error(`${e.message}，停止`); process.exit(1); }
}
if (!root || !name || !items) { console.error('用法：node train/prune/compare_analyze.mjs <模型根目录> <模型文件夹名> <dev|practice>'); process.exit(2); }

const tmp = path.join(ROOT, 'train', 'logs', 'prune', 'tmp');
fs.mkdirSync(tmp, { recursive: true });
const outFile = path.join(ROOT, 'train', 'logs', 'prune', `analyze-${setName}-${name}.jsonl`);
fs.writeFileSync(outFile, '');
const grammar = schemaToGbnf(ANALYSIS_SCHEMA);
let secs = 0;
for (const it of items) {
  const req = { model: name, lora: true, messages: [{ role: 'system', content: ANALYZE_SYSTEM_TUNED }, { role: 'user', content: analyzeUserText(it.text, '', false) }], grammar, maxTokens: 4096, temperature: 0 };
  const file = path.join(tmp, 'req.json');
  fs.writeFileSync(file, JSON.stringify(req));
  const res = spawnSync('sh', [path.join(ROOT, 'native', 'local-model', 'tools', 'run.sh'), file], { env: { ...process.env, SHUXING_MODELS_DIR: path.resolve(root) }, encoding: 'utf8', maxBuffer: 1 << 26 });
  const out = res.stdout || '';
  const stat = /提示 (\d+) token \/ ([\d.]+) 秒，输出 (\d+) token \/ ([\d.]+) 秒/.exec(out);
  const text = out.split('\n—— 统计')[0].replace(/\[llama\][^\n]*/g, '');
  if (stat) secs += Number(stat[2]) + Number(stat[4]);
  fs.appendFileSync(outFile, JSON.stringify({ id: it.id, text, promptTokens: stat ? Number(stat[1]) : null, outTokens: stat ? Number(stat[3]) : null, error: stat ? undefined : out.slice(-300) }) + '\n');
}
console.log(`${name} · 分析 ${setName} ${items.length} 题（贪心解码）：读提示 + 生成共 ${secs.toFixed(0)} 秒 → ${path.relative(ROOT, outFile)}`);
