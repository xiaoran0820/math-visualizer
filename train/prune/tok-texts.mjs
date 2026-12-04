// 只删词表（vpa）的分词核对，第 ① 个数（docs/team/README.md 第 22 条）：把手里所有会发给模型的文字按来源分组导出，
// 再由 tokcheck 用原词表和新词表各分一次，数分词结果不同的条数。
//   node train/prune/tok-texts.mjs <输出目录>
//   sh train/prune/tokcheck.sh <原模型.gguf> <新模型.gguf> <输出目录>/<组>.json [--quiet]
// 每组一个 JSON：数组，每个元素是一条（一道题、一份模型输出、一个文件）在 App 里会发给模型的全部文字段。
// 拼法和 LlamaEngine.generate 相同：ChatML 外壳、内容去掉首尾空白、开头的系统消息单独分词（前缀缓存）、图片两边的文字分开分词。
// 系统提示每种只有一份，放在“固定文字”组；各题只放用户消息和助手开头那一段。
// 封存的组（文件名以 sealed- 开头）：保留集、新题型、过去问第一组和第二组测试集的识别文字、题库测试题型、练习题的测试划分和预留题、
// 这些题的练习记录、生成图的识别输出、训练数据里的测试文件、高考真题原文件（含预留题）。这些只用 --quiet 报条数，不看是哪几条。
// 另写 manifest.json：每组的条数、段数，以及含“其他语言字母”（只删词表删掉的就是这些文字的词）的条数。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../../public/lib/prompts.js';
import { parseAnalysis } from '../../public/lib/pipeline.js';
import { buildTranslateRequest } from '../../public/lib/translate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = process.argv[2];
if (!OUT) { console.error('用法：node train/prune/tok-texts.mjs <输出目录>'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const rel = (...p) => path.join(ROOT, ...p);
const readJsonl = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const MARKER = '<__media__>'; // mtmd_default_marker()

// 和 train/prune/prompt-texts.mjs 的 chat() 相同（和 LlamaEngine.generate 一致）
function chat(messages, think = false) {
  const out = [];
  let prompt = '';
  messages.forEach((m, i) => {
    let content = m.content.trim();
    if (m.image) content = MARKER + content;
    const block = `<|im_start|>${m.role}\n${content}<|im_end|>\n`;
    if (i === 0 && m.role === 'system' && !m.image) out.push(block); else prompt += block;
  });
  prompt += '<|im_start|>assistant\n' + (think ? '<think>\n' : '<think>\n\n</think>\n\n');
  out.push(...prompt.split(MARKER));
  return out;
}
const user = (s, image = false) => ({ role: 'user', content: s, image });
const uniq = (a) => [...new Set(a.filter((s) => typeof s === 'string' && s.length))];

// 一道题在 App 里的用户消息：分析（不带图、带图）、修正、解题思路（三种语言，思考和不思考）
const CMDS = ['A = (0, 0)', 'f(x) = x^2'];
const ERRORS = [{ line: 2, src: 'B = Foo(A)', message: '不认识的函数 Foo' }];
const ISSUES = ['题目条件没有满足'];
function problemParts(text, commands = CMDS) {
  const out = [
    ...chat([user(P.analyzeUserText(text, '', false))]),
    ...chat([user(P.analyzeUserText(text, '', true), true)]),
    ...chat([user(P.repairUserText(text, commands, ERRORS, ISSUES))]),
  ];
  for (const lang of P.SOLVE_LANGS) {
    out.push(...chat([user(P.solveUserText(text, commands, lang))]));
    out.push(...chat([user(P.solveUserText(text, commands, lang))], true));
  }
  return uniq(out);
}
// 一份模型输出：它的命令发回去修正、解题，它的说明和标签发去翻译（日文、英文）
function outputParts(text, output) {
  const a = parseAnalysis(String(output || ''));
  if (!a) return [];
  const out = [...problemParts(text, a.commands.length ? a.commands : CMDS)];
  const req = buildTranslateRequest(a, a.commands);
  if (!req.empty) for (const lang of ['ja', 'en']) out.push(...chat([user(P.translateUserText(req.payload, lang))]));
  return uniq(out);
}

const groups = {};
const add = (name, item) => { if (item.length) (groups[name] ||= []).push(item); };

// 1. 固定文字：各种系统提示、识别的用户消息（各种重新识别的说明）、引擎写入的话、对话模板、public/lib 下的全部源文件（程序发回给模型的报错、核对结果都在里面）
const systems = [P.OCR_SYSTEM, P.ANALYZE_SYSTEM_TUNED, P.ANALYZE_SYSTEM, ...P.SOLVE_LANGS.map(P.solveSystemFor), P.TRANSLATE_SYSTEM_JA, P.TRANSLATE_SYSTEM_EN];
for (const s of new Set(systems)) add('fixed', [`<|im_start|>system\n${s.trim()}<|im_end|>\n`]);
const reasons = ['too-little', 'translated', 'truncated', 'repetitive', 'figure'];
const hints = ['', P.OCR_RETRY_HINT, P.OCR_RETRY_TRUNCATED, P.OCR_RETRY_TRANSLATED, P.OCR_RETRY_FIGURE, P.OCR_RETRY_REPEAT,
  P.ocrRetryHint(''), ...reasons.map((r) => P.ocrRetryHintFor([r])), P.ocrRetryHintFor(reasons)];
for (const h of new Set(hints)) add('fixed', uniq(chat([user(P.ocrUserText(h), true)])));
add('fixed', ['\n\nConsidering the limited time by the user, I have to give the solution based on the thinking directly now.\n</think>\n\n']);
add('fixed', [fs.readFileSync(rel('train/base/Qwen3.5-2B/chat_template.jinja'), 'utf8')]);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(rel('public/lib')).filter((f) => f.endsWith('.js')).sort()) add('fixed', [fs.readFileSync(f, 'utf8')]);

// 2. 开发集；保留集、新题型（封存）
const { PROBLEMS } = await import(rel('eval/problems.js'));
const { HOLDOUT } = await import(rel('eval/holdout.js'));
const { FRESH } = await import(rel('eval/fresh.js'));
for (const p of PROBLEMS) add('dev', problemParts(p.text));
for (const p of HOLDOUT) add('sealed-holdout', problemParts(p.text));
for (const p of FRESH) add('sealed-fresh', problemParts(p.text));

// 3. 练习题全部：train 划分、不是预留题的可以看；测试划分和预留题封存
const reserved = new Set(fs.readFileSync(rel('docs/team/reserved-ids.txt'), 'utf8').split(/\s+/).filter((x) => x && !x.startsWith('#')));
if (reserved.size < 500) throw new Error(`预留题只读到 ${reserved.size} 道，名单不对`);
const practice = readJsonl(rel('train/real/practice/problems.jsonl'));
const pById = new Map(practice.map((p) => [p.id, p]));
const openPractice = (p) => p.split === 'train' && !reserved.has(p.id);
for (const p of practice) add(openPractice(p) ? 'practice' : 'sealed-practice', problemParts(p.question));

// 4. 题库（一万题）：测试题型、预留题封存，其余可以看
const split = JSON.parse(fs.readFileSync(rel('eval/bank-split.json'), 'utf8'));
const testFamilies = new Set(split.testFamilies);
for (const b of readJsonl(rel(split.bank))) {
  const sealed = testFamilies.has(b.family_id) || reserved.has(`bank-${b.id}`);
  add(sealed ? 'sealed-bank' : 'bank', problemParts(b.question));
}

// 5. 过去问识别出的文字（eval/exam/ocr 下每个模型一份）：第二组开发集可以看，第一组、第二组测试集封存
const { EXAM_SETS } = await import(rel('eval/exam-sets.js'));
const devIds = new Set(EXAM_SETS['exam2-dev'].map((p) => p.id));
const allIds = new Set([...EXAM_SETS.exam, ...EXAM_SETS.exam2].map((p) => p.id));
for (const d of fs.readdirSync(rel('eval/exam/ocr')).sort()) {
  for (const f of fs.readdirSync(rel('eval/exam/ocr', d)).filter((f) => f.endsWith('.json')).sort()) {
    const id = f.replace(/\.json$/, '');
    if (!allIds.has(id)) throw new Error(`不认识的题号 ${d}/${f}`);
    const text = JSON.parse(fs.readFileSync(rel('eval/exam/ocr', d, f), 'utf8')).text;
    add(devIds.has(id) ? 'exam2-dev-ocr' : 'sealed-exam-ocr', uniq([text, ...problemParts(text)]));
  }
}

// 6. 生成图（train/data/ocr-test.jsonl，150 张）的识别输出：测试用，封存
for (const d of fs.readdirSync(rel('train/logs/ocr-eval')).sort()) {
  const dir = rel('train/logs/ocr-eval', d);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of fs.readdirSync(dir).filter((f) => /^test-\d+\.txt$/.test(f)).sort()) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    add('sealed-ocr-gen', uniq([text, ...problemParts(text)]));
  }
}

