// 流式识别时没闭合的公式先不显示（public/motion/stream-text.js，规范 docs/ui-motion.md 4.4）。
// 从原型的 prototype/ui-motion/check-refs.mjs 搬过来：每道示例题、三种语言、逐字的每一个前缀都查一遍。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdOpenMath } from '../public/motion/stream-text.js';
import { examplesFor } from '../public/examples.js';

const stable = (s) => holdOpenMath(s) === s;

test('示例题逐字的每一个前缀：不露出没闭合的公式，收完时原文不变', () => {
  let prefixes = 0;
  const wrong = [];
  for (const lang of ['zh', 'ja', 'en']) {
    for (const ex of examplesFor(lang)) {
      for (const field of ['problem', 'solution']) {
        const full = ex[field];
        if (!full) continue;
        const chars = [...full];
        if (!stable(full)) wrong.push(`${lang} ${ex.id} ${field}：全文本身的公式没闭合`);
        for (let i = 0; i <= chars.length; i++) {
          const s = chars.slice(0, i).join('');
          const out = holdOpenMath(s);
          prefixes++;
          // 显示的是收到的开头一段；这一段自己不再含没闭合的公式；收完时一个字不少
          if (!s.startsWith(out) || !stable(out) || (i === chars.length && out !== s)) wrong.push(`${lang} ${ex.id} ${field} 第 ${i} 字：${JSON.stringify(out.slice(-20))}`);
        }
      }
    }
  }
  assert.deepEqual(wrong, []);
  assert.ok(prefixes > 2000, `前缀只有 ${prefixes} 个，示例题是不是没读到`);
});

test('边界例子', () => {
  const cases = [
    // 原型里的 6 个
    ['$a$$b$', '$a$$b$'],
    ['$a$$b', '$a$'],
    ['$$x', ''],
    ['$$x$$ 和 $y', '$$x$$ 和'],
    ['价格 \\$5', '价格 \\$5'],
    ['如图，在 $\\triangle ABC$ 中，$BC', '如图，在 $\\triangle ABC$ 中，'],
    // markdown.js 也认的 \( \) 和 \[ \]
    ['设 \\(x', '设'],
    ['设 \\(x\\) 为正数', '设 \\(x\\) 为正数'],
    ['\\[x^2', ''],
    ['已知\n\\[x^2+1\\]\n求', '已知\n\\[x^2+1\\]\n求'],
    // 隔了空行的 $ 闭合不了，是普通文字（和 splitMath 一样），后面的不藏
    ['约 $5 元\n\n下一段', '约 $5 元\n\n下一段'],
    ['', ''],
  ];
  for (const [s, want] of cases) assert.equal(holdOpenMath(s), want, JSON.stringify(s));
});
