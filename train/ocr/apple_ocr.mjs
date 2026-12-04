// 苹果系统自带的文字识别 vs 模型的看图识别（docs/team/README.md 第 23 条）。只量，不改 App、不动手机、不下载东西。
//   node train/ocr/apple_ocr.mjs run <结果名> [--first N] [--auto] [--no-correction] [--fast]
//       编译并运行 train/ocr/apple_ocr.swift，识别程序生成的评测图（train/data/ocr-test.jsonl，150 张，有标准答案）
//       → train/logs/ocr-eval/<结果名>/<题号>.txt、run.json。默认每张图按它的语言设识别语言（中文 zh-Hans、日文 ja-JP，都带 en-US），
//       --auto 改成让系统自己判断语言（zh-Hans、ja-JP、en-US 都给）。--first N：只跑文件里的前 N 张（文件本身已打乱）。
//   node train/ocr/apple_ocr.mjs run <结果名> --set exam2-dev
//       识别过去问第二组开发集 29 题的原图（日文），结果同样写到 train/logs/ocr-eval/<结果名>/，之后逐题对照原图核对。
//   node train/ocr/apple_ocr.mjs compare <结果名> [<模型的结果名，默认 prune-c2-orig-v3-t0>] [--first N]
//       和模型逐张比字符准确率（和 train/ocr/eval_ocr.mjs 同一个算法）：平均、逐张升降平、符号检验；
//       另算一份“只比正文”（标准答案和两边输出都去掉【图形】之后的部分：系统识别只读字，不会描述图形）；
//       含分式、根号、上下标的题和不含的分开数。
// 生成图是测试用的：只打数字，不打文字。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const args = process.argv.slice(2);
const [cmd, name, other] = args.filter((a) => !a.startsWith('--') && !/^\d+$/.test(a));
const first = args.includes('--first') ? Number(args[args.indexOf('--first') + 1]) : null;
const usage = '用法：node train/ocr/apple_ocr.mjs run <结果名> [--first N] [--auto] [--no-correction] [--fast]\n      node train/ocr/apple_ocr.mjs compare <结果名> [<模型的结果名>] [--first N]';
if (!['run', 'compare'].includes(cmd) || !name) { console.error(usage); process.exit(2); }
// run 会先清掉结果文件夹里旧的 .txt：只许写 apple- 开头的文件夹，免得写错名字删掉模型的识别结果
if (cmd === 'run' && !name.startsWith('apple-')) { console.error('结果名要以 apple- 开头'); process.exit(2); }

