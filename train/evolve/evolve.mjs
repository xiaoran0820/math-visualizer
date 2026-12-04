// 进化流程：练习 → 自动批改 → 筛选 → 人工核对 → 拼数据 → 数据卡 → 训练 → 闸门 → 采用（docs/self-evolve.md 5.1）。
// 阶段一只能空跑（--dry-run）：不调用模型、不训练、不往 train/data/ 写东西；用已有的练习输出、人工结论和评测结果，
// 把每一步的判断走一遍，记录写进 train/evolve/runs/<编号>/（evolve.json、selection.json、review-queue.jsonl、build.json、datacard.md、gate.json）。
// 记录里只有题号、哪一遍和数字，没有题目原文和模型输出；但题号能对回练习题（不公开），不要对外发布。
//
//   node train/evolve/evolve.mjs --dry-run
//     [--attempts <练习输出.jsonl>] [--verdicts <人工结论.jsonl>] [--rewrites <改写.mjs>] [--text-only <只错在说明.tsv>]
//     [--compare-v5]                                   拼出来的数据和第五版逐条比（默认：用 12-01 练习时打开）
//     [--base-data <原有数据目录>] [--datacard-reasons <原因.json>]   数据卡（默认原有数据是 train/data/mlx-v3）
//     [--dev-base <开发集结果.json> --dev-new <…>] [--exam2-base <过去问第二组结果.json> --exam2-new <…>]
//     [--holdout-base <保留集结果.md> --holdout-new <…> --holdout-model-base <模型名> --holdout-model-new <模型名>]
// 闸门：12-01 正式练习拼出的数据就是第五版的（第 5 步逐行比过），默认用任务一衡量第三版、第五版的真结果（lib/gate.mjs 的 V3_V5）；
// 别的批次要先训练、评测出新版本，给全闸门参数才走，不给就记“没做”。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import * as V from '../practice/verify.mjs';
import { ROOT, BASE, PRACTICE, jsonl, writeJsonl, rel, keyOf, loadProblems, loadAttempts, loadVerdicts, attemptsFile, verdictsFile, problemCache } from './lib/data.mjs';
import { attemptFeatures, selfFlags } from './lib/features.mjs';
import { agreementCounts } from './lib/keynums.mjs';
import { select } from './lib/select.mjs';
import { buildItem, assemble } from './lib/build.mjs';
import { readDev, readSummary, compareDev, decide, V3_V5 } from './lib/gate.mjs';
import { EXAM_SETS } from '../../eval/exam-sets.js';

const argv = process.argv.slice(2);
const has = (k) => argv.includes(`--${k}`);
const arg = (k, d) => (has(k) ? argv[argv.indexOf(`--${k}`) + 1] : d);
if (!has('dry-run')) {
  console.error('阶段一只能空跑：加 --dry-run。真的训练、换模型要等 leader 通知“冻结解除、显卡可用”，而且训练由 leader 和用户定。');
  process.exit(2);
}
const aFile = path.resolve(arg('attempts', attemptsFile()));
const base = path.basename(aFile, '.jsonl');
const vFile = path.resolve(arg('verdicts', verdictsFile(base)));
// 说明改写是对着某一批输出逐遍写的：默认只有 12-01 正式练习用 rewrite-67.mjs，别的批次（新练习、老师模型）要自己给 --rewrites，
// 而且只套用到这一批 text-only 清单里的那几遍（lib/select.mjs）
const rwArg = arg('rewrites', base === BASE ? path.join(PRACTICE, 'review', 'rewrite-67.mjs') : '');
const rwFile = rwArg ? path.resolve(rwArg) : null;
const toFile = path.resolve(arg('text-only', path.join(PRACTICE, 'review', `${base}.text-only.tsv`)));
const compareV5 = has('compare-v5') || base === BASE;
const R = (p) => path.join(ROOT, p);
const gateDef = base === BASE ? V3_V5 : {};
const gateArgs = {
  devBase: arg('dev-base', gateDef.devBase), devNew: arg('dev-new', gateDef.devNew),
  exam2Base: arg('exam2-base', gateDef.exam2Base), exam2New: arg('exam2-new', gateDef.exam2New),
  holdoutBase: arg('holdout-base', gateDef.holdoutBase), holdoutNew: arg('holdout-new', gateDef.holdoutNew),
  holdoutModelBase: arg('holdout-model-base', gateDef.modelBase), holdoutModelNew: arg('holdout-model-new', gateDef.modelNew),
};
const gateReady = Object.values(gateArgs).every(Boolean);

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
let runId = `dry-${stamp}`;
for (let i = 2; fs.existsSync(path.join(ROOT, 'train', 'evolve', 'runs', runId)); i++) runId = `dry-${stamp}-${i}`; // 同一秒里跑两次不互相覆盖
const runDir = path.join(ROOT, 'train', 'evolve', 'runs', runId);
fs.mkdirSync(runDir, { recursive: true });
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
const lines = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim());
const NO = { 练习: '1', 自动批改: '2', 筛选: '3', 人工核对: '4', 拼数据: '5', 数据卡: '5′', 训练: '6', 闸门: '7', 采用: '8' }; // 和 docs/self-evolve.md 5.1 的表一样
const steps = [];
const step = (name, rec) => {
  steps.push({ no: NO[name], step: name, ...rec });
  const flag = rec.needsHuman ? '【要人】' : rec.done === false ? '【没做】' : '';
  console.log(`${NO[name]}. ${name}${flag}：${rec.summary}`);
};

