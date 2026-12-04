// 式子逐点对照在开发集上试（docs/self-evolve.md 9.5；leader 2026-12-03 18:40 第 2 条）。
// 命令取任务四的 train/teacher/ideal/dev.json（只读）。所求那一行原来标 #result，这里换成 #expr(滑块, 量)。
// 再故意写错式子、写错配对，逐条列出程序的结论；不抽查，每一种都列。
//   node train/evolve/exprcheck.mjs
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, rel } from './lib/data.mjs';
import { exprcheck, fmt, MIN_POSITIONS } from './lib/exprcheck.mjs';

const dev = JSON.parse(fs.readFileSync(path.join(ROOT, 'train/teacher/ideal/dev.json'), 'utf8'));
const cmdsOf = (id) => {
  const c = dev.items[id]?.commands;
  if (!Array.isArray(c)) throw new Error(`dev.json 里没有 ${id} 的命令`);
  return [...c];
};
// 把以 prefix 开头的那一行换掉（找不到就停，免得悄悄试了别的东西）
const swap = (cmds, prefix, line) => {
  const i = cmds.findIndex((c) => c.trim().startsWith(prefix));
  if (i < 0) throw new Error(`命令里没有以 ${prefix} 开头的行`);
  const out = [...cmds];
  out[i] = line;
  return out;
};

// ---------- moving-point：s 是动点走过的路程，y1 = Area(△APD)，正确的式子 g(x) = If(x <= 4, 2x, 8) ----------
const mp = cmdsOf('moving-point');
const G = (def, tag = '#expr(s, y1)') => (cmds) => swap(cmds, 'g(x)', `g(x) = ${def} ${tag}`);
const cases = [
  { group: '对的式子', name: '对的式子（任务四的理想命令，#result 换成 #expr）', make: G('If(x <= 4, 2x, 8)'), expect: 'consistent' },
  { group: '对的式子', name: '同一个式子换写法：min(2x, 8)', make: G('min(2x, 8)'), expect: 'consistent' },
  { group: '对的式子', name: '同一个式子换写法：If(x > 4, 8, 2x)', make: G('If(x > 4, 8, 2x)'), expect: 'consistent' },
  { group: '式子画不出来', name: 'Min(2x, 8)（GeoGebra 的写法）', make: G('Min(2x, 8)'), expect: 'bad-pairing', note: '引擎报“未知命令「Min」”（小写 min 认），式子没画出来，程序说没有核对；记给任务四' },
  { group: '改一个系数', name: '前一段 2x → 3x', make: G('If(x <= 4, 3x, 8)'), expect: 'inconsistent' },
  { group: '改一个系数', name: '前一段 2x → 2.1x', make: G('If(x <= 4, 2.1x, 8)'), expect: 'inconsistent' },
  { group: '改一个系数', name: '后一段 8 → 9', make: G('If(x <= 4, 2x, 9)'), expect: 'inconsistent' },
  { group: '改一个系数', name: '后一段 8 → 8 + 0.001(x − 4)（只差一点）', make: G('If(x <= 4, 2x, 8 + 0.001(x - 4))'), expect: 'inconsistent' },
  { group: '挪分段点', name: '4 → 5', make: G('If(x <= 5, 2x, 8)'), expect: 'inconsistent' },
  { group: '挪分段点', name: '4 → 4.1', make: G('If(x <= 4.1, 2x, 8)'), expect: 'inconsistent' },
  { group: '挪分段点', name: '4 → 3.9', make: G('If(x <= 3.9, 2x, 8)'), expect: 'inconsistent' },
  { group: '挪分段点', name: '4 → sqrt(16.4) ≈ 4.05（分段点写成式子，程序读不出式子的分段点）', make: G('If(x <= sqrt(16.4), 2x, 8)'), expect: 'inconsistent' },
  { group: '挪分段点', name: '4 → 4.0001（错的那一段比取点的间隔还窄）', make: G('If(x <= 4.0001, 2x, 8)'), expect: 'consistent', note: '抓不住：差别只在 (4, 4.0001] 这一段，最大差 0.0002' },
  { group: '漏一段', name: '只写前一段 2x', make: G('2x'), expect: 'inconsistent' },
  { group: '漏一段', name: '只写后一段 8', make: G('8'), expect: 'inconsistent' },
  { group: '后一段写错', name: '后一段 16 − 2x（在分段点连续）', make: G('If(x <= 4, 2x, 16 - 2x)'), expect: 'inconsistent' },
  { group: '只在初始位置碰巧相等', name: 'x²（s = 2 时都是 4）', make: G('x^2'), expect: 'inconsistent' },
  { group: '只在初始位置碰巧相等', name: '常数 4（s = 2 时都是 4）', make: G('4'), expect: 'inconsistent' },
  { group: '只在初始位置碰巧相等', name: '4x − 4（s = 2 时都是 4）', make: G('4x - 4'), expect: 'inconsistent' },
  { group: '配对不合约定', name: '没写对照：只写 #expr', make: G('If(x <= 4, 2x, 8)', '#expr'), expect: 'bad-pairing' },
  { group: '配对不合约定', name: '参数不是滑块：#expr(A, y1)', make: G('If(x <= 4, 2x, 8)', '#expr(A, y1)'), expect: 'bad-pairing' },
  { group: '配对不合约定', name: '量不是数：#expr(s, t)（t 是三角形）', make: G('If(x <= 4, 2x, 8)', '#expr(s, t)'), expect: 'bad-pairing' },
  { group: '配对不合约定', name: '量只是 s 的算式：y1 = If(s <= 4, 2s, 8)', make: (c) => swap(G('If(x <= 4, 2x, 8)')(c), 'y1', 'y1 = If(s <= 4, 2s, 8)'), expect: 'bad-pairing' },
  { group: '配对不合约定', name: '量用到了式子本身：y1 = g(s)', make: (c) => swap(G('If(x <= 4, 2x, 8)')(c), 'y1', 'y1 = g(s)'), expect: 'bad-pairing' },
  { group: '配对不合约定', name: '量是量出来的，但量的对象不随 s 动：y1 = Area(Polygon(A, B, C))', make: (c) => swap(G('If(x <= 4, 2x, 8)')(c), 'y1', 'y1 = Area(Polygon(A, B, C))'), expect: 'bad-pairing' },
  {
    group: '构造和式子错得一样', name: '动点速度写错（P 的横坐标写成 s/2），式子按错的构造写成 If(x <= 4, x, 4)',
    make: (c) => swap(G('If(x <= 4, x, 4)')(c), 'P =', 'P = (If(s <= 4, s / 2, 2), If(s <= 4, 0, s - 4))'), expect: 'consistent', note: '抓不住：量本身错了，式子跟着错，两边一致（9.2 写明的盲区）',
  },
];