// --set exam2-dev：改成识别过去问第二组开发集 29 题的原图（日文），只用来逐题对照原图核对（eval/exam/ocr-review-exam2.md 的标准）。
// 结果也放在 train/logs/ocr-eval/<结果名>/（不放 eval/exam/ocr/：那里在代码指纹里）。第二组测试集、第一组不跑。
const set = args.includes('--set') ? args[args.indexOf('--set') + 1] : null;
if (set && set !== 'exam2-dev') { console.error('--set 只接受 exam2-dev（可以逐题看的开发集）'); process.exit(2); }
const all = set
  ? (await import('../../eval/exam-sets.js')).EXAM_SETS[set].map((p) => ({ id: p.id, image: path.join(ROOT, 'eval', p.image), lang: 'ja' }))
  : fs.readFileSync(path.join(ROOT, 'train', 'data', 'ocr-test.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const items = first ? all.slice(0, first) : all;
const outDir = path.join(ROOT, 'train', 'logs', 'ocr-eval', name);
if (set && cmd === 'compare') { console.error('开发集没有标准答案，不算准确率：逐题对照原图核对'); process.exit(2); }

if (cmd === 'run') {
  const bin = path.join(HERE, 'build', 'apple_ocr');
  const src = path.join(HERE, 'apple_ocr.swift');
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  if (!fs.existsSync(bin) || fs.statSync(src).mtimeMs > fs.statSync(bin).mtimeMs) {
    execFileSync('xcrun', ['swiftc', '-O', '-o', bin, src], { stdio: 'inherit' });
  }
  const auto = args.includes('--auto');
  const langsFor = (it) => (auto ? ['zh-Hans', 'ja-JP', 'en-US'] : it.lang === 'ja' ? ['ja-JP', 'en-US'] : ['zh-Hans', 'en-US']);
  const list = path.join(ROOT, 'train', 'logs', 'ocr-tmp', `apple-${name}.json`);
  fs.mkdirSync(path.dirname(list), { recursive: true });
  fs.writeFileSync(list, JSON.stringify(items.map((it) => ({ id: it.id, image: it.image, langs: langsFor(it) }))));
  const flags = ['--auto', '--no-correction', '--fast'].filter((f) => args.includes(f));
  if (fs.existsSync(outDir)) for (const f of fs.readdirSync(outDir)) if (f.endsWith('.txt') || f === 'run.json') fs.rmSync(path.join(outDir, f));
  execFileSync(bin, [list, outDir, ...flags], { stdio: 'inherit' });
  const run = JSON.parse(fs.readFileSync(path.join(outDir, 'run.json'), 'utf8'));
  const secs = run.items.map((r) => r.seconds);
  console.log(`${name}：${run.items.length} 张，每张平均 ${(secs.reduce((a, b) => a + b, 0) / secs.length).toFixed(2)} 秒（最长 ${Math.max(...secs).toFixed(2)} 秒）；${run.os}`);
  process.exit(0);
}

// ---------- compare ----------
// 和 eval_ocr.mjs 相同：只比较“有内容的字符”（去掉空白、$ 等排版符号），编辑距离
const chars = (s) => [...String(s).replace(/\$|\\[,;!]|\s+/g, '')];
function lev(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const acc = (truth, got) => { const a = chars(truth), b = chars(got); return a.length ? Math.max(0, 1 - lev(a, b) / a.length) : 0; };
const body = (s) => String(s).split('【图形】')[0];
// 公式：标准答案里分式、根号、上标、下标的个数
const formulaCount = (s) => (String(s).match(/\\[dt]?frac|\\sqrt|\^|_/g) || []).length;
// 符号检验（双侧，不计持平）
function signTest(up, down) {
  const n = up + down;
  if (!n) return 1;
  const k = Math.min(up, down);
  let c = 1, sum = 0;
  for (let i = 0; i <= k; i++) { sum += c; c = (c * (n - i)) / (i + 1); }
  return Math.min(1, (2 * sum) / 2 ** n);
}

const model = other || 'prune-c2-orig-v3-t0';
const read = (run, id) => {
  const f = path.join(ROOT, 'train', 'logs', 'ocr-eval', run, `${id}.txt`);
  if (!fs.existsSync(f)) throw new Error(`缺少 ${run}/${id}.txt`);
  return fs.readFileSync(f, 'utf8');
};
const rows = items.map((it) => {
  const apple = read(name, it.id), mine = read(model, it.id);
  return {
    lang: it.lang, figure: !!it.figure, formulas: formulaCount(it.text),
    apple: acc(it.text, apple), model: acc(it.text, mine),
    appleBody: acc(body(it.text), body(apple)), modelBody: acc(body(it.text), body(mine)),
  };
});
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
function line(label, rs, a = 'apple', m = 'model') {
  const up = rs.filter((r) => r[a] > r[m] + 1e-9).length, down = rs.filter((r) => r[a] < r[m] - 1e-9).length;
  const avgA = mean(rs.map((r) => r[a])), avgM = mean(rs.map((r) => r[m]));
  return `| ${label} | ${rs.length} | ${pct(avgA)} | ${pct(avgM)} | ${(avgA / avgM).toFixed(2)} | ${up} / ${down} / ${rs.length - up - down} | ${signTest(up, down).toPrecision(2)} | ${rs.filter((r) => r[a] === 1).length} / ${rs.filter((r) => r[m] === 1).length} |`;
}
const groups = [
  ['全部', rows],
  ['中文', rows.filter((r) => r.lang === 'zh')],
  ['日文', rows.filter((r) => r.lang === 'ja')],
  ['有图形', rows.filter((r) => r.figure)],
  ['没有图形', rows.filter((r) => !r.figure)],
  ['含分式、根号、上下标', rows.filter((r) => r.formulas > 0)],
  ['其中 4 处以上', rows.filter((r) => r.formulas >= 4)],
  ['纯文字（一处也没有）', rows.filter((r) => r.formulas === 0)],
];
const head = `| 哪些图 | 张数 | 系统识别 | 模型 | 系统 ÷ 模型 | 系统升 / 降 / 平 | 符号检验 p | 完全一致（系统 / 模型） |\n|---|---|---|---|---|---|---|---|`;
console.log(`系统识别 ${name} 对 模型 ${model}，生成图 ${items.length} 张（${first ? `文件里前 ${first} 张` : '全部'}）\n`);
console.log(`整段比（和 eval_ocr.mjs 一样，标准答案里的【图形】描述也算）：\n\n${head}`);
for (const [label, rs] of groups) if (rs.length) console.log(line(label, rs));
console.log(`\n只比正文（标准答案和两边输出都去掉【图形】之后的部分）：\n\n${head}`);
for (const [label, rs] of groups) if (rs.length) console.log(line(label, rs, 'appleBody', 'modelBody'));
