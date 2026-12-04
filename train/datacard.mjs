// 数据卡（leader 2026-12-03 19:35 第 16 条、20:11 第 18 条，docs/team/README.md）：每次训练之前先出这张表，leader 看过才训。
//   node train/datacard.mjs <原有数据目录> <新数据目录> [--sources 来源文件.jsonl …] [--attempts 挑题用的练习记录.jsonl] [--rejudge] [--reasons 原因.json] [--out 卡.md]
// 例，第三版 → 第五版：
//   node train/datacard.mjs train/data/mlx-v3 train/data/mlx-v5 --sources train/real/practice/v5-items.jsonl
//   （--attempts 不给时，用新数据目录 meta.json 里的 attempts。）
// 第六版挑题时加 --rejudge（第 18 条）：用现在的批改把练习记录重判一遍，第 3 节按重判的结果算。
//
// 表里有什么：
//   1. 新加的数据（新数据里比原有数据多出来的行，按整行比，重复的行按次数算）按“来源 × 答法”各有多少行、占多少，和原有数据并排。
//      - 来源：助手输出和 --sources 文件里某一条的 output 一字不差的，用那一条的 source（bank → 题库，gaokao → 高考真题）；
//        对不上的都算“生成题”（第三版的数据全部来自 train/gen，见它的 meta.json）。
//      - 答法：把助手输出的作图命令放进引擎（buildScene）看画出了什么。一行可以同时算几种，所以一列加起来不是 100%。
//        “场景是空的”（一个有值的对象也没画出来：命令全出错或没写命令）单独一类，不算“只有文字”（leader 12-03 22:04 第 30 条）：
//        它是画图失败，不是一种答法，第 3 节不标“判对率低”，免得以后把失败当成一种答法去补。
//   2. 要写原因的格：新加数据（全部、每个来源）里某种答法的占比，和原有数据的占比比：
//      - 是 0（原有数据里有）、少一半以上：leader 定的；
//      - 多一半以上、原来没有：任务一加的，用来标出“函数定义 27.5% → 44.1%”这种变化。
//      每格要在 --reasons 文件（JSON）里写原因，键是“新加·全部|表格”“新加·题库|表格”这样；有一格没写，退出码就是 1。
//   3. 挑题用的批改判不了哪些答法：挑题用的练习记录里，每种答法各有多少遍、被判对多少遍、挑进来多少行。
//      - 判对用哪一份，卡上写明：
//        不加 --rejudge：练习记录里存的判定（记录生成时的批改）；
//        加 --rejudge：现在的批改重判。用 train/practice/verify.mjs 的 judge，题目从 train/real/practice/problems.jsonl 按 id 找；
//        读表格按这份 verify.mjs 自己的默认档，或环境变量 VERIFY_TABLES（0 = 旧判法，all = 每格都读，见第 14 条）。
//        存的判定另列一列，只作对照。
//      - 某种答法的判对率不到整体的一半，标出来（第 18 条：和第 2 节一样用相对规则，不再是“一遍都没判对”）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildScene } from '../public/lib/scene.js';
import { parseAnalysis } from '../public/lib/pipeline.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opts = (k) => argv.flatMap((a, i) => (a === k && argv[i + 1] ? [argv[i + 1]] : []));
const opt = (k) => opts(k)[0] ?? null;
const WITH_VALUE = new Set(['--sources', '--attempts', '--reasons', '--out']);
const pos = argv.filter((a, i) => !a.startsWith('--') && !WITH_VALUE.has(argv[i - 1]));
const REJUDGE = argv.includes('--rejudge');
if (pos.length < 2) {
  console.error('用法：node train/datacard.mjs <原有数据目录> <新数据目录> [--sources 来源文件.jsonl …] [--attempts 练习记录.jsonl] [--rejudge] [--reasons 原因.json] [--out 卡.md]');
  process.exit(2);
}
const abs = (p) => path.resolve(ROOT, p);
const rel = (p) => path.relative(ROOT, p);
const [oldDir, newDir] = pos.map(abs);
const lines = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim());
const readMeta = (d) => { try { return JSON.parse(fs.readFileSync(path.join(d, 'meta.json'), 'utf8')); } catch { return {}; } };

