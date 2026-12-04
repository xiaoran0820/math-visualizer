// leader 对任务三“界面第 1 步”的独立核对：流式显示时先藏住没闭合的公式（holdOpenMath）。
// 只读副本，不改任何文件。用法：node docs/team/review/probe-ui1-stream.mjs [副本目录]
//
// 核对的是显示效果，不是它自己测试里的“再跑一遍不变”：
//   对每段完整文字 T 的每一个前缀 P，令 H = holdOpenMath(P)，用线上渲染用的 splitMath 把 H 和 T 各切一遍：
//   甲 H 是 P 的开头一段；
//   乙 H 里当成公式渲染的每一段，在 T 的最终渲染里也是同一段公式（位置、内容、行内/独立都一样）；
//   丙 H 里当成文字显示的每个字，在 T 的最终渲染里也是文字（不是某个公式的源码）；
//   丁 藏起来的那一截是从一个公式开头符号起的（没有无缘无故多藏）；
//   戊 P 变长时 H 不变短（变短就是字闪一下又没了）；
//   己 收完时（P = T）H = T（不等不算错：最终渲染不走这个函数，只数一下）；
//   庚 holdOpenMath(H) = H（它自己测试里查的那条，只数一下）。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const STAGING = process.argv[2] || '/Users/xiaoran/Desktop/java_project/.staging/任务三';
const LIVE = '/Users/xiaoran/Desktop/java_project/math-visualizer';
const { holdOpenMath } = await import(pathToFileURL(path.join(STAGING, 'public/motion/stream-text.js')).href);
const { examplesFor } = await import(pathToFileURL(path.join(STAGING, 'public/examples.js')).href);

// splitMath 没有导出：直接从副本的 markdown.js 里取出函数原文来跑，不自己抄一份
const mdSrc = fs.readFileSync(path.join(STAGING, 'public/lib/markdown.js'), 'utf8');
const mdLive = fs.readFileSync(path.join(LIVE, 'public/lib/markdown.js'), 'utf8');
const fnSrc = mdSrc.match(/function splitMath\(src\) \{[\s\S]*?\n\}\n/);
if (!fnSrc) throw new Error('没找到 splitMath');
const splitMath = new Function(`${fnSrc[0]}; return splitMath;`)();
console.log(`副本：${STAGING}`);
console.log(`副本和线上的 markdown.js 相同：${mdSrc === mdLive}`);

// 把 splitMath 的结果对回原文的位置
function spans(s) {
  const out = [];
  let off = 0;
  for (const p of splitMath(s)) {
    if ('text' in p) {
      if (!s.startsWith(p.text, off)) throw new Error(`文字段对不回原文：${JSON.stringify(s)}`);
      out.push({ kind: 'text', from: off, to: off + p.text.length });
      off += p.text.length;
    } else {
      let d;
      if (p.display && (s.startsWith('$$', off) || s.startsWith('\\[', off))) d = 2;
      else if (!p.display && s.startsWith('\\(', off)) d = 2;
      else if (!p.display && s[off] === '$') d = 1;
      else throw new Error(`公式段对不回原文：${JSON.stringify(s)} @${off}`);
      if (!s.startsWith(p.tex, off + d)) throw new Error(`公式内容对不回原文：${JSON.stringify(s)} @${off}`);
      const to = off + d + p.tex.length + d;
      out.push({ kind: 'math', from: off, to, tex: p.tex, display: !!p.display });
      off = to;
    }
  }
  if (off !== s.length) throw new Error(`长度对不上：${JSON.stringify(s)}`);
  return out;
}

const KINDS = ['甲 不是开头一段', '乙 流式里的公式最终不是这段公式', '丙 流式里露出了最终属于公式的源码', '丁 多藏了（藏的不是从公式开头起）', '戊 变短（闪一下）', '己 收完时不等于全文', '庚 再跑一遍会变'];
const OPENERS = ['$', '\\(', '\\['];

