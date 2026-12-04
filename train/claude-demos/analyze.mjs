// 任务五：示范的四节对照（只读别的文件，不改它们；不调用模型）。
//   node train/claude-demos/analyze.mjs              四节都出
//   node train/claude-demos/analyze.mjs census       只出第 1 节；commands、strict、card 同理
//
// 1. census：自己的判断（demos.jsonl 的 how、cat，看普查之前写下的）和任务四普查（train/teacher/census.jsonl）逐题对照。
//    普查只用 how、cat、parts 三个字段。代码和中文名的对应抄自 train/teacher/census.mjs 开头
//    （那是会重写 census.md 的脚本，不能 import）。
// 2. commands：示范用到的命令、标记、表达式函数、写法，各在示范里几道用了、第三版训练数据
//    （train/data/mlx-v3/train.jsonl，3128 行）里几行用了、调过的提示词 ANALYZE_SYSTEM_TUNED 里有没有。
// 3. strict：保守口径。通过的里面有疑问的几类（第三版没见过的函数或标记、普查标推导的、答案只读到一部分、靠容差对上），
//    全去掉还剩几道。
// 4. card：数据卡。把示范的 output 放进系统临时目录（不进仓库、不进任何训练集），用 train/datacard.mjs
//    和第三版比“来源 × 答法”；通过的、写了的各出一份，临时目录用完就删。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseAnalysis } from '../../public/lib/pipeline.js';
import { buildScene } from '../../public/lib/scene.js';
import { ANALYZE_SYSTEM_TUNED } from '../../public/lib/prompts.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
// 放大用（leader 2026-12-04，总表第 39 条）：环境变量 DEMOS_DIR 指到一批自己的目录（相对仓库根 math-visualizer/ 或绝对路径；里面放 ids.txt、drafts/、demos.jsonl）。
// 不设时和原来一样：题单 docs/team/task-5-ids.txt，文件在脚本所在目录。
const DIR = process.env.DEMOS_DIR ? path.resolve(ROOT, process.env.DEMOS_DIR) : null;
const lines = (f) => fs.readFileSync(path.isAbsolute(f) ? f : path.join(ROOT, f), 'utf8').split('\n').filter((l) => l.trim());
const IDS = lines(DIR ? path.join(DIR, 'ids.txt') : 'docs/team/task-5-ids.txt').map((s) => s.trim());
const demos = new Map(lines(DIR ? path.join(DIR, 'demos.jsonl') : 'train/claude-demos/demos.jsonl').map((l) => JSON.parse(l)).map((d) => [d.id, d]));
const which = process.argv[2] || 'all';
const srcOf = (id) => (id.startsWith('bank-') ? '题库' : '高考');