// 1. 练习
const rows = loadAttempts(aFile);
step('练习', { done: false, summary: `空跑，用已有的练习输出 ${rel(aFile)}（${rows.length} 遍，${new Set(rows.map((r) => r.id)).size} 道题）`, input: rel(aFile), sha256: sha(aFile), attempts: rows.length });

// 2. 自动批改：答案核对 + 8 类图上的毛病（含不依赖答案的 7 类自查）+ 自洽
const featFile = path.join(ROOT, 'train', 'evolve', 'runs', base, 'features.jsonl');
const cached = fs.existsSync(featFile);
let feats;
if (cached) feats = jsonl(featFile);
else {
  const problems = loadProblems(), verdicts = loadVerdicts(vFile);
  feats = rows.map((r) => {
    const p = problems.get(r.id);
    if (!p) throw new Error(`练习题里没有 ${r.id}`);
    if (p.split !== 'train') throw new Error(`${r.id} 不是练习题（split = ${p.split}）`);
    return attemptFeatures(p, r, verdicts);
  });
  writeJsonl(featFile, feats);
}
if (feats.length !== rows.length) throw new Error(`特征文件 ${rel(featFile)} 有 ${feats.length} 遍，练习输出有 ${rows.length} 遍：重新跑 features.mjs`);
// 特征文件是缓存，里面的判定是当时的批改给的。批改（train/practice/verify.mjs）换过以后，第 3 步会按旧判定挑题，
// 第 5′ 步数据卡的 --rejudge 却按现在的批改数，两边对不上（leader 第 19 条要两边一致）。
// 所以用缓存时拿现在的批改逐遍重判（和 lib/features.mjs 的判法一样），有一遍和缓存不一样就停，先重算特征。
if (cached) {
  const probs = loadProblems();
  const now = (r) => {
    if (r.error) return 'error';
    const p = probs.get(r.id);
    try { return V.judge(p, r.output, problemCache(p)).verdict; } catch { return 'judge-error'; }
  };
  const stale = feats.filter((f, i) => f.id !== rows[i].id || f.kind !== rows[i].kind || f.k !== rows[i].k || f.judge !== now(rows[i])).length;
  if (stale) fs.rmdirSync(runDir); // 这时记录目录还是空的（第 1、2 步不写文件），停之前删掉，不留空目录
  if (stale) throw new Error(`特征文件 ${rel(featFile)} 里有 ${stale} 遍的判定和现在的批改（train/practice/verify.mjs）不一样，是批改换过以后没重算：`
    + `先跑 node train/evolve/features.mjs --attempts ${rel(aFile)} --verdicts ${rel(vFile)}，再空跑`);
}
const K = (f) => keyOf(f.id, f.kind, f.k);
const agreeOf = agreementCounts(feats, K);
const judged = feats.reduce((acc, f) => { acc[f.judge] = (acc[f.judge] || 0) + 1; return acc; }, {});
step('自动批改', {
  summary: `判对 ${judged.correct || 0} 遍；自查（不依赖答案）报出问题的 ${feats.filter((f) => selfFlags(f).any).length} 遍；特征 ${rel(featFile)}`,
  features: rel(featFile), judge: judged, selfFlagged: feats.filter((f) => selfFlags(f).any).length,
});

