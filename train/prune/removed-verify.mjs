// 复算 tfcheck.swift --removed 的“两边候选集”那部分（docs/team/README.md 21:02 第 22 条 ②）：不用 Swift 的代码，按手机采样链的规则重算一遍。
//   node train/prune/removed-verify.mjs [train/logs/prune/removed-orig-v3.jsonl] [train/prune/keep-all-ascii.json]
// 输入是 tfcheck 写的每条一行；"removed.in20Detail" 里是被删的词进了原模型前 20 名的每个位置：
//   top  原模型的前 20 名 [编号, logit, 保留 1/删 0]；topP 只删词表的前 20 名 [编号, logit]；k、kP 两边 top_p 之后各留几个；kDiff、tv。
// 逐个位置查：
//   1. 两份前 20 名都按 logit 从高到低排好、各 20 个、没有重复；保留/删的标记和保留清单一致；topP 里全是保留的词。
//   2. topP 和原模型的前 20 名对得上：原模型前 20 名里保留的那些，按原来的顺序、同样的 logit 排在 topP 最前面；
//      其余几个是原来不在前 20 名里的词，logit 不高于原模型第 20 名。
//   3. 按手机的 top_p（前 20 名里按没除温度的概率从高往低累加，到 0.95 为止，至少留 1 个）重算 k、kP。
//   4. 重算两边候选集同不同、温度 0.7 和 1 时两边最终抽样分布的总变差距离，和 tfcheck 写的比。
// 最后按类别重新汇总（候选集不同的位置数；总变差距离的最大、平均、超过百万分之一的位置数），和 tfcheck 的表对照。
import fs from 'node:fs';

const [file = 'train/logs/prune/removed-orig-v3.jsonl', keepFile = 'train/prune/keep-all-ascii.json'] = process.argv.slice(2);
const keep = new Set(JSON.parse(fs.readFileSync(keepFile, 'utf8')).ids);
const TOPP = 0.95, TEMPS = [0.7, 1.0];
const cut = (top) => { const mx = top[0][1]; const e = top.map((t) => Math.exp(t[1] - mx)); const z = e.reduce((a, b) => a + b, 0); let cum = 0; for (let i = 0; i < e.length; i++) { cum += e[i] / z; if (cum >= TOPP) return i + 1; } return top.length; };
const tempered = (c, T) => { const mx = Math.max(...c.map((t) => t[1])); const w = c.map((t) => Math.exp((t[1] - mx) / T)); const z = w.reduce((a, b) => a + b, 0); return new Map(c.map((t, i) => [t[0], w[i] / z])); };
const tvOf = (a, b, T) => { const pa = tempered(a, T), pb = tempered(b, T); let s = 0; for (const id of new Set([...pa.keys(), ...pb.keys()])) s += Math.abs((pa.get(id) ?? 0) - (pb.get(id) ?? 0)); return s / 2; };
const close = (a, b) => Math.abs(a - b) <= 1e-9 + 1e-6 * Math.abs(b);

