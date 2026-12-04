// 修剪模型的核对：逐字比较两个模型文件的贪心解码输出。
//   node train/prune/compare.mjs analyze <题集> <文件夹A> <文件夹B>     → train/logs/prune/analyze-<题集>-<A|B>.jsonl
//   node train/prune/compare.mjs ocr-test <结果名A> <结果名B>          → train/logs/ocr-eval/<名>/<题号>.txt（程序生成的 150 张）
//   node train/prune/compare.mjs ocr-exam <结果名A> <结果名B>          → eval/exam/ocr/<名>/<题号>.json（过去问两组 131 题）
// 过去问只能看汇总：只列出第二组开发集里不同的题号，其余只给数字。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [kind, ...args] = process.argv.slice(2);
const load = {
  analyze: (set, name) => Object.fromEntries(fs.readFileSync(path.join(ROOT, 'train', 'logs', 'prune', `analyze-${set}-${name}.jsonl`), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((r) => [r.id, r.text])),
  'ocr-test': (name) => { const d = path.join(ROOT, 'train', 'logs', 'ocr-eval', name); return Object.fromEntries(fs.readdirSync(d).map((f) => [f.replace(/\.txt$/, ''), fs.readFileSync(path.join(d, f), 'utf8')])); },
  'ocr-exam': (name) => { const d = path.join(ROOT, 'eval', 'exam', 'ocr', name); return Object.fromEntries(fs.readdirSync(d).map((f) => [f.replace(/\.json$/, ''), JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')).text])); },
}[kind];
if (!load) { console.error('用法见文件开头'); process.exit(2); }
const [a, b] = kind === 'analyze' ? [load(args[0], args[1]), load(args[0], args[2])] : [load(args[0]), load(args[1])];
const ids = Object.keys(a).filter((id) => id in b);
const diff = ids.filter((id) => a[id] !== b[id]);
let shown = diff;
if (kind === 'ocr-exam') {
  const { EXAM2 } = await import(path.join(ROOT, 'eval', 'exam2.js'));
  const dev = new Set(EXAM2.filter((p) => p.split === 'dev').map((p) => p.id));
  shown = diff.filter((id) => dev.has(id));
  console.log(`其中第二组开发集 ${ids.filter((id) => dev.has(id)).length} 题，不同 ${shown.length} 题`);
}
console.log(`${kind} ${args.join(' ')}：一共 ${ids.length} 项，逐字相同 ${ids.length - diff.length}，不同 ${diff.length}`);
if (shown.length) console.log('不同的（可以逐题看的）：' + shown.join(','));
