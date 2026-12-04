// 第一个窗口落地前的证明（docs/team/README.md 18:40 第 13 条）：副本里改过的文件，开关关着时，
// 输出和发给模型的内容都和线上一字不差。拿副本（默认 ../.staging/任务二）和线上逐条比：
//   1. 流程：12-01 练习已有的输出当成模型的回答（每道题第 1～3 次生成用直接作答的第 1～3 遍，修正用第 4 遍），
//      新旧两版 runPipeline 各跑 baseline、verified、best3，再加 best3 下“第 1 / 2 / 3 次调用出错”的接口（走出错的分支）。
//      比发给模型的内容（analyze、repair 的请求）、过程里的事件（去掉用时）、attempts（去掉用时和速度）、
//      最后结果（最好一版的命令、核对结果、来源、题意分析、图形指纹）。时间预算放到很大，免得机器快慢影响结果。
//   2. 条件提取：练过的题（train、不含预留题）、开发集、过去问第二组开发集（评测存下的识别文字，按评测的办法清理），
//      新版不传选项、传 { stripChoices: false } 都要和旧版一样；另数打开 stripChoices 以后变了多少（只出汇总数）。
//   3. 自查：副本的 public/lib/selfcheck.js 和线上的 train/evolve/selfcheck.js，在 12-01 全部 5,258 遍输出上逐条比。
//   4. 设置、文字表、sw.js：流程的默认值和旧的三种流程不变；旧的键一个不少、值一字不差，新加的只有 selfcheck.*；
//      sw.js 去掉新加的那一项以后和线上一样。
//   5. 发给模型的完整内容（leader 19:20 补的要求）：第 1 项里每一次请求（第一次生成、重新生成、修正），
//      新旧两版各自送进真的服务端（src/app.js，经 api.js 走本机 HTTP，和评测一样）和真的手机端客户端（api-device.js），
//      抓下交给模型的全部参数（系统提示词、用户提示词、输出格式、温度、长度上限），逐字节比。模型的位置换成只记参数的假的，不跑模型。
// 不跑模型，不改任何文件，只在 train/evolve/runs/ 下写一份汇总。第 5 项在本机 127.0.0.1 上临时起两个服务，跑完关掉。
// 不一样的逐条列出来，并以非零状态退出。
//   node train/evolve/window1.mjs [--staging <副本目录>] [--limit <题数>]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { ROOT, rel, loadProblems, loadAttempts, evaluateOutput } from './lib/data.mjs';
import * as onlineSelf from './selfcheck.js';

const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const STAGING = path.resolve(arg('staging', path.join(ROOT, '..', '.staging', '任务二')));
const LIMIT = Number(arg('limit', 0)) || Infinity;
const CHUNK = 23; // 假模型每次吐出的字数（两版一样；比 60 小，让“发现重复就停”的检查在中途触发）
const MODEL = 'shuxing-2b-v3'; // 和评测一样把模型名传给流程；服务端、手机端按它选微调用的短系统提示

const online = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const staged = (p) => import(pathToFileURL(path.join(STAGING, p)).href);
const [oldP, newP, oldC, newC, newSelf, oldI, newI, prompts] = await Promise.all([
  online('public/lib/pipeline.js'), staged('public/lib/pipeline.js'),
  online('public/lib/constraints.js'), staged('public/lib/constraints.js'),
  staged('public/lib/selfcheck.js'),
  online('public/lib/i18n.js'), staged('public/lib/i18n.js'),
  online('public/lib/prompts.js'),
]);

