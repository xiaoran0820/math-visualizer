// 作图引擎自己写进图里、写进“程序理解的公式”里的几个词。只给人看，不发给模型，所以可以跟着界面语言换；
// 默认是中文（评测、服务端、测试都不设置它，结果和以前一样）。界面换语言时由 app.js 调用 setDisplayWords。
export const WORDS = { yes: '是', no: '否', otherwise: '其他' };

export function setDisplayWords(words) {
  for (const k of Object.keys(WORDS)) if (typeof words?.[k] === 'string') WORDS[k] = words[k];
}
