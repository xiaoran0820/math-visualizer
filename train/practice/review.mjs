// 人工逐条核对练习里判对的题（拿去训练之前，每一条都要人看过）。
// 选哪一遍：每道题按做的顺序取第一遍判对的（先直接作答 k = 0…3，后完整流程 k = 0…1）；
//   这一遍核对不过，就换同一道题的下一遍判对的，直到有一遍过或者全都不过。
// 判对 = 现在的批改（verify.mjs 的 judge）判 correct，不用跑的时候记下的结论。
//
//   node train/practice/review.mjs <attempts 文件> --status
//   node train/practice/review.mjs <attempts 文件> --next 10 [--source bank|gaokao]
//       打印接下来要核对的 N 条：完整题目、答案、整份输出（parseAnalysis 后）、批改细节、图里算出来的值，
//       以及程序能自动看出来的可疑之处（点重合、多边形退化、长度为 0 的线段……），只是提示，结论由人定
//   node train/practice/review.mjs <attempts 文件> --record <<'EOF'
//   bank-GZ00136 direct#2 bad 图退化 C、D 都是 (8.5, 1)，梯形塌成三角形
//   bank-GZ00136 direct#3 ok - 题目、图、文字都对
//   EOF
//       记结论：每行“题号 哪一遍 ok|bad 类别 理由”，类别在 ok 时写 -。只收当前该核对的那一遍。
//   node train/practice/review.mjs <attempts 文件> --summary   按类别汇总
//
// 结论写在 train/real/practice/review/<attempts 文件名>.verdicts.jsonl（不公开），每行
//   { id, kind, k, ok, cat, reason, at }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge, unresolvedText } from './verify.mjs';
import { buildScene } from '../../public/lib/scene.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const file = args[0];
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def; };
if (!file || !fs.existsSync(file)) { console.error('用法见文件开头'); process.exit(1); }

