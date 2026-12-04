// leader 第 36 条“任务二”第 ① 项（2026-12-03）：约定检查要不要加“命令里写了不在题目里的数”这一项。当时只量，不改约定检查。
// 12-04 leader 第 40 条定了口径丁，加进了 lib/asked.mjs（askedSignals 的 cmdOwn、cmdNums）。取数的函数（splitLine、lineNumbers）
// 从那里引，这里不另写一份；每一遍还对一次：这里口径丁报的数和 cmdNums 一处不差，不一样就停。
//   node train/evolve/cmdnums.mjs              任务五的示范（train/claude-demos/demos.jsonl 里写了的）和任务四的理想命令（train/teacher/ideal/dev.json）
//   node train/evolve/cmdnums.mjs --list       另把被报的每一处连同那一行命令列出来（人工判定用；不打印答案）
//   node train/evolve/cmdnums.mjs --practice   另算 12-01 正式练习（第三版的输出，没按约定写）上的条数，只出汇总
//   node train/evolve/cmdnums.mjs --practice --practice-list   另把练习里现在过了约定检查、又被甲或丁报的遍逐处列出来（人工判定用）
// 12-03 发给 leader 的那一版定格在 runs/cmdnums-2026-12-03T14-47-23/（其中 output.txt 是 --list --practice --practice-list 的输出）。
//
// 现在的约定检查（任务五 check.mjs 第 3 条：noResult、constOwn、ownText 都是 false）看不到命令里的数：
//   constOwn 只看“标了 #result、定义单独拿出来也算得出”的那一行；ownText 只看文字、标签里 {…} 外面的部分和 layout、insight。
//   所以不光“紧贴字母的系数”，命令里别的数（1 + 5*x 的 5、函数定义里的数）现在也都不查。
// 要加的这一项，量四种口径（“有信息的数”和别的信号一样：不在题目里（keynums.mjs 的 questionNumbers），也不是 0、±1、±2）：
//   甲 紧贴字母：数后面直接跟字母（隐式乘法，如 1 + 5x 的 5、2pi 的 2）
//   乙 全部：命令里的每一个数。引号里的文字只看 {…} 里面（外面的归 ownText）；#标记、名字里的数字（a6、x1、log10）不算
//   另记每个数在不在“所求的来路”上：标了 #result（或写了 #expr）的对象，和它们的定义一层层引用到的对象（口径丙 = 乙 ∩ 来路）
//   丁 乙 去掉摆位置、作图范围、数值起点的参数（Text 的位置、Function 的定义域、Slider 的参数、Root 和 Extremum 第 2 个起、
//      Intersect 第 3 个起）和写了 #expr 的行。第 40 条采用的是这一种
// 人工判定写在 review/cmdnums.tsv（被报的每一处一行），脚本照它出“真报 / 误报”；有没判的、判了但对不上的都列出来。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseAnalysis, evaluateCommands } from '../../public/lib/pipeline.js';
import { extractFacts } from '../../public/lib/constraints.js';
import { PROBLEMS } from '../../eval/problems.js';
import { askedSignals, splitLine, lineNumbers } from './lib/asked.mjs';
import { keyNumbers, questionNumbers, near } from './lib/keynums.mjs';
import { jsonl, loadProblems, loadAttempts, evaluateOutput } from './lib/data.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const R = (p) => path.join(ROOT, p);
const args = process.argv.slice(2);
const LIST = args.includes('--list');
const PRACTICE = args.includes('--practice');
const sha16 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 16);

const IDENT_RE = /[A-Za-z_Ͱ-Ͽ][A-Za-z0-9_Ͱ-Ͽ]*'*/g;

