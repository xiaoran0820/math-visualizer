// 压缩候选的判定（C1 的级别，2026-12-03 定在 eval/LOG.md）：压缩前（A）和候选（B）的核对输出逐类比较。
//   node train/prune/judge.mjs <A 文件夹名> <B 文件夹名> [--classes analyze,repair,ocr-test,ocr-exam,solve,translate] [--list]
// 输出来自：compare_analyze.mjs（analyze-{dev,practice}-<名>.jsonl）、check_more.mjs（repair/solve/translate-<名>.jsonl）、
//   train/ocr/eval_ocr.mjs --name prune-<名>-t0 --temperature 0（生成图：train/logs/ocr-eval/…；过去问：eval/exam/ocr/…）。
//   修正的输入取自 A 的分析输出（check_more.mjs --base A）。
// 每一类：一共几条、逐字相同几条；不同的那些逐条判变好 / 变差 / 一样，符号检验（双侧）；汇总压缩前 → 后。
//   分析：开发集用题目自带的检验（第一次生成的命令），练习题用 verify.mjs 的严格批改（correct 算对）；
//   修正：App 会不会采用（pipeline.js 的 better；没有可核对的条件时用 repair.js 的 judgeRepair），采用了再判对错：不采用 0、采用但错 1、采用且对 2；
//   识别（生成图）：字符准确率（和 eval_ocr.mjs 同一算法），下降就算变差；识别（过去问）：没有标准答案，只数变了几题；
//   解题思路：答案规则（items.mjs 的 solveCorrect）；翻译：App 自己的检查（applyTranslation）通过、被采用的译文处数。
// 级别：全部逐字相同 → 甲级；有不同但没有一条变差、汇总都不降 → 乙级；有变差，但每一类符号检验 p ≥ 0.05 → 丙级；否则丁级。
//   过去问识别有变化时，要另外用 App 的作图流程判（只看汇总），在那之前级别后面标“过去问待判”。
// --list：列出不同的条目（只列可以逐条看的：开发集、练习题、生成图、示例题、开发集的翻译；过去问只给数字）。
import fs from 'node:fs';
import path from 'node:path';
import { parseAnalysis, parseRepair, evaluateCommands, better } from '../../public/lib/pipeline.js';
import { buildScene } from '../../public/lib/scene.js';
import { runChecks } from '../../public/lib/checks.js';
import { judgeRepair } from '../../public/lib/repair.js';
import { buildTranslateRequest, applyTranslation, parseTranslation } from '../../public/lib/translate.js';
import { judge as verify } from '../practice/verify.mjs';
import { ROOT, LOGS, readJsonl, analyzeItems, analyzeOutputs, repairInputs, solveCorrect } from './items.mjs';

const argv = process.argv.slice(2);
const [A, B] = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
const classes = (argv.includes('--classes') ? argv[argv.indexOf('--classes') + 1] : 'analyze,repair,ocr-test,ocr-exam,solve,translate').split(',');
const list = argv.includes('--list');
if (!A || !B) { console.error('用法：node train/prune/judge.mjs <A 文件夹名> <B 文件夹名> [--classes …] [--list]'); process.exit(2); }

const exists = (f) => fs.existsSync(f);
function signTest(w, l) {
  const n = w + l;
  if (!n) return 1;
  let c = 1, tail = 0;
  for (let i = 0; i <= Math.min(w, l); i++) { tail += c; c = (c * (n - i)) / (i + 1); }
  return Math.min(1, (2 * tail) / 2 ** n);
}
const report = [];
// 一类的结果：rows = [{ id, same, a: 分数, b: 分数, show: 能不能列出 }]
function add(name, rows, fmt = (v) => String(v), total = (rs, k) => rs.reduce((s, r) => s + r[k], 0)) {
  const diff = rows.filter((r) => !r.same);
  const up = diff.filter((r) => r.b > r.a + 1e-9), down = diff.filter((r) => r.b < r.a - 1e-9);
  const p = signTest(up.length, down.length);
  const ta = total(rows, 'a'), tb = total(rows, 'b');
  report.push({ name, n: rows.length, diff: diff.length, up: up.length, down: down.length, p, ta, tb });
  console.log(`${name}：${rows.length} 条，逐字相同 ${rows.length - diff.length}，不同 ${diff.length}` +
    (diff.length ? `（变好 ${up.length}、变差 ${down.length}、一样 ${diff.length - up.length - down.length}；符号检验 p = ${p.toFixed(3)}）` : '') +
    `；汇总 ${fmt(ta, rows.length)} → ${fmt(tb, rows.length)}`);
  if (list) for (const r of diff) if (r.show) console.log(`    ${r.id}：${r.a} → ${r.b}`);
}

