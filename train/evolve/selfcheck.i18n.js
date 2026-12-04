// 自查说明的日文、英文草稿（selfcheck.js 每条问题的 ui = [键, 参数]）。
// 冻结解除后并进 public/lib/i18n/ja.js、en.js，键加前缀 'selfcheck.'（和 'check.' 那一组一样：只在日文、英文里有，
// 中文界面直接显示 selfcheck.js 给的中文原文，见 public/lib/i18n.js 的 say）。
// 写法和那两个文件一致：值是带 {参数} 的字符串，或者 (参数, 帮手) => 字符串。显示在 {…} 里的式子写成 {{expr}}：
// 外面一层是原样的花括号，里面的 {expr} 换成式子。
// 还没请人看过日文、英文的措辞；并进去之前请 leader 安排核对。

export const ja = {
  'selfcheck.emptyTemplate': '文字の {{expr}} が空欄で表示されています',
  'selfcheck.noValue': '文字の {{expr}} が「{shown}」と表示されています',
  'selfcheck.reversedInterval': '文字の区間 {text} は左端が右端より大きくなっています',
  'selfcheck.specialOffGraph': '「{label}」とした点 ({x}, {y}) が関数のグラフ上にありません',
  'selfcheck.zeroNotZero': '「{label}」とした点の y 座標が 0 ではありません',
  'selfcheck.notExtremum': ({ label, x, y, kind }) => `「${label}」とした点 (${x}, ${y}) は${kind === 'max' ? '極大' : '極小'}点ではありません`,
  'selfcheck.textPointMissing': '説明にある {text} という点が図にありません',
  'selfcheck.textFnValue': '説明では {f}({x}) = {written} ですが、図の関数の値は {actual} です',
  'selfcheck.namedValue': '説明では {name} = {written} ですが、図で計算した値は {actual} です',
  'selfcheck.zeroSegment': '線分 {name} の長さが 0 です',
  'selfcheck.polygonDup': '多角形 {name} に重なっている頂点があります',
  'selfcheck.signWrong': ({ name, axis, sign, value }) => `問題では ${name} の ${axis} 座標は${sign === 'pos' ? '正' : '負'}ですが、図では ${value} です`,
  'selfcheck.unresolved': '文字の {…} が計算できず、「{text}」のまま表示されています',
};

export const en = {
  'selfcheck.emptyTemplate': 'the text {{expr}} shows up empty',
  'selfcheck.noValue': 'the text {{expr}} shows “{shown}”',
  'selfcheck.reversedInterval': 'in the interval {text} the left end is greater than the right end',
  'selfcheck.specialOffGraph': 'the point labeled “{label}” ({x}, {y}) is not on the graph of the function',
  'selfcheck.zeroNotZero': 'the point labeled “{label}” does not have y = 0',
  'selfcheck.notExtremum': ({ label, x, y, kind }) => `the point labeled “${label}” (${x}, ${y}) is not a local ${kind === 'max' ? 'maximum' : 'minimum'}`,
  'selfcheck.textPointMissing': 'the explanation mentions {text}, but the figure has no such point',
  'selfcheck.textFnValue': 'the explanation says {f}({x}) = {written}, but the function in the figure gives {actual}',
  'selfcheck.namedValue': 'the explanation says {name} = {written}, but the figure computes {actual}',
  'selfcheck.zeroSegment': 'segment {name} has length 0',
  'selfcheck.polygonDup': 'polygon {name} has two coinciding vertices',
  'selfcheck.signWrong': ({ name, axis, sign, value }) => `the problem requires the ${axis}-coordinate of ${name} to be ${sign === 'pos' ? 'positive' : 'negative'}, but it is ${value} in the figure`,
  'selfcheck.unresolved': 'a {…} in the text could not be computed and is shown as “{text}”',
};
