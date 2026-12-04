// 查重：练习题里题面相同或相近的题。
// 平时只输出题号。加 --peek 时只在屏幕上显示“相近但拿不准”的几对题的开头（两道都是可看的题，核对用，不要存进文档）。
// 不让看的题（test 这一份、保留名单）只参加比对：只数个数、只列训练这一侧的题号，它们的题面和题号都不输出。
// 用法（在 math-visualizer 目录下）：node docs/team/review/dup-scan.mjs [--peek]
import fs from 'node:fs';

const PEEK = process.argv.includes('--peek');
const NEAR = 0.35; // 高考题“相近”的门槛：每 5 个字符一段，两道题重合的比例
const SURE = 0.8;  // 这个比例以上基本就是同一道题
const CONT = 0.7;  // 另一种算法：重合的片段占“较短那道题”的比例（一道是填空、一道是选择时，前一种比例会偏低）
const root = 'train/claude-demos';
const lists = [['试写', 'docs/team/task-5-ids.txt']];
for (let n = 1; n <= 6; n++) lists.push([`b${n}`, `${root}/scale/b${n}/ids.txt`]);
const where = new Map();
for (const [name, f] of lists) {
  if (!fs.existsSync(f)) { console.log(`（没有找到 ${f}）`); continue; }
  for (const tok of fs.readFileSync(f, 'utf8').split(/\s+/)) if (/^(bank|gk)-/.test(tok)) where.set(tok, name);
}
const reserved = new Set(fs.readFileSync('docs/team/reserved-ids.txt', 'utf8').split(/\s+/).filter(Boolean));
const FULL = { '，': ',', '；': ';', '：': ':', '（': '(', '）': ')', '．': '.', '。': '.', '？': '?' };
// 规范化：去掉题号、空白、只管排版的命令；加减号、数字、字母都留着（题库里很多题只差一个符号或一个数）。
const norm = (q) => String(q)
  .replace(/^\s*\d{1,2}\s*[.．、]\s*/, '')
  .replace(/\\(quad|qquad|left|right|displaystyle|limits|bigg?|Bigg?)(?![a-zA-Z])/g, '')
  .replace(/\\[,;!: ]/g, '')
  .replace(/[，；：（）．。？]/g, (c) => FULL[c])
  .replace(/[\s~]/g, '');
const grams = (s) => { const g = new Set(); for (let i = 0; i + 5 <= s.length; i++) g.add(s.slice(i, i + 5)); return g; };
const sim = (a, b) => { let inter = 0; for (const x of a) if (b.has(x)) inter++; return [inter / (a.size + b.size - inter || 1), Math.min(a.size, b.size) >= 15 ? inter / Math.min(a.size, b.size) : 0]; };
const prep = (p) => { const k = norm(p.question); return { id: p.id, k, g: p.id.startsWith('gk-') ? grams(k) : null }; };
const open = [], sealed = [];
for (const line of fs.readFileSync('train/real/practice/problems.jsonl', 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const p = JSON.parse(line);
  (p.split === 'train' && !reserved.has(p.id) ? open : sealed).push(prep(p));
}
const tag = (id) => `${id}[${where.get(id) || '没有安排写'}]`;

// 一、可看的题之间：题面完全相同
const byKey = new Map();
for (const o of open) { if (!byKey.has(o.k)) byKey.set(o.k, []); byKey.get(o.k).push(o.id); }
const exact = [...byKey.values()].filter((g) => g.length > 1);
// 二、可看的高考题之间：相近
const gk = open.filter((o) => o.g);
const near = [];
for (let i = 0; i < gk.length; i++) for (let j = i + 1; j < gk.length; j++) {
  if (gk[i].k === gk[j].k) continue;
  const [s, c] = sim(gk[i].g, gk[j].g);
  if (s >= NEAR || c >= CONT) near.push([s, gk[i], gk[j], c]);
}
near.sort((x, y) => y[0] - x[0]);

if (PEEK) {
  // 两道题开头相同的部分跳过（很多题开头是同一句套话），从第一处不同的地方起各显示 75 个字符
  const lcp = (x, y) => { let i = 0; while (i < x.length && i < y.length && x[i] === y[i]) i++; return i; };
  for (const [s, a, b, c] of near) if (s >= SURE || (c >= CONT && s < 0.57)) { const n = lcp(a.k, b.k); console.log(`${s.toFixed(2)}/${c.toFixed(2)}  ${a.id} / ${b.id}  开头相同 ${n} 个字符\n    ${a.k.slice(n, n + 75)}\n    ${b.k.slice(n, n + 75)}`); }
  process.exit(0);
}

// 三、可看的题和不让看的题撞题
const sealedKeys = new Set(sealed.map((o) => o.k));
const twinExact = open.filter((o) => sealedKeys.has(o.k)).map((o) => o.id);
const sealedGk = sealed.filter((o) => o.g);
const twinNear = [];
for (const o of gk) {
  if (sealedKeys.has(o.k)) continue;
  let best = 0, bestC = 0;
  for (const s of sealedGk) { const [j, c] = sim(o.g, s.g); if (j > best) best = j; if (c > bestC) bestC = c; }
  if (best >= NEAR || bestC >= CONT) twinNear.push([best, o.id, bestC]);
}
twinNear.sort((x, y) => y[0] - x[0]);

const have = new Set(open.map((o) => o.id));
const stray = [...where.keys()].filter((id) => !have.has(id));
const out = [];
out.push(`可看的题（split=train、不在保留名单里）${open.length} 道，其中高考题 ${gk.length} 道；安排写示范的 ${open.filter((o) => where.has(o.id)).length} 道。不让看的题 ${sealed.length} 道（其中高考题 ${sealedGk.length} 道）。只列题号，不列题面。`);
out.push(`安排写的题号里不属于可看的题的：${stray.length} 个${stray.length ? '：' + stray.join(' ') : ''}`);
out.push(`\n一、可看的题之间，题面完全相同（去掉题号、空白、排版命令以后）：${exact.length} 组`);
for (const g of exact) out.push('  ' + g.map(tag).join('  '));
out.push(`\n二、可看的高考题之间，题面相近但不完全相同（重合比例 ≥ ${NEAR}，或占较短那道题的比例 ≥ ${CONT}；每行两个数依次是这两种比例）：${near.length} 对`);
for (const [s, a, b, c] of near) out.push(`  ${s.toFixed(2)}/${c.toFixed(2)}  ${tag(a.id)}  ${tag(b.id)}`);
out.push(`\n三、可看的题和不让看的题撞题（只列可看的这一侧）`);
out.push(`  题面完全相同：${twinExact.length} 道${twinExact.length ? '：' + twinExact.map(tag).join('  ') : ''}`);
out.push(`  高考题相近（重合比例 ≥ ${NEAR}，或占较短那道题的比例 ≥ ${CONT}；每行两个数依次是这两种比例，各取最像的那道）：${twinNear.length} 道，其中 ≥ ${SURE} 的 ${twinNear.filter((t) => t[0] >= SURE).length} 道，0.6～${SURE} 的 ${twinNear.filter((t) => t[0] >= 0.6 && t[0] < SURE).length} 道，${NEAR}～0.6 的 ${twinNear.filter((t) => t[0] < 0.6).length} 道`);
for (const [s, id, c] of twinNear) out.push(`  ${s.toFixed(2)}/${c.toFixed(2)}  ${tag(id)}`);
console.log(out.join('\n'));
