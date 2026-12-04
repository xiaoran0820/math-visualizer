// 解题思路的语言检查：界面是日文、英文时，模型是否用界面语言写解答、开头结尾的格式标记是否齐全、答案对不对。
// 题目用 7 道内置示例题（examples.js），5 种组合：中文题 + 中文界面（对照）、日文题 + 日文界面、英文题 + 英文界面、
// 中文题 + 日文界面、中文题 + 英文界面（题目语言和界面语言不同时，也要用界面语言写）。
// 两条路径和 App 完全一样：
//   server：电脑上的服务（src/app.js 的 /api/solve，是否思考按 SOLVE_THINK，默认思考）
//   device：手机上的客户端（public/lib/api-device.js，不思考），这里由 Ollama 代替手机上的 llama.cpp
// 用法（Ollama 要在运行）：
//   node scripts/solve-lang-check.mjs --server qwen3.5:4b-q4_K_M --device qwen3.5:2b-q4_K_M --out eval/results/solve-lang.json
// 每跑完一次就写一遍 --out 文件（done: false），中途断了加 --resume 接着跑，已经有结果的不再重跑。
// 只改了判分规则时，加 --rejudge 用已存的解答重新判分，不调用模型。
import fs from 'node:fs';
import { createApp } from '../src/app.js';
import { createApi } from '../public/lib/api.js';
import { createDeviceApi, createOllamaDevicePlugin } from '../public/lib/api-device.js';
import { cleanModelText } from '../public/lib/prompts.js';
import { EXAMPLES, examplesFor } from '../public/examples.js';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const serverModel = arg('server', 'qwen3.5:4b-q4_K_M');
const deviceModel = arg('device', 'qwen3.5:2b-q4_K_M');
const out = arg('out', '');
const only = arg('only', '');

// 每道题的答案：在“答案 / 答え / Answer”之后（去掉空格）要全部匹配上。
// 2026-11-21 人工逐条核对 70 份解答后收紧：分段函数不能只看式子出现过，还要看对应的条件
// （“3-a² 配 0≤a≤1”“第二段写成 4”曾被旧规则判成对）。
const LE = '(?:\\\\le(?:qslant)?|≤)';
const CASE = '[,&(]*(?:\\\\text\\{(?:if|for)\\})?\\(?';
const ANSWERS = {
  quadratic: [[new RegExp(`3-a\\^2${CASE}0${LE}a${LE}2`), new RegExp(`7-4a${CASE}a>2`), new RegExp(`(?:^|[{}\\\\])3${CASE}a<0`)]],
  isosceles: [[/12\}\{5\}|12\/5|2\.4/]],
  cube: [[/\\sqrt\{10\}\}\{10\}|√10\/10|\\d?frac\{1\}\{\\sqrt\{10\}\}/]],
  'moving-point': [[new RegExp(`2x${CASE}0${LE}x${LE}4`), new RegExp(`(?:\\\\\\\\|y=)8${CASE}4<x`)]],
  ellipse: [[/24\}\{7\}|24\/7/]],
  meeting: [[/(?<!\d)3\**(?:小时|時間|hours?|h)/i, /210/]],
  sphere: [[/12\\pi|12π/]],
};
const COMBOS = [['zh', 'zh'], ['ja', 'ja'], ['en', 'en'], ['zh', 'ja'], ['zh', 'en']]; // [题目语言, 界面语言]

