// 修剪模型的核对：英文界面的“解题思路”（App 的 7 道示例题，英文题 + 英文界面、中文题 + 英文界面），
// 手机上的同一份引擎、和 App 一样不思考（maxTokens 3072），贪心解码，原模型和新模型逐字比较，答案用 solve-lang-check 的规则判。
//   node train/prune/compare_solve.mjs <模型根目录> <文件夹A> <文件夹B> [界面语言，默认 en]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { solveSystemFor, solveUserText, cleanModelText } from '../../public/lib/prompts.js';
import { examplesFor } from '../../public/examples.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [root, A, B, ui = 'en'] = process.argv.slice(2);
// 和 scripts/solve-lang-check.mjs 相同的答案规则（2026-11-21 人工逐条核对后收紧的版本）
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
const correct = (id, text) => {
  const i = text.search(/答案|答え|Answer/i);
  const tail = (i >= 0 ? text.slice(i) : '').replace(/\s+/g, '');
  return (ANSWERS[id] || []).every((re) => re.test(tail));
};
const tmp = path.join(ROOT, 'train', 'logs', 'prune', 'tmp');
fs.mkdirSync(tmp, { recursive: true });
function run(model, text, commands) {
  const req = { model, lora: false, messages: [{ role: 'system', content: solveSystemFor(ui) }, { role: 'user', content: solveUserText(text, commands, ui) }], maxTokens: 3072, temperature: 0, think: false };
  fs.writeFileSync(path.join(tmp, 'solve.json'), JSON.stringify(req));
  const res = spawnSync('sh', [path.join(ROOT, 'native', 'local-model', 'tools', 'run.sh'), path.join(tmp, 'solve.json')], { env: { ...process.env, SHUXING_MODELS_DIR: path.resolve(root) }, encoding: 'utf8', maxBuffer: 1 << 26 });
  return cleanModelText((res.stdout || '').split('\n—— 统计')[0].replace(/\[llama\][^\n]*/g, ''));
}
const rows = [];
for (const lang of [ui, 'zh']) {
  for (const ex of examplesFor(lang)) {
    const a = run(A, ex.problem), b = run(B, ex.problem); // 和 solve-lang-check 一样只给题目文字，不带作图命令
    rows.push({ id: ex.id, problemLang: lang, same: a === b, okA: correct(ex.id, a), okB: correct(ex.id, b), a, b });
  }
}
fs.writeFileSync(path.join(ROOT, 'train', 'logs', 'prune', `solve-${ui}-${A}-${B}.json`), JSON.stringify(rows, null, 1));
console.log(`解题（${ui} 界面，${rows.length} 份）：逐字相同 ${rows.filter((r) => r.same).length}；答案对 ${A} ${rows.filter((r) => r.okA).length}，${B} ${rows.filter((r) => r.okB).length}`);