/** 所求的来路：#result（或写了 #expr）的对象，和它们的定义一层层引用到的对象所在的行号 */
function pathLines(scene, nModel) {
  const objs = scene.objects.filter((o) => o.lineNo >= 0 && o.lineNo < nModel);
  const byName = new Map(objs.filter((o) => o.name).map((o) => [o.name, o]));
  const refs = (o) => {
    const { code } = splitLine(o.src);
    const params = /^[A-Za-z_Ͱ-Ͽ][A-Za-z0-9_Ͱ-Ͽ]*'*\s*\(\s*([a-z](?:\s*,\s*[a-z])*)\s*\)\s*[=:]/.exec(code)?.[1]?.split(/\s*,\s*/) || [];
    return [...code.matchAll(IDENT_RE)].map((m) => m[0]).filter((n) => n !== o.name && !params.includes(n) && byName.has(n)).map((n) => byName.get(n));
  };
  const roots = objs.filter((o) => o.tags?.has('result') || /#\s*expr\b/.test(String(o.src)));
  const seen = new Set(roots);
  const todo = [...roots];
  while (todo.length) for (const r of refs(todo.pop())) if (!seen.has(r)) { seen.add(r); todo.push(r); }
  return new Set([...seen].map((o) => o.lineNo));
}

/** 一遍输出：现在的约定检查过不过，三种口径各报了哪些数 */
function measure({ question, analysis, c }) {
  const keys = keyNumbers(analysis.commands, c.scene, question);
  const sig = askedSignals({ question, analysis, scene: c.scene, keys });
  const pass = !sig.noResult && !sig.constOwn && !sig.ownText;
  const given = questionNumbers(question);
  const informative = (v) => Number.isFinite(v) && !(Number.isInteger(v) && Math.abs(v) <= 2) && !given.some((g) => near(Math.abs(v), g));
  const onPath = pathLines(c.scene, analysis.commands.length);
  const hits = [];
  analysis.commands.forEach((line, i) => {
    for (const t of lineNumbers(line)) if (informative(t.v)) hits.push({ ...t, line: i, src: String(line), path: onPath.has(i) });
  });
  // 和 lib/asked.mjs 的 cmdOwn 对一次：这里口径丁报的数，就是 askedSignals 给的 cmdNums（行号那边从 1 数）
  const ding = hits.filter((h) => !h.layout && !h.expr).map((h) => `${h.line + 1}|${h.tok}|${h.where}`).join('；');
  const own = sig.cmdNums.map((h) => `${h.line}|${h.tok}|${h.where}`).join('；');
  if (ding !== own) throw new Error(`口径丁报的数和 askedSignals 的 cmdNums 不一样：${ding || '无'} ≠ ${own || '无'}`);
  return { pass, sig, hits };
}

const VARIANTS = [
  ['甲 紧贴字母', (h) => h.glued],
  ['乙 全部', () => true],
  ['丙 全部 ∩ 所求的来路', (h) => h.path],
  ['丁 全部，去掉摆位置、作图范围、数值起点和 #expr 行', (h) => !h.layout && !h.expr],
];

// ---------- 数据 ----------
function demoRows() {
  const file = R('train/claude-demos/demos.jsonl');
  const probs = new Map(jsonl(R('train/real/practice/problems.jsonl')).map((p) => [p.id, p]));
  const rows = [];
  for (const d of jsonl(file)) {
    if (!d.output) continue;
    const p = probs.get(d.id);
    const analysis = parseAnalysis(d.output);
    if (!p || !analysis || !analysis.commands.length) continue;
    rows.push({ set: '任务五', id: d.id, status: d.status, question: p.question, analysis, c: evaluateCommands(analysis.commands, extractFacts(p.question)) });
  }
  return { file, rows };
}
function idealRows() {
  const file = R('train/teacher/ideal/dev.json');
  const items = JSON.parse(fs.readFileSync(file, 'utf8')).items;
  const rows = Object.entries(items).map(([id, it]) => {
    const p = PROBLEMS.find((x) => x.id === id);
    const analysis = { commands: it.commands, layout: '', insight: '' };
    return { set: '任务四理想', id, status: '', question: p.text, analysis, c: evaluateCommands(it.commands, extractFacts(p.text)) };
  });
  return { file, rows };
}

// ---------- 人工判定 ----------
const REVIEW = path.join(HERE, 'review', 'cmdnums.tsv');
const keyOfHit = (set, id, h) => `${set}|${id}|${h.line + 1}|${h.tok}|${h.nth}`;
function loadReview() {
  if (!fs.existsSync(REVIEW)) return new Map();
  const m = new Map();
  for (const line of fs.readFileSync(REVIEW, 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('集\t')) continue;
    const [set, id, ln, tok, nth, verdict, kind, note] = line.split('\t');
    m.set(`${set}|${id}|${ln}|${tok}|${nth}`, { verdict, kind, note });
  }
  return m;
}

function report(name, rows, review) {
  const out = [];
  const nPass = rows.filter((r) => r.m.pass).length;
  out.push(`\n## ${name}：${rows.length} 份输出，现在的约定检查（noResult、constOwn、ownText 都不报）过了 ${nPass} 份`);
  out.push('| 口径 | 报了的输出 | 其中现在过了约定检查的（多报） | 报了的数（处） | 多报的输出里的数（处） | 多报的数里：真报 / 误报 / 说不清 / 没判 | 多报的输出里：有真报的 / 全是误报的 / 其余 |');
  out.push('|---|---|---|---|---|---|---|');
  for (const [vn, f] of VARIANTS) {
    const flagged = rows.filter((r) => r.m.hits.some(f));
    const extra = flagged.filter((r) => r.m.pass);
    const hitsAll = rows.flatMap((r) => r.m.hits.filter(f));
    const hitsExtra = extra.flatMap((r) => r.m.hits.filter(f).map((h) => ({ r, h })));
    const v = (x) => review.get(keyOfHit(x.r.set, x.r.id, x.h))?.verdict;
    const n = (w) => hitsExtra.filter((x) => v(x) === w).length;
    const tp = n('真报'), fp = n('误报'), unclear = n('说不清');
    const none = hitsExtra.length - tp - fp - unclear;
    const outTp = extra.filter((r) => r.m.hits.filter(f).some((h) => v({ r, h }) === '真报')).length;
    const outFp = extra.filter((r) => r.m.hits.filter(f).every((h) => v({ r, h }) === '误报')).length;
    out.push(`| ${vn} | ${flagged.length} | ${extra.length} | ${hitsAll.length} | ${hitsExtra.length} | ${tp} / ${fp} / ${unclear} / ${none} | ${outTp} / ${outFp} / ${extra.length - outTp - outFp} |`);
  }
  return out.join('\n');
}

function kinds(rows, review, f) {
  const k = new Map();
  for (const r of rows) if (r.m.pass) for (const h of r.m.hits.filter(f)) {
    const x = review.get(keyOfHit(r.set, r.id, h));
    const key = x ? `${x.verdict}·${x.kind}` : '没判';
    k.set(key, (k.get(key) || 0) + 1);
  }
  return [...k.entries()].sort((a, b) => b[1] - a[1]).map(([a, n]) => `${a} ${n}`).join('，');
}

// ---------- 跑（直接运行时才跑；被 import 时只用上面的函数） ----------
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main();
function main() {
  const review = loadReview();
  const demo = demoRows(), ideal = idealRows();
  const contractRows = [...demo.rows, ...ideal.rows];
  for (const r of contractRows) r.m = measure(r);
  console.log(`# 命令里的数（第 36 条第 ① 项）`);
  console.log(`输入：train/claude-demos/demos.jsonl（sha256 前 16 位 ${sha16(demo.file)}）；train/teacher/ideal/dev.json（${sha16(ideal.file)}）；人工判定 ${path.relative(ROOT, REVIEW)}（${fs.existsSync(REVIEW) ? sha16(REVIEW) : '没有'}）`);
  console.log(report('任务五的示范（写了的）', demo.rows, review));
  const passed41 = demo.rows.filter((r) => r.status === '通过');
  console.log(report('　其中任务五记“通过”的', passed41, review));
  console.log(report('任务四的理想命令（开发集）', ideal.rows, review));
  console.log(report('两份合起来', contractRows, review));
  for (const [vn, f] of VARIANTS) console.log(`- ${vn}，多报的数按判定分：${kinds(contractRows, review, f) || '—'}`);

  // 判定文件里有、这次没报出来的（数据或规则变了）
  const live = new Set(contractRows.flatMap((r) => r.m.hits.map((h) => keyOfHit(r.set, r.id, h))));
  const stale = [...review.keys()].filter((k) => !k.startsWith('12-01 练习|') && !live.has(k));
  if (stale.length) console.log(`\n判定文件里有、这次没报出来的 ${stale.length} 处：${stale.join('；')}`);

  if (LIST) {
    console.log('\n## 逐处（集、题号、第几行、数、第几次出现、紧贴字母、在所求的来路上、现在过不过约定检查、那一行命令；不含答案）');
    for (const r of contractRows) {
      if (!r.m.hits.length) continue;
      console.log(`\n### ${r.set} ${r.id}（约定检查${r.m.pass ? '过' : '不过'}${r.status ? '，' + r.status : ''}）题目：${r.question.replace(/\s+/g, ' ').slice(0, 300)}`);
      r.analysis.commands.forEach((l, i) => console.log(`  ${i + 1}: ${l}`));
      for (const h of r.m.hits) {
        const x = review.get(keyOfHit(r.set, r.id, h));
        console.log(`  - 第 ${h.line + 1} 行 ${h.tok}（第 ${h.nth} 个，${h.where}）${h.glued ? ' 紧贴字母' : ''}${h.path ? ' 来路' : ''}${h.layout ? ' 位置或范围' : ''}${h.expr ? ' #expr行' : ''} → ${x ? x.verdict + '·' + x.kind + (x.note ? '：' + x.note : '') : '没判'}`);
      }
    }
  }

  if (PRACTICE) {
    const feats = jsonl(R('train/evolve/runs/shuxing-2b-v3-2026-12-01T08-03-37/features.jsonl'));
    const probs = loadProblems();
    const atts = loadAttempts();
    const rows = [];
    let skipped = 0;
    for (const a of atts) {
      const p = probs.get(a.id);
      const ev = !a.error && p ? evaluateOutput(p, a.output) : null;
      if (!ev) { skipped++; continue; }
      rows.push({ set: '12-01 练习', id: `${a.id}@${a.kind}#${a.k}`, pid: a.id, kind: a.kind, k: a.k, status: '', question: p.question, analysis: ev.analysis, c: ev.c });
    }
    for (const r of rows) r.m = measure(r);
    console.log(`\n## 12-01 正式练习（第三版输出，没按约定写；${atts.length} 遍，能解析、建图的 ${rows.length} 遍，跳过 ${skipped} 遍；特征文件 ${feats.length} 行）`);
    console.log(report('12-01 正式练习', rows, review).split('\n').slice(1).join('\n'));
    for (const [vn, f] of VARIANTS) console.log(`- ${vn}，多报的数按判定分：${kinds(rows, review, f) || '—'}`);
    const fByKey = new Map(feats.map((f) => [`${f.id}@${f.kind}#${f.k}`, f]));
    const diff = rows.filter((r) => { const f = fByKey.get(r.id); return f && f.asked && (!f.asked.noResult && !f.asked.constOwn && !f.asked.ownText) !== r.m.pass; }).length;
    console.log(`（这里重算的“过不过约定检查”和特征文件里存的不一样的 ${diff} 遍）`);
    // 甲、丁报出来、现在又过了约定检查的那几遍，逐处列出来人工判定（练习题是 train 划分，可以逐题看；不打印答案）
    if (args.includes('--practice-list')) {
      console.log('\n## 12-01 练习：现在过了约定检查、又被甲或丁报的遍，逐处（不含答案）');
      for (const r of rows) {
        if (!r.m.pass) continue;
        const hs = r.m.hits.filter((h) => VARIANTS[0][1](h) || VARIANTS[3][1](h));
        if (!hs.length) continue;
        console.log(`\n### ${r.id} 题目：${r.question.replace(/\s+/g, ' ').slice(0, 260)}`);
        for (const ln of [...new Set(hs.map((h) => h.line))]) console.log(`  ${ln + 1}: ${r.analysis.commands[ln]}`);
        for (const h of hs) {
          const x = review.get(keyOfHit(r.set, r.id, h));
          console.log(`  - 第 ${h.line + 1} 行 ${h.tok}（第 ${h.nth} 个，${h.where}）${h.glued ? ' 紧贴字母' : ''}${h.path ? ' 来路' : ''} → ${x ? x.verdict + '·' + x.kind + (x.note ? '：' + x.note : '') : '没判'}`);
        }
      }
    }
  }
}
