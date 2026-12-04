// C2 敏感度扫描（任务说明 C2 第 1 条“按敏感度分配位宽”的第一步）：每组张量单独降一档、其余不动，
// 用 tfcheck.swift（把一段文字整段喂入，比每个位置的第一名和输出分布）在校准输入（calib.mjs，不和 C1 的核对输入重叠）上和基准比。
//   node train/prune/scan.mjs <基准文件夹> [--only 组号,…] [--limit N] [--cpu] [--tag 名字]
// 基准文件夹：train/out/phone/<名>，里面 model.gguf（只删词表的）、mmproj.gguf（BF16 原样）、adapter.gguf（选定的那一版）。
// 每组在 train/out/phone/scan-tmp/ 里做候选：改的那一份是新文件，另外两份硬链接到基准；量完就删掉候选文件。
// 一档：文字层 6 位→5 位（Q6_K→Q5_K）、4 位→3 位（Q4_K→Q3_K）；看图部分 16 位→8 位（BF16→Q8_0）。
// 看图部分只影响识别，那几组只跑识别的校准输入；作图 LoRA 只影响带 LoRA 的请求，那几组只跑 lora 类。
// 结果：train/logs/prune/scan-<名字>.jsonl（每组一行）、scan-<名字>.md（表）；基准自己的整段喂入结果 tf-calib-<名字>.jsonl。
// --limit：每类只取前 N 条（试跑用）。--cpu：用处理器（试跑用，不占显卡）。--tag：结果文件用的名字（默认基准文件夹名）。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, LOGS, readJsonl } from './items.mjs';

const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
if (!argv[0] || argv[0].startsWith('--')) { console.error('用法：node train/prune/scan.mjs <基准文件夹> [--only 组号,…] [--limit N] [--cpu] [--tag 名字]'); process.exit(2); }
const baseDir = path.resolve(argv[0]);
const tag = opt('--tag') ?? path.basename(baseDir);
const only = opt('--only')?.split(',');
const limit = opt('--limit') ? Number(opt('--limit')) : null;
const cpu = argv.includes('--cpu');
const PY = path.join(ROOT, 'train', '.venv', 'bin', 'python');
const TMP = path.join(ROOT, 'train', 'out', 'phone', 'scan-tmp');
for (const f of ['model.gguf', 'mmproj.gguf', 'adapter.gguf']) if (!fs.existsSync(path.join(baseDir, f))) { console.error(`基准文件夹里没有 ${f}`); process.exit(2); }

const t = (re, to, from) => ['--set', `${re}=${to}`, '--from', from];
const GROUPS = [
  { id: 'embd', name: '词向量表 6→5 位', kind: 'text', args: ['--embd', 'q5_k'] },
  { id: 'down6', name: 'ffn_down（6 位的 12 层）6→5', kind: 'text', args: t('ffn_down\\.weight$', 'q5_k', 'q6_k') },
  { id: 'qkv6', name: 'attn_qkv（6 位的 10 层）6→5', kind: 'text', args: t('attn_qkv\\.weight$', 'q5_k', 'q6_k') },
  { id: 'v6', name: 'attn_v（6 位的 2 层）6→5', kind: 'text', args: t('attn_v\\.weight$', 'q5_k', 'q6_k') },
  { id: 'gate4', name: 'ffn_gate（24 层）4→3', kind: 'text', args: t('ffn_gate\\.weight$', 'q3_k', 'q4_k') },
  { id: 'up4', name: 'ffn_up（24 层）4→3', kind: 'text', args: t('ffn_up\\.weight$', 'q3_k', 'q4_k') },
  { id: 'down4', name: 'ffn_down（4 位的 12 层）4→3', kind: 'text', args: t('ffn_down\\.weight$', 'q3_k', 'q4_k') },
  { id: 'qkv4', name: 'attn_qkv（4 位的 8 层）4→3', kind: 'text', args: t('attn_qkv\\.weight$', 'q3_k', 'q4_k') },
  { id: 'agate4', name: 'attn_gate（18 层）4→3', kind: 'text', args: t('attn_gate\\.weight$', 'q3_k', 'q4_k') },
  { id: 'ssmout4', name: 'ssm_out（18 层）4→3', kind: 'text', args: t('ssm_out\\.weight$', 'q3_k', 'q4_k') },
  { id: 'q4', name: 'attn_q（6 层）4→3', kind: 'text', args: t('attn_q\\.weight$', 'q3_k', 'q4_k') },
  { id: 'out4', name: 'attn_output（6 层）4→3', kind: 'text', args: t('attn_output\\.weight$', 'q3_k', 'q4_k') },
  { id: 'kv4', name: 'attn_k、attn_v（4 位的 10 个）4→3', kind: 'text', args: t('attn_[kv]\\.weight$', 'q3_k', 'q4_k') },
  { id: 'vup', name: '看图 ffn_up（24 层）16→8', kind: 'vision', only: '^v\\.blk\\.\\d+\\.ffn_up\\.weight$' },
  { id: 'vdown', name: '看图 ffn_down（24 层）16→8', kind: 'vision', only: '^v\\.blk\\.\\d+\\.ffn_down\\.weight$' },
  { id: 'vqkv', name: '看图 attn_qkv（24 层）16→8', kind: 'vision', only: '^v\\.blk\\.\\d+\\.attn_qkv\\.weight$' },
  { id: 'vout', name: '看图 attn_out（24 层）16→8', kind: 'vision', only: '^v\\.blk\\.\\d+\\.attn_out\\.weight$' },
  { id: 'mm', name: '看图→文字的投影 mm（2 个）16→8', kind: 'vision', only: '^mm\\.\\d+\\.weight$' },
  { id: 'vall', name: '看图部分全部 16→8（12-01 的 q8，作对照）', kind: 'vision', only: null },
  // 同一组，量化时用重要性矩阵加权（C2 第 2 条）：和上面不带的比，看 KL 小多少
  { id: 'embd-i', name: '词向量表 6→5 位 + 重要性矩阵', kind: 'text', args: ['--embd', 'q5_k'], imat: true },
  { id: 'gate4-i', name: 'ffn_gate（24 层）4→3 + 重要性矩阵', kind: 'text', args: t('ffn_gate\\.weight$', 'q3_k', 'q4_k'), imat: true },
  { id: 'up4-i', name: 'ffn_up（24 层）4→3 + 重要性矩阵', kind: 'text', args: t('ffn_up\\.weight$', 'q3_k', 'q4_k'), imat: true },
  { id: 'down6-i', name: 'ffn_down（6 位的 12 层）6→5 + 重要性矩阵', kind: 'text', args: t('ffn_down\\.weight$', 'q5_k', 'q6_k'), imat: true },
  { id: 'aq8', name: '作图 LoRA 的 A 改 8 位', kind: 'adapter', args: ['--q8a'] },
  { id: 'ar12', name: '作图 LoRA 截到秩 12', kind: 'adapter', args: ['--rank', '12'] },
  { id: 'ar8', name: '作图 LoRA 截到秩 8', kind: 'adapter', args: ['--rank', '8'] },
].filter((g) => !only || only.includes(g.id));

