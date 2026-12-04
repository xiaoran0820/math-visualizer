// 修剪词表的语料补充：App 运行时真正拼出来的完整提示（和 LlamaEngine.swift 一样的 ChatML 外壳）。
// 只收消息内容是不够的：外壳里的 assistant 这个词不在内容里，第一版词表把它删了（拆成 ass + istant），
// 每次生成的提示都多了一个词（2026-12-01 试跑时发现）。
//   node train/prune/prompt-texts.mjs   → train/prune/prompt-texts.json（字符串数组，prune_vocab.py keep 会读）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../../public/lib/prompts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { PROBLEMS } = await import(path.join(ROOT, 'eval', 'problems.js'));
const MARKER = '<__media__>'; // mtmd_default_marker()

// 和 LlamaEngine.generate 相同：内容去掉首尾空白；第一条系统消息单独分词（前缀缓存）；图片放在用户文字之前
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
  out.push(...prompt.split(MARKER)); // 图片两边的文字分开分词
  return out;
}

const texts = [];
const sys = (s) => ({ role: 'system', content: s });
const user = (s, image = false) => ({ role: 'user', content: s, image });
// 识别：第一次，以及各种重新识别的说明
const reasons = ['too-little', 'translated', 'truncated', 'repetitive', 'figure']; // 和 prompts.js 的 ocrRetryHintFor 一致
const hints = ['', P.OCR_RETRY_HINT, P.OCR_RETRY_TRUNCATED, P.OCR_RETRY_TRANSLATED, P.OCR_RETRY_FIGURE, P.OCR_RETRY_REPEAT,
  P.ocrRetryHint(''), ...reasons.map((r) => P.ocrRetryHintFor([r])), P.ocrRetryHintFor(reasons)];
for (const h of new Set(hints)) texts.push(...chat([sys(P.OCR_SYSTEM), user(P.ocrUserText(h), true)]));
// 分析、修正、解题：开发集的题目文字
const cmds = ['A = (0, 0)', 'f(x) = x^2'];
const errors = [{ line: 2, src: 'B = Foo(A)', message: '不认识的函数 Foo' }];
for (const p of PROBLEMS) {
  for (const system of [P.ANALYZE_SYSTEM_TUNED, P.ANALYZE_SYSTEM]) {
    texts.push(...chat([sys(system), user(P.analyzeUserText(p.text, '', false))]));
    texts.push(...chat([sys(system), user(P.analyzeUserText(p.text, '', true), true)]));
    texts.push(...chat([sys(system), user(P.repairUserText(p.text, cmds, errors, ['题目条件没有满足']))]));
  }
  for (const lang of P.SOLVE_LANGS) texts.push(...chat([sys(P.solveSystemFor(lang)), user(P.solveUserText(p.text, cmds, lang))], true));
}
// 引擎在思考超出上限时写入的话（LlamaEngine.swift），以及模型自带的对话模板
texts.push('\n\nConsidering the limited time by the user, I have to give the solution based on the thinking directly now.\n</think>\n\n');
texts.push(fs.readFileSync(path.join(ROOT, 'train', 'base', 'Qwen3.5-2B', 'chat_template.jinja'), 'utf8'));
fs.writeFileSync(path.join(ROOT, 'train', 'prune', 'prompt-texts.json'), JSON.stringify(texts));
console.log(`完整提示 ${texts.length} 段 → train/prune/prompt-texts.json`);
