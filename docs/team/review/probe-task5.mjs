// leader 对任务五（Claude 会话写的示范解答）的独立核对。只读，不改任何文件，不调用任何模型。
//   node docs/team/review/probe-task5.mjs [demos.jsonl 的路径]              每题一行 + 汇总 + 和普查的对照
//   node docs/team/review/probe-task5.mjs [路径] --show 题号…               逐题细节（题目、答案、示范全文、所求的值），给人逐条看
//   node docs/team/review/probe-task5.mjs [路径] --show-pass 起 止          按 demos.jsonl 里的顺序，把第 起～止 个“通过”的逐题打出来
//
// 不引用任务五的 check.mjs，五条标准自己重算一遍（用的是同一批线上模块）；另加它没有的三项：
//   甲 改数检验：把命令里“题目里出现过的数”逐个改掉再算，标了 #result 的值应当跟着变；一个都不变 = 所求不是由题目的数算出来的。
//      反过来，“题目里没有的数”（不是 0、±1、±2）改掉以后所求变了 = 所求依赖一个自己写进去的数，要人看它是公式里的常数还是先推出来的中间结果（约定 R1）。
//   乙 巧合：答案里的数在题目里本来就有（把已知量标成 #result 也能对上）。
//   丙 多标：标了 #result 的数里，有几个对不上答案里的任何一个数（标得多，总有一个撞上）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const imp = (rel) => import(path.join(ROOT, rel));
const { parseAnalysis, evaluateCommands } = await imp('public/lib/pipeline.js');
const { extractFacts } = await imp('public/lib/constraints.js');
const { runChecks, describeCheck } = await imp('public/lib/checks.js');
const { formatValue } = await imp('public/lib/scene.js');
const { judge, numbersFromAnswer, checksFromAnswer, cellNumber } = await imp('train/practice/verify.mjs');
const { buildItem } = await imp('train/evolve/lib/build.mjs');
const { askedSignals } = await imp('train/evolve/lib/asked.mjs');
const { keyNumbers } = await imp('train/evolve/lib/keynums.mjs');

const args = process.argv.slice(2);
const fileArg = args[0] && !args[0].startsWith('--') ? args.shift() : path.join(ROOT, 'train/claude-demos/demos.jsonl');
// 放大的各批（train/claude-demos/scale/bN/）：demos.jsonl 旁边有 ids.txt 就用它当题单，没有就是试验的 60 道
const idsBeside = path.join(path.dirname(path.resolve(fileArg)), 'ids.txt');
const IDS = fs.readFileSync(fs.existsSync(idsBeside) ? idsBeside : path.join(ROOT, 'docs/team/task-5-ids.txt'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const demos = fs.readFileSync(fileArg, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const want = new Set(IDS);
const reserved = new Set(fs.readFileSync(path.join(ROOT, 'docs/team/reserved-ids.txt'), 'utf8').split(/\s+/).filter(Boolean));
const problems = new Map();
for (const line of fs.readFileSync(path.join(ROOT, 'train/real/practice/problems.jsonl'), 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const p = JSON.parse(line);
  if (!want.has(p.id)) continue;
  if (p.split !== 'train' || reserved.has(p.id)) throw new Error(`${p.id} 不是训练划分或者在预留题里，不该出现在题单里`);
  problems.set(p.id, p);
}

const near = (a, b) => Math.abs(a - b) <= 0.006 + 1e-4 * Math.abs(a);
const same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

function resultNumbers(scene) {
  const out = [];
  for (const o of scene.objects) {
    if (!o.tags?.has('result') || o.broken) continue;
    const v = o.value;
    if (typeof v === 'number') out.push({ name: o.name, v });
    else if (v?.T === 'point') { for (const k of ['x', 'y', 'z']) if (v[k] !== undefined) out.push({ name: `${k}(${o.name})`, v: v[k] }); }
    else if (v?.T === 'angle') out.push({ name: o.name, v: v.deg });
    else if (v?.T === 'integral') out.push({ name: o.name, v: v.value });
    else if (v?.T === 'row') v.cells.forEach((c, i) => { const n = cellNumber(c); if (n !== null) out.push({ name: `${o.name}[${i}]`, v: n }); });
  }
  return out.filter((x) => Number.isFinite(x.v));
}
const resultObjects = (scene) => scene.objects.filter((o) => o.tags?.has('result'));
const resultOnly = (scene) => Object.create(scene, { objects: { value: scene.objects.filter((o) => o.tags?.has('result') && !o.broken) } });

// 题目里出现过的数（按数值）：整数、小数；\frac{a}{b}、a/b 也把商算进去
function numbersInQuestion(q) {
  const out = [];
  const text = String(q);
  for (const m of text.matchAll(/\d+(?:\.\d+)?/g)) out.push(Number(m[0]));
  for (const m of text.matchAll(/\\d?frac\s*\{\s*(-?\d+(?:\.\d+)?)\s*\}\s*\{\s*(\d+(?:\.\d+)?)\s*\}/g)) out.push(Number(m[1]) / Number(m[2]));
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g)) out.push(Number(m[1]) / Number(m[2]));
  return out.filter(Number.isFinite);
}

// 命令里的数字字面量（不算引号里的文字、# 后面的标签、名字里的数字如 x1、P2）
function literals(cmd) {
  const out = [];
  let code = '';
  let inStr = false;
  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i];
    if (ch === '"') { inStr = !inStr; code += ' '; continue; }
    if (!inStr && ch === '#') { code += ' '.repeat(cmd.length - i); break; }
    code += inStr ? ' ' : ch;
  }
  for (const m of code.matchAll(/(?<![A-Za-z_\d.])\d+(?:\.\d+)?(?![A-Za-z_\d]|\.\d)/g)) out.push({ at: m.index, text: m[0], v: Number(m[0]) });
  return out;
}

