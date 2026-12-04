// 开发集（eval/problems.js，19 题，可以逐题看；题目在 text 字段，12-03 18:50 前误用 question，条件一关没查，重判后 5 份记录结论都没变）按严格标准核对图：用任务四手算的标准答案（train/teacher/dev-answers.json），
// 对评测记录（eval/results/*.json，set 必须是 dev）里每一题次的 finalCommands 跑 verify.mjs 的 judge。
//   node train/teacher/devcheck.mjs eval/results/<时间>.json [更多文件…] [--detail]
// 评测记录只存了命令，没存说明文字，所以只核对“图符合题意、图里算出了所求”两条，第 3 条（说明没错）判不了：结果是上限。
// 自动判有盲区，要人工看 --detail 打印的命令和图里显示的数再下结论（2026-12-03 核对 v3 的结论见 eval/LOG.md 当天 16:50 “错因分层”那条）：
//   - 表格里的数 judge 看不见（条件概率那题表格里已经是 1/2，自动判成“数对不上”）；
//   - 答案是分段函数、函数式、位置关系（quad-param、moving-point、circle-line）的，自动判不了，要人看；
//   - 自动判对的也要人看：是不是算的就是题目问的那个量。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge, figureNumbers } from '../practice/verify.mjs';
import { evaluateCommands } from '../../public/lib/pipeline.js';
import { extractFacts } from '../../public/lib/constraints.js';
import { PROBLEMS } from '../../eval/problems.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const files = argv.filter((a) => !a.startsWith('--'));
const DETAIL = argv.includes('--detail');
const ANS = JSON.parse(fs.readFileSync(path.join(ROOT, 'train', 'teacher', 'dev-answers.json'), 'utf8'));
const table = [];
const variants = new Map();
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(path.resolve(f), 'utf8'));
  if (j.set !== 'dev') { console.error(`不是开发集的记录，跳过：${f}（set = ${j.set}）`); continue; }
  for (const res of j.results) {
    for (const r of res.rows) {
      const p = PROBLEMS.find((x) => x.id === r.id);
      const out = JSON.stringify({ title: '', knowns: [], goal: '', layout: '', insight: '', commands: r.finalCommands || [] });
      const jd = judge({ id: r.id, question: p.text, answer: ANS[r.id].answer }, out);
      table.push({ file: path.basename(f), model: res.model, run: r.run, id: r.id, verdict: jd.verdict, evalCorrect: r.correct });
      const key = r.id + '|' + JSON.stringify(r.finalCommands);
      const v = variants.get(key) || { id: r.id, commands: r.finalCommands || [], jd, runs: [] };
      v.runs.push(`${res.model}·${path.basename(f, '.json')}#${r.run}`);
      variants.set(key, v);
    }
  }
}
const keys = [...new Set(table.map((t) => `${t.file}|${t.model}`))];
console.log('| 记录 | 模型 | 题次 | 评测“符合条件” | 自动判对 | 答案的数对不上 | 判不出 | 判错 |');
console.log('|---|---|---|---|---|---|---|---|');
for (const k of keys) {
  const rs = table.filter((t) => `${t.file}|${t.model}` === k);
  const c = (v) => rs.filter((t) => t.verdict === v).length;
  console.log(`| ${rs[0].file} | ${rs[0].model} | ${rs.length} | ${rs.filter((t) => t.evalCorrect).length} | ${c('correct')} | ${c('mismatch')} | ${c('unverifiable')} | ${c('wrong') + c('parse-fail')} |`);
}
console.log('\n按题（每格是各题次的自动结论；c 判对、m 数对不上、u 判不出、w 判错）：');
for (const p of PROBLEMS) {
  const cells = keys.map((k) => table.filter((t) => `${t.file}|${t.model}` === k && t.id === p.id).map((t) => t.verdict[0]).join(''));
  console.log(`  ${p.id.padEnd(15)} ${cells.join('  ')}   标准答案：${ANS[p.id].answer}`);
}
if (DETAIL) {
  for (const v of [...variants.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    const p = PROBLEMS.find((x) => x.id === v.id);
    const ev = evaluateCommands(v.commands, extractFacts(p.text));
    console.log(`\n=== ${v.id}（${v.runs.join('、')}） 自动：${v.jd.verdict}，答案的曲线/点 ${v.jd.answer?.sat}/${v.jd.answer?.total}，答案的数 ${v.jd.numbers?.hit}/${v.jd.numbers?.total}${v.jd.flaws?.length ? '，毛病：' + v.jd.flaws.join('；') : ''}`);
    console.log(`  题目：${p.text}\n  标准答案：${ANS[v.id].answer}（${ANS[v.id].note}）`);
    v.commands.forEach((c, n) => console.log(`  ${n + 1}. ${c}`));
    if (ev.added.length) console.log('  程序补画：' + ev.added.map((x) => x.src || JSON.stringify(x)).join('；'));
    const rows = ev.scene.objects.filter((o) => o.value?.T === 'row').map((o) => `[${o.value.cells.join(' | ')}]`);
    if (rows.length) console.log('  表格：' + rows.join(' '));
    console.log('  图里显示的数：' + JSON.stringify(figureNumbers(ev.scene).map((x) => +x.toFixed(4))));
  }
}