// ---------- 比较用的序列化：键排序、函数和循环引用不展开、NaN / -0 / 正则照原样 ----------
function stable(v, stack = []) {
  if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
  if (typeof v === 'function') return '"[fn]"';
  if (typeof v === 'undefined') return '"[undef]"';
  if (typeof v === 'bigint') return `"${v}n"`;
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (v instanceof RegExp) return JSON.stringify(String(v));
  if (stack.includes(v)) return '"[cycle]"';
  stack.push(v);
  let out;
  if (Array.isArray(v)) out = `[${v.map((x) => stable(x, stack)).join(',')}]`;
  else if (v instanceof Map) out = `{"[map]":${stable([...v.entries()], stack)}}`;
  else if (v instanceof Set) out = `{"[set]":${stable([...v], stack)}}`;
  else out = `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k], stack)}`).join(',')}}`;
  stack.pop();
  return out;
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// 图形指纹：每个对象的名字、种类、命令原文、标签、值，加上出错和提示（byName、values 是同一批对象的索引，不重复算）
const sceneFp = (s) => s && {
  objects: s.objects.map((o) => ({ name: o.name, auto: o.auto, src: o.src, lineNo: o.lineNo, tags: o.tags, role: o.role, slider: o.slider, label: o.label, labelText: o.labelText, kind: o.kind, value: o.value, tex: o.tex })),
  errors: s.errors, notes: s.notes, lateErrors: s.lateErrors, settings: s.settings, state: s.state, range: s.range,
};
const proj = (c) => { if (!c) return c; const { scene, ...rest } = c; return { ...rest, scene: sceneFp(scene) }; };
const eventKey = (e) => {
  const { type, seconds, ...rest } = e;
  if (type === 'delta') return stable({ type, attempt: rest.attempt, len: rest.text.length, tail: rest.text.slice(-CHUNK) });
  if ('candidate' in rest) rest.candidate = proj(rest.candidate);
  if (rest.error) rest.error = { message: rest.error.message, key: rest.error.key };
  return stable({ type, ...rest });
};
const dropTiming = ({ seconds, tokensPerSecond, ...a }) => a;

// ---------- 假模型：按顺序吐出已有的输出；被叫停（发现重复）就像真的连接一样抛出中断 ----------
const abortError = () => Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
function fakeApi(analyzeOutputs, repairOutput, failAt = 0) {
  const requests = [];
  const bodies = []; // 原样留一份（深拷贝），第 5 项送进真的服务端和手机端客户端
  let n = 0, k = 0;
  const stream = async (text, sig, onEvent) => {
    for (let i = 0; i < text.length; i += CHUNK) {
      if (sig?.aborted) throw abortError();
      onEvent({ t: 'delta', v: text.slice(i, i + CHUNK) });
    }
    if (sig?.aborted) throw abortError();
    onEvent({ t: 'done', stats: { tokens: Math.ceil(text.length / 3), tokensPerSecond: 40 } });
  };
  const call = (kind, out) => async (body, sig, onEvent) => {
    n++;
    requests.push(stable([kind, body]));
    bodies.push([kind, structuredClone(body)]);
    if (n === failAt) throw new Error('模拟：本地模型连不上');
    await stream(out(), sig, onEvent);
  };
  return {
    requests,
    bodies,
    analyze: call('analyze', () => analyzeOutputs[k++] ?? ''),
    repair: call('repair', () => repairOutput ?? ''),
  };
}

async function runOnce(mod, text, outs, preset, failAt) {
  const api = fakeApi(outs.slice(0, 3), outs[3], failAt);
  const h = crypto.createHash('sha256');
  let events = 0;
  const onEvent = (e) => { h.update(eventKey(e)); h.update('\n'); events++; };
  let res = null, err = null;
  try {
    res = await mod.runPipeline({ text, model: MODEL, api, options: { ...mod.PIPELINE_PRESETS[preset], timeBudgetMs: 1e15 }, onEvent });
  } catch (e) {
    err = { message: e.message, key: e.key, name: e.name };
  }
  const result = err ? { err } : { best: proj(res.best), extracted: res.extracted, attempts: res.attempts.map(dropTiming), calls: res.calls, budgetHit: res.budgetHit };
  return { requests: api.requests, bodies: api.bodies, events: h.digest('hex'), eventCount: events, result: stable(result), res, err };
}

// ---------- 第 5 项：把一次请求送进真的服务端和手机端客户端，抓下交给模型的参数 ----------
// load 是线上或副本的 import；两边各用自己那一份 src/app.js、api.js、api-device.js（和 prompts.js）
async function makeRenderer(load) {
  const [{ createApp }, { createApi }, { createDeviceApi }] = await Promise.all([load('src/app.js'), load('public/lib/api.js'), load('public/lib/api-device.js')]);
  let toServer = null, toDevice = null;
  // 服务端交给 Ollama 的参数（model、messages、format、think、options）；不吐字，直接结束
  const chatStream = async function* ({ signal, ...params }) { toServer = params; yield { type: 'done', stats: {} }; };
  const server = await new Promise((r) => { const s = createApp({ chatStream, maxConcurrent: 4 }).listen(0, '127.0.0.1', () => r(s)); });
  const api = createApi({ baseUrl: `http://127.0.0.1:${server.address().port}` });
  // 手机端交给本机模型插件的参数（messages、schema、grammar、maxTokens、temperature、lora）；插件报告有微调（和手机上一样）
  const plugin = {
    status: async () => ({ ready: true, model: MODEL, models: [MODEL], tuned: true }),
    generate: async ({ requestId, ...params }) => { toDevice = params; return { stats: {} }; },
    cancel: async () => {},
    addListener: async () => ({ remove() {} }),
  };
  const dev = createDeviceApi({ plugin, model: MODEL });
  const cache = new Map();
  let calls = 0;
  const render = async ([kind, body]) => {
    const key = `${kind}\n${stable(body)}`;
    if (!cache.has(key)) {
      toServer = toDevice = null;
      await api[kind](body, undefined, () => {});
      await dev[kind](structuredClone(body), undefined, () => {});
      if (!toServer || !toDevice) throw new Error(`第 5 项：${kind} 请求没有抓到交给模型的参数`);
      calls++;
      cache.set(key, stable({ server: toServer, device: toDevice }));
    }
    return cache.get(key);
  };
  return { render, distinct: () => calls, close: () => new Promise((r) => server.close(r)) };
}