const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1 << 26 });
  return { ok: r.status === 0, out: (r.stdout || '') + (r.stderr || '') };
};
const tfArgs = cpu ? ['--cpu'] : [];
const tfEnv = cpu ? { SHUXING_THREADS: '4' } : {};

// 校准输入：全部、只有识别；--limit 时每类取前 N 条
const calibAll = readJsonl(path.join(LOGS, 'calib.jsonl'));
const pick = (rows) => {
  if (!limit) return rows;
  const seen = {};
  return rows.filter((r) => { const c = r.id.split(':')[0]; seen[c] = (seen[c] ?? 0) + 1; return seen[c] <= limit; });
};
const calibText = path.join(LOGS, `calib-${tag}-text.jsonl`), calibOcr = path.join(LOGS, `calib-${tag}-ocr.jsonl`), calibLora = path.join(LOGS, `calib-${tag}-lora.jsonl`);
fs.writeFileSync(calibText, pick(calibAll).map((r) => JSON.stringify(r)).join('\n') + '\n');
fs.writeFileSync(calibOcr, pick(calibAll.filter((r) => r.id.startsWith('ocr:'))).map((r) => JSON.stringify(r)).join('\n') + '\n');
fs.writeFileSync(calibLora, pick(calibAll.filter((r) => r.id.startsWith('lora:'))).map((r) => JSON.stringify(r)).join('\n') + '\n');
const calibFor = { text: calibText, vision: calibOcr, adapter: calibLora };
const fileFor = { text: 'model.gguf', vision: 'mmproj.gguf', adapter: 'adapter.gguf' };

// 基准自己的结果（每个位置的第一名、前 16 名的对数概率）
const baseTf = path.join(LOGS, `tf-calib-${tag}.jsonl`);
if (!fs.existsSync(baseTf)) {
  const r = run('sh', [path.join(ROOT, 'train/prune/tfcheck.sh'), baseDir, calibText, baseTf, ...tfArgs], tfEnv);
  console.log(`基准：${r.out.trim().split('\n').filter((l) => /条，/.test(l)).join(' ')}`);
  if (!r.ok) { console.error(r.out.slice(-800)); process.exit(1); }
}

// 重要性矩阵：用另一批输入（calib-imatrix.jsonl，不和上面量效果的输入重叠）收集；单独跑一遍，
// 因为收集时要在每个矩阵乘法后回调，图会被切开，计算结果可能和不回调时有细微差别，不能拿来当基准。
const imatrix = path.join(LOGS, `imatrix-${tag}.json`);
if (GROUPS.some((g) => g.imat) && !fs.existsSync(imatrix)) {
  const src = path.join(LOGS, 'calib-imatrix.jsonl');
  const tmpIn = path.join(LOGS, `calib-${tag}-imatrix.jsonl`);
  fs.writeFileSync(tmpIn, pick(readJsonl(src)).map((r) => JSON.stringify(r)).join('\n') + '\n');
  const r = run('sh', [path.join(ROOT, 'train/prune/tfcheck.sh'), baseDir, tmpIn, path.join(LOGS, `tf-imatrix-${tag}.jsonl`), '--imatrix', imatrix, ...tfArgs], tfEnv);
  console.log(`重要性矩阵：${r.out.trim().split('\n').filter((l) => /重要性矩阵|条，/.test(l)).join(' ')}`);
  if (!r.ok || !fs.existsSync(imatrix)) { console.error(r.out.slice(-800)); process.exit(1); }
}