// ---------- 分析 ----------
if (classes.includes('analyze')) {
  const items = await analyzeItems();
  for (const set of ['dev', 'practice']) {
    const fa = path.join(LOGS, `analyze-${set}-${A}.jsonl`), fb = path.join(LOGS, `analyze-${set}-${B}.jsonl`);
    if (!exists(fa) || !exists(fb)) { console.log(`分析（${set}）：缺输出文件，没判`); continue; }
    const oa = analyzeOutputs(set, A), ob = analyzeOutputs(set, B);
    const score = (it, text) => {
      if (set === 'dev') {
        const a = parseAnalysis(text ?? '');
        if (!a) return 0;
        let sc;
        try { sc = buildScene(a.commands, {}); } catch { return 0; }
        return runChecks(sc, it.checks).every((c) => c.ok) ? 1 : 0;
      }
      try { return verify(it.problem, text ?? '').verdict === 'correct' ? 1 : 0; } catch { return 0; }
    };
    const rows = items.filter((it) => it.set === set && it.id in oa && it.id in ob)
      .map((it) => ({ id: it.id, same: oa[it.id] === ob[it.id], a: score(it, oa[it.id]), b: score(it, ob[it.id]), show: true }));
    add(`分析（${set === 'dev' ? '开发集' : '练习题'}，判对的条数）`, rows, (t, n) => `${t}/${n}`);
  }
}

// ---------- 修正 ----------
if (classes.includes('repair')) {
  const fa = path.join(LOGS, `repair-${A}.jsonl`), fb = path.join(LOGS, `repair-${B}.jsonl`);
  if (!exists(fa) || !exists(fb)) console.log('修正：缺输出文件，没判');
  else {
    const inputs = Object.fromEntries((await repairInputs(A)).map((r) => [r.id, r]));
    const oa = Object.fromEntries(readJsonl(fa).map((r) => [r.id, r.text])), ob = Object.fromEntries(readJsonl(fb).map((r) => [r.id, r.text]));
    const score = (r, text) => {
      const fixed = parseRepair(text ?? '');
      if (!fixed.length) return 0;
      const next = evaluateCommands(fixed, r.extracted);
      const accepted = r.cand.total > 0 ? better(next, r.cand) : judgeRepair(r.cand.commands, fixed).ok;
      if (!accepted) return 0;
      let ok;
      if (r.item.set === 'dev') ok = runChecks(next.scene, r.item.checks).every((c) => c.ok);
      else { try { ok = verify(r.item.problem, JSON.stringify({ ...r.analysis, commands: fixed })).verdict === 'correct'; } catch { ok = false; } }
      return ok ? 2 : 1;
    };
    const rows = Object.keys(inputs).filter((id) => id in oa && id in ob)
      .map((id) => ({ id, same: oa[id] === ob[id], a: score(inputs[id], oa[id]), b: score(inputs[id], ob[id]), show: true }));
    add('修正（0 不采用、1 采用但错、2 采用且对；汇总是“采用且对”的条数）', rows, (t, n) => `${t}`, (rs, k) => rs.filter((r) => r[k] === 2).length);
  }
}