// 3. 筛选
const verdicts = loadVerdicts(vFile);
const rewrites = rwFile && fs.existsSync(rwFile) ? (await import(rwFile)).default : [];
const textOnly = fs.existsSync(toFile) ? fs.readFileSync(toFile, 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => { const [id, which] = l.split('\t'); return { id, which }; }) : [];
const sel = select(feats, { verdicts, rewrites, textOnly, agreeOf });
fs.writeFileSync(path.join(runDir, 'selection.json'), JSON.stringify({ stats: sel.stats, train: sel.train, rewriteQueue: sel.rewriteQueue }, null, 2) + '\n');
writeJsonl(path.join(runDir, 'review-queue.jsonl'), sel.reviewQueue);
step('筛选', {
  summary: `可以用 ${sel.stats.train} 道（原样 ${sel.stats.asIs}、改写说明 ${sel.stats.rewrite}）；排队等人工核对 ${sel.stats.reviewQueue} 道；等改写说明 ${sel.stats.rewriteQueue} 道` +
    (sel.stats.ignoredRewrites ? `；改写文件里有 ${sel.stats.ignoredRewrites} 条不在这一批的 text-only 清单里，没有套用` : ''),
  rewrites: rwFile ? rel(rwFile) : null, textOnlyList: fs.existsSync(toFile) ? rel(toFile) : null,
  ...sel.stats,
});

// 4. 人工核对
step('人工核对', {
  needsHuman: true,
  summary: `队里 ${sel.stats.reviewQueue} 道，每道看一遍图和说明（${rel(path.join(runDir, 'review-queue.jsonl'))}）。按 12-01 的经验，自动批改判对的第一遍只有约 35% 真对（分析二），所以这一步离不开人。空跑沿用已有的 ${verdicts.size} 条人工结论`,
  verdicts: rel(vFile), existing: verdicts.size,
});

// 5. 拼数据
const problems = loadProblems();
const rowOf = new Map(rows.map((r) => [`${r.id}|${r.kind}#${r.k}`, r]));
const patchOf = new Map(rewrites.map((p) => [`${p.id}|${p.which}`, p]));
const built = [], failed = [];
for (const t of sel.train) {
  try {
    const b = buildItem(problems.get(t.id), rowOf.get(`${t.id}|${t.which}`), t.how === 'rewrite' ? patchOf.get(`${t.id}|${t.which}`) : null);
    built.push({ ...t, ...b });
  } catch (e) { failed.push({ ...t, error: e.message }); }
}
const buildRec = { items: built.length, failed, changed: built.filter((b) => b.changes.length).length };
if (compareV5) {
  // 和第五版比：145 道的题号、哪一遍、原样还是改写、输出全文逐条一样；训练集打乱后的每一行也一样
  const v5 = jsonl(path.join(PRACTICE, 'v5-items.jsonl'));
  const mine = new Map(built.map((b) => [b.id, b]));
  const diff = v5.filter((x) => { const b = mine.get(x.id); return !b || b.which !== x.which || (b.how === 'rewrite') !== x.rewritten || b.output !== x.output; }).map((x) => x.id);
  const extra = built.filter((b) => !v5.some((x) => x.id === b.id)).map((b) => b.id);
  const v5dir = R('train/data/mlx-v5'), meta = JSON.parse(fs.readFileSync(path.join(v5dir, 'meta.json'), 'utf8'));
  const order = new Map(v5.map((x, i) => [x.id, i])); // build-v5 的顺序：先 78 道原样，后 67 道改写
  const items = built.slice().sort((a, b) => order.get(a.id) - order.get(b.id));
  const asm = assemble({ baseTrain: lines(R('train/data/mlx-v3/train.jsonl')), baseValid: lines(R('train/data/mlx-v3/valid.jsonl')), items, repeat: meta.repeat, seed: meta.seed });
  const v5train = lines(path.join(v5dir, 'train.jsonl'));
  buildRec.v5 = {
    items: v5.length, sameItems: v5.length - diff.length, differentItems: diff, extraItems: extra,
    trainLines: v5train.length, sameTrainFile: asm.train.length === v5train.length && asm.train.every((l, i) => l === v5train[i]),
  };
}
fs.writeFileSync(path.join(runDir, 'build.json'), JSON.stringify({ ...buildRec, list: built.map(({ id, which, how, changes }) => ({ id, which, how, changes })) }, null, 2) + '\n');
step('拼数据', {
  summary: `做成 ${built.length} 条，检查没过的 ${failed.length} 条` + (buildRec.v5 ? `；和第五版比：${buildRec.v5.sameItems}/${buildRec.v5.items} 条输出全文一样，训练集文件${buildRec.v5.sameTrainFile ? '逐行一样' : '不一样'}` : '') + '（空跑不写 train/data/）',
  ...buildRec, list: undefined,
});

