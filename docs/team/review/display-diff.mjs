// leader 的独立核对（2026-12-03）：引擎第一批“精确值显示”落地前后，真实作答里图上显示的数怎么变。
// 基线：线上 + 第一个窗口 3 个文件；新：再加任务四副本的引擎和批改。
// 只读能逐题看的：练习题 train 划分、去掉预留题；评测记录只认开发集。
//   node display-diff.mjs --old <基线那棵树> --new <新引擎那棵树> --data <线上仓库（只读题目）> <练习记录.jsonl | 开发集评测记录.json> …
// 两棵树各要有 public/lib、train/practice/verify.mjs、eval/problems.js；文件要是真拷贝，不能是链接（Node 会顺着链接回到原处找模块）。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); if (i < 0) throw new Error(`要给 ${name} <目录>`); return path.resolve(argv[i + 1]); };
const OLD_TREE = opt('--old'), NEW_TREE = opt('--new'), LIVE = opt('--data');
const files = argv.filter((a, i) => !a.startsWith('--') && !['--old', '--new', '--data'].includes(argv[i - 1]));
const imp = (tree, rel) => import(pathToFileURL(path.join(tree, rel)).href);
const OLDP = await imp(OLD_TREE, 'public/lib/pipeline.js');
const NEWP = await imp(NEW_TREE, 'public/lib/pipeline.js');
const { extractFacts } = await imp(NEW_TREE, 'public/lib/constraints.js');
const V = await imp(NEW_TREE, 'train/practice/verify.mjs');
const { PROBLEMS } = await imp(NEW_TREE, 'eval/problems.js');