// ---------- 1. 和普查对照 ----------
// 抄自 train/teacher/census.mjs 的 CATS、HOW_NAME
const CATS = {
  L: '长度、距离', G: '角、三角函数值', S: '面积', V: '体积、表面积', F: '函数值、参数值', M: '最值', EC: '离心率',
  R: '方程的根、零点个数', P: '点的坐标、向量', E: '直线或曲线的方程、解析式', I: '区间、范围、解集', X: '通项、函数式（含分段）',
  Q: '数列的项与和', N: '定积分', PR: '概率、统计（含期望、方差、分布列）', C: '计数、二项式系数', LG: '对数、指数运算',
  Z: '复数', ST: '集合', J: '判断、证明、说明', O: '其他（读图、实际问题、逻辑推理）',
};
const HOW_NAME = { cmd: '命令', fml: '公式', der: '推导', inv: '反问题', need: '缺能力', chk: '只能核对', none: '判不出' };
function census() {
  const cen = new Map();
  for (const l of lines('train/teacher/census.jsonl')) {
    const x = JSON.parse(l);
    if (IDS.includes(x.id)) cen.set(x.id, { how: HOW_NAME[x.how] ?? x.how, cat: CATS[x.cat] ?? x.cat, parts: x.parts || [] });
  }
  const partText = (p) => p.replace(/^(\w+):(\w+)/, (m, c, h) => `${CATS[c] ?? c}：${HOW_NAME[h] ?? h}`);
  const rows = IDS.map((id, i) => ({ i: i + 1, id, d: demos.get(id), c: cen.get(id) }));
  const howSame = rows.filter((r) => r.c && r.d && r.d.how === r.c.how);
  const catSame = rows.filter((r) => r.c && r.d && r.d.cat === r.c.cat);
  console.log('## 1. 自己的判断和任务四普查逐题对照\n');
  console.log(`- 做法（命令/公式/推导/反问题/缺能力/只能核对/判不出）一致：${howSame.length}/60；类别一致：${catSame.length}/60`);
  console.log('- 普查的做法按整道题最差的一问；自己的判断也是整道题。\n');
  // 交叉表
  const HOWS = Object.values(HOW_NAME);
  console.log('| 自己 \\ 普查 | ' + HOWS.join(' | ') + ' | 合计 |');
  console.log('|---|' + HOWS.map(() => '---').join('|') + '|---|');
  for (const a of HOWS) {
    const rs = rows.filter((r) => r.d?.how === a);
    if (!rs.length) continue;
    console.log(`| ${a} | ` + HOWS.map((b) => rs.filter((r) => r.c?.how === b).length || '').join(' | ') + ` | ${rs.length} |`);
  }
  console.log('\n### 做法不一致的（逐题）\n');
  console.log('| # | 题号 | 来源 | 自己 | 普查 | 普查逐问 | 自己的状态 | 自己记的缺什么 |');
  console.log('|---|---|---|---|---|---|---|---|');
  for (const r of rows.filter((r) => r.d && r.c && r.d.how !== r.c.how)) {
    console.log(`| ${r.i} | ${r.id} | ${srcOf(r.id)} | ${r.d.how} | ${r.c.how} | ${r.c.parts.map(partText).join('；')} | ${r.d.status} | ${r.d.need || '—'} |`);
  }
  console.log('\n### 类别不一致的（逐题）\n');
  console.log('| # | 题号 | 自己 | 普查 |');
  console.log('|---|---|---|---|');
  for (const r of rows.filter((r) => r.d && r.c && r.d.cat !== r.c.cat)) console.log(`| ${r.i} | ${r.id} | ${r.d.cat} | ${r.c.cat} |`);
  console.log('');
}

// ---------- 2. 命令、标记、函数、写法 ----------
const KNOWN_FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'asin', 'acos', 'atan', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
  'sqrt', 'cbrt', 'abs', 'ln', 'lg', 'log10', 'log2', 'exp', 'floor', 'ceil', 'round', 'sign', 'sgn', 'log', 'atan2', 'min', 'max', 'nroot', 'mod', 'x', 'y', 'z']);