const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
const agg = {};
const problems = [];
let checked = 0;
for (const line of lines) {
  const rec = JSON.parse(line);
  const R = rec.removed;
  if (!R) throw new Error(`${rec.id} 没有 removed 字段：这份不是 --removed 跑的`);
  if (!Array.isArray(R.in20Detail)) throw new Error(`${rec.id} 没有 in20Detail：这份是加候选集比较之前的 tfcheck 写的`);
  const cls = rec.id.split(':')[0];
  const a = (agg[cls] ??= { positions: 0, in20: 0, kDiff: 0, inK: 0, tvMax: [0, 0], tvSum: [0, 0], tvN6: [0, 0], swiftKDiff: 0 });
  a.positions += rec.n ?? 0;
  if (R.in20Detail.length !== R.in20) problems.push(`${rec.id}：in20Detail ${R.in20Detail.length} 个，in20 写的是 ${R.in20}`);
  a.in20 += R.in20Detail.length;
  a.swiftKDiff += R.kDiff;
  for (const x of R.in20Detail) {
    checked++;
    const where = `${rec.id} 第 ${x.i} 个位置`;
    const bad = (s) => problems.push(`${where}：${s}`);
    const { top, topP } = x;
    // 1
    if (top.length !== 20 || topP.length !== 20) bad(`前 20 名不是 20 个（${top.length}、${topP.length}）`);
    for (const L of [top, topP]) {
      for (let i = 1; i < L.length; i++) if (L[i][1] > L[i - 1][1]) bad('没按 logit 从高到低排');
      if (new Set(L.map((t) => t[0])).size !== L.length) bad('有重复的编号');
    }
    for (const t of top) if ((t[2] === 1) !== keep.has(t[0])) bad(`编号 ${t[0]} 的保留标记和清单不一致`);
    if (!top.some((t) => t[2] === 0)) bad('标成被删的词进了前 20 名，可前 20 名里没有被删的词');
    for (const t of topP) if (!keep.has(t[0])) bad(`只删词表的前 20 名里有被删的词 ${t[0]}`);
    // 2
    const keptTop = top.filter((t) => t[2] === 1);
    keptTop.forEach((t, i) => { if (topP[i][0] !== t[0] || topP[i][1] !== t[1]) bad(`topP 第 ${i + 1} 个应是原模型前 20 名里保留的 ${t[0]}`); });
    const in20 = new Set(top.map((t) => t[0]));
    for (const t of topP.slice(keptTop.length)) {
      if (in20.has(t[0])) bad(`topP 补进来的 ${t[0]} 原来就在前 20 名里`);
      if (t[1] > top[top.length - 1][1]) bad(`topP 补进来的 ${t[0]} 的 logit 比原模型第 20 名还高`);
    }
    // 3
    const k = cut(top), kP = cut(topP);
    if (k !== x.k) bad(`原模型留几个：复算 ${k}，tfcheck ${x.k}`);
    if (kP !== x.kP) bad(`只删词表留几个：复算 ${kP}，tfcheck ${x.kP}`);
    // 4
    const K = top.slice(0, k), KP = topP.slice(0, kP);
    const sK = new Set(K.map((t) => t[0])), sKP = new Set(KP.map((t) => t[0]));
    const diff = sK.size !== sKP.size || [...sK].some((id) => !sKP.has(id));
    if (diff !== x.kDiff) bad(`候选集同不同：复算 ${diff}，tfcheck ${x.kDiff}`);
    if (K.some((t) => t[2] === 0)) a.inK++;
    const tv = TEMPS.map((T) => (diff ? tvOf(K, KP, T) : 0));
    tv.forEach((v, j) => { if (!close(v, x.tv[j])) bad(`温度 ${TEMPS[j]} 的分布差：复算 ${v}，tfcheck ${x.tv[j]}`); });
    if (diff) a.kDiff++;
    tv.forEach((v, j) => { a.tvMax[j] = Math.max(a.tvMax[j], v); a.tvSum[j] += v; if (v > 1e-6) a.tvN6[j]++; });
  }
}
const g = (x) => Number(x.toPrecision(3));
const all = { positions: 0, in20: 0, kDiff: 0, inK: 0, tvMax: [0, 0], tvSum: [0, 0], tvN6: [0, 0], swiftKDiff: 0 };
for (const a of Object.values(agg)) {
  for (const k of ['positions', 'in20', 'kDiff', 'inK', 'swiftKDiff']) all[k] += a[k];
  for (let j = 0; j < 2; j++) { all.tvMax[j] = Math.max(all.tvMax[j], a.tvMax[j]); all.tvSum[j] += a.tvSum[j]; all.tvN6[j] += a.tvN6[j]; }
}
console.log(`复算了 ${checked} 个位置（${lines.length} 条），问题 ${problems.length} 处`);
for (const p of problems.slice(0, 20)) console.log(`  ${p}`);
console.log('| 类别 | 位置 | 被删的词进前 20 名 | 留在 top_p 之后 | 候选集不同（复算 / tfcheck） | 温度 0.7：最大 / 平均 / >1e-6 | 温度 1：最大 / 平均 / >1e-6 |');
console.log('|---|---:|---:|---:|---:|---|---|');
for (const [cls, a] of [...Object.entries(agg).sort(), ['全部', all]]) {
  const cell = (j) => `${g(a.tvMax[j])} / ${g(a.tvSum[j] / Math.max(1, a.positions))} / ${a.tvN6[j]}`;
  console.log(`| ${cls} | ${a.positions} | ${a.in20} | ${a.inK} | ${a.kDiff} / ${a.swiftKDiff} | ${cell(0)} | ${cell(1)} |`);
}
process.exit(problems.length ? 1 : 0);
