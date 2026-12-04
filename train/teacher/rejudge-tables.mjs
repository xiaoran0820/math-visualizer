// 批改读表格前后对照（任务四，2026-12-03 写；leader 18:40 第 1 条：旧判法要能复现，重判 12-01 练习以后有多少遍的结论变了）
//   node train/teacher/rejudge-tables.mjs [--old <旧 verify.mjs 的路径>] [--data <读题目的仓库根目录>] [--all] [--show] <练习记录.jsonl | 开发集评测记录.json> …
// --all：“新”用 'all' 档（每格都读）；不给就是默认档（只认标了 #result 的行和“标签 | 值”两格的行）。
// --data：副本里没有题目和预留题名单，在副本里跑时指向线上仓库（只读）；落地以后不用给。
// 每一遍判三次：
//   旧：--old 给的 verify.mjs（第一个窗口落地前就是线上那份）的 judge，原样调用（不给 --old 就不比这一项）；
//   新·不读表格：这份 verify.mjs 的 judge(…, { tables: false })；
//   新：这份 verify.mjs 的 judge（默认读表格）。
// “旧判法能复现”= 旧 和 新·不读表格 的整个结果对象（结论、题目条件、答案的曲线/点、答案的数、毛病、题意分析）逐遍完全一样。
// 结论变了的遍（新 ≠ 新·不读表格）全部列出；--show 再打印题目、答案、表格内容，供人工逐条看。
// 只读能逐题看的：练习题只认 train 划分、去掉预留题（docs/team/reserved-ids.txt），记录里有别的题就停；评测记录只认 set 为 dev 的。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge } from '../practice/verify.mjs';
import { evaluateCommands } from '../../public/lib/pipeline.js';
import { extractFacts } from '../../public/lib/constraints.js';
import { PROBLEMS } from '../../eval/problems.js';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const SHOW = argv.includes('--show');
const MODE = argv.includes('--all') ? 'all' : true;
const oldAt = argv.indexOf('--old');
const OLD = oldAt >= 0 ? (await import(path.resolve(argv[oldAt + 1]))).judge : null;
const dataAt = argv.indexOf('--data');
const DATA = dataAt >= 0 ? path.resolve(argv[dataAt + 1]) : HERE;
const files = argv.filter((a, n) => !a.startsWith('--') && !(oldAt >= 0 && n === oldAt + 1) && !(dataAt >= 0 && n === dataAt + 1));
if (process.env.VERIFY_TABLES === '0') throw new Error('VERIFY_TABLES=0 时“新”也不读表格，对照没有意义，先去掉这个环境变量');