// ---------- 答法 ----------
const MATH = /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$[^$]+\$/g;
const calcLine = (c) => /#result/.test(c) || (String(c).match(/"[^"]*"/g) || []).some((s) => /\{[^{}]*\}/.test(s.replace(MATH, ' ')));
const STYLES = [
  ['表格', '有表格（Table、Row 画出的行）'],
  ['函数定义', '写了函数定义（一行以 f(x) = … 开头，画出函数图像）'],
  ['平面几何图', '平面图里有线段、直线、圆、弧、多边形、扇形'],
  ['曲线、区域', '参数曲线、隐函数曲线（圆锥曲线等）、不等式区域'],
  ['立体图', '立体图（3D）'],
  ['滑块', '有滑块（动点、变化的量）'],
  ['只有文字', '只有文字和数，没有点、图形、表格、滑块（场景是空的不算在这里）'],
  ['场景是空的', '一个有值的对象也没画出来：命令全出错，或者没写命令（只看模型自己的命令，不含 App 的程序补画）。是画图失败，不是一种答法'],
  ['文字里算式', '文字里有 {…} 让程序算（$…$ 里的不算），或者有 #result'],
];
const FAILURE = '场景是空的'; // 第 3 节不当答法标
const PLANE = new Set(['line', 'circle', 'arc', 'polygon', 'polyline', 'sector']);
const CURVE = new Set(['curve', 'implicit', 'region']);
const TEXTY = new Set(['text', 'number', 'boolean', 'string']);
function stylesOf(commands) {
  const s = new Set();
  if (!Array.isArray(commands)) return s;
  let sc;
  try { sc = buildScene(commands, {}); } catch { return s; }
  const T = sc.objects.filter((o) => o.value).map((o) => o.value.T);
  const slider = sc.objects.some((o) => o.role === 'slider');
  if (T.includes('row')) s.add('表格');
  if (commands.some((c) => /^\s*\w+\(x\)\s*=/.test(c))) s.add('函数定义');
  if (sc.mode === '3d') s.add('立体图');
  else if (T.some((t) => PLANE.has(t))) s.add('平面几何图');
  if (T.some((t) => CURVE.has(t))) s.add('曲线、区域');
  if (slider) s.add('滑块');
  // 空场景：一个有值的对象都没有（值是 0 也算有值）。只看模型自己的命令，不含 App 的程序补画（和别的答法一样）
  if (!sc.objects.some((o) => o.value !== undefined && o.value !== null)) s.add('场景是空的');
  else if (!slider && T.every((t) => TEXTY.has(t))) s.add('只有文字');
  if (commands.some(calcLine)) s.add('文字里算式');
  return s;
}
const commandsOf = (text) => { try { return parseAnalysis(text).commands; } catch { return null; } };

// ---------- 来源 ----------
const SOURCE_NAME = { bank: '题库', gaokao: '高考真题' };
const sourceOf = new Map();
for (const f of opts('--sources')) for (const l of lines(abs(f))) { const x = JSON.parse(l); sourceOf.set(x.output, SOURCE_NAME[x.source] ?? x.source ?? '未标来源'); }

// ---------- 读数据 ----------
function load(dir) {
  return lines(path.join(dir, 'train.jsonl')).map((line) => {
    const m = JSON.parse(line).messages;
    const out = m[m.length - 1].content;
    return { line, source: sourceOf.get(out) ?? '生成题', styles: stylesOf(commandsOf(out)) };
  });
}
const oldRows = load(oldDir), newRows = load(newDir);
const left = new Map();
for (const r of oldRows) left.set(r.line, (left.get(r.line) ?? 0) + 1);
const added = [];
for (const r of newRows) { const k = left.get(r.line) ?? 0; if (k > 0) left.set(r.line, k - 1); else added.push(r); }
const removed = [...left.values()].reduce((a, b) => a + b, 0);

// ---------- 表 1：来源 × 答法 ----------
const pct = (a, n) => (n ? (100 * a) / n : 0);
const fmtP = (p) => `${p.toFixed(1)}%`;
const count = (rows, st) => rows.filter((r) => r.styles.has(st)).length;
const bySource = (rows) => { const m = new Map(); for (const r of rows) { if (!m.has(r.source)) m.set(r.source, []); m.get(r.source).push(r); } return m; };
const cols = [];
const oldBy = bySource(oldRows);
cols.push({ name: `原有数据（全部）`, rows: oldRows, base: true });
if (oldBy.size > 1) for (const [s, rs] of oldBy) cols.push({ name: `原有·${s}`, rows: rs });
cols.push({ name: `新加的（全部）`, rows: added, check: '新加·全部' });
for (const [s, rs] of bySource(added)) cols.push({ name: `新加·${s}`, rows: rs, check: `新加·${s}` });
cols.push({ name: `新数据整份`, rows: newRows });