// 每个 #result 对象显示出来的值（曲线、直线没有“数”，改数检验要靠这个看它变没变）
const resultPrint = (scene) => scene.objects.filter((o) => o.tags?.has('result')).map((o) => `${o.name}=${o.broken ? '出错' : o.value?.T === 'row' ? o.value.cells.join('|') : formatValue(o.value)}`).join(' ; ');
function evalAll(p, commands) {
  const c = evaluateCommands(commands, extractFacts(p.question));
  return { c, rn: resultNumbers(c.scene), print: resultPrint(c.scene) };
}

// 第 4 条：答案里的每个数都等于某个 #result 的值，答案里的点、曲线都由 #result 对象给出
function criterion4(p, c, rn) {
  const nums = numbersFromAnswer(p.answer);
  const ach = checksFromAnswer(p.answer);
  if (nums.length + ach.length === 0) return false;
  const ro = resultOnly(c.scene);
  return nums.every((n) => rn.some((x) => near(n.v, x.v))) && ach.every((ch) => runChecks(ro, [ch])[0].ok);
}
function perturbTest(p, commands, baseRn, basePrint) {
  const qn = numbersInQuestion(p.question);
  const given = [], own = [], trivial = [];
  commands.forEach((cmd, ci) => {
    for (const lit of literals(cmd)) {
      const isGiven = qn.some((x) => same(x, lit.v));
      const isTrivial = [0, 1, 2].includes(lit.v);
      const nv = lit.v * 1.37 + 0.61; // 改成一个不相干的数
      const cmds2 = commands.slice();
      cmds2[ci] = cmd.slice(0, lit.at) + String(+nv.toFixed(4)) + cmd.slice(lit.at + lit.text.length);
      // changed：改了这个数以后，所求不再对得上答案（第 4 条不成立了）= 所求确实依赖这个数
      let changed = false, broke = false;
      try {
        // 不带题目条件来算：带着的话，题目里的曲线被改了以后程序会照题目“补画”回去，看起来就像所求没变
        const c2 = evaluateCommands(cmds2);
        changed = !criterion4(p, c2, resultNumbers(c2.scene));
      } catch { changed = true; broke = true; }
      const rec = { ci, text: lit.text, v: lit.v, changed, broke };
      // 题目里有的数优先算“已知”，哪怕它是 0、1、2
      (isGiven ? given : isTrivial ? trivial : own).push(rec);
    }
  });
  return { given, own, trivial };
}