const reserved = new Set(fs.readFileSync(path.join(DATA, 'docs', 'team', 'reserved-ids.txt'), 'utf8').split(/\s+/).filter((x) => x && !x.startsWith('#')));
let practice = null;
function practiceItems() {
  if (practice) return practice;
  if (reserved.size < 500) throw new Error(`预留题只读到 ${reserved.size} 道，名单不对，停下`);
  const all = fs.readFileSync(path.join(DATA, 'train', 'real', 'practice', 'problems.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  practice = new Map(all.filter((p) => p.split === 'train' && !reserved.has(p.id)).map((p) => [p.id, p]));
  return practice;
}
const DEV_ANS = JSON.parse(fs.readFileSync(path.join(DATA, 'train', 'teacher', 'dev-answers.json'), 'utf8'));

// 一份记录 → [{ key, kind, problem, text }]
function load(file) {
  if (file.endsWith('.jsonl')) {
    const items = practiceItems();
    const rows = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).filter((x) => x.kind !== 'summary');
    const bad = [...new Set(rows.map((r) => r.id).filter((id) => !items.has(id)))];
    if (bad.length) throw new Error(`记录里有 ${bad.length} 道不在 train 划分或是预留题，停下，没判：${bad.slice(0, 5).join('、')}…`);
    return rows.map((r) => ({ key: `${r.id}#${r.kind || 'direct'}${r.k ?? ''}`, group: r.kind || 'direct', problem: items.get(r.id), text: r.error ? null : r.output }));
  }
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (j.set !== 'dev') throw new Error(`不是开发集的评测记录（set = ${j.set}），停下：${file}`);
  const out = [];
  for (const res of j.results) for (const r of res.rows) {
    const p = PROBLEMS.find((x) => x.id === r.id);
    out.push({
      key: `${r.id}#${r.run}`, group: res.model, problem: { id: r.id, question: p.text, answer: DEV_ANS[r.id].answer },
      text: JSON.stringify({ title: '', knowns: [], goal: '', layout: '', insight: '', commands: r.finalCommands || [] }),
    });
  }
  return out;
}
const safe = (f) => { try { return f(); } catch (e) { return { verdict: 'judge-error', judgeError: e.message }; } };
const NAME = { correct: '判对', wrong: '判错', mismatch: '答案的数对不上', unverifiable: '判不出', 'parse-fail': '读不出', 'judge-error': '批改出错', error: '没输出' };

for (const file of files) {
  const rows = load(file);
  const t0 = Date.now();
  let notSame = 0, hitChanged = 0;
  const notSameList = [], changed = [], by = {};
  for (const r of rows) {
    const g = (by[r.group] ||= { n: 0, before: {}, after: {}, moves: {} });
    g.n++;
    if (r.text == null) { g.before.error = (g.before.error || 0) + 1; g.after.error = (g.after.error || 0) + 1; continue; }
    const legacy = safe(() => judge(r.problem, r.text, {}, { tables: false }));
    const now = safe(() => judge(r.problem, r.text, {}, { tables: MODE }));
    if (OLD) {
      const old = safe(() => OLD(r.problem, r.text));
      if (JSON.stringify(old) !== JSON.stringify(legacy)) { notSame++; if (notSameList.length < 20) notSameList.push(`${r.key} 旧 ${old.verdict} / 新·不读表格 ${legacy.verdict}`); }
    }
    g.before[legacy.verdict] = (g.before[legacy.verdict] || 0) + 1;
    g.after[now.verdict] = (g.after[now.verdict] || 0) + 1;
    if (legacy.numbers?.hit !== now.numbers?.hit) hitChanged++;
    if (legacy.verdict !== now.verdict) {
      const m = `${legacy.verdict}→${now.verdict}`;
      g.moves[m] = (g.moves[m] || 0) + 1;
      changed.push({ r, legacy, now });
    }
  }
  console.log(`\n## ${path.basename(file)}（${rows.length} 遍，${((Date.now() - t0) / 1000).toFixed(0)} 秒；读表格用${MODE === 'all' ? ' all 档（每格都读）' : '默认档'}）`);
  if (OLD) console.log(`旧判法复现：旧 verify.mjs 和 新·不读表格 整个结果对象不一样的遍数 ${notSame} / ${rows.length}${notSame ? '：' + notSameList.join('；') : ''}`);
  console.log(`答案的数命中个数变了的遍数 ${hitChanged}，结论变了的遍数 ${changed.length}`);
  console.log('\n| 分组 | 遍数 | 不读表格 | 读表格 | 结论怎么变 |\n|---|---|---|---|---|');
  const fmt = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${NAME[k] || k} ${v}`).join('，');
  for (const [k, g] of Object.entries(by)) console.log(`| ${k} | ${g.n} | ${fmt(g.before)} | ${fmt(g.after)} | ${Object.entries(g.moves).map(([m, v]) => m.split('→').map((x) => NAME[x] || x).join(' → ') + ' ' + v).join('；') || '—'} |`);
  if (changed.length) {
    console.log('\n结论变了的遍：');
    const byProblem = new Map();
    for (const c of changed) { const id = c.r.problem.id; (byProblem.get(id) || byProblem.set(id, []).get(id)).push(c); }
    for (const [id, cs] of byProblem) {
      console.log(`- ${id}：${cs.map((c) => `${c.r.key.slice(id.length)} ${NAME[c.legacy.verdict]}→${NAME[c.now.verdict]}（答案的数 ${c.legacy.numbers.hit}/${c.legacy.numbers.total}→${c.now.numbers.hit}/${c.now.numbers.total}）`).join('；')}`);
      if (!SHOW) continue;
      const p = cs[0].r.problem;
      console.log(`  题目：${String(p.question).replace(/\s+/g, ' ')}\n  答案：${String(p.answer).replace(/\s+/g, ' ')}　答案里的数：${JSON.stringify(cs[0].now.numbers.values)}`);
      const seen = new Set();
      for (const c of cs) {
        const ev = evaluateCommands(c.now.analysis.commands, extractFacts(p.question));
        const tables = ev.scene.objects.filter((o) => o.value?.T === 'row' && !o.hidden).map((o) => `[${o.value.cells.join(' | ')}]`).join(' ');
        if (seen.has(tables)) continue; seen.add(tables);
        console.log(`  ${c.r.key.slice(id.length)} 表格：${tables}`);
      }
    }
  }
}
