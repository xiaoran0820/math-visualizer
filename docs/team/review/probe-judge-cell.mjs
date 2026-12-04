// 文字格子“1 2”在批改里会不会被当成 12（新旧两套代码各判一次）。
import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [OLD, NEW] = process.argv.slice(2);
const imp = (t, rel) => import(pathToFileURL(path.resolve(t, rel)).href);
const out = (cmds) => JSON.stringify({ title: '', knowns: [], goal: '', layout: '', insight: '', commands: cmds });
const cases = [
  ['两格的行，第二格是文字“1 2”，答案 12', { id: 't1', question: '求 n 的值。', answer: '12' }, ['Row("n", "1 2")', 'Row("m", 5)']],
  ['标了 #result 的行里有文字格“3 4”，答案 34', { id: 't2', question: '求 n 的值。', answer: '34' }, ['Row("n", "3 4") #result']],
  ['对照：两格的行，第二格是数 12，答案 12', { id: 't3', question: '求 n 的值。', answer: '12' }, ['Row("n", 12)']],
];
for (const [k, tree] of [['旧', OLD], ['新', NEW]]) {
  const V = await imp(tree, 'train/practice/verify.mjs');
  for (const [name, p, cmds] of cases) {
    let r; try { r = V.judge(p, out(cmds)); } catch (e) { r = { verdict: '出错：' + e.message }; }
    console.log(`${k}｜${name} → ${r.verdict}`);
  }
}