// 5′. 数据卡（leader 12-03 19:27 第 16 条；表由任务一的 train/datacard.mjs 出）：新加的数据按“来源 × 答法”和原有数据比，
//     挑题用的批改判不了哪些答法。占比是 0 或少一半以上的格要写原因，没写就不能训练。
//     datacard.mjs 读数据目录：拼好的训练数据全文只写进 train/ 以外的临时目录，用完删掉；runs/ 里只留卡（只有行数和占比）。
//     加 --rejudge（leader 12-03 20:14 第 19 条）：卡的第 3 节用现在的批改重判练习记录，和第 2 步（挑题用的）是同一份批改；
//     不加就用练习记录里存的、记录生成时的判定。
//     这一批没拼出新数据时不出卡（不会训练；出了每种答法都是“是 0”，没有意义）。
function dataCard() {
  const baseData = path.resolve(arg('base-data', R('train/data/mlx-v3')));
  const cardAsm = assemble({ baseTrain: lines(path.join(baseData, 'train.jsonl')), baseValid: lines(path.join(baseData, 'valid.jsonl')), items: built });
  const cardFile = path.join(runDir, 'datacard.md');
  const reasonsArg = arg('datacard-reasons', null);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'evolve-datacard-'));
  let card;
  try {
    fs.writeFileSync(path.join(tmp, 'train.jsonl'), cardAsm.train.join('\n') + '\n');
    fs.writeFileSync(path.join(tmp, 'valid.jsonl'), cardAsm.valid.join('\n') + '\n');
    writeJsonl(path.join(tmp, 'sources.jsonl'), built.map((b) => ({ id: b.id, source: problems.get(b.id).source, output: b.output })));
    card = spawnSync(process.execPath, [R('train/datacard.mjs'), rel(baseData), tmp, '--sources', path.join(tmp, 'sources.jsonl'), '--attempts', rel(aFile), '--rejudge', '--out', rel(cardFile),
      ...(reasonsArg ? ['--reasons', path.resolve(reasonsArg)] : [])], { cwd: ROOT, encoding: 'utf8' });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const cardNums = /要写原因的格 (\d+)，没写的 (\d+)/.exec(card.stdout || '');
  if (card.status > 1 || !cardNums || !fs.existsSync(cardFile)) throw new Error(`数据卡没出来（退出码 ${card.status}）：${(card.stderr || card.stdout || '').trim().slice(0, 400)}`);
  // 卡里写的新数据目录是临时目录，已经删了：换成说明
  const tmpLabel = `（空跑拼出的数据：${rel(baseData)} + 这一批 ${built.length} 道 × 2，临时目录用完已删）`;
  fs.writeFileSync(cardFile, fs.readFileSync(cardFile, 'utf8').split(path.relative(ROOT, tmp)).join(tmpLabel).split(tmp).join(tmpLabel));
  const [flags, missing] = [Number(cardNums[1]), Number(cardNums[2])];
  return {
    needsHuman: true,
    summary: `${rel(cardFile)}：新加 ${cardAsm.practice} 行，和 ${rel(baseData)} 比，要写原因的格 ${flags}，没写的 ${missing}` +
      (missing ? '；没写完不能训练，流程停在这里' : flags ? '；原因都写了，leader 看过才训' : '；leader 看过才训'),
    card: rel(cardFile), baseData: rel(baseData), added: cardAsm.practice, flags, missing, reasons: reasonsArg ? rel(path.resolve(reasonsArg)) : null,
  };
}
step('数据卡', built.length ? dataCard() : { done: false, summary: '没出：这一批没有拼出新数据，不会训练' });

