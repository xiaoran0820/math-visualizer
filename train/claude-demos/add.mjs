// 任务五：把 drafts/题号.mjs（每道题一份，Claude 会话手写）按题单顺序拼成 demos.jsonl（每题一行）。
//   node train/claude-demos/add.mjs
// 草稿是 JS 文件（export default { … }），因为命令里有双引号，直接手写 JSON 要转义、容易错。
// demos.jsonl 每行的字段：id、status、how、need、blind、tries、answerRead、output（示范的 JSON 字符串，没写为空）、reason，
// 另带 asks（题目问什么）、cat（所求的类别）、sawAnswer（定稿前看过答案没有）、approxShown（所求在界面上只显示近似小数，
// 要等引擎的精确值显示）、note（备注）、versions（前几稿，没有就空）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
// 放大用（leader 2026-12-04，总表第 39 条）：环境变量 DEMOS_DIR 指到一批自己的目录（相对仓库根 math-visualizer/ 或绝对路径；里面放 ids.txt、drafts/、demos.jsonl）。
// 不设时和原来一样：题单 docs/team/task-5-ids.txt，文件在脚本所在目录。
const DIR = process.env.DEMOS_DIR ? path.resolve(ROOT, process.env.DEMOS_DIR) : HERE;
const IDS = fs.readFileSync(process.env.DEMOS_DIR ? path.join(DIR, 'ids.txt') : path.join(ROOT, 'docs/team/task-5-ids.txt'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const FIELDS = ['title', 'category', 'knowns', 'goal', 'layout', 'commands', 'insight'];
const STATUSES = ['通过', '写了没过', '写了程序核对不了', '没写'];
const HOWS = ['命令', '公式', '推导', '反问题', '缺能力', '只能核对', '判不出'];

const rows = [];
for (const id of IDS) {
  const f = path.join(DIR, 'drafts', `${id}.mjs`);
  if (!fs.existsSync(f)) continue;
  const d = (await import(pathToFileURL(f).href + `?t=${Date.now()}`)).default;
  if (d.id !== id) throw new Error(`${f}：id 写成了 ${d.id}`);
  if (!STATUSES.includes(d.status)) throw new Error(`${id}：status 只能是 ${STATUSES.join('、')}`);
  if (!HOWS.includes(d.how)) throw new Error(`${id}：how 只能是 ${HOWS.join('、')}`);
  let output = '';
  if (d.demo) {
    const extra = Object.keys(d.demo).filter((k) => !FIELDS.includes(k));
    if (extra.length) throw new Error(`${id}：示范里多了字段 ${extra.join('、')}`);
    output = JSON.stringify(Object.fromEntries(FIELDS.map((k) => [k, d.demo[k]])));
  }
  if (d.status !== '没写' && !output) throw new Error(`${id}：状态是“${d.status}”却没有示范`);
  const versions = (d.versions || []).map((v) => ({ ...v, output: v.demo ? JSON.stringify(Object.fromEntries(FIELDS.map((k) => [k, v.demo[k]]))) : v.output, demo: undefined }));
  rows.push({
    id, status: d.status, how: d.how, asks: d.asks || '', cat: d.cat || '', need: d.need || '', blind: d.blind === true,
    tries: d.tries ?? (d.demo ? 1 : 0), sawAnswer: d.sawAnswer === true, answerRead: d.answerRead ?? null,
    approxShown: d.approxShown === true, output, reason: d.reason || '', note: d.note || '', versions,
  });
}
fs.writeFileSync(path.join(DIR, 'demos.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
console.log(`demos.jsonl：${rows.length} 行（题单 ${IDS.length} 道）`);