const reserved = new Set(fs.readFileSync(path.join(LIVE, 'docs/team/reserved-ids.txt'), 'utf8').split(/\s+/).filter((x) => x && !x.startsWith('#')));
if (reserved.size < 500) throw new Error(`预留题只读到 ${reserved.size} 道，停下`);
let practice = null;
const practiceItems = () => practice || (practice = new Map(
  fs.readFileSync(path.join(LIVE, 'train/real/practice/problems.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    .filter((p) => p.split === 'train' && !reserved.has(p.id)).map((p) => [p.id, p])));
const DEV_ANS = JSON.parse(fs.readFileSync(path.join(LIVE, 'train/teacher/dev-answers.json'), 'utf8'));

function load(file) {
  if (file.endsWith('.jsonl')) {
    const items = practiceItems();
    const rows = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).filter((x) => x.kind !== 'summary');
    const bad = [...new Set(rows.map((r) => r.id).filter((id) => !items.has(id)))];
    if (bad.length) throw new Error(`记录里有 ${bad.length} 道不在 train 划分或是预留题，停下`);
    return rows.map((r) => ({ key: `${r.id}#${r.kind || 'direct'}${r.k ?? ''}`, problem: items.get(r.id), text: r.error ? null : r.output }));
  }
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (j.set !== 'dev') throw new Error(`不是开发集的评测记录（set = ${j.set}），停下：${file}`);
  const out = [];
  for (const res of j.results) for (const r of res.rows) {
    const p = PROBLEMS.find((x) => x.id === r.id);
    out.push({ key: `${r.id}#${r.run}`, problem: { id: r.id, question: p.text, answer: DEV_ANS[r.id].answer },
      text: JSON.stringify({ title: '', knowns: [], goal: '', layout: '', insight: '', commands: r.finalCommands || [] }) });
  }
  return out;
}

const NUM_SRC = String.raw`(?:-?(?:\d+(?:\.\d+)?)?(?:π|√\d+(?:\.\d+)?)(?:\/\d+(?:\.\d+)?)?|-?\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?)`;
const NUM_G = () => new RegExp(NUM_SRC, 'g');
const kind = (t) => { const s = String(t); return [/π/.test(s) && 'π', /√/.test(s) && '√', /\//.test(s) && '分数', /\d\.\d/.test(s) && '小数'].filter(Boolean).join('+') || '整数'; };
// 带“≈”的数：紧跟在“≈”后面的，或者在“≈(…)”这种点的括号里的（“顶点 ≈(-4, 11)”两个坐标都算近似）。
// 12-03 23:40 改：原来只认紧跟在“≈”后面的，点的写法数不到（任务四第二轮交回时指出的，18 处只数到 2 处）。
const tokens = (s) => [...String(s).matchAll(NUM_G())].map((m) => ({ str: m[0], v: V.numberValue(m[0]), approx: /≈\s*(?:\([^()]*)?$/.test(String(s).slice(0, m.index)) })).filter((t) => t.v !== null);
const skeleton = (s) => String(s).replace(NUM_G(), '#').replace(/[≈=]\s*(?=[#(])/g, '').replace(/\s+/g, ' ').trim();
// 图上给人看的每一处：Text、标签、表格的每个格子（隐藏的不算）
const parts = (scene) => scene.objects.filter((o) => !o.tags?.has('hidden')).flatMap((o) => [
  o.value?.T === 'text' ? [{ where: '文字', name: o.name, str: String(o.value.text), src: o.src }] : [],
  o.labelText ? [{ where: '标签', name: o.name, str: String(o.labelText), src: o.src }] : [],
  o.value?.T === 'row' ? o.value.cells.map((c, i) => ({ where: '格子', name: `${o.name}[${i}]`, str: String(c), src: o.src })) : [],
].flat());
const runOf = (pipe, commands, question) => { try { return pipe.evaluateCommands(commands, extractFacts(question)); } catch { return null; } };

const cat = {}, catProblems = {}, examples = {};
const bump = (k, id, ex) => {
  cat[k] = (cat[k] || 0) + 1;
  (catProblems[k] ||= new Set()).add(id);
  const e = (examples[k] ||= new Map());
  if (ex && !e.has(ex) && e.size < 400) e.set(ex, id);
};
// 答案里的每个数，在图上是用什么形式显示的（按“题次 × 答案里的数”计）
const agree = { old: {}, new: {} };
const agreeEx = {};
function howShown(ps, n) {
  const toks = ps.flatMap((p) => tokens(p.str));
  const tol = 1e-9 * Math.max(1, Math.abs(n.v));
  const exact = toks.filter((t) => !t.approx && Math.abs(t.v - n.v) <= tol);
  if (exact.length) { const want = kind(n.text); return exact.some((t) => kind(t.str) === want) ? `同形式` : `精确、形式不同（${[...new Set(exact.map((t) => kind(t.str)))].join('、')}）`; }
  if (toks.some((t) => Math.abs(t.v - n.v) <= 0.00501)) return '只有近似值';
  return '图上没有这个数';
}

let runs = 0, noCmd = 0, noScene = 0, lenDiff = 0, runsChanged = 0;
const check = { runs: 0, conds: 0, drawable: 0, errors: 0, total: 0, flip: 0, detail: 0, flipProblems: new Set() }, checkEx = [];
for (const file of files) {
  for (const r of load(file)) {
    runs++;
    if (r.text == null) { noCmd++; continue; }
    let cmds = null;
    try { cmds = V.judge(r.problem, r.text).analysis?.commands; } catch { /* 批改出错的不看 */ }
    if (!cmds) { noCmd++; continue; }
    const ro = runOf(OLDP, cmds, r.problem.question), rn = runOf(NEWP, cmds, r.problem.question);
    if (!ro || !rn) { noScene++; continue; }
    const so = ro.scene, sn = rn.scene;
    // App 自己的核对（题目条件满足几条、命令出错几条、能不能画）：这是“图符合题目条件”的口径，也决定流程里修不修、挑哪一版
    if (ro.drawable !== rn.drawable) { check.drawable++; checkEx.push(`${r.key}：能不能画 ${ro.drawable} → ${rn.drawable}`); }
    if (JSON.stringify(ro.errors) !== JSON.stringify(rn.errors)) { check.errors++; checkEx.push(`${r.key}：命令出错 ${ro.errors.length} → ${rn.errors.length} 条`); }
    if (ro.total !== rn.total) check.total++;
    const flips = ro.results.map((x, i) => [x, rn.results[i]]).filter(([x, y]) => y && x.ok !== y.ok);
    if (flips.length) { check.flip++; check.flipProblems.add(r.problem.id); for (const [x, y] of flips) checkEx.push(`${r.key}：${x.ok ? '过' : '没过'} → ${y.ok ? '过' : '没过'}｜${x.detail} ⇒ ${y.detail}`); }
    else if (JSON.stringify(ro.results.map((x) => x.detail)) !== JSON.stringify(rn.results.map((x) => x.detail))) check.detail++;
    check.conds += ro.total; check.runs++;
    const a = parts(so), b = parts(sn);
    if (a.length !== b.length) { lenDiff++; continue; }
    let changed = false;
    for (let i = 0; i < a.length; i++) {
      if (a[i].str === b[i].str) continue;
      changed = true;
      const ex = `${b[i].where}｜${a[i].str} ⇒ ${b[i].str}`;
      const ta = tokens(a[i].str), tb = tokens(b[i].str);
      if (skeleton(a[i].str) !== skeleton(b[i].str) || ta.length !== tb.length) { bump('骨架不同（没法逐个数对）', r.problem.id, ex); continue; }
      for (let k = 0; k < ta.length; k++) {
        const o = ta[k], n = tb[k];
        if (o.str === n.str && o.approx === n.approx) continue;
        if (Math.abs(o.v - n.v) > 0.00501) { bump('值变了（应为 0）', r.problem.id, ex); continue; }
        if (o.approx && !n.approx) bump(`近似 → 精确：${kind(n.str)}`, r.problem.id, ex);
        else if (!o.approx && n.approx) bump('精确 → 近似（应为 0）', r.problem.id, ex);
        else if (!o.approx && !n.approx) bump(`都不带≈，写法变了：${kind(o.str)} → ${kind(n.str)}`, r.problem.id, ex);
        else bump('都带≈，写法变了', r.problem.id, ex);
      }
    }
    if (changed) runsChanged++;
    let ans = [];
    try { ans = V.numbersFromAnswer(r.problem.answer); } catch { /* 取不出就不量 */ }
    for (const n of ans) {
      const k = kind(n.text);
      const ho = howShown(a, n), hn = howShown(b, n);
      ((agree.old[k] ||= {})[ho] = (agree.old[k][ho] || 0) + 1);
      ((agree.new[k] ||= {})[hn] = (agree.new[k][hn] || 0) + 1);
      if (ho !== hn) { const key = `${k}｜${ho} → ${hn}`; const e = (agreeEx[key] ||= { n: 0, ids: new Set(), ex: [] }); e.n++; e.ids.add(r.problem.id); if (e.ex.length < 6) e.ex.push(`${r.key}：答案里的 ${n.text}`); }
    }
  }
}
console.log(`题次 ${runs}；没有命令的 ${noCmd}；有一边出不了图的 ${noScene}；两边对象数不同的 ${lenDiff}；图上文字有变化的 ${runsChanged}\n`);
console.log(`## App 自己的核对（${check.runs} 题次，题目条件共 ${check.conds} 条）\n`);
console.log(`能不能画变了的题次 ${check.drawable}；命令出错的清单变了的题次 ${check.errors}；条件条数变了的题次 ${check.total}；有条件的结论翻了的题次 ${check.flip}（${check.flipProblems.size} 道）；结论没翻、只是核对的说明文字变了的题次 ${check.detail}`);
for (const e of checkEx.slice(0, 60)) console.log(`- ${String(e).replace(/\s+/g, ' ').slice(0, 300)}`);
console.log('\n## 图上每一处数怎么变\n');
console.log('| 每一处数怎么变 | 处数 | 涉及题数 |\n|---|---|---|');
for (const [k, v] of Object.entries(cat).sort((x, y) => y[1] - x[1])) console.log(`| ${k} | ${v} | ${catProblems[k].size} |`);
console.log('\n## 答案里的数在图上以什么形式出现（题次 × 答案里的数）\n');
const cols = ['同形式', '只有近似值', '图上没有这个数'];
for (const k of Object.keys(agree.new).sort()) {
  const all = new Set([...Object.keys(agree.old[k] || {}), ...Object.keys(agree.new[k] || {})]);
  const order = [...cols.filter((c) => all.has(c)), ...[...all].filter((c) => !cols.includes(c)).sort()];
  console.log(`答案里是「${k}」：` + order.map((c) => `${c} ${agree.old[k]?.[c] || 0} → ${agree.new[k]?.[c] || 0}`).join('；'));
}
console.log('\n## 答案里的数，出现形式变了的（旧 → 新）\n');
for (const [k, e] of Object.entries(agreeEx).sort((x, y) => y[1].n - x[1].n)) console.log(`- ${k}：${e.n} 次，${e.ids.size} 道。例：${e.ex.join('；')}`);
const want = process.env.SHOW ? Number(process.env.SHOW) : 8;
console.log('\n## 每类的例子（去重后）\n');
for (const [k, e] of Object.entries(examples)) {
  const list = [...e.entries()];
  const lim = /应为 0|骨架|小数 → 分数/.test(k) ? Math.max(want, 40) : want;
  console.log(`### ${k}（不同写法 ${list.length}${list.length >= 400 ? '+' : ''} 种）`);
  for (const [ex, id] of list.slice(0, lim)) console.log(`- ${id}：${ex.replace(/\s+/g, ' ').slice(0, 260)}`);
}
