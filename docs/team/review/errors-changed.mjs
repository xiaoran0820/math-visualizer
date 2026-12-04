// 那 10 题次“命令出错的清单变了”：新旧各报了什么。只看练习题 train 划分、非预留题。
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [OLD, NEW, LIVE, REC, ...keys] = process.argv.slice(2);
const imp = (t, rel) => import(pathToFileURL(path.join(t, rel)).href);
const OP = await imp(OLD, 'public/lib/pipeline.js'), NP = await imp(NEW, 'public/lib/pipeline.js');
const { extractFacts } = await imp(NEW, 'public/lib/constraints.js');
const V = await imp(NEW, 'train/practice/verify.mjs');
const reserved = new Set(fs.readFileSync(path.join(LIVE, 'docs/team/reserved-ids.txt'), 'utf8').split(/\s+/).filter((x) => x && !x.startsWith('#')));
const items = new Map(fs.readFileSync(path.join(LIVE, 'train/real/practice/problems.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((p) => p.split === 'train' && !reserved.has(p.id)).map((p) => [p.id, p]));
const want = new Set(keys);
const msg = (e) => (typeof e === 'string' ? e : e.message || e.msg || e.text || JSON.stringify(e));
for (const line of fs.readFileSync(REC, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const r = JSON.parse(line); if (r.kind === 'summary') continue;
  const key = `${r.id}#${r.kind || 'direct'}${r.k ?? ''}`;
  if (!want.has(key)) continue;
  const p = items.get(r.id); if (!p) throw new Error('不在可看的范围：' + r.id);
  const cmds = V.judge(p, r.output).analysis.commands;
  const eo = OP.evaluateCommands(cmds, extractFacts(p.question)).errors.map(msg), en = NP.evaluateCommands(cmds, extractFacts(p.question)).errors.map(msg);
  const lines = cmds.filter((c) => /\b(Max|Min)\s*\(/.test(typeof c === 'string' ? c : JSON.stringify(c)));
  console.log(`${key}`);
  console.log(`  模型写的：${lines.map((c) => (typeof c === 'string' ? c : JSON.stringify(c))).join('  ‖  ').slice(0, 260)}`);
  eo.forEach((m, i) => { if (m !== en[i]) console.log(`  旧：${String(m).slice(0, 150)}\n  新：${String(en[i]).slice(0, 220)}`); });
  if (eo.length !== en.length) console.log(`  条数不同：${eo.length} → ${en.length}`);
}