function review(d) {
  const p = problems.get(d.id);
  const src = p?.source === 'bank' ? '题库' : p?.source === 'gaokao' ? '高考' : '?';
  const kind = /-choice-/.test(d.id) ? '选择' : '简答';
  const base = { id: d.id, src, kind, recorded: d.status, how: d.how || '', blind: d.blind === true, tries: d.tries ?? null, sawAnswer: d.sawAnswer === true, answerRead: d.answerRead ?? null, p, d };
  if (!d.output) return { ...base, status: '没写' };
  const a = parseAnalysis(d.output);
  if (!a || !a.commands?.length) return { ...base, status: '写了没过', note: '输出不能解析' };
  let build = true, buildErr = '';
  try { buildItem(p, { output: d.output }); } catch (e) { build = false; buildErr = e.message; }
  const { c, rn, print } = evalAll(p, a.commands);
  const engine = c.errors.length === 0 && c.added.length === 0;
  const keys = keyNumbers(a.commands, c.scene, p.question);
  const sig = askedSignals({ question: p.question, analysis: a, scene: c.scene, keys });
  const contract = !sig.noResult && !sig.constOwn && !sig.ownText;
  const nums = numbersFromAnswer(p.answer);
  const ach = checksFromAnswer(p.answer);
  const match = nums.map((n) => ({ n, by: rn.filter((x) => near(n.v, x.v)).map((x) => x.name) }));
  const ro = resultOnly(c.scene);
  const achOk = ach.map((ch) => runChecks(ro, [ch])[0].ok);
  const extractable = nums.length + ach.length > 0;
  const result = extractable && match.every((m) => m.by.length) && achOk.every(Boolean);
  const j = judge(p, d.output);
  const ok = [build, engine, contract, result, d.answerRead === true];
  const status = ok.every(Boolean) ? '通过' : (j.verdict === 'unverifiable' || !extractable || d.answerRead !== true) ? '写了程序核对不了' : '写了没过';
  // 另加的三项
  const pt = perturbTest(p, a.commands, rn, print);
  const qn = numbersInQuestion(p.question);
  const coincide = nums.filter((n) => qn.some((x) => near(n.v, x)));
  const ptCoords = ach.filter((x) => x.type === 'point').flatMap((x) => x.at);
  const extra = rn.filter((x) => !nums.some((n) => near(n.v, x.v)) && !(/^[xyz]\(/.test(x.name) && ptCoords.some((v) => near(v, x.v))));
  return { ...base, a, c, rn, sig, keys, nums, ach, achOk, match, extractable, ok, status, verdict: j.verdict, flaws: j.flaws || [], buildErr, pt, coincide, extra };
}

const mark = (b) => (b ? '✓' : '✗');
const fmtObj = (o) => `${o.name} = ${o.value?.T === 'row' ? o.value.cells.join(' | ') : formatValue(o.value)}${o.broken ? '（出错）' : ''}`;

function show(r, n) {
  const { p, d } = r;
  console.log(`\n================ ${n ? `第 ${n} 个 · ` : ''}${r.id}（${r.src}·${r.kind}）我算的状态：${r.status}；它记的：${r.recorded}；所求类别 ${r.how}；第一稿就过 ${r.blind ? '是' : '否'}；改了 ${r.tries} 稿；看过答案 ${r.sawAnswer ? '是' : '否'}`);
  console.log(`【题目】${p.question}`);
  console.log(`【标准答案】${p.answer}`);
  if (!r.a) { console.log(`（没写）原因：${d.reason || ''} ${d.note || ''} 缺：${d.need || ''}`); return; }
  console.log(`【程序从答案里取出的】数：${r.nums.map((x) => `${x.text}=${+x.v.toFixed(6)}`).join('，') || '无'}；点和曲线：${r.ach.map((x) => (x.type === 'point' ? `点(${x.at.join(', ')})` : `${x.type}:${x.src ?? ''}`)).join('；') || '无'}；它记的 answerRead=${r.answerRead}`);
  console.log(`【五条】1 拼条目 ${mark(r.ok[0])}${r.buildErr ? '（' + r.buildErr + '）' : ''} 2 引擎 ${mark(r.ok[1])} 3 约定 ${mark(r.ok[2])} 4 所求 ${mark(r.ok[3])} 5 读答案 ${mark(r.ok[4])}；严格批改 ${r.verdict}${r.flaws.length ? '；毛病：' + r.flaws.join('；') : ''}；题目条件 ${r.c.sat}/${r.c.total}`);
  if (r.c.errors.length) console.log(`  报错：${r.c.errors.map((e) => `${e.src}：${e.message}`).join('；')}`);
  console.log(`【答案的数 → 对上的 #result】${r.match.map((m) => `${m.n.text} → ${m.by.join('/') || '没有'}`).join('；') || '无'}${r.ach.length ? `；点和曲线 ${r.achOk.map(mark).join(' ')}` : ''}`);
  console.log(`【#result 对象】${resultObjects(r.c.scene).map(fmtObj).join('；') || '无'}`);
  console.log(`【甲 改数】题目里有的数 ${r.pt.given.length} 个，改了以后所求就对不上答案的 ${r.pt.given.filter((x) => x.changed).length} 个；题目里没有的数（不算 0、1、2）${r.pt.own.length} 个，其中改了所求就对不上答案的：${r.pt.own.filter((x) => x.changed).map((x) => `${x.text}（第 ${x.ci + 1} 条）`).join('、') || '无'}`);
  console.log(`【乙 巧合】答案里的数题目里本来就有的：${r.coincide.map((x) => x.text).join('、') || '无'}　【丙 多标】对不上答案的 #result 数：${r.extra.map((x) => `${x.name}=${+x.v.toFixed(4)}`).join('、') || '无'}`);
  const o = r.a;
  console.log(`【示范】标题：${o.title}｜类别：${o.category}`);
  console.log(`  已知：${(o.knowns || []).join('；')}`);
  console.log(`  所求：${o.goal}`);
  console.log(`  作图思路：${o.layout}`);
  console.log(`  命令：`);
  o.commands.forEach((cmd, i) => console.log(`    ${String(i + 1).padStart(2)}  ${cmd}`));
  console.log(`  关键：${o.insight}`);
  const texts = r.c.scene.objects.filter((x) => x.value?.T === 'text').map((x) => x.value.text);
  if (texts.length) console.log(`  图上的文字（算出来以后）：${texts.map((t) => '「' + t + '」').join(' ')}`);
  if (d.note || d.reason) console.log(`  它的备注：${d.note || ''} ${d.reason || ''}`);
}

const byId = new Map(demos.map((d) => [d.id, d]));
if (args[0] === '--show') {
  for (const id of args.slice(1)) { const d = byId.get(id); if (!d) { console.log(`${id}：没有这一行`); continue; } show(review(d)); }
  process.exit(0);
}
const all = IDS.map((id) => (byId.has(id) ? review(byId.get(id)) : { id, status: '缺行' }));
if (args[0] === '--show-pass') {
  const from = Number(args[1] || 1), to = Number(args[2] || 999);
  const passes = demos.map((d) => all.find((r) => r.id === d.id)).filter((r) => r && r.status === '通过');
  passes.forEach((r, i) => { if (i + 1 >= from && i + 1 <= to) show(r, i + 1); });
  process.exit(0);
}

// ---------- 每题一行 + 汇总 ----------
console.log(`leader 核对任务五的示范：${fileArg}`);
console.log(`demos.jsonl ${demos.length} 行，题单 ${IDS.length} 道；不在题单里的 ${demos.filter((d) => !want.has(d.id)).length} 行；重复 ${demos.length - byId.size} 行`);
console.log('列：序号 题号 来源·题型 | 1 2 3 4 5 | 我算的（和它记的不一样标 ≠）| 类别 | 甲：已知数改了会变/已知数个数，自己写的数改了会变的 | 乙 巧合 | 丙 多标');
all.forEach((r, i) => {
  if (!r.ok) { console.log(`${String(i + 1).padStart(2)} ${r.id.padEnd(17)} ${r.src ?? ''}·${r.kind ?? ''} | · · · · · | ${r.status}${r.recorded && r.recorded !== r.status ? ` ≠“${r.recorded}”` : ''} | ${r.how ?? ''}`); return; }
  const g = r.pt.given, o = r.pt.own.filter((x) => x.changed);
  console.log(`${String(i + 1).padStart(2)} ${r.id.padEnd(17)} ${r.src}·${r.kind} | ${r.ok.map(mark).join(' ')} | ${r.status}${r.recorded !== r.status ? ` ≠“${r.recorded}”` : ''} | ${r.how} | ${g.filter((x) => x.changed).length}/${g.length}，${o.map((x) => x.text).join(' ') || '—'} | ${r.coincide.map((x) => x.text).join(' ') || '—'} | ${r.extra.length || '—'}`);
});
const cnt = (f) => all.filter(f).length;
console.log('\n## 状态 × 来源（我算的）');
for (const s of ['通过', '写了没过', '写了程序核对不了', '没写', '缺行']) console.log(`- ${s}：题库 ${cnt((r) => r.status === s && r.src === '题库')}，高考 ${cnt((r) => r.status === s && r.src === '高考')}，合计 ${cnt((r) => r.status === s)}`);
console.log(`- 和它记的状态不一样的：${all.filter((r) => r.recorded && r.recorded !== r.status).map((r) => `${r.id}（它记 ${r.recorded}，我算 ${r.status}）`).join('；') || '没有'}`);
const pass = all.filter((r) => r.status === '通过');
console.log(`\n## 通过的 ${pass.length} 道，另加的三项`);
console.log(`- 甲 题目里的数改了、所求一个都不变的：${pass.filter((r) => r.pt.given.every((x) => !x.changed)).map((r) => r.id).join('、') || '没有'}`);
console.log(`- 甲 所求依赖“题目里没有的数”的：${pass.filter((r) => r.pt.own.some((x) => x.changed)).map((r) => `${r.id}（${r.pt.own.filter((x) => x.changed).map((x) => x.text).join(' ')}）`).join('、') || '没有'}`);
console.log(`- 乙 答案里的数题目里本来就有的：${pass.filter((r) => r.coincide.length).map((r) => `${r.id}（${r.coincide.map((x) => x.text).join(' ')}）`).join('、') || '没有'}`);
console.log(`- 丙 有对不上答案的 #result 数的：${pass.filter((r) => r.extra.length).map((r) => `${r.id}（${r.extra.length} 个）`).join('、') || '没有'}`);
console.log(`- 不看答案、第一稿就过的：${pass.filter((r) => r.blind).length}/${pass.length}；看过答案的：${pass.filter((r) => r.sawAnswer).map((r) => r.id).join('、') || '没有'}`);

// ---------- 和普查（任务四估的）逐题对照 ----------
const censusFile = path.join(ROOT, 'train/teacher/census.jsonl');
if (fs.existsSync(censusFile)) {
  const census = new Map(fs.readFileSync(censusFile, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).filter((x) => want.has(x.id)).map((x) => [x.id, x]));
  const NAME = { cmd: '命令', fml: '公式', der: '推导', inv: '反问题', need: '缺能力', chk: '只能核对' };
  console.log(`\n## 和普查逐题对照（普查里有 ${census.size}/${IDS.length} 道）`);
  const table = {};
  let agree = 0, both = 0;
  const rowsOut = [];
  for (const r of all) {
    const cz = census.get(r.id);
    if (!cz || !r.how) continue;
    both++;
    const ch = NAME[cz.how] ?? cz.how;
    table[ch] ??= {};
    table[ch][r.how] = (table[ch][r.how] || 0) + 1;
    if (ch === r.how) agree++;
    rowsOut.push({ id: r.id, census: ch, t5: r.how, status: r.status });
  }
  const t5hows = [...new Set(rowsOut.map((x) => x.t5))];
  console.log(`| 普查＼任务五 | ${t5hows.join(' | ')} | 合计 |\n|---|${t5hows.map(() => '---').join('|')}|---|`);
  for (const [ch, row] of Object.entries(table)) console.log(`| ${ch} | ${t5hows.map((h) => row[h] || 0).join(' | ')} | ${Object.values(row).reduce((a, b) => a + b, 0)} |`);
  console.log(`- 类别一样的：${agree}/${both}`);
  const can = (h) => h === '命令' || h === '公式';
  const cz = (f) => rowsOut.filter(f).length;
  console.log(`- 普查估“现在算得出”（命令、公式）的 ${cz((x) => can(x.census))} 道：通过 ${cz((x) => can(x.census) && x.status === '通过')}，写了没过 ${cz((x) => can(x.census) && x.status === '写了没过')}，写了程序核对不了 ${cz((x) => can(x.census) && x.status === '写了程序核对不了')}，没写 ${cz((x) => can(x.census) && x.status === '没写')}`);
  console.log(`- 普查估“现在算不出”的 ${cz((x) => !can(x.census))} 道：通过 ${cz((x) => !can(x.census) && x.status === '通过')}，写了没过 ${cz((x) => !can(x.census) && x.status === '写了没过')}，写了程序核对不了 ${cz((x) => !can(x.census) && x.status === '写了程序核对不了')}，没写 ${cz((x) => !can(x.census) && x.status === '没写')}`);
  console.log(`- 普查估算不出、实际通过的：${rowsOut.filter((x) => !can(x.census) && x.status === '通过').map((x) => `${x.id}（普查 ${x.census}，任务五 ${x.t5}）`).join('、') || '没有'}`);
  console.log(`- 普查估算得出、实际没通过的：${rowsOut.filter((x) => can(x.census) && x.status !== '通过').map((x) => `${x.id}（普查 ${x.census}，任务五 ${x.t5}，${x.status}）`).join('、') || '没有'}`);
}
