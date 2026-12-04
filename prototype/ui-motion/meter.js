// 掉帧量法：动画进行的每一段（作图、核对、修正、换步骤、惯性），用 requestAnimationFrame 记下每一帧的时间戳，
// 算相邻两帧的间隔。屏幕刷新间隔取这一段间隔的中位数（60 Hz 约 16.7 ms，120 Hz 约 8.3 ms）；
// 一次间隔是刷新间隔的 k 倍（四舍五入），就算掉了 k−1 帧。另外按 60 Hz 再算一遍（间隔 / 16.7 ms），
// 免得整段都卡在 30 帧时中位数本身就是 33 ms、看不出掉帧。
// Chromium 里另外用 Long Animation Frames 接口记下超过 50 ms 的长帧（Safari 没有这个接口，只有前一种）。
// 结果放在 window.__motion.stats，界面右下角可以打开一个小面板。注意：页面在后台（标签页没显示）时
// requestAnimationFrame 会被浏览器降频，那时量出来的数不算数，记录里会标出 hidden。

const stats = [];
const active = new Map(); // 名字 → { t0, frames: [] }
let raf = 0;
let lastT = 0;
let longFrames = [];
let panel = null;
let label = (s) => `${s.name}: ${s.frames} 帧，掉 ${s.dropped} 帧，最长 ${s.max} ms`;

try {
  const po = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) longFrames.push({ t: e.startTime, d: e.duration });
    if (longFrames.length > 200) longFrames = longFrames.slice(-200);
  });
  po.observe({ type: 'long-animation-frame', buffered: false });
} catch { /* 不支持的浏览器（Safari）：只用帧间隔 */ }

function loop(t) {
  if (lastT) for (const seg of active.values()) seg.frames.push(t - lastT);
  lastT = t;
  raf = active.size ? requestAnimationFrame(loop) : 0;
  if (!raf) lastT = 0;
}

export function begin(name) {
  if (active.has(name)) end(name);
  active.set(name, { t0: performance.now(), frames: [], hidden: document.visibilityState !== 'visible' });
  if (!raf) raf = requestAnimationFrame(loop);
}

export function end(name) {
  const seg = active.get(name);
  if (!seg) return null;
  active.delete(name);
  const iv = seg.frames.filter((x) => x > 0);
  if (!iv.length) return null;
  const sorted = [...iv].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const refresh = Math.max(4, median);
  const dropped = iv.reduce((s, x) => s + Math.max(0, Math.round(x / refresh) - 1), 0);
  const dropped60 = iv.reduce((s, x) => s + Math.max(0, Math.round(x / 16.667) - 1), 0);
  const t1 = performance.now();
  const longs = longFrames.filter((f) => f.t >= seg.t0 && f.t <= t1);
  const s = {
    name,
    ms: Math.round(t1 - seg.t0),
    frames: iv.length,
    refreshMs: +refresh.toFixed(1),
    dropped,
    dropped60,
    max: +sorted[sorted.length - 1].toFixed(1),
    p95: +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))].toFixed(1),
    longFrames: longs.length,
    longestFrame: longs.length ? +Math.max(...longs.map((f) => f.d)).toFixed(1) : 0,
    hidden: seg.hidden || document.visibilityState !== 'visible',
    reduce: document.documentElement.classList.contains('reduce-motion'),
    width: innerWidth,
    // 每一帧的间隔（毫秒，取整）：看长的那一帧落在这一段的开头（准备工作）还是中间（动画本身）
    intervals: iv.map((x) => Math.round(x)),
  };
  stats.push(s);
  if (panel) panel.textContent = label(s);
  return s;
}

// 一段动画被换题等打断：不记这一段
export function cancel(name) {
  active.delete(name);
}

export function setPanel(el, fmt) {
  panel = el;
  if (fmt) label = fmt;
  if (panel && stats.length) panel.textContent = label(stats[stats.length - 1]);
}

globalThis.__motion = { stats, begin, end };
