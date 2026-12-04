// leader 的独立核对（2026-12-03）：C2 “只删词表”的输出，和原模型逐份比较。只数相同 / 不同，不打印内容。
//   node c2-compare.mjs <仓库> <基准名> <候选名>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const [root, A, B] = process.argv.slice(2);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const rows = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
let total = 0, same = 0;
for (const cls of ['analyze-dev', 'analyze-practice', 'repair', 'solve', 'translate']) {
  const a = rows(path.join(root, `train/logs/prune/${cls}-${A}.jsonl`)), b = rows(path.join(root, `train/logs/prune/${cls}-${B}.jsonl`));
  const mb = new Map(b.map((r) => [r.id, r]));
  let n = 0, eq = 0, tokIn = 0, tokOut = 0, missing = 0, empty = 0;
  for (const r of a) {
    n++;
    const o = mb.get(r.id);
    if (!o) { missing++; continue; }
    if (typeof r.text !== 'string' || !r.text.length) empty++;
    if (r.text === o.text) eq++;
    if (r.promptTokens === o.promptTokens) tokIn++;
    if (r.outTokens === o.outTokens) tokOut++;
  }
  const ids = new Set(a.map((r) => r.id));
  console.log(`${cls}：基准 ${a.length} 条（不重复的编号 ${ids.size}），候选 ${b.length} 条；输出逐字相同 ${eq}；输入的词元数相同 ${tokIn}；输出的词元数相同 ${tokOut}；候选里缺的 ${missing}；输出为空的 ${empty}`);
  total += n; same += eq;
}
for (const [label, dir] of [['识别（生成图）', 'train/logs/ocr-eval'], ['识别（过去问）', 'eval/exam/ocr']]) {
  const da = path.join(root, dir, `prune-${A}-t0`), db = path.join(root, dir, `prune-${B}-t0`);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const fa = walk(da).map((f) => path.relative(da, f)).sort(), fb = new Set(walk(db).map((f) => path.relative(db, f)));
  let eq = 0, missing = 0, empty = 0;
  const exts = {};
  for (const f of fa) {
    exts[path.extname(f) || '(无)'] = (exts[path.extname(f) || '(无)'] || 0) + 1;
    if (!fb.has(f)) { missing++; continue; }
    const x = fs.readFileSync(path.join(da, f)), y = fs.readFileSync(path.join(db, f));
    if (!x.length) empty++;
    if (sha(x) === sha(y)) eq++;
  }
  console.log(`${label}：基准 ${fa.length} 个文件（${Object.entries(exts).map(([k, v]) => `${k} ${v}`).join('、')}），候选 ${fb.size} 个；整个文件逐字节相同 ${eq}；候选里缺的 ${missing}；空文件 ${empty}`);
  total += fa.length; same += eq;
}
console.log(`合计 ${total} 份，逐字相同 ${same}`);
