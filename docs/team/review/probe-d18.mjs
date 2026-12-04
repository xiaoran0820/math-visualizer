// leader（2026-12-03）：核对任务四第 18 条（立体图、只有文字一遍都判不对；批改三处毛病）的独立探针。
// 只读能逐题看的：练习题 train 划分、去掉预留题；记录里有别的题就停。
//   node docs/team/review/probe-d18.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge, numbersFromAnswer, textClaimFlaws } from '../../../train/practice/verify.mjs';
import { buildScene } from '../../../public/lib/scene.js';
import { parseAnalysis } from '../../../public/lib/pipeline.js';
import { extractFacts } from '../../../public/lib/constraints.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const P = (...a) => path.join(ROOT, ...a);
const reserved = new Set(fs.readFileSync(P('docs/team/reserved-ids.txt'), 'utf8').split(/\s+/).filter((x) => x && !x.startsWith('#')));
if (reserved.size < 500) throw new Error('预留题名单不对，停下');
const problems = new Map(fs.readFileSync(P('train/real/practice/problems.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  .filter((p) => p.split === 'train' && !reserved.has(p.id)).map((p) => [p.id, p]));
const rows = fs.readFileSync(P('train/real/practice/attempts/shuxing-2b-v3-2026-12-01T08-03-37.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const summary = rows.filter((r) => r.kind === 'summary');
const att = rows.filter((r) => r.kind !== 'summary');
if (att.some((r) => !problems.has(r.id))) throw new Error('记录里有不在 train 划分或是预留题的，停下');

// ---------- 1 自己重判、自己数 ----------
const TEXTY = new Set(['text', 'number', 'boolean', 'string']);
const COMB = /^文字里写的 [CA]\s*\(\s*\d+\s*,\s*\d+\s*\) 图里没有这个点$/;
const tally = (m, k) => { m[k] = (m[k] || 0) + 1; };
const all = {}, solid = {}, textOnly = {}, correctModes = {};
let nSolid = 0, nText = 0, nComb = 0, noOutput = 0, correct3d = 0, correctTexty = 0;
const solidIds = new Set(), textIds = new Set();
for (const r of att) {
  if (typeof r.output !== 'string') { noOutput++; continue; }
  const p = problems.get(r.id);
  let j; try { j = judge(p, r.output); } catch { j = { verdict: 'judge-error' }; }
  tally(all, j.verdict);
  if ((j.flaws || []).some((f) => COMB.test(f))) nComb++;
  let commands = null; try { commands = parseAnalysis(r.output).commands; } catch { /* 读不出 */ }
  if (!Array.isArray(commands)) continue;
  let sc; try { sc = buildScene(commands, {}); } catch { continue; }
  const T = sc.objects.filter((o) => o.value).map((o) => o.value.T);
  const slider = sc.objects.some((o) => o.role === 'slider');
  const is3d = sc.mode === '3d', texty = !slider && T.every((t) => TEXTY.has(t));
  if (is3d) { nSolid++; solidIds.add(r.id); tally(solid, j.verdict); }
  if (texty) { nText++; textIds.add(r.id); tally(textOnly, j.verdict); }
  if (j.verdict === 'correct') { tally(correctModes, sc.mode ?? '（无）'); if (is3d) correct3d++; if (texty) correctTexty++; }
}
const show = (m) => Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('，');
console.log('## 1 自己重判（线上的批改，读表格默认档）');
console.log(`练过的题 ${summary.length} 道，作答 ${att.length} 遍（没有输出的 ${noOutput} 遍）。判定：${show(all)}`);
console.log(`立体图（场景是三维）：${nSolid} 遍、${solidIds.size} 道；判定：${show(solid)}`);
console.log(`只有文字（没有滑块，有值的对象全是文字或数）：${nText} 遍、${textIds.size} 道；判定：${show(textOnly)}`);
console.log(`判对的遍里：场景模式 ${show(correctModes)}；三维的 ${correct3d} 遍；只有文字的 ${correctTexty} 遍`);
console.log(`毛病里带“组合数当成点”的：${nComb} 遍`);

// ---------- 2 有可能“算出来了、批改没读到”的遍：从任务四的逐遍清单里全部取出来，人看 ----------
console.log('\n## 2 立体图清单里标成“图里算了、没显示”或“图上看得见、批改不读”的遍（全部）');
const list = fs.readFileSync(P('train/teacher/styles-judge-立体图.txt'), 'utf8');
const blocks = list.split(/\n(?=### )/).filter((b) => b.startsWith('### '));
let nFlag = 0;
for (const b of blocks) {
  const lines = b.split('\n');
  const entries = [];
  let cur = null;
  for (const l of lines.slice(1)) {
    if (l.startsWith('- ')) { cur = [l]; entries.push(cur); } else if (cur && l.startsWith('  ')) cur.push(l);
  }
  const hit = entries.filter((e) => /答案的数：(图里算了、没显示|图上看得见、批改不读)/.test(e[0]));
  if (!hit.length) continue;
  nFlag += hit.length;
  console.log(`\n${lines[0]}`);
  for (const l of lines.slice(1)) { if (l.startsWith('- ')) break; if (l.trim()) console.log(l.slice(0, 300)); }
  for (const e of hit) console.log(e.map((l) => l.slice(0, 260)).join('\n'));
}
console.log(`\n共 ${nFlag} 遍`);

// ---------- 3 批改三处毛病，各直接试一下 ----------
console.log('\n## 3 批改三处毛病');
for (const q of ['已知点 P=(6,1,-6) 和平面 8x-2y-5z-7=0，求点 P 到平面的距离。', '已知点 A(1,2,3)、B(4,5,6)，求线段 AB 的长。', '正方体 ABCD-A1B1C1D1 的棱长为 2，求点 A 到平面 A1BD 的距离。']) {
  const f = extractFacts(q);
  console.log(`题目「${q}」→ 提取到：${f.facts.map((x) => `${x.kind}:${x.desc}`).join('；') || '（没有）'}`);
}
let mode2d = 0; const mode2dIds = [];
for (const s of summary) {
  const p = problems.get(s.id);
  const f = extractFacts(p.question);
  const three = /\(\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*\)/.test(p.question.replace(/\\[a-z]+|\$|\{|\}/g, ' '));
  if (three && f.facts.some((x) => x.kind === 'mode' && x.check?.value === '2d')) { mode2d++; mode2dIds.push(p.id); }
}
console.log(`练过的 ${summary.length} 道里：题目写了三个数的坐标、却被要求“画成平面图”的 ${mode2d} 道：${mode2dIds.join('、')}`);
const sc0 = buildScene(['A = (0, 0)', 'B = (1, 0)'], {});
console.log(`说明里写“从 8 人里选 4 人，共 C(8,4) = 70 种”→ 毛病：${JSON.stringify(textClaimFlaws(sc0, { layout: '从 8 人里选 4 人，共 C(8,4) = 70 种', insight: '' }))}`);
for (const a of ['C：$3+2 i$', 'D：(1)(3)(4)', 'B：$\\frac{7}{3} \\pi a^{2}$', '$12 \\sqrt{3}$']) console.log(`答案「${a}」→ 取出的数：${JSON.stringify(numbersFromAnswer(a).map((n) => +n.v.toFixed(4)))}`);

// ---------- 4 App 的自查里是不是也有“组合数当成点”（leader 另查的） ----------
{
  const { textClaimIssues } = await import('../../../public/lib/selfcheck.js');
  const sc1 = buildScene(['A = (0, 0)', 'B = (1, 0)'], {});
  const iss = textClaimIssues(sc1, { layout: '从 8 人里选 4 人，共 C(8,4) = 70 种', insight: '' });
  console.log('\n## 4 App 的自查（public/lib/selfcheck.js）');
  console.log(`说明里写“从 8 人里选 4 人，共 C(8,4) = 70 种”→ 自查报：${JSON.stringify(iss.map((x) => x.message ?? x.text ?? x))}`);
}