const problems = Object.fromEntries(fs.readFileSync(path.join(ROOT, 'train', 'real', 'practice', 'problems.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((p) => [p.id, p]));
const reviewDir = path.join(ROOT, 'train', 'real', 'practice', 'review');
const verdictFile = path.join(reviewDir, path.basename(file).replace(/\.jsonl$/, '') + '.verdicts.jsonl');
const verdicts = fs.existsSync(verdictFile) ? fs.readFileSync(verdictFile, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];
const which = (r) => `${r.kind}#${r.k}`;

// 每道题判对的各遍，按做的顺序（文件里本来就是先直接作答、后完整流程）
const rows = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).filter((r) => r.kind !== 'summary' && !r.error);
const order = [];
const cands = new Map();
for (const r of rows) {
  const p = problems[r.id];
  let j;
  try { j = judge(p, r.output); } catch { continue; }
  if (j.verdict !== 'correct') continue;
  if (!cands.has(r.id)) { cands.set(r.id, []); order.push(r.id); }
  cands.get(r.id).push({ r, j });
}
// 每道题现在的状态：pass（某一遍过了）、fail（判对的各遍都不过）、pending（下一遍待核对）
function stateOf(id) {
  const vs = verdicts.filter((v) => v.id === id);
  if (vs.some((v) => v.ok)) return { state: 'pass', vs };
  const list = cands.get(id);
  const next = list.find((c) => !vs.some((v) => v.kind === c.r.kind && v.k === c.r.k));
  return next ? { state: 'pending', next, vs } : { state: 'fail', vs };
}

// ---------- 图里算出来的值和可疑之处 ----------
const f = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(4) : String(v)) : String(v));
const P = (p) => (p ? (p.z !== undefined ? `(${f(p.x)}, ${f(p.y)}, ${f(p.z)})` : `(${f(p.x)}, ${f(p.y)})`) : '?');
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
function valueText(v) {
  if (v === null || v === undefined) return '（空）';
  if (typeof v === 'number') return f(v);
  if (typeof v !== 'object') return String(v);
  switch (v.T) {
    case 'point': return P(v);
    case 'line': return `${v.kind || 'line'} ${P(v.p)} → ${P(v.q)}${v.kind === 'segment' ? `，长 ${f(dist(v.p, v.q))}` : ''}`;
    case 'circle': return `圆心 ${P(v.c)} 半径 ${f(v.r)}`;
    case 'polygon': return `${v.pts.length} 个顶点 ${v.pts.map(P).join(' ')}`;
    case 'text': return `「${v.text}」 @ ${v.pos ? P(v.pos) : '默认位置'}`;
    case 'angle': return `${f(v.deg)}°`;
    case 'arc': case 'sector': return `${v.T} 圆心 ${P(v.c)} 半径 ${f(v.r)}`;
    case 'function': return `函数${v.a !== null && v.a !== undefined ? ` 定义域 [${f(v.a)}, ${v.b !== null && v.b !== undefined ? f(v.b) : '∞'}]` : ''}；f(0)=${(() => { try { return f(v.f(0)); } catch { return '出错'; } })()}`;
    case 'integral': return `积分 = ${f(v.value)}`;
    default: return v.T;
  }
}
function hints(scene) {
  const out = [];
  const pts = scene.objects.filter((o) => o.value?.T === 'point' && !/^_/.test(o.name));
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    if (dist(pts[i].value, pts[j].value) < 1e-6) out.push(`点 ${pts[i].name}、${pts[j].name} 重合 ${P(pts[i].value)}`);
  }
  for (const o of scene.objects) {
    const v = o.value;
    if (!v || typeof v !== 'object') continue;
    if (v.T === 'line' && v.kind === 'segment' && dist(v.p, v.q) < 1e-6) out.push(`${o.name}：线段长度为 0`);
    if (v.T === 'circle' && !(v.r > 1e-6)) out.push(`${o.name}：圆的半径是 ${f(v.r)}`);
    if (v.T === 'polygon') {
      const n = v.pts.length;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (dist(v.pts[i], v.pts[j]) < 1e-6) out.push(`${o.name}：第 ${i + 1}、${j + 1} 个顶点重合`);
      for (let i = 0; i < n; i++) {
        const a = v.pts[(i + n - 1) % n], b = v.pts[i], c = v.pts[(i + 1) % n];
        const cross = Math.hypot((b.y - a.y) * ((c.z || 0) - (b.z || 0)) - ((b.z || 0) - (a.z || 0)) * (c.y - b.y), ((b.z || 0) - (a.z || 0)) * (c.x - b.x) - (b.x - a.x) * ((c.z || 0) - (b.z || 0)), (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x));
        if (cross < 1e-9 * Math.max(1, dist(a, b) * dist(b, c)) && dist(a, b) > 1e-6 && dist(b, c) > 1e-6) out.push(`${o.name}：第 ${i + 1} 个顶点和两边相邻的顶点共线`);
      }
    }
    if (v.T === 'text' && /NaN|undefined|Infinity|—/.test(v.text)) out.push(`${o.name}：文字里有 NaN / — 之类`);
    if (v.T === 'text' && /[=＝:：]\s*($|[，,；;。)）])/.test(v.text)) out.push(`${o.name}：文字里等号后面是空的（{…} 算出来没有内容）`);
  }
  for (const o of scene.objects) if ((o.value === null || o.value === undefined) && o.lineNo >= 0) out.push(`${o.name}：值是空的，这条命令什么也没画`);
  for (const o of scene.objects) if (typeof o.value === 'number' && !Number.isFinite(o.value)) out.push(`${o.name}：数值是 ${o.value}`);
  for (const n of scene.notes || []) out.push(`引擎说明：${n}`);
  for (const u of unresolvedText(scene)) out.push(`没算出来的 {…}：${u}`);
  return out;
}