// ---------- 读数据：练过的题（train、不含预留题），按 id 取直接作答的 4 遍 ----------
const reserved = new Set(fs.readFileSync(path.join(ROOT, 'docs/team/reserved-ids.txt'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));
if (reserved.size < 500) throw new Error(`预留题清单只读到 ${reserved.size} 个题号，不对`);
const problems = loadProblems();
const rows = loadAttempts();
const direct = new Map();
for (const r of rows) if (r.kind === 'direct') (direct.get(r.id) || direct.set(r.id, []).get(r.id)).push(r);
const practiced = [...direct.keys()].filter((id) => problems.get(id)?.split === 'train' && !reserved.has(id));
const skipped = direct.size - practiced.length;
if (skipped) throw new Error(`练习输出里有 ${skipped} 道不是 train 题或是预留题，停下`);

const report = { staging: STAGING, startedAt: new Date().toISOString(), pipeline: {}, facts: {}, selfcheck: {}, config: {} };
const bad = [];
const t0 = Date.now();
const secs = () => `${((Date.now() - t0) / 1000).toFixed(0)} 秒`;

// ---------- 4. 设置、文字表、sw.js（先做，最快） ----------
{
  const D0 = oldP.PIPELINE_DEFAULTS, D1 = newP.PIPELINE_DEFAULTS;
  const extraD = Object.keys(D1).filter((k) => !(k in D0));
  const okD = Object.keys(D0).every((k) => stable(D0[k]) === stable(D1[k])) && stable(extraD.map((k) => [k, D1[k]])) === stable([['selfcheck', false], ['stripChoices', false]]);
  const P0 = oldP.PIPELINE_PRESETS, P1 = newP.PIPELINE_PRESETS;
  const okP = Object.keys(P0).every((k) => stable(P0[k]) === stable(P1[k]));
  const extraP = Object.keys(P1).filter((k) => !(k in P0));
  const oneSwitch = extraP.map((k) => [k, Object.keys(P1[k]).filter((x) => stable(P1[k][x]) !== stable(P1.best3[x])).concat(Object.keys(P1.best3).filter((x) => !(x in P1[k])))]);
  const okExtra = stable(oneSwitch) === stable([['best3-selfcheck', ['selfcheck']], ['best3-nochoices', ['stripChoices']]]);
  // 旧版导出的东西，新版都有；函数的源码一样（runPipeline、extractFacts 例外：就是这次改的）
  const sameExports = (o, n, changed) => Object.keys(o).filter((k) => !changed.includes(k)).filter((k) => (typeof o[k] === 'function' ? String(o[k]) !== String(n[k]) : stable(o[k]) !== stable(n[k])));
  const diffP = sameExports(oldP, newP, ['runPipeline', 'PIPELINE_DEFAULTS', 'PIPELINE_PRESETS']);
  const diffC = sameExports(oldC, newC, ['extractFacts']);
  const newExports = [...Object.keys(newP).filter((k) => !(k in oldP)), ...Object.keys(newC).filter((k) => !(k in oldC))];
  // 文字表
  const cat = {};
  let okI = true;
  for (const lang of Object.keys(oldI.CATALOGS)) {
    const a = oldI.CATALOGS[lang], b = newI.CATALOGS[lang];
    const changed = Object.keys(a).filter((k) => stable(a[k]) !== stable(b[k]));
    const added = Object.keys(b).filter((k) => !(k in a));
    cat[lang] = { old: Object.keys(a).length, new: Object.keys(b).length, changedOrMissing: changed, added: added.length, addedAllSelfcheck: added.every((k) => k.startsWith('selfcheck.')) };
    if (changed.length || !cat[lang].addedAllSelfcheck || (lang === 'zh' && added.length)) okI = false;
  }
  // sw.js：新版去掉 '/lib/selfcheck.js', 这一项以后和线上一字不差
  const sw0 = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  const sw1 = fs.readFileSync(path.join(STAGING, 'public/sw.js'), 'utf8');
  const okSw = sw1.includes("'/lib/selfcheck.js', ") && sw1.replace("'/lib/selfcheck.js', ", '') === sw0 && fs.existsSync(path.join(STAGING, 'public/lib/selfcheck.js'));
  report.config = { defaults: { ok: okD, added: extraD }, presets: { ok: okP, added: oneSwitch, okExtra }, changedExports: { pipeline: diffP, constraints: diffC }, newExports, catalogs: cat, swOk: okSw };
  const okAll = okD && okP && okExtra && !diffP.length && !diffC.length && okI && okSw;
  if (!okAll) bad.push({ part: 'config', detail: report.config });
  console.log(`4. 设置、文字表、sw.js：${okAll ? '一样' : '不一样'}。默认值新加 ${extraD.join('、')}（都是 false）；旧的三种流程不变；新流程 ${oneSwitch.map(([k, d]) => `${k}（和 best3 只差 ${d.join('、')}）`).join('、')}；` +
    `新导出 ${newExports.join('、')}；文字表 ${Object.entries(cat).map(([l, c]) => `${l} ${c.old}→${c.new}`).join('、')}，旧键改动 ${Object.values(cat).reduce((s, c) => s + c.changedOrMissing.length, 0)} 个；sw.js ${okSw ? '只多 selfcheck.js 一项' : '不对'}`);
}

// ---------- 2. 条件提取 ----------
{
  const sets = [];
  sets.push({ name: '练过的题', texts: practiced.slice(0, LIMIT).map((id) => [id, problems.get(id).question]) });
  const { PROBLEMS } = await online('eval/problems.js');
  sets.push({ name: '开发集', texts: PROBLEMS.map((p) => [p.id, p.text]) });
  const { EXAM_SETS } = await online('eval/exam-sets.js');
  const ocrRoot = path.join(ROOT, 'eval/exam/ocr');
  const exam2dev = [];
  for (const dir of fs.readdirSync(ocrRoot).sort()) {
    for (const p of EXAM_SETS['exam2-dev']) {
      const f = path.join(ocrRoot, dir, `${p.id}.json`);
      if (!fs.existsSync(f)) continue;
      const rec = JSON.parse(fs.readFileSync(f, 'utf8'));
      exam2dev.push([`${dir}/${p.id}`, prompts.dropRunawayFigure(prompts.dropOcrPreamble(rec.text))]);
    }
  }
  sets.push({ name: '过去问第二组开发集（各识别模型存下的文字）', texts: exam2dev });
  for (const { name, texts } of sets) {
    let same = 0, strippedText = 0, factsChanged = 0, before = 0, after = 0;
    const lostKinds = {};
    for (const [id, text] of texts) {
      const a = stable(oldC.extractFacts(text));
      const b = stable(newC.extractFacts(text));
      const c = stable(newC.extractFacts(text, { stripChoices: false }));
      if (a === b && a === c) same++;
      else bad.push({ part: 'facts', set: name, id });
      // 打开 stripChoices 以后（只数汇总）
      if (newC.stripChoiceOptions(text) !== text) strippedText++;
      const f0 = oldC.extractFacts(text).facts, f1 = newC.extractFacts(text, { stripChoices: true }).facts;
      before += f0.length; after += f1.length;
      if (stable(f0) !== stable(f1)) {
        factsChanged++;
        const left = new Map();
        for (const f of f1) left.set(f.desc, (left.get(f.desc) || 0) + 1);
        for (const f of f0) {
          if (left.get(f.desc)) left.set(f.desc, left.get(f.desc) - 1);
          else lostKinds[f.kind] = (lostKinds[f.kind] || 0) + 1;
        }
      }
    }
    report.facts[name] = { texts: texts.length, same, stripChoicesOn: { strippedText, factsChanged, factsBefore: before, factsAfter: after, lostByKind: lostKinds } };
    console.log(`2. 条件提取 · ${name}：${texts.length} 份文字，新旧一样 ${same} 份。打开 stripChoices：去掉了选项的 ${strippedText} 份，条件变了的 ${factsChanged} 份，条件 ${before} → ${after} 条（少了的按种类 ${JSON.stringify(lostKinds)}）`);
  }
}

// ---------- 1. 流程重放 ----------
{
  const presets = ['baseline', 'verified', 'best3'];
  const variants = [...presets.map((p) => ({ preset: p, failAt: 0 })),
    ...[1, 2, 3].map((n) => ({ preset: 'best3', failAt: n, label: `best3·第 ${n} 次调用出错` }))];
  const oldR = await makeRenderer(online), newR = await makeRenderer(staged);
  const sent = { requests: 0, same: 0, first: 0, regenerate: 0, repair: 0, bytes: 0 };
  for (const v of variants) {
    const label = v.label || v.preset;
    const s = { runs: 0, same: 0, requests: 0, analyzeCalls: 0, repairCalls: 0, repairAccepted: 0, repairRejected: 0, looped: 0, invalid: 0, perfect: 0, thrown: 0, attemptErrors: 0, events: 0, sentSame: 0 };
    let i = 0;
    for (const id of practiced.slice(0, LIMIT)) {
      const p = problems.get(id);
      const outs = direct.get(id).sort((a, b) => a.k - b.k).map((r) => r.output ?? '');
      const a = await runOnce(oldP, p.question, outs, v.preset, v.failAt);
      const b = await runOnce(newP, p.question, outs, v.preset, v.failAt);
      s.runs++;
      const sameReq = a.requests.join('\n') === b.requests.join('\n');
      const sameEv = a.events === b.events && a.eventCount === b.eventCount;
      const sameRes = a.result === b.result;
      if (sameReq && sameEv && sameRes) s.same++;
      else bad.push({ part: 'pipeline', variant: label, id, sameReq, sameEv, sameRes, reqHash: [sha(a.requests.join('\n')), sha(b.requests.join('\n'))] });
      // 第 5 项：每一次请求交给模型的完整内容，新旧两版各走自己的服务端和手机端客户端，逐字节比
      const sa = [], sb = [];
      for (const x of a.bodies) sa.push(await oldR.render(x));
      for (const x of b.bodies) sb.push(await newR.render(x));
      let sameSent = sa.length === sb.length;
      for (let j = 0; j < Math.max(sa.length, sb.length); j++) {
        sent.requests++;
        if (sa[j] === sb[j]) sent.same++;
        else { sameSent = false; bad.push({ part: 'sent', variant: label, id, call: j + 1, kind: a.bodies[j]?.[0] ?? b.bodies[j]?.[0] }); }
        sent.bytes += Buffer.byteLength(sa[j] ?? '');
        const [kind, body] = a.bodies[j] || [];
        if (kind === 'repair') sent.repair++;
        else if (kind === 'analyze') body.temperature === oldP.PIPELINE_DEFAULTS.temperatures[0] ? sent.first++ : sent.regenerate++;
      }
      if (sameSent) s.sentSame++;
      // 这次重放走到了哪些分支（只数旧版的）
      s.requests += a.requests.length;
      s.events += a.eventCount;
      s.analyzeCalls += a.requests.filter((r) => r.startsWith('["analyze"')).length;
      s.repairCalls += a.requests.filter((r) => r.startsWith('["repair"')).length;
      if (a.err) s.thrown++;
      else {
        for (const t of a.res.attempts) {
          if (t.kind === 'repair') t.accepted ? s.repairAccepted++ : s.repairRejected++;
          if (t.looped) s.looped++;
          if (t.invalid) s.invalid++;
        }
        if (oldP.isPerfect(a.res.best)) s.perfect++;
      }
      if (++i % 200 === 0) process.stderr.write(`  流程 ${label}：${i}/${Math.min(practiced.length, LIMIT)} 道，${secs()}\n`);
    }
    // 出错分支的次数从事件里数不方便，直接用 calls 和请求数的差看：attempt-error 只在“第二次调用出错”里出现
    report.pipeline[label] = s;
    console.log(`1. 流程重放 · ${label}：${s.runs} 道，交给接口的请求、事件、结果都一样的 ${s.same} 道；经服务端和手机端交给模型的完整内容每一次都一样的 ${s.sentSame} 道。` +
      `（走到的分支：生成 ${s.analyzeCalls} 次、修正 ${s.repairCalls} 次〔采纳 ${s.repairAccepted}、没采纳 ${s.repairRejected}〕、发现重复中途停 ${s.looped} 次、输出不能用 ${s.invalid} 次、最后全部满足 ${s.perfect} 道、整道报错 ${s.thrown} 道；事件 ${s.events} 个）`);
  }
  report.sent = { ...sent, distinctOld: oldR.distinct(), distinctNew: newR.distinct() };
  console.log(`5. 发给模型的完整内容：${sent.requests} 次请求（第一次生成 ${sent.first}、重新生成 ${sent.regenerate}、修正 ${sent.repair}），` +
    `服务端交给 Ollama 的参数和手机端交给本机模型的参数都逐字节相同的 ${sent.same} 次；去重后旧版 ${oldR.distinct()} 种、新版 ${newR.distinct()} 种请求各走了一遍真的服务端和手机端客户端，共比了 ${(sent.bytes / 1e6).toFixed(1)} MB`);
  await oldR.close();
  await newR.close();
}

// ---------- 3. 自查 ----------
{
  let checked = 0, drawable = 0, same = 0, stableRuns = 0, flagged = 0, issues = 0;
  const ids = new Set(practiced.slice(0, LIMIT));
  for (const r of rows) {
    if (!ids.has(r.id)) continue;
    checked++;
    const p = problems.get(r.id);
    let ev = null;
    try { ev = evaluateOutput(p, r.output); } catch { ev = null; }
    if (!ev || !ev.c.drawable) continue;
    drawable++;
    let ok = true;
    for (const options of [{}, { unresolved: true }]) {
      const args = { question: p.question, analysis: ev.analysis, scene: ev.c.scene, options };
      const a = onlineSelf.selfcheck(args);
      const b = newSelf.selfcheck(args);
      const a2 = onlineSelf.selfcheck(args);
      // describeForRepair 返回的是数组，按内容比
      if (stable(a) !== stable(b) || stable(onlineSelf.describeForRepair(a)) !== stable(newSelf.describeForRepair(b))) ok = false;
      if (stable(a) === stable(a2)) stableRuns++;
      if (options.unresolved) { if (a.length) flagged++; issues += a.length; }
    }
    if (ok) same++;
    else bad.push({ part: 'selfcheck', id: r.id, which: `${r.kind}#${r.k}` });
  }
  report.selfcheck = { attempts: checked, drawable, same, repeatStable: stableRuns, flagged, issues };
  console.log(`3. 自查：${checked} 遍，能画的 ${drawable} 遍，两份自查报出的完全一样的 ${same} 遍（报出问题的 ${flagged} 遍、${issues} 条，含“{…} 没算出来”）；同一遍查两次结果不变的 ${stableRuns}/${drawable * 2} 次`);
}

report.finishedAt = new Date().toISOString();
report.mismatches = bad;
const out = path.join(ROOT, 'train/evolve/runs', `window1-${report.startedAt.replace(/[:.]/g, '-').slice(0, 19)}`);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(report, null, 1));
console.log(`\n不一样的 ${bad.length} 处，用时 ${secs()}；汇总在 ${rel(out)}/summary.json`);
for (const b of bad.slice(0, 30)) console.log(JSON.stringify(b));
process.exit(bad.length ? 1 : 0);
