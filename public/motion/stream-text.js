// 流式文字的小工具（规范 docs/ui-motion.md 4.4）。不依赖页面，可以在 Node 里直接跑（测试：test/stream-text.test.js）。

// 流式文字里还没闭合的公式先不显示，等闭合了整段一起出来。
// 否则会先露出 LaTeX 原文（“$BC”），下一拍又变成排好的公式，一闪一跳（原型在 WebKit 截图里看到过）。
// 哪些算公式、怎样算闭合，和 public/lib/markdown.js 的 splitMath 一样：$$…$$、\[…\]、\(…\)、$…$；
// 行内的 $…$ 不跨空行，前面是反斜杠的 \$ 是普通的钱符号。原型（prototype/ui-motion/stream-text.js）只认 $ 和 $$，这里补上了另外两种。
// 只在“还在收”的时候用；收完以后照原文显示，不经过这里。
export function holdOpenMath(s) {
  const src = String(s ?? '');
  const cut = (i) => src.slice(0, i).trimEnd();
  let i = 0;
  while (i < src.length) {
    if (src.startsWith('$$', i)) {
      const j = src.indexOf('$$', i + 2);
      if (j < 0) return cut(i);
      i = j + 2;
      continue;
    }
    if (src.startsWith('\\[', i) || src.startsWith('\\(', i)) {
      const j = src.indexOf(src[i + 1] === '[' ? '\\]' : '\\)', i + 2);
      if (j < 0) return cut(i);
      i = j + 2;
      continue;
    }
    if (src[i] === '$' && src[i - 1] !== '\\') {
      const j = src.indexOf('$', i + 1);
      // 已经隔了空行：按 splitMath 的规矩，这个 $ 闭合不了，只是普通文字，不用藏
      const crossesBlank = src.slice(i + 1, j < 0 ? src.length : j).includes('\n\n');
      if (j < 0 && !crossesBlank) return cut(i);
      if (j > i + 1 && !crossesBlank) { i = j + 1; continue; }
    }
    i++;
  }
  return src;
}