function show(id, c, vs) {
  const p = problems[id], { r, j } = c, a = j.analysis;
  const meta = p.source === 'bank' ? `${p.topic}·${p.family}·${p.difficulty}` : `${p.year}${p.paper}·${p.type}`;
  console.log(`\n========== ${id}（${meta}） 核对 ${which(r)}${r.kind === 'best3' ? `（选自 ${r.from}）` : `（温度 ${r.temp}）`}${vs.length ? `；之前不过的：${vs.map((v) => `${v.kind}#${v.k}`).join('、')}` : ''}`);
  console.log(`题目：${p.question}`);
  console.log(`答案：${p.answer}`);
  console.log(`批改：题目条件 ${j.facts.sat}/${j.facts.total}，答案的曲线/点 ${j.answer.sat}/${j.answer.total}，答案的数 ${j.numbers.hit}/${j.numbers.total} ${JSON.stringify(j.numbers.values)}`);
  console.log(`title：${a.title}｜category：${a.category}`);
  console.log(`knowns：${JSON.stringify(a.knowns)}`);
  console.log(`goal：${a.goal}`);
  console.log(`layout：${a.layout}`);
  console.log(`insight：${a.insight}`);
  console.log('commands：');
  a.commands.forEach((cmd, i) => console.log(`  ${i + 1}. ${cmd}`));
  let scene;
  try { scene = buildScene(a.commands, {}); } catch (e) { console.log(`（建图出错：${e.message}）`); return; }
  console.log('图里算出来的：');
  for (const o of scene.objects) {
    if (o.name === 'O' && o.lineNo === -1) continue;
    const tags = o.tags?.size ? ` [${[...o.tags].join(',')}]` : '';
    const label = o.labelText && o.labelText !== o.name ? ` 标签「${o.labelText}」` : '';
    console.log(`  ${o.name}${tags}：${valueText(o.value)}${label}`);
  }
  const h = hints(scene);
  if (h.length) console.log('提示：' + h.join('；'));
}

if (args.includes('--record')) {
  const lines = fs.readFileSync(0, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  fs.mkdirSync(reviewDir, { recursive: true });
  for (const line of lines) {
    const m = /^(\S+)\s+(direct|best3)#(\d+)\s+(ok|bad)\s+(\S+)\s*(.*)$/.exec(line);
    if (!m) { console.error(`格式不对，没记：${line}`); process.exitCode = 1; continue; }
    const [, id, kind, k, ok, cat, reason] = m;
    if (!cands.has(id)) { console.error(`${id} 没有判对的遍，没记`); process.exitCode = 1; continue; }
    const st = stateOf(id);
    if (st.state !== 'pending' || st.next.r.kind !== kind || st.next.r.k !== Number(k)) {
      console.error(`${id}：现在该核对的是 ${st.state === 'pending' ? which(st.next.r) : `（已经${st.state === 'pass' ? '过了' : '全都不过'}）`}，不是 ${kind}#${k}，没记`);
      process.exitCode = 1;
      continue;
    }
    const v = { id, kind, k: Number(k), ok: ok === 'ok', cat: ok === 'ok' ? '-' : cat, reason, at: new Date().toISOString() };
    fs.appendFileSync(verdictFile, JSON.stringify(v) + '\n');
    verdicts.push(v);
    console.log(`记下 ${id} ${kind}#${k} ${ok === 'ok' ? '过' : `不过（${cat}）`}`);
  }
}

if (args.includes('--next')) {
  const n = Number(arg('next', 10));
  const src = arg('source', null);
  let shown = 0;
  for (const id of order) {
    if (src && problems[id].source !== src) continue;
    const st = stateOf(id);
    if (st.state !== 'pending') continue;
    show(id, st.next, st.vs);
    if (++shown >= n) break;
  }
  if (!shown) console.log('没有待核对的了');
}

if (args.includes('--status') || args.includes('--record') || args.includes('--summary')) {
  const by = {};
  for (const id of order) {
    const s = (by[problems[id].source] ||= { problems: 0, pass: 0, fail: 0, pending: 0, checked: 0 });
    const st = stateOf(id);
    s.problems++; s[st.state]++; s.checked += st.vs.length;
  }
  for (const [src, s] of Object.entries(by)) console.log(`${src}：${s.problems} 道，过 ${s.pass}，全都不过 ${s.fail}，待核对 ${s.pending}（已核对 ${s.checked} 遍）`);
}

if (args.includes('--summary')) {
  const cats = {};
  for (const v of verdicts) if (!v.ok) cats[v.cat] = (cats[v.cat] || 0) + 1;
  const firstBad = order.filter((id) => { const v = verdicts.find((x) => x.id === id); return v && !v.ok; }).length;
  const firstChecked = order.filter((id) => verdicts.some((x) => x.id === id)).length;
  console.log(`不过的各遍按类别：${JSON.stringify(cats)}`);
  console.log(`每道题第一遍判对的：核对了 ${firstChecked} 道，不过 ${firstBad} 道（批改漏判的比例 ${firstChecked ? Math.round((firstBad / firstChecked) * 100) : 0}%）`);
}