const flags = [];
for (const c of cols) if (c.check) for (const [st] of STYLES) {
  const pOld = pct(count(oldRows, st), oldRows.length), pNew = pct(count(c.rows, st), c.rows.length);
  let why = null;
  if (pOld > 0 && pNew === 0) why = '是 0';
  else if (pOld > 0 && pNew < pOld / 2) why = '少一半以上';
  else if (pOld > 0 && pNew > pOld * 1.5) why = '多一半以上';
  else if (pOld === 0 && pNew > 0) why = '原来没有';
  if (why) flags.push({ key: `${c.check}|${st}`, col: c.name, st, pOld, pNew, n: c.rows.length, why });
}
const reasonsFile = opt('--reasons');
const reasons = reasonsFile ? JSON.parse(fs.readFileSync(abs(reasonsFile), 'utf8')) : {};
const flagMark = new Map(flags.map((f) => [`${f.col}|${f.st}`, f.why]));

// ---------- 表 2：挑题用的批改判不了哪些答法 ----------
const attemptsFile = opt('--attempts') ?? readMeta(newDir).attempts ?? null;
let attempts = null, grader = null;
if (attemptsFile && fs.existsSync(abs(attemptsFile))) {
  attempts = lines(abs(attemptsFile)).map((l) => JSON.parse(l)).filter((r) => r.kind !== 'summary' && typeof r.output === 'string');
  for (const a of attempts) { const c = commandsOf(a.output); a.parsed = !!c; a.styles = stylesOf(c); a.stored = a.verdict === 'correct'; }
  if (REJUDGE) {
    // 现在的批改重判。出错的、记录里带 error 的、题目找不到的，都算没判对，另外计数。
    const vf = path.join(ROOT, 'train', 'practice', 'verify.mjs');
    const mod = await import(pathToFileURL(vf).href);
    const problems = new Map(lines(path.join(ROOT, 'train', 'real', 'practice', 'problems.jsonl')).map((l) => JSON.parse(l)).map((p) => [p.id, p]));
    grader = { file: rel(vf), sha: crypto.createHash('sha256').update(fs.readFileSync(vf)).digest('hex').slice(0, 12), tiers: typeof mod.tableNumbers === 'function', env: process.env.VERIFY_TABLES, noProblem: 0, errored: 0, judgeError: 0, verdicts: {} };
    for (const a of attempts) {
      const p = problems.get(a.id);
      let v;
      if (a.error) { v = 'error'; grader.errored++; }
      else if (!p) { v = 'no-problem'; grader.noProblem++; }
      else { try { v = mod.judge(p, a.output, {}).verdict; } catch { v = 'judge-error'; grader.judgeError++; } }
      grader.verdicts[v] = (grader.verdicts[v] ?? 0) + 1;
      a.now = v === 'correct';
    }
  }
  for (const a of attempts) a.ok = REJUDGE ? a.now : a.stored;
}
// 这次重判用的批改读不读表格（读表格的三档是任务四加的，导出了 tableNumbers；第 14 条）
const tierText = (g) => !g.tiers ? '这份 verify.mjs 没有读表格的开关（导出里没有 tableNumbers），不读表格，就是旧判法'
  : g.env === '0' ? '不读表格（VERIFY_TABLES=0，旧判法）'
  : g.env === 'all' ? '表格每格都读（VERIFY_TABLES=all：判对会偏多，表格的判对率因此偏高；只用来挑候选题，之后要逐条人工看）'
  : '读表格用默认档（只认标了 #result 的行和“标签 | 值”两格的行）';

