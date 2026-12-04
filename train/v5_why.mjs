// 第五版在过去问上为什么变差：回答 leader 2026-12-03 18:20 的补充问题（docs/team/task-1-model.md 末尾）。
//   node train/v5_why.mjs
// 只读 12-03 衡量的结果文件，只看能逐题看的两个开发集（过去问第二组开发集、开发集）；测试集只用汇总，不在这里看。
// “算所求”：最后的图里带引号的文字有 {…}（$…$ 等公式里的花括号不算），或者有 #result。
// 数的是：两版各有多少题次去算所求、其中多少题次算所求的行出错或留着没算出来的 {…}、判错的错在哪个条件；
// 再把判错题次里算所求的行全部去掉、重新核对，看是不是这些行让它记成错。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScene } from '../public/lib/scene.js';
import { runChecks, runCheck } from '../public/lib/checks.js';
import { unresolvedText } from './practice/verify.mjs';
import { EXAM2 } from '../eval/exam2.js';
import { PROBLEMS } from '../eval/problems.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (f) => JSON.parse(fs.readFileSync(path.join(root, 'eval', 'results', f), 'utf8')).results[0].rows;
const RUNS = {
  exam2: { 第三版: '2026-12-03T08-26-59.json', 第五版: '2026-12-03T08-41-25.json' },
  dev: { 第三版: '2026-12-03T09-43-42.json', 第五版: '2026-12-03T09-41-51.json' },
};
const MATH = /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$[^$]+\$/g;
const calcLine = (c) => /#result/.test(c) || (String(c).match(/"[^"]*"/g) || []).some((s) => /\{[^{}]*\}/.test(s.replace(MATH, ' ')));
const narrowCalc = (c) => /#result/.test(c) || /Text\(\s*"[^"]*\{[^}]+\}/.test(c);
const rowSubs = (c) => (c.type === 'kind' && c.kind === 'row' ? [c] : (c.of || []).flatMap(rowSubs));

// 一遍命令：算没算所求、算所求的行出没出错（含留着的 {…}）、有没有别的命令错误
function look(cmds, checks) {
  if (!cmds) return null;
  const sc = buildScene(cmds, {});
  const calcErr = sc.errors.filter((e) => calcLine(e.src || '')).length + unresolvedText(sc).length;
  return {
    sc,
    calc: cmds.some(calcLine),
    narrow: cmds.some(narrowCalc),
    calcErr,
    anyErr: sc.errors.length,
    checks: checks ? runChecks(sc, checks) : null,
  };
}

function analyse(setName, problems) {
  const byId = new Map(problems.map((p) => [p.id, p]));
  const out = {};
  for (const [ver, f] of Object.entries(RUNS[setName])) {
    out[ver] = load(f).filter((r) => byId.has(r.id)).map((r) => {
      const p = byId.get(r.id);
      const fin = look(r.finalCommands || [], p.checks), first = look(r.commands, null);
      const without = fin.calc ? runChecks(buildScene((r.finalCommands || []).filter((c) => !calcLine(c)), {}), p.checks).every((c) => c.ok) : null;
      const failed = p.checks.filter((c, i) => !fin.checks[i].ok);
      const tableProblem = p.checks.some((c) => rowSubs(c).length);
      const hasTable = fin.sc.objects.some((o) => o.value && o.value.T === 'row');
      return { r, p, fin, first, without, failed, tableProblem, hasTable, recheck: fin.checks.every((c) => c.ok) === !!r.correct };
    });
  }
  return out;
}

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');
function report(title, out) {
  console.log(`\n== ${title}`);
  for (const [ver, X] of Object.entries(out)) {
    const C = X.filter((x) => x.fin.calc), N = X.filter((x) => !x.fin.calc);
    const Cw = C.filter((x) => !x.r.correct), Cr = C.filter((x) => x.r.correct);
    const F = X.filter((x) => x.first?.calc);
    console.log(`${ver}（${X.length} 题次，判对 ${X.filter((x) => x.r.correct).length}；重新核对和存下的判定一致 ${X.filter((x) => x.recheck).length}；窄口径“算所求”不同的 ${X.filter((x) => x.fin.calc !== x.fin.narrow).length}）`);
    console.log(`  最后的图里算所求 ${C.length}：算所求的行出错或留着 {…} ${C.filter((x) => x.fin.calcErr).length}；判错 ${Cw.length}（其中算所求的行出错 ${Cw.filter((x) => x.fin.calcErr).length}；去掉算所求的行再核对变成判对 ${Cw.filter((x) => x.without).length}）；判对 ${Cr.length}（${pct(Cr.length, C.length)}，其中算所求的行出错 ${Cr.filter((x) => x.fin.calcErr).length}）`);
    console.log(`  最后的图里不算所求 ${N.length}：判错 ${N.filter((x) => !x.r.correct).length}`);
    console.log(`  第一次的图里算所求 ${F.length}：算所求的行出错或留着 {…} ${F.filter((x) => x.first.calcErr).length}；有任何命令错误 ${F.filter((x) => x.first.anyErr).length}`);
    const T = X.filter((x) => x.tableProblem);
    if (T.length) {
      const noTab = T.filter((x) => !x.hasTable), Tw = T.filter((x) => !x.r.correct);
      console.log(`  要表格的题（${T.length} 题次）：最后的图里有表格 ${T.length - noTab.length}，没有 ${noTab.length}（其中在文字里算所求 ${noTab.filter((x) => x.fin.calc).length}）；判错 ${Tw.length}（其中算了所求 ${Tw.filter((x) => x.fin.calc).length}）`);
    }
    const tally = {};
    for (const x of X.filter((x) => !x.r.correct)) {
      const key = x.failed.map((c) => (c.type === 'any' ? `any(${c.of.map((o) => (o.type === 'kind' ? o.kind : o.type)).join('|')})` : c.type)).join('+');
      tally[key] = (tally[key] || 0) + 1;
    }
    console.log(`  判错的没过的条件：${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join('；') || '无'}`);
  }
  const [a, b] = Object.values(out);
  const same = a.filter((x) => b.some((y) => y.r.id === x.r.id && y.r.run === x.r.run && JSON.stringify(y.r.finalCommands) === JSON.stringify(x.r.finalCommands))).length;
  console.log(`  两版最后的命令逐字相同的题次：${same}/${a.length}`);
}

report('过去问第二组开发集', analyse('exam2', EXAM2.filter((p) => p.split === 'dev')));
report('开发集', analyse('dev', PROBLEMS));