// 7. 练习记录里模型的输出（命令发回去修正、解题，说明和标签发去翻译）：题目可以看的才看，其余封存
for (const f of fs.readdirSync(rel('train/real/practice/attempts')).filter((f) => f.endsWith('.jsonl')).sort()) {
  for (const r of readJsonl(rel('train/real/practice/attempts', f))) {
    const p = pById.get(r.id);
    const parts = outputParts(p ? p.question : '', r.output);
    add(p && openPractice(p) ? 'attempts' : 'sealed-attempts', parts);
  }
}

// 8. 训练数据（train/data 下文件名不带 test 的；和 prune_vocab.py 的语料一样带上 ChatML 外壳）；带 test 的封存。高考真题原文件封存
for (const f of walk(rel('train/data')).filter((f) => f.endsWith('.jsonl')).sort()) {
  const sealed = path.basename(f).includes('test');
  for (const j of readJsonl(f)) {
    const parts = [];
    for (const m of j.messages || []) {
      let c = m.content;
      if (Array.isArray(c)) c = c.map((x) => (x && typeof x === 'object' ? x.text || '' : '')).join(' ');
      if (typeof c === 'string') parts.push(c, `<|im_start|>${m.role || 'user'}\n${c.trim()}<|im_end|>\n`);
    }
    for (const k of ['question', 'text', 'answer']) if (typeof j[k] === 'string') parts.push(j[k]);
    add(sealed ? 'sealed-train-data' : 'train-data', uniq(parts));
  }
}
for (const f of fs.readdirSync(rel('train/real/web/gaokao-bench')).filter((f) => f.endsWith('.json')).sort()) {
  for (const ex of JSON.parse(fs.readFileSync(rel('train/real/web/gaokao-bench', f), 'utf8')).example || []) {
    const q = Array.isArray(ex.question) ? ex.question.join(' ') : ex.question;
    // 练习题里的高考题就是从这里来的（含预留题），对不上编号，整组封存；可以看的那部分已经在练习题组里
    add('sealed-gaokao', uniq([q, ...(typeof q === 'string' ? problemParts(q) : [])]));
  }
}

