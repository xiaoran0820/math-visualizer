// 任务五：逐条核对 Claude 会话按第六版约定写的示范解答（demos.jsonl），任何人都能重跑。
//   node train/claude-demos/check.mjs                  每题一行 + 汇总表（README 和汇报里的表就是它的输出）
//   node train/claude-demos/check.mjs --blind 题号…     逐项细节，不显示答案和答案里的数（写第一稿、还没看答案时用）
//   node train/claude-demos/check.mjs --detail 题号…    逐项细节，含标准答案原文和程序从答案里取出的数（看过答案以后才用）
//
// “通过”= 下面五条全过（docs/team/task-5-claude-demos.md “程序核对”一节）：
//   1 拼条目：train/evolve/lib/build.mjs 的 buildItem(题目, { output }) 不抛错（JSON 往返、严格批改判 correct 且没有图上的毛病、长度不超）
//   2 引擎：命令没有报错、没有程序补画（第 1 条已经包含，单独报一列）
//   3 约定：train/evolve/lib/asked.mjs 的 askedSignals 里 noResult、constOwn、ownText 都是 false（C1、C2、C3）
//   4 所求：numbersFromAnswer(答案) 取出的每个数，都等于某个标了 #result 的对象的值（数、角的度数、积分的值、点的坐标、
//          标了 #result 的表格行的格子），误差按 verify.mjs 的 near；答案里的点（checksFromAnswer 的 point）要是某个 #result 点，
//          答案里的曲线方程（checksFromAnswer 的 curve）要由 #result 对象画出来。答案里一样都取不出来，这条不算过。
//   5 读答案：程序从答案里取出的东西是不是答案真正的数——这一条是人看的，结论记在 demos.jsonl 的 answerRead（true 读对 /
//          false 读错 / null 什么也没读到），脚本照着报。
// 状态（脚本按核对结果算，和 demos.jsonl 里记的 status 比，不一致的列出来）：
//   通过：五条全过；写了程序核对不了：严格批改判 unverifiable，或答案里一样都取不出来，或 answerRead 不是 true；
//   写了没过：其余写了的；没写：output 为空。
// 只读 public/lib/、train/practice/verify.mjs、train/evolve/lib/、题目文件，不改它们；不调用任何模型。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAnalysis, evaluateCommands } from '../../public/lib/pipeline.js';
import { extractFacts } from '../../public/lib/constraints.js';
import { runChecks, describeCheck } from '../../public/lib/checks.js';
import { formatValue } from '../../public/lib/scene.js';
import { judge, numbersFromAnswer, checksFromAnswer, cellNumber } from '../practice/verify.mjs';
import { buildItem } from '../evolve/lib/build.mjs';
import { askedSignals } from '../evolve/lib/asked.mjs';
import { keyNumbers } from '../evolve/lib/keynums.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
// 放大用（leader 2026-12-04，总表第 39 条）：环境变量 DEMOS_DIR 指到一批自己的目录（相对仓库根 math-visualizer/ 或绝对路径；里面放 ids.txt、drafts/、demos.jsonl）。
// 不设时和原来一样：题单 docs/team/task-5-ids.txt，文件在脚本所在目录。
const DIR = process.env.DEMOS_DIR ? path.resolve(ROOT, process.env.DEMOS_DIR) : HERE;
const IDS = fs.readFileSync(process.env.DEMOS_DIR ? path.join(DIR, 'ids.txt') : path.join(ROOT, 'docs/team/task-5-ids.txt'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const DEMOS_FILE = path.join(DIR, 'demos.jsonl');
const demos = fs.existsSync(DEMOS_FILE) ? fs.readFileSync(DEMOS_FILE, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];
const want = new Set(IDS);
const problems = new Map();
for (const line of fs.readFileSync(path.join(ROOT, 'train/real/practice/problems.jsonl'), 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const p = JSON.parse(line);
  if (want.has(p.id)) problems.set(p.id, p);
}

const near = (a, b) => Math.abs(a - b) <= 0.006 + 1e-4 * Math.abs(a); // 和 verify.mjs 的 near 一样（它没导出）
const kindOfId = (id) => (/-choice-/.test(id) ? '选择' : '简答');
const srcName = (p) => (p.source === 'bank' ? '题库' : p.source === 'gaokao' ? '高考' : p.source);

/** 标了 #result 的对象能拿来对答案的数 */
function resultNumbers(scene) {
  const out = [];
  for (const o of scene.objects) {
    if (!o.tags?.has('result') || o.broken) continue;
    const v = o.value;
    if (typeof v === 'number') out.push({ name: o.name, v });
    else if (v?.T === 'point') for (const k of ['x', 'y', 'z']) { if (v[k] !== undefined) out.push({ name: `${k}(${o.name})`, v: v[k] }); }
    else if (v?.T === 'angle') out.push({ name: o.name, v: v.deg });
    else if (v?.T === 'integral') out.push({ name: o.name, v: v.value });
    else if (v?.T === 'row') v.cells.forEach((c, i) => { const n = cellNumber(c); if (n !== null) out.push({ name: `${o.name}[${i}]`, v: n }); });
  }
  return out.filter((x) => Number.isFinite(x.v));
}
// 只留标了 #result 的对象的场景（runChecks 只读 scene.objects，别的属性照原场景）
const resultOnly = (scene) => Object.create(scene, { objects: { value: scene.objects.filter((o) => o.tags?.has('result') && !o.broken) } });

function check(d) {
  const p = problems.get(d.id);
  const r = { id: d.id, src: p ? srcName(p) : '?', kind: kindOfId(d.id), recorded: d.status, how: d.how || '', blind: d.blind === true, tries: d.tries ?? null, answerRead: d.answerRead ?? null };
  if (!p) return { ...r, status: '题目缺失', note: '题目文件里没有这道题' };
  if (!d.output) return { ...r, status: '没写', c: [null, null, null, null, null] };
  const a = parseAnalysis(d.output);
  if (!a || !a.commands.length) return { ...r, status: '写了没过', c: [false, false, false, false, d.answerRead === true], note: '输出不能解析' };
  // 1 拼条目
  let build = true, buildErr = '';
  try { buildItem(p, { output: d.output }); } catch (e) { build = false; buildErr = e.message; }
  // 2 引擎：没有报错、没有程序补画（和 buildItem、judge 用同样的题目条件）
  const extracted = extractFacts(p.question);
  const c = evaluateCommands(a.commands, extracted);
  const engine = c.errors.length === 0 && c.added.length === 0;
  // 3 约定（不用答案）
  const keys = keyNumbers(a.commands, c.scene, p.question);
  const sig = askedSignals({ question: p.question, analysis: a, scene: c.scene, keys });
  const contract = !sig.noResult && !sig.constOwn && !sig.ownText;
  // 4 所求对象对上答案
  const nums = numbersFromAnswer(p.answer);
  const ach = checksFromAnswer(p.answer);
  const rn = resultNumbers(c.scene);
  const numHit = nums.filter((n) => rn.some((x) => near(n.v, x.v)));
  const ro = resultOnly(c.scene);
  const achOk = ach.map((ch) => runChecks(ro, [ch])[0].ok);
  const extractable = nums.length + ach.length > 0;
  const result = extractable && numHit.length === nums.length && achOk.every(Boolean);
  // 5 读答案（人看的）
  const read = d.answerRead === true;
  const j = judge(p, d.output);
  const ok = [build, engine, contract, result, read];
  let status;
  if (ok.every(Boolean)) status = '通过';
  else if (j.verdict === 'unverifiable' || !extractable || d.answerRead !== true) status = '写了程序核对不了';
  else status = '写了没过';
  return {
    ...r, status, c: ok, buildErr, verdict: j.verdict, flaws: j.flaws || [],
    errors: c.errors.map((e) => `${e.src}：${e.message}`), added: c.added.map((x) => x.desc || x.text || String(x)),
    facts: { sat: c.sat, total: c.total, bad: c.results.filter((x) => x.ok === false).map((x) => describeCheck(x.fact.check)) },
    sig, keys, nums, numHit: numHit.length, ach, achOk, rn, extractable,
    results: c.scene.objects.filter((o) => o.tags?.has('result')).map((o) => `${o.name} = ${o.value?.T === 'row' ? o.value.cells.join(' | ') : formatValue(o.value)}${o.broken ? '（出错）' : ''}`),
    texts: c.scene.objects.filter((o) => o.value?.T === 'text').map((o) => o.value.text),
    answer: p.answer,
  };
}

const mark = (b) => (b === null ? '·' : b ? '✓' : '✗');
const args = process.argv.slice(2);
const mode = args[0] === '--detail' ? 'detail' : args[0] === '--blind' ? 'blind' : 'table';

if (mode !== 'table') {
  const ids = args.slice(1);
  for (const id of ids) {
    const d = demos.find((x) => x.id === id);
    if (!d) { console.log(`=== ${id}：demos.jsonl 里没有`); continue; }
    const r = check(d);
    console.log(`=== ${id}（${r.src}·${r.kind}）脚本算的状态：${r.status}；记录的：${r.recorded ?? '—'}`);
    if (!r.c) { console.log(r.note || ''); continue; }
    // --blind：批改的毛病里有的会带出答案（如“答案里的 x = 3.5 图里没有”），这类只报条数，不显示内容
    const hide = (s) => (mode === 'blind' && /答案/.test(s) ? '（这一条提到答案，--blind 不显示）' : s);
    const buildShown = r.buildErr ? (mode === 'blind' ? r.buildErr.split('；').map(hide).join('；') : r.buildErr) : '';
    console.log(`  1 拼条目 ${mark(r.c[0])}${buildShown ? '：' + buildShown : ''}`);
    console.log(`  2 引擎 ${mark(r.c[1])}${r.errors?.length ? '；报错：' + r.errors.join('；') : ''}${r.added?.length ? '；程序补画：' + r.added.join('；') : ''}`);
    console.log(`    题目条件 ${r.facts.sat}/${r.facts.total}${r.facts.bad.length ? '；没满足：' + r.facts.bad.join('；') : ''}`);
    console.log(`  3 约定 ${mark(r.c[2])}：noResult ${r.sig.noResult}，constOwn ${r.sig.constOwn}（直接写的 ${r.sig.constant.join(', ') || '无'}），ownText ${r.sig.ownText}（图中文字自己写的数 ${r.keys.literal.join(', ') || '无'}；layout/insight ${r.sig.ownLayout} 个）`);
    console.log(`  #result：${r.results.join('；') || '无'}`);
    console.log(`  图中文字：${r.texts.map((t) => '「' + t + '」').join(' ') || '无'}`);
    if (mode === 'detail') {
      console.log(`  4 所求 ${mark(r.c[3])}：答案里的数 ${r.numHit}/${r.nums.length}（${r.nums.map((n) => `${n.text}=${+n.v.toFixed(6)}`).join('，') || '无'}）；答案里的点和曲线 ${r.achOk.filter(Boolean).length}/${r.ach.length}（${r.ach.map((x) => x.type === 'point' ? `(${x.at.join(', ')})` : x.src).join('；') || '无'}）`);
      console.log(`  #result 的数：${r.rn.map((x) => `${x.name}=${+x.v.toFixed(6)}`).join('，') || '无'}`);
      console.log(`  严格批改：${r.verdict}${r.flaws.length ? '；图上的毛病：' + r.flaws.join('；') : ''}`);
      console.log(`  5 读答案 ${mark(r.c[4])}（记录的 answerRead：${r.answerRead}）`);
      console.log(`  标准答案原文：${r.answer}`);
    } else {
      console.log(`  4 所求 ${mark(r.c[3])}：答案里的数对上 ${r.numHit}/${r.nums.length}，答案里的点和曲线 ${r.achOk.filter(Boolean).length}/${r.ach.length}（--blind 不显示答案）`);
      console.log(`  严格批改：${r.verdict}${r.flaws.length ? '；图上的毛病：' + r.flaws.map(hide).join('；') : ''}`);
    }
    console.log(`  命令：\n    ${parseAnalysis(d.output).commands.join('\n    ')}`);
  }
  process.exit(0);
}

// ---------- 每题一行 + 汇总 ----------
const rows = IDS.map((id, i) => {
  const d = demos.find((x) => x.id === id);
  const r = d ? check(d) : { id, src: srcName(problems.get(id) || {}), kind: kindOfId(id), status: '缺行', c: null, recorded: null };
  return { i: i + 1, ...r };
});
const dupes = demos.map((d) => d.id).filter((id, i, a) => a.indexOf(id) !== i);
const extra = demos.map((d) => d.id).filter((id) => !IDS.includes(id));
console.log(`任务五示范核对（${new Date().toISOString().slice(0, 10)}）：demos.jsonl ${demos.length} 行，题单 ${IDS.length} 道${dupes.length ? `；重复的题号 ${dupes.join(' ')}` : ''}${extra.length ? `；不在题单里的 ${extra.join(' ')}` : ''}`);
console.log('列：序号 题号 来源·题型 | 1 拼条目 2 引擎 3 约定 4 所求 5 读答案 | 脚本算的状态（和记录不一致的标 ≠）| 所求类别判断 | 第一稿就过 | 改了几稿');
for (const r of rows) {
  const cs = r.c ? r.c.map(mark).join(' ') : '· · · · ·';
  const diff = r.recorded && r.recorded !== r.status ? ` ≠记录“${r.recorded}”` : '';
  console.log(`${String(r.i).padStart(2)} ${r.id.padEnd(17)} ${r.src}·${r.kind} | ${cs} | ${r.status}${diff} | ${r.how || '—'} | ${r.blind ? '是' : '否'} | ${r.tries ?? '—'}`);
}

const STATUSES = ['通过', '写了没过', '写了程序核对不了', '没写'];
const count = (f) => rows.filter(f).length;
console.log('\n## 四种状态 × 来源');
console.log('| 状态 | 题库 | 高考 | 合计 |\n|---|---|---|---|');
for (const s of STATUSES) console.log(`| ${s} | ${count((r) => r.status === s && r.src === '题库')} | ${count((r) => r.status === s && r.src === '高考')} | ${count((r) => r.status === s)} |`);
const other = rows.filter((r) => !STATUSES.includes(r.status));
if (other.length) console.log(`| 其他（${[...new Set(other.map((r) => r.status))].join('、')}） | | | ${other.length} |`);
console.log(`| 合计 | ${count((r) => r.src === '题库')} | ${count((r) => r.src === '高考')} | ${rows.length} |`);

console.log('\n## 四种状态 × 题型');
console.log('| 状态 | 简答 | 选择 |\n|---|---|---|');
for (const s of STATUSES) console.log(`| ${s} | ${count((r) => r.status === s && r.kind === '简答')} | ${count((r) => r.status === s && r.kind === '选择')} |`);

const written = rows.filter((r) => r.c && r.status !== '没写');
console.log(`\n## 写了的 ${written.length} 道，每条核对过的道数`);
['1 拼条目', '2 引擎', '3 约定', '4 所求', '5 读答案'].forEach((n, k) => console.log(`- ${n}：${written.filter((r) => r.c[k]).length}/${written.length}`));
const verdicts = {};
for (const r of written) verdicts[r.verdict ?? '—'] = (verdicts[r.verdict ?? '—'] || 0) + 1;
console.log(`- 严格批改（judge）：${Object.entries(verdicts).map(([k, v]) => `${k} ${v}`).join('，')}`);

const pass = count((r) => r.status === '通过');
console.log('\n## 对照先定的线（2026-12-03 21:45，看结果之前写下）');
console.log(`- 通过 ${pass}/60（${((pass / 60) * 100).toFixed(1)}%）：${pass >= 18 ? '≥ 18 道，值得放大' : pass <= 6 ? '≤ 6 道，不值得' : '在 7～17 道之间，只报数，由 leader 和用户定'}`);
console.log(`- 不看答案、第一稿就通过：${count((r) => r.status === '通过' && r.blind)}/60（占通过的 ${pass ? count((r) => r.status === '通过' && r.blind) + '/' + pass : '—'}）`);
const mism = rows.filter((r) => r.recorded && r.recorded !== r.status);
console.log(`- 记录的状态和脚本算的不一致：${mism.length ? mism.map((r) => `${r.id}（记 ${r.recorded}，算 ${r.status}）`).join('；') : '没有'}`);
const missing = rows.filter((r) => r.status === '缺行');
if (missing.length) console.log(`- demos.jsonl 里还没有的：${missing.length} 道`);