// 去掉公式再看语言：$...$、$$...$$ 里的字母和数字不算
const prose = (s) => s.replace(/\$\$[\s\S]*?\$\$/g, ' ').replace(/\$[^$\n]*\$/g, ' ');
// 英文解答里引用中文原题（"求 $y$ 关于 $x$ 的函数关系式"）不算写成了中文：引号里的内容不计
const unquote = (s) => s.replace(/"[^"\n]*"|“[^”\n]*”/g, ' ');
function judge(text, ui, id) {
  const p = ui === 'en' ? unquote(prose(text)) : prose(text);
  const han = (p.match(/[一-鿿]/g) || []).length;
  const kana = (p.match(/[ぁ-ゟ゠-ヿ]/g) || []).length;
  const latin = (p.match(/[A-Za-z]/g) || []).length;
  const zhOnly = (p.match(/[这们时为个说对图题设该则过还应须项现际结论线]/g) || []).length; // 简体字（日文不用的字形）
  let lang;
  if (ui === 'ja') lang = kana >= 20 && kana / Math.max(1, kana + han) >= 0.25 && zhOnly <= 1;
  else if (ui === 'en') lang = han === 0 && kana === 0 && latin >= 40;
  else lang = han >= 10 && kana === 0;
  // 显示出来一样的写法都算：**Idea**: 和 **Idea:**（冒号在粗体里）、中文冒号和半角冒号、答案写成小标题（### 答え）
  const mark = (w, colon, heading) => new RegExp(`\\*\\*${w}(?:\\*\\*${colon}|${colon}\\*\\*)${heading ? `|^#{1,4}\\s*${w}` : ''}`, 'm');
  const c = ui === 'en' ? ':' : '[：:]';
  const words = { zh: ['思路', '答案'], ja: ['方針', '答え'], en: ['Idea', 'Answer'] }[ui];
  const markers = [mark(words[0], c, false), mark(words[1], c, true)];
  const format = /^\s*\*\*/.test(text) && markers.every((re) => re.test(text));
  const at = text.search(/\*\*(?:答案|答え|Answer)|^#{1,4}\s*(?:答案|答え|Answer)/m);
  const tail = at >= 0 ? text.slice(at) : '';
  const compact = tail.replace(/\s+/g, '').replace(/\\left|\\right|\\,|\\displaystyle/g, '');
  const correct = ANSWERS[id].some((group) => group.every((re) => re.test(compact)));
  return { lang, format, correct, han, kana, latin, zhOnly, chars: text.length };
}

async function collect(api, body) {
  let text = '', thinking = '';
  const t0 = Date.now();
  await api.solve(body, undefined, (ev) => { if (ev.t === 'delta') text += ev.v; if (ev.t === 'think') thinking += ev.v; });
  return { text: cleanModelText(text), thinkingChars: thinking.length, seconds: (Date.now() - t0) / 1000 };
}

// 汇总：每条路径 × 每种组合
function summarize(rows, pathNames) {
  console.log('\n路径    组合        语言对  格式全  答案对');
  for (const name of pathNames) {
    for (const [pl, ui] of COMBOS) {
      const g = rows.filter((r) => r.path === name && r.problemLang === pl && r.ui === ui);
      if (!g.length) continue;
      const n = (k) => g.filter((r) => r[k]).length;
      console.log(`${name.padEnd(7)} ${`${pl}→${ui}`.padEnd(10)}  ${n('lang')}/${g.length}    ${n('format')}/${g.length}    ${n('correct')}/${g.length}`);
    }
  }
}

if (process.argv.includes('--rejudge')) {
  const prev = JSON.parse(fs.readFileSync(out, 'utf8'));
  for (const r of prev.rows) Object.assign(r, r.text ? judge(r.text, r.ui, r.id) : { lang: false, format: false, correct: false });
  prev.rejudgedAt = new Date().toISOString();
  fs.writeFileSync(out, JSON.stringify(prev, null, 2));
  summarize(prev.rows, [...new Set(prev.rows.map((r) => r.path))]);
  console.log(`\n已用新的判分规则重新判分：${out}`);
  process.exit(0);
}

const server = await new Promise((r) => { const s = createApp().listen(0, '127.0.0.1', () => r(s)); });
const paths = [
  { name: 'server', model: serverModel, api: createApi({ baseUrl: `http://127.0.0.1:${server.address().port}` }), think: undefined },
  { name: 'device', model: deviceModel, api: createDeviceApi({ plugin: createOllamaDevicePlugin({ model: deviceModel }), model: deviceModel }), think: false },
];

const rows = [];
const save = (done) => { if (out) fs.writeFileSync(out, JSON.stringify({ date: new Date().toISOString(), serverModel, deviceModel, combos: COMBOS, done, rows }, null, 2)); };
if (process.argv.includes('--resume') && out && fs.existsSync(out)) {
  const prev = JSON.parse(fs.readFileSync(out, 'utf8'));
  rows.push(...(prev.rows || []).filter((r) => (r.path === 'server' ? serverModel : deviceModel) === r.model));
  console.log(`接着上次：已有 ${rows.length} 条`);
}
const doneKey = (pathName, id, pl, ui) => rows.some((r) => r.path === pathName && r.id === id && r.problemLang === pl && r.ui === ui);
try {
  for (const p of paths) {
    for (const [problemLang, ui] of COMBOS) {
      const list = examplesFor(problemLang).filter((e) => !only || only.split(',').includes(e.id));
      for (const ex of list) {
        if (doneKey(p.name, ex.id, problemLang, ui)) continue;
        let r;
        try {
          r = await collect(p.api, { text: ex.problem, model: p.model, lang: ui, ...(p.think === false ? { think: false } : {}) });
        } catch (e) {
          r = { text: '', error: e.message, seconds: 0 };
        }
        const j = r.text ? judge(r.text, ui, ex.id) : { lang: false, format: false, correct: false };
        rows.push({ path: p.name, model: p.model, id: ex.id, problemLang, ui, ...j, seconds: r.seconds, thinkingChars: r.thinkingChars, error: r.error, text: r.text });
        console.log(`${p.name.padEnd(6)} 题${problemLang}→界面${ui} ${ex.id.padEnd(13)} 语言${j.lang ? '✓' : '✗'} 格式${j.format ? '✓' : '✗'} 答案${j.correct ? '✓' : '✗'} ${r.seconds.toFixed(1)}s${r.error ? ` 出错：${r.error}` : ''}`);
        save(false);
      }
    }
  }
} finally {
  server.closeAllConnections?.();
  server.close();
}

summarize(rows, paths.map((p) => p.name));
if (out) {
  save(!only);
  console.log(`\n结果：${out}`);
}
// 中文版示例题一共几道，确认没有漏题
if (!only && rows.length !== paths.length * COMBOS.length * EXAMPLES.length) console.log(`注意：应有 ${paths.length * COMBOS.length * EXAMPLES.length} 条，实际 ${rows.length} 条`);