function checkText(T, tally, label) {
  const full = spans(T);
  const mathAt = new Map(full.filter((x) => x.kind === 'math').map((x) => [x.from, x]));
  const inMath = new Uint8Array(T.length);
  for (const x of full) if (x.kind === 'math') inMath.fill(1, x.from, x.to);
  const chars = [...T];
  let P = '';
  let prev = '';
  for (let n = 0; n <= chars.length; n++) {
    if (n > 0) P += chars[n - 1];
    const H = holdOpenMath(P);
    tally.prefixes++;
    const hit = (k, extra = '') => {
      tally.count[k]++;
      const ex = { label, T, P, H, extra };
      const list = tally.examples[k];
      if (list.length < 400) list.push(ex);
    };
    if (!P.startsWith(H)) { hit(0); prev = H; continue; }
    let bad1 = false, bad2 = false;
    for (const x of spans(H)) {
      if (x.kind === 'math') {
        const y = mathAt.get(x.from);
        if (!y || y.to !== x.to || y.display !== x.display || y.tex !== x.tex) bad1 = true;
      } else {
        for (let k = x.from; k < x.to; k++) if (inMath[k]) { bad2 = true; break; }
      }
    }
    if (bad1) hit(1);
    if (bad2) {
      hit(2);
      // 分类：是不是只有“末尾一个反斜杠，它其实是 \( 或 \[ 的前一半”这一种
      const offending = [];
      for (const x of spans(H)) if (x.kind === 'text') for (let k = x.from; k < x.to; k++) if (inMath[k]) offending.push(k);
      const y = mathAt.get(H.length - 1);
      const onlyTrailingSlash = offending.length === 1 && offending[0] === H.length - 1 && H.endsWith('\\') && y && (T.startsWith('\\(', y.from) || T.startsWith('\\[', y.from));
      // 另一种：转义的 \$ 后面紧跟 $，线上的 splitMath 把这两个 $ 当成独立公式的开头（它的 $$ 分支不看转义）
      const escDollar = offending.length === 1 && offending[0] === H.length - 1 && H.endsWith('\\$') && y && T.startsWith('$$', y.from);
      if (onlyTrailingSlash) tally.cls.c_slash++;
      else if (escDollar) tally.cls.c_escDollar++;
      else { tally.cls.c_other++; if (tally.otherC.length < 12) tally.otherC.push({ T, P, H }); }
    }
    if (H !== P) {
      const tail = P.slice(H.length).trimStart();
      if (!OPENERS.some((o) => tail.startsWith(o))) hit(3);
      // 藏住的那一截里，有多少字在最终渲染里其实是文字（不是公式）：只记最长的
      let textHidden = 0;
      for (let k = H.length; k < P.length; k++) if (!inMath[k] && P[k].trim()) textHidden++;
      if (textHidden > tally.maxTextHidden.n) tally.maxTextHidden = { n: textHidden, label, P: P.slice(-80) };
      if (textHidden > 0) tally.prefixesHidingText++;
    }
    if (H.length < prev.length && prev.trimEnd() !== H) {
      hit(4, `上一步显示 ${JSON.stringify(prev.slice(-12))}`);
      // 分类：末尾反斜杠（\( \[ 的前一半）／转义的 \$ 后面又来一个 $／其他
      if (prev.endsWith('\\') && !prev.endsWith('\\\\') && prev.slice(0, -1).trimEnd() === H && /^\\[(\[]/.test(P.slice(prev.length - 1))) tally.cls.e_slash++;
      else if (prev.endsWith('\\') && prev.slice(0, -1).trimEnd() === H && /^\\[(\[]/.test(P.slice(prev.length - 1))) tally.cls.e_slash2++;
      else if (prev.endsWith('\\$') && prev.slice(0, -1) === H && P.slice(prev.length - 1).startsWith('$$')) tally.cls.e_escDollar++;
      else { tally.cls.e_other++; if (tally.otherE.length < 12) tally.otherE.push({ T, P, H, prev }); }
    } else if (H.length < prev.length) tally.shrinkBySpace++;
    if (n === chars.length && H !== T) hit(5);
    if (holdOpenMath(H) !== H) hit(6);
    prev = H;
  }
}

function newTally() {
  return { texts: 0, prefixes: 0, count: KINDS.map(() => 0), examples: KINDS.map(() => []), maxTextHidden: { n: 0 }, prefixesHidingText: 0, shrinkBySpace: 0, cls: { c_slash: 0, c_escDollar: 0, c_other: 0, e_slash: 0, e_slash2: 0, e_escDollar: 0, e_other: 0 }, otherC: [], otherE: [] };
}

function report(name, tally, { showExamples = true, maxShow = 4 } = {}) {
  console.log(`\n== ${name}：${tally.texts} 段文字，${tally.prefixes} 个前缀 ==`);
  KINDS.forEach((k, i) => console.log(`  ${k}：${tally.count[i]}`));
  console.log(`  只因为去掉末尾空白而变短的：${tally.shrinkBySpace}（不算闪）`);
  console.log(`  藏住的一截里含“最终是文字”的字的前缀：${tally.prefixesHidingText}；最多一次藏了 ${tally.maxTextHidden.n} 个这样的字`);
  if (tally.count[2]) console.log(`  丙 的分类：只是末尾一个反斜杠（\\( 或 \\[ 的前一半）${tally.cls.c_slash}；转义的 \\$ 后面紧跟 $ ${tally.cls.c_escDollar}；其他 ${tally.cls.c_other}`);
  if (tally.count[4]) console.log(`  戊 的分类：末尾一个反斜杠 ${tally.cls.e_slash}；末尾两个以上反斜杠 ${tally.cls.e_slash2}；转义的 \\$ 后又来一个 $ ${tally.cls.e_escDollar}；其他 ${tally.cls.e_other}`);
  for (const e of tally.otherC) console.log(`     丙·其他：全文 ${JSON.stringify(e.T)} 收到 ${JSON.stringify(e.P)} 显示 ${JSON.stringify(e.H)}`);
  for (const e of tally.otherE) console.log(`     戊·其他：全文 ${JSON.stringify(e.T)} 收到 ${JSON.stringify(e.P)} 显示 ${JSON.stringify(e.H)} 上一步 ${JSON.stringify(e.prev)}`);
  if (!showExamples) return;
  KINDS.forEach((k, i) => {
    if (!tally.count[i]) return;
    const seen = new Set();
    const list = tally.examples[i].slice().sort((a, b) => a.T.length - b.T.length || a.P.length - b.P.length).filter((e) => { const key = e.T; if (seen.has(key)) return false; seen.add(key); return true; });
    console.log(`  — ${k} 的例子（按全文长短排，最多 ${maxShow} 个）：`);
    for (const e of list.slice(0, maxShow)) console.log(`     全文 ${JSON.stringify(e.T.slice(0, 60))} 收到 ${JSON.stringify(e.P.slice(-40))} 显示 ${JSON.stringify(e.H.slice(-40))} ${e.extra}`);
  });
}

// 1 示例题（三种语言、题目和解答）
{
  const t = newTally();
  for (const lang of ['zh', 'ja', 'en']) for (const ex of examplesFor(lang)) for (const f of ['problem', 'solution']) {
    if (!ex[f]) continue;
    t.texts++;
    checkText(ex[f], t, `${lang} ${ex.id} ${f}`);
  }
  report('示例题', t);
}

// 2 假模型的固定输出（浏览器里看的就是这几段）
{
  const src = fs.readFileSync(path.join(STAGING, 'scripts/mock-llm.js'), 'utf8');
  const t = newTally();
  for (const m of src.matchAll(/^const (OCR|SOLVE|SOLVE_JA|SOLVE_EN|SOLVE_THINK) = ('(?:[^'\\]|\\.)*');/gm)) {
    const text = new Function(`return ${m[2]};`)();
    t.texts++;
    checkText(text, t, `mock ${m[1]}`);
  }
  report('假模型的固定输出', t);
}

// 3 开发集（可以逐题看）
{
  const { PROBLEMS } = await import(pathToFileURL(path.join(LIVE, 'eval/problems.js')).href);
  const t = newTally();
  for (const p of PROBLEMS) {
    const text = p.problem ?? p.question ?? p.text;
    if (typeof text !== 'string') continue;
    t.texts++;
    checkText(text, t, `dev ${p.id}`);
  }
  report('开发集题目', t);
}

// 4 练过的 948 道真题的题目（训练划分、去掉预留；题目文字是版权内容，这里只报数，例子不打印原文）
{
  const rows = fs.readFileSync(path.join(LIVE, 'train/real/practice/problems.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const reserved = new Set(fs.readFileSync(path.join(LIVE, 'docs/team/reserved-ids.txt'), 'utf8').split(/\s+/).filter(Boolean));
  const t = newTally();
  const idsByKind = KINDS.map(() => new Set());
  for (const r of rows) {
    if (r.split !== 'train' || reserved.has(r.id)) continue;
    for (const f of ['question', 'answer']) {
      if (typeof r[f] !== 'string' || !r[f]) continue;
      const before = t.count.slice();
      t.texts++;
      checkText(r[f], t, `${r.id} ${f}`);
      t.count.forEach((c, i) => { if (c > before[i]) idsByKind[i].add(`${r.id} ${f}`); });
    }
  }
  report('练习题的题目和答案（948 道）', t, { showExamples: false });
  KINDS.forEach((k, i) => { if (idsByKind[i].size) console.log(`  ${k}：涉及 ${idsByKind[i].size} 段，题号 ${[...idsByKind[i]].slice(0, 12).join('、')}${idsByKind[i].size > 12 ? ' …' : ''}`); });
  // 孤零零的 $（最终渲染里是文字的 $）有多少段
  let lone = 0;
  for (const r of rows) {
    if (r.split !== 'train' || reserved.has(r.id)) continue;
    const q = r.question || '';
    const sp = spans(q);
    if (sp.some((x) => x.kind === 'text' && /(^|[^\\])\$/.test(q.slice(x.from, x.to)))) lone++;
  }
  console.log(`  题目里有“最终当文字显示的 $”的：${lone} 道`);
}

// 5 随机串：把公式符号、反斜杠、空行、普通字随机拼起来
{
  const TOK = ['$', '$', '$$', '\\(', '\\)', '\\[', '\\]', '\\', '\\$', '\n', '\n\n', ' ', 'a', 'x^2', '，', '5', '\\frac{1}{2}', '(', ')', '[', ']'];
  let seed = 20261203;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const t = newTally();
  const N = 300000;
  for (let k = 0; k < N; k++) {
    const len = 1 + Math.floor(rnd() * 10);
    let s = '';
    for (let j = 0; j < len; j++) s += TOK[Math.floor(rnd() * TOK.length)];
    t.texts++;
    checkText(s, t, 'rand');
  }
  report(`随机串（种子 20261203，${N} 段）`, t, { maxShow: 6 });
}

// 6 我先想到的几种情况，直接看输出
{
  console.log('\n== 指定的例子 ==');
  const cases = [
    ['末尾的反斜杠（可能是 \\( 的前一半）', '设 \\'],
    ['上一例再来一个字', '设 \\(x'],
    ['孤零零的 $，后面没有空行', '约 $5 元，后面还有一长句话'],
    ['孤零零的 $，后面有空行', '约 $5 元\n\n下一段'],
    ['转义的 \\$ 后面紧跟行内公式', '\\$$x$ 元'],
    ['独立公式收到一半', '$$x^2$'],
    ['公式外的 \\\\[2pt]', '第一行 \\\\[2pt] 第二行'],
    ['先文字 $，空行，再一个没闭合的 $', '$a\n\n$b'],
  ];
  for (const [name, s] of cases) console.log(`  ${name}：收到 ${JSON.stringify(s)} → 显示 ${JSON.stringify(holdOpenMath(s))}；最终渲染切成 ${JSON.stringify(splitMath(s))}`);
}
