// 拼数据：把筛选出来的输出做成训练样本。做法和 train/practice/build-v5.mjs 一样（那份是第五版专用的，这里推广到任意一批，
// 不改它，也不引用它）：
//   - 去掉值为空、也没有别的命令引用的命令（两条直线的“第二个交点”之类），画面不变；
//   - 要改写的，按改写文件删、换命令，换说明字段（只能换 title、category、knowns、goal、layout、insight）；
//   - 每条都要过四项检查：JSON 往返后命令不变；现在的批改判对、没有图上的毛病；长度不超过输出格式的上限；
//     图里每个有名字的对象的值和清理前一样。
// 样本 = 微调时的提示词（ANALYZE_SYSTEM_TUNED）+ 题目 + 模型的输出。
import { parseAnalysis } from '../../../public/lib/pipeline.js';
import { buildScene } from '../../../public/lib/scene.js';
import { ANALYZE_SYSTEM_TUNED, analyzeUserText } from '../../../public/lib/prompts.js';
import { judge } from '../../practice/verify.mjs';
import { rng, shuffle } from '../../gen/util.js';

export const FIELDS = ['title', 'category', 'knowns', 'goal', 'layout', 'commands', 'insight'];
export const LIMIT = { title: 30, goal: 200, layout: 500, insight: 240 };

/** 值为空、名字没被别的命令引用（或者没有名字）的命令：什么也不画，去掉 */
export function dropEmpty(commands) {
  const sc = buildScene(commands, {});
  const dead = new Set();
  for (const o of sc.objects) {
    if (o.lineNo < 0 || (o.value !== null && o.value !== undefined)) continue;
    const named = !/^_/.test(o.name);
    const used = named && commands.some((c, i) => i !== o.lineNo && new RegExp(`(?<![A-Za-z0-9_'])${o.name.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}(?![A-Za-z0-9_'])`).test(c));
    if (!used) dead.add(o.lineNo);
  }
  return { commands: commands.filter((_, i) => !dead.has(i)), dropped: commands.filter((_, i) => dead.has(i)) };
}
// 图里每个有名字的对象的值（清理、改写前后要一样）
const sig = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' ? +x.toFixed(6) : typeof x === 'function' ? undefined : x));
const values = (commands) => Object.fromEntries(buildScene(commands, {}).objects.filter((o) => !/^_/.test(o.name)).map((o) => [o.name, sig(o.value)]));

/**
 * 做一条样本；过不了检查就抛错（错误信息说明是哪一项）。
 * @param {object} p 题目（question、answer…）
 * @param {object} row 练习输出的一行（output）
 * @param {object|null} patch 改写（{ set, drop?, replace? }），原样用时为 null
 * @returns {{ messages: object[], output: string, changes: string[] }}
 */
export function buildItem(p, row, patch = null) {
  const a = parseAnalysis(row.output);
  if (!a) throw new Error('输出不能解析');
  const before = values(a.commands);
  let commands = a.commands.slice();
  const changes = [];
  if (patch) {
    for (const d of patch.drop || []) {
      const i = commands.indexOf(d);
      if (i < 0) throw new Error(`要删的命令不在里面：${d}`);
      commands.splice(i, 1); changes.push(`删 ${d}`);
    }
    for (const [o, n] of Object.entries(patch.replace || {})) {
      const i = commands.indexOf(o);
      if (i < 0) throw new Error(`要换的命令不在里面：${o}`);
      commands[i] = n; changes.push(`换 ${o} → ${n}`);
    }
  }
  const cleaned = dropEmpty(commands);
  commands = cleaned.commands;
  for (const d of cleaned.dropped) changes.push(`删空命令 ${d}`);
  const out = Object.fromEntries(FIELDS.map((f) => [f, f === 'commands' ? commands : a[f]]));
  if (patch) for (const [f, v] of Object.entries(patch.set || {})) { if (!FIELDS.includes(f) || f === 'commands') throw new Error(`不能改 ${f}`); out[f] = v; changes.push(`改 ${f}`); }
  const raw = JSON.stringify(out);
  const back = parseAnalysis(raw);
  if (JSON.stringify(back.commands) !== JSON.stringify(commands)) throw new Error('JSON 往返后命令变了');
  const j = judge(p, raw);
  if (j.verdict !== 'correct' || (j.flaws || []).length) throw new Error(`批改 ${j.verdict} ${(j.flaws || []).join('；')}`);
  for (const [f, n] of Object.entries(LIMIT)) if (String(out[f] || '').length > n) throw new Error(`${f} 超长`);
  if (out.knowns.length > 10 || out.knowns.some((s) => s.length > 120) || commands.length > 60 || commands.some((c) => c.length > 160)) throw new Error('超长');
  const after = values(commands);
  for (const [name, v] of Object.entries(after)) if (before[name] !== v) throw new Error(`${name} 的值变了`);
  return {
    messages: [
      { role: 'system', content: ANALYZE_SYSTEM_TUNED },
      { role: 'user', content: analyzeUserText(p.question, '', false) },
      { role: 'assistant', content: raw },
    ],
    output: raw, changes,
  };
}

/** 训练集 = 基础数据（程序生成的题）+ 每条练习样本重复 repeat 次，整体按 seed 打乱；验证集沿用基础数据的 */
export function assemble({ baseTrain, baseValid, items, repeat = 2, seed = 5 }) {
  const practice = items.flatMap((x) => Array.from({ length: repeat }, () => JSON.stringify({ messages: x.messages })));
  return { train: shuffle(rng(seed), [...baseTrain, ...practice]), valid: baseValid, practice: practice.length };
}