const outJsonl = path.join(LOGS, `scan-${tag}.jsonl`);
const done = fs.existsSync(outJsonl) ? new Set(readJsonl(outJsonl).map((r) => r.id)) : new Set();
const size = (f) => fs.statSync(f).size;
for (const g of GROUPS) {
  if (done.has(g.id)) { console.log(`${g.id} 已经量过，跳过`); continue; }
  const t0 = Date.now();
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(TMP, { recursive: true });
  const file = fileFor[g.kind];
  const src = path.join(baseDir, file), dst = path.join(TMP, file);
  const built = g.kind === 'text' ? run(PY, [path.join(ROOT, 'train/prune/make_candidate.py'), src, dst, ...g.args, ...(g.imat ? ['--imatrix', imatrix] : [])])
    : g.kind === 'vision' ? run(PY, [path.join(ROOT, 'train/prune/mmproj_q8.py'), src, dst, ...(g.only ? ['--only', g.only] : [])])
    : run(PY, [path.join(ROOT, 'train/prune/adapter_variant.py'), src, dst, ...g.args]);
  for (const f of Object.values(fileFor)) if (f !== file) fs.linkSync(path.join(baseDir, f), path.join(TMP, f)); // 没改的两份：硬链接
  if (!built.ok) { console.error(`${g.id} 候选没做成：\n${built.out.slice(-800)}`); process.exit(1); }
  const savedMB = (size(path.join(baseDir, file)) - size(path.join(TMP, file))) / 1e6;
  const out = path.join(LOGS, `tf-scan-${tag}-${g.id}.jsonl`);
  const r = run('sh', [path.join(ROOT, 'train/prune/tfcheck.sh'), TMP, calibFor[g.kind], out, '--ref', baseTf, ...tfArgs], tfEnv);
  if (!r.ok) { console.error(`${g.id} 量的时候出错：\n${r.out.slice(-800)}`); process.exit(1); }
  const classes = {};
  for (const x of readJsonl(out)) {
    const c = x.id.split(':')[0];
    const s = (classes[c] ??= { items: 0, flipped: 0, flips: 0, positions: 0, klSum: 0 });
    s.items++; s.flipped += x.flips > 0 ? 1 : 0; s.flips += x.flips; s.positions += x.n; s.klSum += x.klMean * x.n;
  }
  for (const s of Object.values(classes)) { s.kl = s.klSum / s.positions; delete s.klSum; }
  const rec = { id: g.id, name: g.name, kind: g.kind, savedMB: Math.round(savedMB * 10) / 10, classes, seconds: Math.round((Date.now() - t0) / 1000) };
  fs.appendFileSync(outJsonl, JSON.stringify(rec) + '\n');
  const desc = Object.entries(classes).map(([c, s]) => `${c} ${s.flipped}/${s.items} 条变（${s.flips}/${s.positions} 个位置），KL ${s.kl.toFixed(5)}`).join('；');
  console.log(`${g.id}（${g.name}）省 ${rec.savedMB} MB：${desc}，${rec.seconds} 秒`);
  fs.rmSync(TMP, { recursive: true, force: true });
}

// 表：按“每省 1 MB 带来的平均 KL”从小到大排（越小越值得先降）
const rows = readJsonl(outJsonl);
const cell = (s) => (s ? `${s.flipped}/${s.items}（${s.flips}/${s.positions}）、${s.kl.toFixed(5)}` : '—');
const klOf = (r) => { const v = Object.values(r.classes); const n = v.reduce((a, s) => a + s.positions, 0); return v.reduce((a, s) => a + s.kl * s.positions, 0) / n; };
const lines = [
  `# 敏感度扫描：${tag}（${new Date().toLocaleString('zh-CN', { hour12: false }).slice(0, 16)}）`, '',
  '每组单独降一档，其余逐字节不变。每格：第一名变了的条数/条数（变了的位置/位置数）、平均 KL。校准输入见 train/prune/calib.mjs，不和 C1 核对输入重叠。', '',
  '| 组 | 省 MB | 作图（带 LoRA） | 原模型（不带 LoRA） | 识别 | 平均 KL ÷ 省 MB |', '|---|---:|---|---|---|---:|',
  ...rows.slice().sort((a, b) => klOf(a) / a.savedMB - klOf(b) / b.savedMB)
    .map((r) => `| ${r.name} | ${r.savedMB} | ${cell(r.classes.lora)} | ${cell(r.classes.base)} | ${cell(r.classes.ocr)} | ${(klOf(r) / r.savedMB * 1e3).toFixed(4)}‰ |`),
];
fs.writeFileSync(path.join(LOGS, `scan-${tag}.md`), lines.join('\n') + '\n');
console.log(`表 → ${path.relative(ROOT, path.join(LOGS, `scan-${tag}.md`))}`);
