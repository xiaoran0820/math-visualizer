// 任务五：按题号只打印题目（question），不打印答案。先不看答案写示范，用的就是它。
//   node train/claude-demos/question.mjs 题号…        打印这几道的题目
//   node train/claude-demos/question.mjs --list N M   按题单 docs/team/task-5-ids.txt 打印第 N 到第 M 道（从 1 数）
// 只读 train/real/practice/problems.jsonl；只认题单里的题号，别的题号一律不打印（题集规则：只能逐题看这 60 道）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// 放大用（leader 2026-12-04，总表第 39 条）：环境变量 DEMOS_DIR 指到一批自己的目录（相对仓库根 math-visualizer/ 或绝对路径；里面放 ids.txt、drafts/、demos.jsonl）。
// 不设时和原来一样：题单 docs/team/task-5-ids.txt，文件在脚本所在目录。
const DIR = process.env.DEMOS_DIR ? path.resolve(ROOT, process.env.DEMOS_DIR) : null;
const IDS = fs.readFileSync(DIR ? path.join(DIR, 'ids.txt') : path.join(ROOT, 'docs/team/task-5-ids.txt'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const args = process.argv.slice(2);
let want;
if (args[0] === '--list') {
  const n = Number(args[1]), m = Number(args[2] ?? args[1]);
  want = IDS.slice(n - 1, m);
} else want = args;
const bad = want.filter((id) => !IDS.includes(id));
if (bad.length) { console.error(`不在题单里，不打印：${bad.join(' ')}`); process.exit(1); }
const need = new Set(want);
const found = new Map();
for (const line of fs.readFileSync(path.join(ROOT, 'train/real/practice/problems.jsonl'), 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const p = JSON.parse(line);
  if (need.has(p.id)) found.set(p.id, p);
}
for (const id of want) {
  const p = found.get(id);
  if (!p) { console.log(`=== ${id}：题目文件里没有`); continue; }
  console.log(`=== ${IDS.indexOf(id) + 1}. ${id}（${p.source}）\n${p.question}\n`);
}
