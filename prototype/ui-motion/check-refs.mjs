// 逐条列出：每道内置示例题、每种语言、解题思路的每一段，原型会高亮哪些对象、把参数调到多少；
// 以及每条题目条件对应哪些对象。只读，不改任何文件。
// 用法（在 math-visualizer 目录下）：node prototype/ui-motion/check-refs.mjs
import { buildScene } from '../../public/lib/scene.js';
import { extractFacts } from '../../public/lib/constraints.js';
import { examplesFor } from '../../public/examples.js';
import { indexScene, refsOfStep, refsOfFact, splitBlocks, isEmptyRefs } from './refs.js';

const show = (r) => {
  const parts = [];
  if (r.names.size) parts.push(`对象[${[...r.names].join(' ')}]`);
  if (r.segs.length) parts.push(`描线[${r.segs.map((s) => s.join('')).join(' ')}]`);
  if (r.tris.length) parts.push(`三角形[${r.tris.map((s) => s.join('')).join(' ')}]`);
  if (r.angles.length) parts.push(`角[${r.angles.map((s) => s.join('')).join(' ')}]`);
  if (r.rings.length) parts.push(`圈点[${r.rings.join(' ')}]`);
  if (r.params.size) parts.push(`参数[${[...r.params].map(([k, v]) => `${k}=${v}`).join(' ')}]`);
  return parts.join(' ') || '（无）';
};

let steps = 0, empty = 0;
for (const lang of ['zh', 'ja', 'en']) {
  for (const ex of examplesFor(lang)) {
    const scene = buildScene(ex.analysis.commands, {});
    const idx = indexScene(scene);
    console.log(`\n## ${lang} ${ex.id}「${ex.label}」 ${scene.mode}`);
    splitBlocks(ex.solution).forEach((b, i) => {
      const r = refsOfStep(b, idx);
      steps++;
      if (isEmptyRefs(r) && !r.params.size) empty++;
      console.log(`  步骤${i + 1}: ${show(r)}\n         ${b.replace(/\n/g, ' ').slice(0, 110)}`);
    });
    if (lang === 'zh') {
      for (const f of extractFacts(ex.problem).facts) console.log(`  条件 ${f.desc}: ${show(refsOfFact(f.check, idx))}`);
    }
  }
}
console.log(`\n共 ${steps} 段，其中 ${empty} 段没有找到可以高亮的对象或参数`);

// 原型按“段落、列表的每一项、小标题”的先后把 splitBlocks 的结果和页面上的元素一一对上：两边的段数必须相同
import { renderMarkdown } from '../../public/lib/markdown.js';
let bad = 0;
for (const lang of ['zh', 'ja', 'en']) {
  for (const ex of examplesFor(lang)) {
    if (!ex.solution) continue;
    const html = renderMarkdown(ex.solution);
    const n = (html.match(/<p[\s>]/g) || []).length + (html.match(/<li[\s>]/g) || []).length + (html.match(/<h4[\s>]/g) || []).length;
    const m = splitBlocks(ex.solution).length;
    if (n !== m) { bad++; console.log(`段数对不上：${lang} ${ex.id} 页面 ${n} 段，splitBlocks ${m} 段`); }
  }
}
console.log(bad ? `有 ${bad} 道题的段数对不上` : '所有示例、三种语言的解题思路：页面段数和 splitBlocks 段数都一致');

// 流式识别时没闭合的公式先不显示：每道示例题、三种语言、逐字的每一个前缀都查一遍
import { holdOpenMath } from './stream-text.js';
let prefixes = 0, wrong = 0;
const balanced = (s) => holdOpenMath(s) === s;
for (const lang of ['zh', 'ja', 'en']) {
  for (const ex of examplesFor(lang)) {
    const chars = [...ex.problem];
    if (!balanced(ex.problem)) { wrong++; console.log(`题目本身的公式没闭合：${lang} ${ex.id}`); }
    for (let i = 0; i <= chars.length; i++) {
      const s = chars.slice(0, i).join('');
      const out = holdOpenMath(s);
      prefixes++;
      if (!s.startsWith(out) || !balanced(out) || (i === chars.length && out !== s)) { wrong++; console.log(`前缀处理不对：${lang} ${ex.id} 第 ${i} 字：${JSON.stringify(out.slice(-20))}`); }
    }
  }
}
const cases = [['$a$$b$', '$a$$b$'], ['$a$$b', '$a$'], ['$$x', ''], ['$$x$$ 和 $y', '$$x$$ 和'], ['价格 \\$5', '价格 \\$5'], ['如图，在 $\\triangle ABC$ 中，$BC', '如图，在 $\\triangle ABC$ 中，']];
for (const [s, want] of cases) if (holdOpenMath(s) !== want) { wrong++; console.log(`例子不对：${JSON.stringify(s)} → ${JSON.stringify(holdOpenMath(s))}，应为 ${JSON.stringify(want)}`); }
console.log(wrong ? `流式公式：有 ${wrong} 处不对` : `流式公式：${prefixes} 个前缀、${cases.length} 个边界例子都对（不露出没闭合的公式，整段收完时原文不变）`);