// ---------- 识别 ----------
const chars = (s) => [...String(s).replace(/\$|\\[,;!]|\s+/g, '')];
function lev(x, y) {
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[y.length];
}
const acc = (t, g) => { const p = chars(t), q = chars(g); return p.length ? Math.max(0, 1 - lev(p, q) / p.length) : 0; };
if (classes.includes('ocr-test')) {
  const da = path.join(ROOT, 'train', 'logs', 'ocr-eval', `prune-${A}-t0`), db = path.join(ROOT, 'train', 'logs', 'ocr-eval', `prune-${B}-t0`);
  if (!exists(da) || !exists(db)) console.log('识别（生成图）：缺输出，没判');
  else {
    const truth = Object.fromEntries(readJsonl(path.join(ROOT, 'train', 'data', 'ocr-test.jsonl')).map((it) => [it.id, it.text]));
    const rd = (d, id) => fs.readFileSync(path.join(d, `${id}.txt`), 'utf8');
    const ids = Object.keys(truth).filter((id) => exists(path.join(da, `${id}.txt`)) && exists(path.join(db, `${id}.txt`)));
    const rows = ids.map((id) => { const x = rd(da, id), y = rd(db, id); return { id, same: x === y, a: Number((acc(truth[id], x) * 100).toFixed(1)), b: Number((acc(truth[id], y) * 100).toFixed(1)), show: true }; });
    add('识别（生成图，字符准确率 %；汇总是平均）', rows, (t, n) => `${(t / n).toFixed(1)}%`);
  }
}
if (classes.includes('ocr-exam')) {
  const da = path.join(ROOT, 'eval', 'exam', 'ocr', `prune-${A}-t0`), db = path.join(ROOT, 'eval', 'exam', 'ocr', `prune-${B}-t0`);
  if (!exists(da) || !exists(db)) console.log('识别（过去问）：缺输出，没判');
  else {
    const { ALL_EXAM } = await import(path.join(ROOT, 'eval', 'exam-sets.js'));
    const rd = (d, id) => JSON.parse(fs.readFileSync(path.join(d, `${id}.json`), 'utf8')).text;
    const ids = ALL_EXAM.map((p) => p.id).filter((id) => exists(path.join(da, `${id}.json`)) && exists(path.join(db, `${id}.json`)));
    const diff = ids.filter((id) => rd(da, id) !== rd(db, id));
    const devIds = new Set(ALL_EXAM.filter((p) => p.split === 'dev').map((p) => p.id));
    report.push({ name: '识别（过去问）', n: ids.length, diff: diff.length, up: 0, down: 0, p: 1, examPending: diff.length > 0 });
    console.log(`识别（过去问，没有标准答案，只数）：${ids.length} 题（共 ${ALL_EXAM.length} 题），逐字相同 ${ids.length - diff.length}，不同 ${diff.length}` +
      `${diff.length ? `（其中第二组开发集 ${diff.filter((id) => devIds.has(id)).length} 题）` : ''}`);
    if (list) { const show = diff.filter((id) => devIds.has(id)); if (show.length) console.log(`    第二组开发集里不同的：${show.join(', ')}`); }
  }
}

// ---------- 解题思路 ----------
if (classes.includes('solve')) {
  const fa = path.join(LOGS, `solve-${A}.jsonl`), fb = path.join(LOGS, `solve-${B}.jsonl`);
  if (!exists(fa) || !exists(fb)) console.log('解题思路：缺输出文件，没判');
  else {
    const oa = Object.fromEntries(readJsonl(fa).map((r) => [r.id, r.text])), ob = Object.fromEntries(readJsonl(fb).map((r) => [r.id, r.text]));
    const ex = (id) => id.split(':')[2];
    const rows = Object.keys(oa).filter((id) => id in ob).map((id) => ({ id, same: oa[id] === ob[id], a: solveCorrect(ex(id), oa[id]) ? 1 : 0, b: solveCorrect(ex(id), ob[id]) ? 1 : 0, show: true }));
    add('解题思路（答案对的份数）', rows, (t, n) => `${t}/${n}`);
  }
}

// ---------- 翻译 ----------
if (classes.includes('translate')) {
  const fa = path.join(LOGS, `translate-${A}.jsonl`), fb = path.join(LOGS, `translate-${B}.jsonl`);
  if (!exists(fa) || !exists(fb)) console.log('翻译：缺输出文件，没判');
  else {
    const base = analyzeOutputs('dev', A);
    const oa = Object.fromEntries(readJsonl(fa).map((r) => [r.id, r.text])), ob = Object.fromEntries(readJsonl(fb).map((r) => [r.id, r.text]));
    const score = (id, text) => {
      const [lang, pid] = id.split(':');
      const a = parseAnalysis(base[pid] ?? '');
      const req = buildTranslateRequest(a, a.commands);
      const { report: r } = applyTranslation(a, a.commands, req, parseTranslation(text ?? ''), lang);
      return r.fields - r.fieldsKept.length + r.labels - r.labelsKept;
    };
    const rows = Object.keys(oa).filter((id) => id in ob).map((id) => ({ id, same: oa[id] === ob[id], a: score(id, oa[id]), b: score(id, ob[id]), show: true }));
    add('翻译（检查通过、被采用的译文处数）', rows, (t) => `${t}`);
  }
}

// ---------- 级别 ----------
if (report.length) {
  const anyDiff = report.some((r) => r.diff > 0);
  const anyDown = report.some((r) => r.down > 0);
  const anyLower = report.some((r) => r.tb !== undefined && r.tb < r.ta - 1e-9);
  const allP = report.every((r) => r.p >= 0.05);
  const examPending = report.some((r) => r.examPending);
  const level = !anyDiff ? '甲级（核对过的输入全部逐字相同）' : !anyDown && !anyLower ? '乙级（输出变了，没有一条变差，汇总不降）' : allP ? '丙级（有变差的条目，每一类的符号检验都分不出变好变差）' : '丁级（有一类明显变差）';
  console.log(`\n${A} → ${B}：${level}${examPending ? '；过去问识别有变化，待用作图流程判' : ''}（核对了：${report.map((r) => r.name.replace(/，.*?）$/, '）')).join('、')}）`);
}
