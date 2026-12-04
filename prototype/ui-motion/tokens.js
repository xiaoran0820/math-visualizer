// 动效参数只在 motion.css 里写一份（:root 上的 --m-*、--ease-*），脚本从那里读，免得两边对不上。
const root = () => document.documentElement;
const cssVar = (name) => getComputedStyle(root()).getPropertyValue(name).trim();

export const motion = {
  // 系统“减少动态效果”打开，或原型里勾了对应开关（main.js 统一写成 html 上的 reduce-motion）
  get reduce() { return root().classList.contains('reduce-motion'); },
  // 原型的“慢放 4 倍”：所有时长乘这个数（只为看清楚，App 里没有）
  get k() { return root().classList.contains('slow-motion') ? 4 : 1; },
  ms(name) { return (parseFloat(cssVar(`--m-${name}`)) || 0) * this.k; },
  ease(name) { return cssVar(`--ease-${name}`) || 'ease'; },
  get dim() { return parseFloat(cssVar('--m-dim')) || 0.28; },
  get rise() { return parseFloat(cssVar('--m-rise')) || 4; },
};

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
