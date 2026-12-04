// 流式文字的小工具。不依赖页面，可以在 Node 里直接跑（检查见 check-refs.mjs）。

// 流式文字里还没闭合的公式（$… 或 $$…）先不显示，等闭合了整段一起出来。
// 否则会先露出 LaTeX 原文（“$BC”），下一拍又变成排好的公式，一闪一跳（WebKit 截图里看到过）。
export function holdOpenMath(s) {
  const text = String(s ?? '');
  let open = -1;
  let delim = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') { i++; continue; }
    if (c !== '$') continue;
    if (open < 0) { delim = text[i + 1] === '$' ? '$$' : '$'; open = i; i += delim.length - 1; }
    else if (delim === '$') open = -1;
    else if (text[i + 1] === '$') { open = -1; i++; }
  }
  return open < 0 ? text : text.slice(0, open).trimEnd();
}