const rows = [];
for (const c of cases) {
  const cmds = c.make(mp);
  const r = exprcheck(cmds);
  if (r.length !== 1) throw new Error(`${c.name}：应当找到 1 个 #expr，找到 ${r.length} 个`);
  const x = r[0];
  rows.push({ problem: 'moving-point', group: c.group, name: c.name, expect: c.expect, status: x.status, asExpected: x.status === c.expect, positions: x.positions, compared: x.compared, mismatches: x.mismatches, first: x.first, breakpoints: x.breakpoints, message: x.message, note: c.note });
}

// ---------- quad-param：现在的引擎量不出“闭区间上的最小值”，只能用 Extremum（区间内的极值点）凑一个量 ----------
{
  const qp = cmdsOf('quad-param');
  const cmds = [...swap(qp, 'g(t)', 'g(t) = If(t < 0, 3, If(t <= 2, 3 - t^2, 7 - 4t)) #expr(a, y1)'), 'y1 = y(m)'];
  const x = exprcheck(cmds)[0];
  rows.push({ problem: 'quad-param', group: '现在的引擎', name: '对的式子，量用 y1 = y(m)（m = Extremum(h, 1)，只有 0 < a < 2 时有）', expect: 'unchecked', status: x.status, asExpected: x.status === 'unchecked', positions: x.positions, compared: x.compared, mismatches: x.mismatches, first: x.first, breakpoints: x.breakpoints, message: x.message, note: '要等“闭区间上的最值”落地：a ≤ 0、a ≥ 2 时 Extremum 为空，图里量不出最小值' });
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const out = path.join(ROOT, 'train/evolve/runs', `exprcheck-${stamp}`);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ minPositions: MIN_POSITIONS, rows }, null, 1));
for (const r of rows) {
  console.log(`${r.asExpected ? '✓' : '✗ 和预期不同'} [${r.problem}·${r.group}] ${r.name}`);
  console.log(`    结论 ${r.status}：${r.message}${r.positions ? `（取了 ${r.positions} 个位置，对照得了 ${r.compared} 个，不一致 ${r.mismatches} 个；式子的分段点 ${JSON.stringify(r.breakpoints.formula)}，构造的分段点 ${JSON.stringify(r.breakpoints.construction)}）` : ''}${r.note ? `\n    ${r.note}` : ''}`);
}
const off = rows.filter((r) => !r.asExpected);
console.log(`\n共 ${rows.length} 种，和预期相同 ${rows.length - off.length} 种；结果在 ${rel(out)}/results.json`);
process.exit(off.length ? 1 : 0);