// 6. 训练
step('训练', { done: false, summary: '不做：下一版什么时候训练、用哪些数据由 leader 和用户定，显卡归任务一（docs/team/README.md）。更新的单位是 adapter.gguf（约 31 MB）' });

// 7. 闸门（12-01 正式练习：第五版就是这批数据训出来的，用真的第三版 → 第五版结果）
if (!gateReady) {
  step('闸门', { done: false, summary: '没做：这一批要先训练出新版本、跑完开发集、过去问第二组、保留集的评测，再给 --dev-base 等 6 个结果文件和两个模型名' });
} else {
  const exam2DevIds = new Set(EXAM_SETS['exam2-dev'].map((p) => p.id)); // 过去问第二组整组跑时，只留开发集的行
  const load = (f) => readDev(path.resolve(ROOT, f), { exam2DevIds });
  const dev = [compareDev(load(gateArgs.devBase), load(gateArgs.devNew)), compareDev(load(gateArgs.exam2Base), load(gateArgs.exam2New))];
  for (const d of dev) if (d.baseModel !== gateArgs.holdoutModelBase || d.candModel !== gateArgs.holdoutModelNew) throw new Error(`${d.set} 的模型对不上：${d.baseModel} / ${d.candModel}`);
  const holdout = [{ base: readSummary(path.resolve(ROOT, gateArgs.holdoutBase), gateArgs.holdoutModelBase), cand: readSummary(path.resolve(ROOT, gateArgs.holdoutNew), gateArgs.holdoutModelNew) }];
  const verdict = decide({ dev, holdout });
  fs.writeFileSync(path.join(runDir, 'gate.json'), JSON.stringify({ inputs: Object.fromEntries(Object.entries(gateArgs).map(([k, v]) => [k, /\.(json|md)$/.test(v) ? rel(path.resolve(ROOT, v)) : v])), dev, holdout, verdict }, null, 2) + '\n');
  step('闸门', {
    summary: `${gateArgs.holdoutModelBase} → ${gateArgs.holdoutModelNew}：${dev.map((d) => `${d.set} ${d.base}/${d.n} → ${d.cand}/${d.n}`).join('，')}，保留集 ${holdout[0].base.correct}/${holdout[0].base.n} → ${holdout[0].cand.correct}/${holdout[0].cand.n}：` +
      `${verdict.pass ? '通过' : '不通过（' + verdict.reasons.join('；') + '）'}${verdict.review.length ? `；要人看 ${verdict.review.length} 题` : ''}`,
    pass: verdict.pass, reasons: verdict.reasons, review: verdict.review,
  });
}

// 8. 采用
step('采用', { needsHuman: true, summary: '过了闸门也只是“可以提议”：换手机上的 adapter.gguf 要用户点头；旧的留着，能换回去。空跑不做' });

fs.writeFileSync(path.join(runDir, 'evolve.json'), JSON.stringify({ runId, dryRun: true, at: new Date().toISOString(), attempts: rel(aFile), steps }, null, 2) + '\n');
console.log(`记录：${rel(runDir)}/`);