// ---------- 输出 ----------
const md = [];
md.push(`# 数据卡：${rel(oldDir)} → ${rel(newDir)}`, '');
md.push(`- 原有数据 ${oldRows.length} 行，新数据 ${newRows.length} 行；新加 ${added.length} 行，原有数据里有、新数据里没有的 ${removed} 行（都按整行比，重复的按次数算）。`);
md.push(`- 新加的按来源：${[...bySource(added)].map(([s, rs]) => `${s} ${rs.length} 行`).join('，') || '无'}。来源对不上 --sources 的都算“生成题”。`);
md.push(`- 只看 train.jsonl（验证集不进训练）。答法是把助手输出的作图命令放进引擎看画出了什么；一行可以同时算几种，一列加起来不是 100%。`, '');
md.push('## 1. 来源 × 答法（行数，占这一列的比例）', '');
md.push(`| 答法 | ${cols.map((c) => `${c.name}（${c.rows.length} 行）`).join(' | ')} |`);
md.push(`|---|${cols.map(() => '---:').join('|')}|`);
for (const [st, desc] of STYLES) {
  md.push(`| ${st} | ${cols.map((c) => { const k = count(c.rows, st), w = flagMark.get(`${c.name}|${st}`); return `${k}（${fmtP(pct(k, c.rows.length))}）${w ? ` **⚠${w}**` : ''}`; }).join(' | ')} |`);
}
md.push('', '答法怎么算：', ...STYLES.map(([st, desc]) => `- ${st}：${desc}`), '');
md.push('## 2. 要在开训前写明原因的格', '');
md.push('和原有数据（全部）的占比比：是 0、少一半以上（leader 定的）；多一半以上、原来没有（任务一加的）。原因写在 --reasons 文件里（JSON，键见表的第一列），leader 看过才训。', '');
if (!flags.length) md.push('没有。', '');
else {
  md.push('| 格（--reasons 里的键） | 原有数据 | 新加 | 为什么要看 | 原因 |', '|---|---:|---:|---|---|');
  for (const f of flags) md.push(`| \`${f.key.replace('|', '\\|')}\` | ${fmtP(f.pOld)} | ${fmtP(f.pNew)}（${f.n} 行里） | ${f.why} | ${reasons[f.key] ?? '**待写**'} |`);
  md.push('');
}
md.push('## 3. 挑题用的批改判不了哪些答法', '');
if (!attempts) md.push(`没有挑题的练习记录（${attemptsFile ? `${attemptsFile} 不存在` : '没给 --attempts，meta.json 里也没有'}），这一节没法出。新数据要是经过批改挑选的，必须补上。`, '');
else {
  const all = attempts.length, okAll = attempts.filter((a) => a.ok).length, storedAll = attempts.filter((a) => a.stored).length, unparsed = attempts.filter((a) => !a.parsed).length;
  const rateAll = pct(okAll, all);
  md.push(`练习记录：${attemptsFile}，${all} 遍（解析不出命令的 ${unparsed} 遍）。`, '');
  if (grader) {
    const odd = [grader.errored && `记录里带 error 的 ${grader.errored} 遍`, grader.noProblem && `题目文件里找不到题的 ${grader.noProblem} 遍`, grader.judgeError && `批改出错的 ${grader.judgeError} 遍`].filter(Boolean);
    md.push(`- **判对用的是现在的批改重判**：\`${grader.file}\`（sha256 前 12 位 \`${grader.sha}\`）的 judge，${tierText(grader)}。判对 ${okAll} 遍（${fmtP(rateAll)}）${odd.length ? `；${odd.join('、')}没判，算没判对` : ''}。`);
    md.push(`- 练习记录里存的判定（记录生成时的批改）判对 ${storedAll} 遍，另列一列，只作对照，不用来标。`);
  } else {
    md.push(`- **判对用的是练习记录里存的判定**（记录生成时的批改，不是现在的批改）：判对 ${okAll} 遍（${fmtP(rateAll)}）。要用现在的批改重判，加 --rejudge（第六版挑题时用这个）。`);
  }
  md.push(`- 某种答法的判对率不到整体（${fmtP(rateAll)}）的一半，就标出来；“${FAILURE}”是画图失败、不是答法，不标。“挑进来”是新加数据里有这种答法的行数。`, '');
  md.push(`| 答法 | 练习里出现的遍数 | 判对 | 判对率 |${grader ? ' 存的判定判对（对照） |' : ''} 挑进来 | |`, `|---|---:|---:|---:|${grader ? '---:|' : ''}---:|---|`);
  const blind = [];
  for (const [st] of STYLES) {
    const xs = attempts.filter((a) => a.styles.has(st)), ok = xs.filter((a) => a.ok).length, stored = xs.filter((a) => a.stored).length;
    const low = st !== FAILURE && xs.length > 0 && pct(ok, xs.length) < rateAll / 2;
    const mark = st === FAILURE ? '画图失败，不是答法，不标' : low ? `**判对率不到整体的一半**${xs.length < 20 ? '（不到 20 遍，不稳）' : ''}` : '';
    if (low) blind.push(st);
    md.push(`| ${st} | ${xs.length} | ${ok} | ${xs.length ? fmtP(pct(ok, xs.length)) : '—'} |${grader ? ` ${stored} |` : ''} ${count(added, st)} | ${mark} |`);
  }
  md.push(`| （全部） | ${all} | ${okAll} | ${fmtP(rateAll)} |${grader ? ` ${storedAll} |` : ''} ${added.length} | |`);
  md.push('', blind.length ? `**这次挑题的批改对这些答法判对率不到整体的一半：${blind.join('、')}。** 用这些答法做对的题很难挑进来，新数据里这些答法会系统性地变少。` : '每种答法的判对率都不低于整体的一半。', '');
}
const missing = flags.filter((f) => !reasons[f.key]);
md.push(`## 结论`, '', missing.length ? `**还有 ${missing.length} 格没写原因，不能开训。**` : flags.length ? '要看的格都写了原因，等 leader 看过再训。' : '没有要写原因的格。', '');
const text = md.join('\n');
const out = opt('--out');
if (out) { fs.writeFileSync(abs(out), text); console.log(`数据卡写到 ${out}；要写原因的格 ${flags.length}，没写的 ${missing.length}`); } else console.log(text);
process.exit(missing.length ? 1 : 0);
