// 开发集上限试验（任务四）：用现在的引擎跑 dev.json 里 Claude 手写的理想命令（不是模型输出），
// 看题目条件满足没有、标 #result 的对象算出了什么、文字里显示了什么、批改（verify.mjs 的 judge）怎么判。
// 只读 public/lib/，不改任何东西。  node train/teacher/ideal/check.mjs [题号…]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateCommands } from '../../../public/lib/pipeline.js';
import { extractFacts } from '../../../public/lib/constraints.js';
import { PROBLEMS } from '../../../eval/problems.js';
import { judge, figureNumbers } from '../../practice/verify.mjs';
import { formatValue } from '../../../public/lib/scene.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IDEAL = JSON.parse(fs.readFileSync(path.join(HERE, 'dev.json'), 'utf8'));
const ANS = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'dev-answers.json'), 'utf8'));
const only = process.argv.slice(2);
const show = (v) => {
  if (v == null) return String(v);
  if (typeof v === 'number') return `${formatValue(v)}（${+v.toPrecision(8)}）`;
  if (v.T === 'text') return `文字「${v.text}」`;
  if (v.T === 'row') return '表格一行 ' + v.cells.join(' | ');
  const f = formatValue(v);
  return f ? `${v.T} ${f}` : v.T;
};
for (const [id, item] of Object.entries(IDEAL.items)) {
  if (only.length && !only.includes(id)) continue;
  const p = PROBLEMS.find((x) => x.id === id);
  const ev = evaluateCommands(item.commands, extractFacts(p.text));
  const out = JSON.stringify({ title: '', knowns: [], goal: '', layout: '', insight: '', commands: ev.commands });
  const jd = judge({ id, question: p.text, answer: ANS[id].answer }, out);
  console.log(`\n=== ${id}：${p.text}\n标准答案：${ANS[id].answer}`);
  console.log(`题目条件 ${ev.sat}/${ev.total}${ev.added.length ? '，程序补画 ' + ev.added.length + ' 条' : ''}${ev.errors.length ? '，报错：' + ev.errors.map((e) => e.message || e).join('；') : '，无报错'}`);
  for (const o of ev.scene.objects) {
    const isResult = o.tags?.has('result');
    if (isResult || o.value?.T === 'text' || o.value?.T === 'row') console.log(`  ${isResult ? '#result ' : ''}${o.name ?? '-'} → ${show(o.value)}${o.labelText ? '  标签「' + o.labelText + '」' : ''}`);
  }
  console.log(`批改：${jd.verdict}；答案的数 ${jd.numbers?.hit ?? '-'}/${jd.numbers?.total ?? '-'}；图里的数 ${[...new Set(figureNumbers(ev.scene).map((x) => +x.toFixed(4)))].join(', ')}`);
}
