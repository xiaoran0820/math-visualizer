// 筛选：哪些输出可以直接拿去训练、哪些说明改写后能用、哪些要先排队给人核对。
// 不看是谁做的（2B 自己的练习、以后老师模型的输出都行），只要特征文件（features.mjs 的输出）和人工结论的格式一样。
//
// 每道题最多出一条训练样本，按这个顺序找：
//   1. 人工核对为对的一遍 → 原样用；
//   2. 人工核对为“图和答案都对、只错在说明”的（在这一批的 text-only 清单里）、而且已经写好改写的一遍 → 改写后用；
//      改写是对着某一批里某一遍的原文写的，只认清单里的那一遍：别的批次里题号、第几遍碰巧相同的输出不套用（套上去会把
//      为另一段输出写的说明换进来）。
//   3. 都没有：自动批改（verify.mjs 的 judge：答案核对 + 8 类图上的毛病 + {…} 没算出来）判对、还没人看过的 → 排进人工核对的队；
//      一道题只排一遍，先排和别的几遍一致的多的（自洽，见 keynums.mjs）。
// 没有标准答案的题，judge 判不出“对”，一律不排队：分析二量过，没有答案时“流程停手 + 自查干净 + 几遍一致”选出来的
// 至少一半以上其实不对，不能当训练数据的来源（docs/self-evolve.md）。
import { keyOf } from './data.mjs';

const which = (f) => `${f.kind}#${f.k}`;

/**
 * @param {object[]} feats 特征（按练习文件里的顺序）
 * @param {object} o
 * @param {Map} [o.verdicts] 人工结论 keyOf → { ok, cat }
 * @param {object[]} [o.rewrites] 说明改写（rewrite-67.mjs 的格式：{ id, which, set, drop?, replace? }）
 * @param {{ id: string, which: string }[]} [o.textOnly] 这一批里人工核对为“只错在说明”的（有改写的改写后用，没有的排进改写的队）
 * @param {Map} [o.agreeOf] 自洽：keyOf → { n }
 */
export function select(feats, { verdicts = new Map(), rewrites = [], textOnly = [], agreeOf = new Map() } = {}) {
  const K = (f) => keyOf(f.id, f.kind, f.k);
  const listed = new Set(textOnly.map((t) => `${t.id}|${t.which}`));
  const rw = new Set(rewrites.map((p) => `${p.id}|${p.which}`).filter((k) => listed.has(k)));
  const ignoredRewrites = rewrites.map((p) => `${p.id}|${p.which}`).filter((k) => !listed.has(k));
  const byId = new Map();
  for (const f of feats) { if (!byId.has(f.id)) byId.set(f.id, []); byId.get(f.id).push(f); }
  const train = [], reviewQueue = [], rewriteQueue = [];
  for (const [id, fs] of byId) {
    const ok = fs.find((f) => verdicts.get(K(f))?.ok);
    if (ok) { train.push({ id, which: which(ok), how: 'as-is' }); continue; }
    const re = fs.find((f) => rw.has(`${id}|${which(f)}`));
    if (re) { train.push({ id, which: which(re), how: 'rewrite' }); continue; }
    const t = textOnly.find((x) => x.id === id && !rw.has(`${x.id}|${x.which}`));
    if (t) { rewriteQueue.push({ id, which: t.which }); continue; }
    const cand = fs.filter((f) => f.judge === 'correct' && !verdicts.has(K(f)));
    if (!cand.length) continue;
    const ag = (f) => agreeOf.get(K(f))?.n ?? 0;
    const sorted = cand.slice().sort((a, b) => ag(b) - ag(a)); // 一致数相同的保持练习文件里的顺序
    reviewQueue.push({ id, which: which(sorted[0]), agree: ag(sorted[0]), others: sorted.slice(1).map(which) });
  }
  const reviewed = new Set([...verdicts.values()].map((v) => v.id));
  return {
    train, reviewQueue, rewriteQueue,
    stats: {
      problems: byId.size, attempts: feats.length, reviewedProblems: [...byId.keys()].filter((id) => reviewed.has(id)).length,
      train: train.length, asIs: train.filter((x) => x.how === 'as-is').length, rewrite: train.filter((x) => x.how === 'rewrite').length,
      reviewQueue: reviewQueue.length, rewriteQueue: rewriteQueue.length, ignoredRewrites: ignoredRewrites.length,
      judgedCorrect: feats.filter((f) => f.judge === 'correct').length,
      judgedCorrectUnreviewed: feats.filter((f) => f.judge === 'correct' && !verdicts.has(K(f))).length,
    },
  };
}