// 只删词表删掉的是这些文字的词（prune_vocab.py 的 OTHER）：带附加符号的拉丁字母、西里尔、阿拉伯、韩文、泰文、印度诸文字等
const OTHER = [[0x0400, 0x06FF], [0x0750, 0x077F], [0x00C0, 0x00D6], [0x00D8, 0x00F6], [0x00F8, 0x024F], [0x1E00, 0x1EFF], [0xAC00, 0xD7AF], [0x1100, 0x11FF], [0x3130, 0x318F],
  [0x0E00, 0x0E7F], [0x0900, 0x0DFF], [0x0590, 0x05FF], [0x10A0, 0x10FF], [0x1000, 0x109F], [0x0530, 0x058F], [0x1780, 0x17FF], [0x0780, 0x07BF], [0x0E80, 0x0EFF], [0x1200, 0x139F]];
const hasOther = (s) => { for (const ch of s) { const c = ch.codePointAt(0); if (OTHER.some(([lo, hi]) => c >= lo && c <= hi)) return true; } return false; };

const manifest = {};
for (const [name, items] of Object.entries(groups)) {
  fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify(items));
  manifest[name] = { items: items.length, segments: items.reduce((n, it) => n + it.length, 0), itemsWithOther: items.filter((it) => it.some(hasOther)).length };
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1));
for (const [name, m] of Object.entries(manifest)) console.log(`${name}：${m.items} 条，${m.segments} 段，含其他语言字母的 ${m.itemsWithOther} 条`);
