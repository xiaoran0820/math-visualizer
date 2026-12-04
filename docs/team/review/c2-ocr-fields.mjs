// 过去问识别的输出按字段比较：只数每个字段相同 / 不同的文件数，不打印内容。
import fs from 'node:fs';
import path from 'node:path';
const [root, A, B] = process.argv.slice(2);
const da = path.join(root, 'eval/exam/ocr', `prune-${A}-t0`), db = path.join(root, 'eval/exam/ocr', `prune-${B}-t0`);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(da).map((f) => path.relative(da, f)).sort();
const flat = (o, pre = '', out = {}) => {
  if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) flat(v, pre ? `${pre}.${k}` : k, out);
  else out[pre] = JSON.stringify(o);
  return out;
};
const stat = {}, types = {};
const sets = {};
for (const f of files) {
  const x = flat(JSON.parse(fs.readFileSync(path.join(da, f), 'utf8'))), y = flat(JSON.parse(fs.readFileSync(path.join(db, f), 'utf8')));
  const top = f.split(path.sep)[0];
  sets[top] = (sets[top] || 0) + 1;
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
    const s = (stat[k] ||= { same: 0, diff: 0, onlyOne: 0 });
    if (!(k in x) || !(k in y)) s.onlyOne++; else if (x[k] === y[k]) s.same++; else s.diff++;
    types[k] = k in x ? (x[k].startsWith('"') ? `字符串` : x[k].startsWith('[') ? '数组' : '数/布尔') : types[k];
  }
}
console.log(`文件 ${files.length} 个；按第一层文件夹或文件名前缀：${Object.keys(sets).length} 种`);
console.log('| 字段 | 类型 | 相同 | 不同 | 只有一边有 |\n|---|---|---|---|---|');
for (const [k, s] of Object.entries(stat)) console.log(`| ${k} | ${types[k]} | ${s.same} | ${s.diff} | ${s.onlyOne} |`);