const strip = (c) => c.replace(/"[^"]*"/g, (s) => ' ' + (s.match(/\{[^{}]*\}/g) || []).join(' ') + ' '); // 引号里只留 {…}
function features(commands) {
  const f = new Set();
  if (!Array.isArray(commands)) return f;
  const userFns = new Set(commands.map((c) => /^\s*([A-Za-z]\w*)\s*\(\s*x\s*\)\s*=/.exec(c)?.[1]).filter(Boolean));
  for (const c of commands) {
    const code = strip(c);
    for (const m of code.matchAll(/([A-Za-z][A-Za-z0-9]*)\s*\(/g)) {
      const n = m[1];
      const before = code.slice(0, m.index);
      if (/^\s*$/.test(before) && /^\s*[A-Za-z]\w*\s*\(\s*x\s*\)\s*=/.test(code)) continue; // f(x) = … 的左边
      if (userFns.has(n)) f.add('写法：调用自己定义的函数求值，如 v(11)、f(n0)');
      else if (KNOWN_FUNCS.has(n)) f.add(`函数：${n}()`);
      else f.add(`命令：${n}`);
    }
    for (const m of code.matchAll(/#([A-Za-z]\w*)/g)) f.add(`标记：#${m[1]}`);
    if (/^\s*Text\(\s*"[^"]*"\s*,/.test(c)) f.add('写法：Text 带位置');
    else if (/^\s*Text\(/.test(c)) f.add('写法：Text 不带位置（平面图放左上角，立体图不画）');
    if (/^\s*[A-Za-z]\w*\s*:/.test(c)) f.add('写法：方程写的直线或曲线（name: …）');
    if (/^\s*[A-Za-z]\w*\s*\(\s*x\s*\)\s*=/.test(c)) f.add('写法：函数定义 f(x) = …');
    if (/^\s*[A-Za-z]\w*\s*=\s*-?[\d.]+\s*(#.*)?$/.test(c)) f.add('写法：常数 k = 数');
    if (/^\s*[A-Za-z]\w*\s*=\s*[^"(]*\b[a-z]\w*\s*\(/.test(c) && /^\s*[A-Za-z]\w*\s*=/.test(c) && !/^\s*[A-Za-z]\w*\s*=\s*[A-Z]/.test(c)) f.add('写法：数值表达式赋给名字（如 d = x(U)*x(V) + …）');
  }
  let sc = null;
  try { sc = buildScene(commands, {}); } catch { /* 画不出来就不算场景里的写法 */ }
  if (sc) {
    if (sc.mode === '3d') f.add('写法：立体（三维点）');
    for (const o of sc.objects) {
      const rhs = String(o.src || '').replace(/^\s*[A-Za-z]\w*'*\s*=\s*/, '');
      if (o.value?.T === 'point' && /[A-Z]\w*\s*[-+]|[*]\s*[A-Z]|[A-Z]\w*\s*[*]/.test(strip(rhs)) && !/^\s*[A-Z][A-Za-z]+\(/.test(rhs)) f.add('写法：向量运算得到的点（如 C = 2*A - B）');
      if (o.value?.T === 'implicit') f.add('写法：隐式曲线（圆锥曲线等方程）');
      if (o.value?.T === 'point' && /^\s*\(.*[a-z]\w*\(|^\s*\(.*\b[a-z]\b/.test(rhs) && /^\s*\(/.test(rhs)) f.add('写法：坐标里有表达式的点（如 (n0, f(n0))）');
    }
  }
  return f;
}
function commandsTable() {
  const written = IDS.map((id) => demos.get(id)).filter((d) => d?.output);
  const passed = written.filter((d) => d.status === '通过');
  const fOf = new Map(written.map((d) => [d.id, features(parseAnalysis(d.output).commands)]));
  const v3 = lines('train/data/mlx-v3/train.jsonl').map((l) => {
    const m = JSON.parse(l).messages;
    try { return features(parseAnalysis(m[m.length - 1].content).commands); } catch { return new Set(); }
  });
  const all = new Set([...fOf.values()].flatMap((s) => [...s]));
  const inPrompt = (k) => {
    const name = k.replace(/^(命令|函数|标记)：/, '').replace(/\(\)$/, '');
    if (k.startsWith('写法：')) return '—';
    const re = new RegExp(`(^|[^A-Za-z#])${name.replace(/[#]/g, '\\#')}(?![A-Za-z0-9])`);
    return re.test(ANALYZE_SYSTEM_TUNED) ? '有' : '没有';
  };
  const rows = [...all].map((k) => ({
    k, w: written.filter((d) => fOf.get(d.id).has(k)), p: passed.filter((d) => fOf.get(d.id).has(k)).length,
    v: v3.filter((s) => s.has(k)).length, prompt: inPrompt(k),
  })).sort((a, b) => a.k.localeCompare(b.k, 'zh'));
  console.log(`## 2. 示范用到的命令、标记、函数、写法（写了的 ${written.length} 道；通过的 ${passed.length} 道；第三版训练数据 ${v3.length} 行）\n`);
  console.log('| 项 | 写了的几道 | 通过的几道 | 第三版几行 | 调过的提示词里 |');
  console.log('|---|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.k} | ${r.w.length} | ${r.p} | ${r.v} | ${r.prompt} |`);
  console.log('\n### 第三版训练数据里一行都没有的（逐项列出用到的题）\n');
  for (const r of rows.filter((r) => r.v === 0)) console.log(`- ${r.k}（提示词里${r.prompt === '有' ? '有' : r.prompt === '没有' ? '没有' : '不适用'}）：${r.w.map((d) => `${d.id}（${d.status}）`).join('、')}`);
  console.log('\n### 调过的提示词里没写、第三版里有的（模型见过）\n');
  for (const r of rows.filter((r) => r.v > 0 && r.prompt === '没有')) console.log(`- ${r.k}：第三版 ${r.v} 行；示范 ${r.w.length} 道`);
  console.log('');
}

// ---------- 4. 数据卡 ----------
function card() {
  console.log('## 4. 数据卡（train/datacard.mjs，原有数据 = 第三版 train/data/mlx-v3）\n');
  for (const [name, keep] of [['通过的', (d) => d.status === '通过'], ['写了的（含没过、核对不了）', (d) => !!d.output]]) {
    const ds = IDS.map((id) => demos.get(id)).filter((d) => d && keep(d));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-demos-card-'));
    try {
      fs.writeFileSync(path.join(tmp, 'train.jsonl'), ds.map((d) => JSON.stringify({ messages: [{ role: 'assistant', content: d.output }] })).join('\n') + '\n');
      fs.writeFileSync(path.join(tmp, 'sources.jsonl'), ds.map((d) => JSON.stringify({ output: d.output, source: d.id.startsWith('bank-') ? 'bank' : 'gaokao' })).join('\n') + '\n');
      const out = path.join(tmp, 'card.md');
      const r = spawnSync(process.execPath, ['train/datacard.mjs', 'train/data/mlx-v3', tmp, '--sources', path.join(tmp, 'sources.jsonl'), '--out', out], { cwd: ROOT, encoding: 'utf8' });
      console.log(`### ${name} ${ds.length} 道（datacard.mjs 退出码 ${r.status}：有要写原因的格没写原因时是 1，这里只看表）\n`);
      const text = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : (r.stdout || '') + (r.stderr || '');
      console.log(text.replaceAll(tmp, '<临时目录>'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
}

// ---------- 3. 保守口径：通过的里面有疑问的几类，全去掉还剩几道 ----------
function strict() {
  const passed = IDS.map((id) => demos.get(id)).filter((d) => d?.status === '通过');
  const v3 = lines('train/data/mlx-v3/train.jsonl').map((l) => {
    const m = JSON.parse(l).messages;
    try { return features(parseAnalysis(m[m.length - 1].content).commands); } catch { return new Set(); }
  });
  const unseen = (k) => /^(函数|标记)：/.test(k) && !v3.some((s) => s.has(k));
  const cenHow = new Map(lines('train/teacher/census.jsonl').map((l) => JSON.parse(l)).map((x) => [x.id, x.how]));
  const groups = [
    ['用了第三版里一次没有、提示词里也没写的函数或标记', (d) => [...features(parseAnalysis(d.output).commands)].filter(unseen)],
    ['普查标“推导”、示范用模型的一步变形写出来的（R1 的灰区）', (d) => (cenHow.get(d.id) === 'der' ? ['普查：推导'] : [])],
    ['答案只读到一部分（第 4 条只核对了答案的一部分）', (d) => (/答案只读到一部分/.test(d.note) ? ['见 note'] : [])],
    ['近似答案靠 near 的容差刚好对上', (d) => (/容差/.test(d.note) ? ['见 note'] : [])],
  ];
  console.log(`## 3. 保守口径（通过的 ${passed.length} 道里有疑问的几类）\n`);
  const out = new Set();
  for (const [name, f] of groups) {
    const hit = passed.map((d) => [d, f(d)]).filter(([, w]) => w.length);
    hit.forEach(([d]) => out.add(d.id));
    console.log(`- ${name}：${hit.length} 道。${hit.map(([d, w]) => `${d.id}（${w.join('、')}）`).join('；')}`);
  }
  console.log(`- 四类合起来（去重）${out.size} 道；全去掉还剩 ${passed.length - out.size} 道通过。`);
  const approx = passed.filter((d) => d.approxShown);
  console.log(`- 另：所求在界面上只显示近似小数（等引擎的“精确值显示”）的 ${approx.length} 道，不算疑问，单列：${approx.map((d) => d.id).join('、')}\n`);
}

if (which === 'all' || which === 'census') census();
if (which === 'all' || which === 'commands') commandsTable();
if (which === 'all' || which === 'strict') strict();
if (which === 'all' || which === 'card') card();
