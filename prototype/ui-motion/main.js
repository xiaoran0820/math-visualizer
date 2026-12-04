// 数形 · 动效原型的主流程。界面照 App 摆（同一份 styles.css、同一套界面文字），在上面演示五段动效：
//   1. 作图：点一道示例题，图按作图命令的先后一个个画出来（figure.js 的 construct）；
//   2. 核对：题目条件一条条扫过，图上同时描出这条说到的线段、点、角（refs.js 的 refsOfFact）；
//   3. 修正：核对不过时，放错的点从旧位置移到新位置，其余对象由场景重算、跟着走，不整张重画；
//   4. 解题思路：步骤滚动时图固定在旁边（手机上在上面），跟着当前这一步高亮，参数跟着调；
//   5. 立体图：甩一下再松手，接着转一会儿再停（惯性，figure.js 的 Fig3d）。
// 不连模型：“模拟模型作答”按真实流程的节奏，把内置示例的题目文字、作图命令一段段放出来。
// 只读引用 public/lib/ 和 public/examples.js，不改 App 的任何文件。
// 地址栏参数（验证、截图用）：?lang=zh|ja|en &ex=示例id &demo=stream|repair &solve=1 &reduce=1 &slow=1 &meter=1
import { buildScene } from '../../public/lib/scene.js';
import { renderMarkdown, renderInline, esc } from '../../public/lib/markdown.js';
import { extractFacts, verifyFacts } from '../../public/lib/constraints.js';
import { examplesFor } from '../../public/examples.js';
import { t, setLang, getLang, applyDom, factText, say, htmlLang, categoryText } from '../../public/lib/i18n.js';
import { drawFigure } from './figure.js';
import { indexScene, refsOfStep, refsOfFact, splitBlocks, isEmptyRefs, mergeRefs, subRefs, hasOverlay } from './refs.js';
import { holdOpenMath } from './stream-text.js';
import { Spring, omegaFor } from './spring.js';
import * as meter from './meter.js';
import { motion, clamp } from './tokens.js';
import { P, applyProto } from './strings.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PLAY_ICON = '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 16 16"><path d="M4 2.5h3v11H4zM9 2.5h3v11H9z"/></svg>';
// 模拟的节奏（慢放时一起乘 4）：题目文字每 45 ms 出 2～4 个字；作图命令每 320 ms 到一条
// ——比一个对象画完（250 ms）加上标签淡入（到 275 ms）略长，下一条到达、整块画板重建时上一条已经画完，不会被截断。
const OCR_TICK = 45;
const CMD_TICK = 320;
const REPAIR_WAIT = 1400; // “正在请模型按核对结果修改”的等待（模拟模型的耗时，不是动画）
const NARROW = '(max-width: 900px)';

const app = {
  ex: null,
  commands: [],
  extra: [], // 只为固定画面范围加在命令后面的 ZoomIn（边识别边作图时用），不显示在“作图命令”里
  state: {}, // 拖动的点、滑块的值：主图和解题思路旁的图共用这一份，两边始终一致
  scene: null,
  idx: null,
  fig: null,
  pin: null,
  pinScene: null,
  facts: [],
  verdict: null,
  factRefs: [],
  failRefs: null,
  springs: new Map(),
  players: new Map(),
  run: 0,
  interacted: false,
  construct: null,
  scan: null,
  steps: [],
  active: -1,
  lockUntil: 0,
  holdTimer: 0,
  pointerY: null, // 鼠标在步骤上时的高度（桌面上以它为阅读线）
  hoverTimer: 0,
};
let userReduce = false;

// 每开始一段新的演示（换题、模拟作答）换一个号；还在等的旧流程发现号变了就停下
function newRun() {
  app.run += 1;
  app.interacted = false;
  const id = app.run;
  return () => id === app.run;
}

// ====================== 界面状态 ======================
function stopMotion() {
  if (app.construct) { app.construct.finish(); meter.cancel('construct'); app.construct = null; }
  if (app.scan) { app.scan.stop(); meter.cancel('check'); app.scan = null; }
  for (const name of ['stream', 'repair', 'step']) meter.cancel(name);
  for (const s of app.springs.values()) s.stop();
  app.springs.clear();
  for (const name of [...app.players.keys()]) stopPlayer(name);
  clearTimeout(app.holdTimer);
}

function resetResults() {
  stopMotion();
  closeSolution();
  app.fig?.destroy();
  app.fig = null;
  app.scene = null;
  app.idx = null;
  app.commands = [];
  app.extra = [];
  app.facts = [];
  app.verdict = null;
  app.factRefs = [];
  app.failRefs = null;
  for (const k of Object.keys(app.state)) delete app.state[k];
  for (const id of ['problemCard', 'figureCard', 'analysisCard', 'commandsCard', 'solutionCard', 'progress']) $(id).hidden = true;
  for (const s of document.querySelectorAll('.progress .step')) { s.className = 'step'; s.querySelector('.meta').textContent = ''; }
  $('figure').innerHTML = '';
  $('figure').style.opacity = '';
  $('sliders').innerHTML = '';
  $('figTools').innerHTML = '';
  $('facts').hidden = true;
  $('facts').innerHTML = '';
  $('figTip').textContent = '';
  $('figCategory').hidden = true;
  $('figTitle').textContent = t('card.figure');
  $('knowns').innerHTML = '';
  $('goal').innerHTML = '';
  $('cmdText').value = '';
  $('solveBtn').disabled = false;
}

// 卡片、进度出现：只淡入（--m-quick）。图本身的作图过程才是要看的，卡片不做上滑
function reveal(id) {
  const el = $(id);
  if (!el.hidden) return;
  el.hidden = false;
  el.classList.remove('is-entering');
  void el.offsetWidth;
  el.classList.add('is-entering');
  const done = (e) => { if (e.target !== el) return; el.classList.remove('is-entering'); el.removeEventListener('animationend', done); };
  el.addEventListener('animationend', done);
}

function setStep(name, status, meta = '') {
  const el = document.querySelector(`.progress .step[data-step="${name}"]`);
  if (!el) return;
  el.className = `step ${status === 'wait' ? '' : status}`;
  el.querySelector('.meta').textContent = meta;
}

function showProblem(text, streaming = false) {
  reveal('problemCard');
  const v = $('problemView');
  v.setAttribute('lang', htmlLang());
  const shown = streaming ? holdOpenMath(text) : text;
  v.innerHTML = shown ? renderMarkdown(shown) : `<span class="muted">${esc(t('ocr.reading'))}</span>`;
  v.classList.toggle('streaming', streaming);
}

function showAnalysis(a) {
  for (const id of ['figTitle', 'knowns', 'goal']) $(id).setAttribute('lang', htmlLang());
  if (a.title) $('figTitle').textContent = a.title;
  if (a.category) { $('figCategory').textContent = categoryText(a.category); $('figCategory').hidden = false; }
  if ((a.knowns || []).length || a.goal) {
    $('knowns').innerHTML = (a.knowns || []).map((k) => `<li>${renderInline(k)}</li>`).join('');
    $('goal').innerHTML = renderInline(a.goal || '');
    reveal('analysisCard');
  }
}

// 图进入视野才开始画：手机上结果区在输入区下面，页面要先滚过去；在看不见的地方画完就白画了
function whenVisible(el, alive) {
  return new Promise((resolve) => {
    const r = el.getBoundingClientRect();
    const need = r.height ? Math.min(0.6, (innerHeight * 0.6) / r.height) : 0.6;
    const seen = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    if (r.height && seen / r.height >= need) { resolve(); return; }
    const io = new IntersectionObserver((entries) => {
      if (!alive()) { io.disconnect(); resolve(); return; }
      if (entries.some((e) => e.intersectionRatio >= need - 0.001)) { io.disconnect(); resolve(); }
    }, { threshold: [need] });
    io.observe(el);
  });
}

// ====================== 作图 ======================
// animate：'all' 按作图顺序画出全部对象；'new' 只画 shown 里还没有的（边生成边画）；false 直接显示
function drawMain(commands, { animate = false, shown = null, live = false } = {}) {
  if (app.construct) { app.construct.finish(); meter.cancel('construct'); app.construct = null; }
  app.fig?.destroy();
  app.fig = null;
  app.commands = commands.slice();
  const scene = buildScene([...commands, ...app.extra], app.state);
  app.scene = scene;
  app.idx = indexScene(scene);
  const box = $('figure');
  const drawable = scene.objects.some((o) => !['number', 'boolean', 'string', 'table', 'row'].includes(o.kind) && !o.tags.has('hidden'));
  if (!drawable) {
    box.innerHTML = `<div class="placeholder">${esc(t(live ? 'fig.generating' : 'fig.nothing'))}</div>`;
    $('sliders').innerHTML = '';
    $('figTools').innerHTML = '';
    return null;
  }
  try {
    app.fig = drawFigure(box, scene, { onChange: () => app.pin?.update() });
  } catch (e) {
    console.error(e);
    box.innerHTML = `<div class="placeholder">${esc(t('fig.error', { msg: e.message }))}</div>`;
    return null;
  }
  if (!live) {
    buildTools(scene);
    buildSliders(scene);
    setTip(scene);
  }
  if (animate) {
    const order = app.fig.names().filter((n) => !shown || !shown.has(n));
    if (order.length) app.construct = app.fig.construct(order);
  }
  if (shown) for (const n of app.fig.names()) shown.add(n);
  return app.fig;
}

function constructAll(budget) {
  if (!app.fig) return null;
  meter.begin('construct');
  const c = app.fig.construct(app.fig.names(), { total: budget });
  app.construct = c;
  c.finished.then(() => { if (app.construct === c) { meter.end('construct'); app.construct = null; } });
  return c;
}

// 画之前先把整块图藏起来（免得先闪一下完整的图），进入视野后坐标纸淡入、对象按顺序画
async function playConstruct(alive) {
  const fig = app.fig;
  if (!fig) return;
  const box = $('figure');
  box.style.opacity = '0';
  await whenVisible(box, alive);
  box.style.opacity = '';
  if (!alive() || app.fig !== fig || app.interacted) return;
  box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: motion.ms('quick'), easing: 'linear' });
  const c = constructAll();
  await c?.finished;
}

function setTip(scene) {
  const hasDrag = scene.objects.some((o) => (o.role === 'free' || o.role === 'glider') && !o.tags.has('fixed') && !o.tags.has('hidden'));
  const touch = matchMedia('(pointer: coarse)').matches;
  $('figTip').textContent = scene.mode === '3d'
    ? t(touch ? 'tip.3dTouch' : 'tip.3dMouse')
    : `${hasDrag ? t('tip.drag') : ''}${t(touch ? 'tip.2dTouch' : 'tip.2dMouse')}`;
}

function buildTools(scene) {
  const box = $('figTools');
  box.innerHTML = '';
  const btn = (label, title, fn) => {
    const b = document.createElement('button');
    b.className = 'btn ghost small';
    b.type = 'button';
    b.textContent = label;
    b.title = title;
    b.addEventListener('click', () => fn(b));
    box.appendChild(b);
  };
  if (scene.mode === '3d') {
    btn(t('tool.front'), t('tool.frontTitle'), () => app.fig?.view.setView('front'));
    btn(t('tool.side'), t('tool.sideTitle'), () => app.fig?.view.setView('side'));
    btn(t('tool.top'), t('tool.topTitle'), () => app.fig?.view.setView('top'));
    btn(t('tool.spin'), t('tool.spin'), (b) => b.classList.toggle('on', app.fig?.view.toggleSpin()));
  } else {
    btn(t('tool.zoomIn'), t('tool.zoomIn'), () => app.fig?.zoom(1.2));
    btn(t('tool.zoomOut'), t('tool.zoomOut'), () => app.fig?.zoom(1 / 1.2));
  }
  btn(t('tool.reset'), t('tool.resetTitle'), () => {
    for (const k of Object.keys(app.state)) delete app.state[k];
    drawMain(app.commands);
    app.pin?.update();
    restoreFocus();
  });
}

// ---------- 滑块：用户拖动时直接跟手；被解题步骤调到某个值时走临界阻尼弹簧（--m-move 内停稳，不越过目标） ----------
function sliderText(v, step) {
  const digits = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
  return Number(v).toFixed(digits);
}

function buildSliders(scene) {
  const box = $('sliders');
  box.innerHTML = '';
  for (const s of app.springs.values()) s.stop();
  app.springs.clear();
  for (const name of [...app.players.keys()]) stopPlayer(name);
  for (const o of scene.sliders()) {
    const { min, max, step } = o.slider;
    const id = `sl-${o.name}`;
    const row = document.createElement('div');
    row.className = 'slider-row';
    row.innerHTML = `<label for="${id}">${o.labelText ? renderInline(o.labelText) : `<i>${esc(o.name)}</i>`}</label>
      <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${scene.values[o.name]}">
      <output>${sliderText(scene.values[o.name], step)}</output>
      <button class="play" type="button" title="${esc(t('slider.play'))}" aria-label="${esc(t('slider.play'))}">${PLAY_ICON}</button>`;
    const input = row.querySelector('input');
    const out = row.querySelector('output');
    const play = row.querySelector('.play');
    const spring = new Spring({
      value: Number(scene.values[o.name]),
      settleMs: motion.ms('move'),
      onUpdate: (v) => {
        app.state[o.name] = v;
        input.value = v;
        out.textContent = sliderText(v, step);
        refreshViews();
      },
    });
    spring.span = max - min;
    app.springs.set(o.name, spring);
    input.addEventListener('input', () => { stopPlayer(o.name); spring.jump(Number(input.value)); });
    play.addEventListener('click', () => togglePlay(o, spring, play));
    box.appendChild(row);
  }
}

function refreshViews() {
  app.fig?.update();
  app.pin?.update();
}

// 步骤里写了参数的取值或范围：参数从当前值走到那里（减少动态效果时直接到位）
function setParams(params) {
  for (const [name, v] of params || []) {
    const s = app.springs.get(name);
    if (!s) continue;
    stopPlayer(name);
    if (motion.reduce) { s.jump(v); continue; }
    s.omega = omegaFor(motion.ms('move'));
    s.to(v);
  }
}

function togglePlay(o, spring, btn) {
  if (app.players.has(o.name)) { stopPlayer(o.name); return; }
  const { min, max } = o.slider;
  let v = spring.x;
  let dir = v >= max ? -1 : 1;
  let last = performance.now();
  const p = { raf: 0, btn };
  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    v += (dir * (max - min) * dt) / 4;
    if (v >= max) { v = max; dir = -1; }
    if (v <= min) { v = min; dir = 1; }
    spring.jump(v);
    p.raf = requestAnimationFrame(tick);
  };
  p.raf = requestAnimationFrame(tick);
  app.players.set(o.name, p);
  btn.innerHTML = PAUSE_ICON;
}

function stopPlayer(name) {
  const p = app.players.get(name);
  if (!p) return;
  cancelAnimationFrame(p.raf);
  p.btn.innerHTML = PLAY_ICON;
  app.players.delete(name);
}

// 用户一碰图或滑块：正在播放的编排（作图、核对）立刻跳到结束，把图交给用户
function skipChoreography(e) {
  if (e && !e.isTrusted) return; // 立体图惯性的“虚拟手指”不算
  app.interacted = true;
  if (app.construct) { app.construct.finish(); }
  if (app.scan) { app.scan.stop(); }
}

// ====================== 核对题目条件 ======================
const rowClass = (r) => (r.ok === true ? 'ok' : r.ok === false ? 'bad' : 'na');
const rowMark = (r) => (r.ok === true ? '✓' : r.ok === false ? '✗' : '–');
function rowDetail(r) {
  const text = say('check', r.ui, r.detail);
  if (r.ok === false) return `<span class="fact-detail">${esc(text)}</span>`;
  if (r.ok === null) return `<span class="fact-detail">${esc(t('facts.na', { detail: text }))}</span>`;
  return '';
}
function factRow(r, i, pending) {
  return `<li data-i="${i}" tabindex="0" class="${pending ? 'pending' : rowClass(r)}"><span class="fact-mark">${pending ? '·' : rowMark(r)}</span><span>${esc(factText(r.fact))}</span>${pending ? '' : rowDetail(r)}</li>`;
}
function settleRow(li, r, animate) {
  li.classList.remove('pending', 'ok', 'bad', 'na');
  li.classList.add(rowClass(r));
  if (animate) li.classList.add('is-new');
  li.querySelector('.fact-mark').textContent = rowMark(r);
  li.querySelector('.fact-detail')?.remove();
  li.insertAdjacentHTML('beforeend', rowDetail(r));
}

// exit：上一条的描线退场用多久（逐条核对时传，见 scanFacts）
function focusFact(i, { exit } = {}) {
  const r = app.factRefs[i];
  const res = app.verdict?.results[i];
  if (!app.fig) return;
  if (!r || isEmptyRefs(r)) { app.fig.unfocus({ exit }); return; }
  app.fig.focus(r, { tone: res?.ok === false ? 'warn' : 'accent', dim: !hasOverlay(r), exit });
}

// 没有别的聚焦时图的样子：有不满足的条件就一直描出来（提醒色、不调淡其余对象），否则恢复原样
function restoreFocus() {
  if (!app.fig) return;
  if (app.failRefs) app.fig.focus(app.failRefs, { tone: 'warn', dim: false });
  else app.fig.unfocus();
}

function wireFactRows(box) {
  for (const li of box.querySelectorAll('li[data-i]')) {
    const i = Number(li.dataset.i);
    const on = () => { if (!app.scan) focusFact(i); };
    const off = () => { if (!app.scan) restoreFocus(); };
    li.addEventListener('mouseenter', on);
    li.addEventListener('mouseleave', off);
    li.addEventListener('focus', on);
    li.addEventListener('blur', off);
  }
}

// 逐条核对：每条 120～240 ms，整段不超过 --m-sequence（条数多时每条短一些），图上同时描出这条说到的东西。
// 上一条的描线在这一条的前三分之一里线性退掉，不和这一条叠着；两条都说到的线原地亮着（见 figure.js 的 Overlay.set）。
// 全部满足：列表保持收起，只在摘要这一行显示正在核对的那条（版面不跳）。
// 有不满足的：一开始就展开，各条先是“·”，扫到哪条出哪条的结果。
// before：修正前的结果。给了它就不再扫一遍，只把从 ✗ 变成 ✓ 的几条标出来。
async function scanFacts({ alive = () => true, before = null, instant = false } = {}) {
  const box = $('facts');
  const facts = app.facts || [];
  if (!facts.length || !app.scene) { box.hidden = true; box.innerHTML = ''; return null; }
  const v = verifyFacts(app.scene, facts);
  const refs = v.results.map((r) => (app.idx ? refsOfFact(r.fact.check, app.idx) : null));
  app.verdict = v;
  app.factRefs = refs;
  const failing = v.results.flatMap((r, i) => (r.ok === false ? [i] : []));
  app.failRefs = failing.length ? mergeRefs(failing.map((i) => refs[i]).filter(Boolean)) : null;
  const fixed = before ? v.results.flatMap((r, i) => (before.results[i]?.ok === false && r.ok === true ? [i] : [])) : [];
  const allOk = v.sat === v.total;
  const sweep = !instant && !before && !motion.reduce && !app.interacted;
  const open = !allOk || fixed.length > 0;
  box.innerHTML = `<details${open ? ' open' : ''}><summary>${esc(t('step.check'))} <b class="facts-count">${sweep ? 0 : v.sat}/${v.total}</b> <span class="facts-state"></span><span class="facts-now"></span></summary>`
    + `<ul>${v.results.map((r, i) => factRow(r, i, sweep)).join('')}</ul>`
    + (fixed.length ? `<p class="facts-note">${esc(P('fixedNote'))}</p>` : '')
    + '</details>';
  box.hidden = false;
  wireFactRows(box);
  const rows = [...box.querySelectorAll('li[data-i]')];
  const count = box.querySelector('.facts-count');
  const now = box.querySelector('.facts-now');
  if (sweep) {
    const n = v.results.length;
    const per = clamp(motion.ms('sequence') / n, 120 * motion.k, 240 * motion.k);
    let wake;
    const woken = new Promise((r) => { wake = r; });
    let halted = false;
    const scan = { stop() { halted = true; wake(); } };
    app.scan = scan;
    meter.begin('check');
    let sat = 0;
    for (let i = 0; i < n && !halted && alive(); i++) {
      const r = v.results[i];
      rows.forEach((li, j) => li.classList.toggle('is-checking', j === i));
      settleRow(rows[i], r, true);
      if (r.ok === true) sat += 1;
      count.textContent = `${sat}/${v.total}`;
      now.textContent = factText(r.fact);
      now.classList.remove('is-in');
      void now.offsetWidth;
      now.classList.add('is-in');
      focusFact(i, { exit: per / 3 });
      await Promise.race([sleep(per), woken]);
    }
    if (app.scan === scan) app.scan = null;
    if (!alive()) { meter.cancel('check'); return v; }
    meter.end('check');
  }
  rows.forEach((li, i) => {
    li.classList.remove('is-checking');
    if (li.classList.contains('pending')) settleRow(li, v.results[i], false);
  });
  for (const i of fixed) rows[i].classList.add('is-fixed', 'is-new');
  count.textContent = `${v.sat}/${v.total}`;
  now.textContent = '';
  const state = box.querySelector('.facts-state');
  state.className = `facts-state ${allOk ? 'all-ok' : 'some-bad'}`;
  state.textContent = allOk ? t('facts.allOk') : t('facts.someBad', { n: v.total - v.sat });
  restoreFocus();
  return v;
}

// ====================== 修正 ======================
// 两版命令都有、位置变了的自由点：从旧位置移到新位置（--m-move，其余对象由场景重算、跟着走），
// 然后换成新命令重画——画面和移动结束时一样，看不出换过。
// 只在一版里有的对象（这道题用不到）：旧的先淡出（--m-quick），新的再按作图顺序画，见 docs/ui-motion.md。
async function morphTo(commands, alive) {
  const next = buildScene([...commands, ...app.extra], {});
  const moves = [];
  for (const o of app.scene?.objects || []) {
    if (o.kind !== 'point' || o.role !== 'free') continue;
    const a = app.scene.values[o.name];
    const b = next.values[o.name];
    if (a?.T === 'point' && b?.T === 'point' && Math.hypot(a.x - b.x, a.y - b.y) > 1e-9) moves.push({ name: o.name, from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y } });
  }
  meter.begin('repair');
  if (moves.length && app.fig?.movePoints) {
    await app.fig.movePoints(moves, { dur: motion.reduce ? 0 : motion.ms('move') });
    // movePoints 在动画帧回调里结束。这时就重画的话，render2d 排在 requestAnimationFrame 里的标签避让要推到下一帧才做，
    // 中间会显示一帧标签在默认位置的图（12-03 实速连拍看到的，改前就有）。先让出这一帧，再重画。
    await new Promise((r) => setTimeout(r, 0));
  }
  if (!alive()) { meter.cancel('repair'); return; }
  // 旧图上还亮着的描线（不满足的琥珀色色带）交给新图，接着退场、和改好后的绿色交叉淡变，不在重画的那一刻一下子消失
  const lines = app.fig?.overlay || null;
  drawMain(commands);
  if (lines && app.fig?.overlay) lines.handOver(app.fig.overlay);
  $('cmdText').value = commands.join('\n');
  meter.end('repair');
}

// ====================== 示例题与两段模拟 ======================
function renderExampleChips() {
  $('exampleList').innerHTML = examplesFor(getLang()).map((e) => `<button class="chip" type="button" data-id="${e.id}">${esc(e.label)}</button>`).join('');
  markExample(app.ex?.id);
}

function markExample(id) {
  for (const c of $('exampleList').querySelectorAll('.chip')) c.classList.toggle('active', c.dataset.id === id);
}

function findExample(id) {
  const list = examplesFor(getLang());
  return list.find((e) => e.id === id) || null;
}

function startExample(ex) {
  app.ex = ex;
  markExample(ex.id);
  $('empty').hidden = true;
  app.facts = extractFacts(ex.problem).facts;
}

// 点示例题（和 App 一样一下子给出全部结果），图按作图顺序画，画完逐条核对
async function loadExample(ex, { instant = false } = {}) {
  const alive = newRun();
  resetResults();
  startExample(ex);
  showProblem(ex.problem);
  reveal('figureCard');
  showAnalysis(ex.analysis);
  $('cmdText').value = ex.analysis.commands.join('\n');
  reveal('commandsCard');
  if (ex.solution) reveal('solutionCard');
  drawMain(ex.analysis.commands);
  if (instant) { await scanFacts({ alive, instant: true }); return; }
  if (matchMedia(NARROW).matches) $('results').scrollIntoView({ behavior: motion.reduce ? 'auto' : 'smooth', block: 'start' });
  await playConstruct(alive);
  if (!alive()) return;
  await scanFacts({ alive });
}

// 边识别边作图：题目文字流式出现，作图命令一条条到达，新来的对象按顺序画出来
async function streamRun(id) {
  const ex = findExample(id || app.ex?.id) || examplesFor(getLang())[0];
  const alive = newRun();
  resetResults();
  startExample(ex);
  const k = motion.k;
  reveal('progress');
  setStep('ocr', 'active');
  showProblem('', true);
  if (matchMedia(NARROW).matches) $('results').scrollIntoView({ behavior: motion.reduce ? 'auto' : 'smooth', block: 'start' });
  meter.begin('stream');
  const chars = [...ex.problem];
  for (let i = 0; i < chars.length;) {
    i = Math.min(chars.length, i + 2 + (i % 3));
    showProblem(chars.slice(0, i).join(''), true);
    setStep('ocr', 'active', t('ocr.chars', { n: i }));
    await sleep(OCR_TICK * k);
    if (!alive()) { meter.cancel('stream'); return; }
  }
  showProblem(ex.problem);
  setStep('ocr', 'done', t('ocr.chars', { n: chars.length }));
  setStep('analyze', 'active');
  reveal('figureCard');
  const cmds = ex.analysis.commands;
  const whole = buildScene(cmds, {});
  // 画面范围按最终的图先定好，新命令到达时镜头不跳。原型知道最终结果才能这样做；
  // App 里拿不到最终结果，做法见 docs/ui-motion.md（范围只扩大不缩小，变化时过渡）
  app.extra = whole.mode === '2d' ? [zoomCommand(whole.computeView())] : [];
  if (whole.mode === '3d') {
    // 立体图引擎每次整张重画、没有逐个对象的元素：先画好，再按命令到达的节奏逐个显示
    drawMain(cmds, { live: true });
    app.construct = app.fig?.construct(app.fig.names(), { total: cmds.length * CMD_TICK * k }) || null;
    for (let n = 1; n <= cmds.length; n++) {
      setStep('analyze', 'active', t('analyze.cmds', { n }));
      await sleep(CMD_TICK * k);
      if (!alive()) { meter.cancel('stream'); return; }
    }
    await app.construct?.finished;
    app.construct = null;
  } else {
    const shown = new Set();
    for (let n = 1; n <= cmds.length; n++) {
      drawMain(cmds.slice(0, n), { animate: 'new', shown, live: true });
      setStep('analyze', 'active', t('analyze.cmds', { n }));
      await sleep(CMD_TICK * k);
      if (!alive()) { meter.cancel('stream'); return; }
    }
  }
  drawMain(cmds); // 收尾：工具、滑块、提示（画面和最后一帧一样）
  meter.end('stream');
  showAnalysis(ex.analysis);
  $('cmdText').value = cmds.join('\n');
  reveal('commandsCard');
  setStep('analyze', 'done', t('analyze.cmds', { n: cmds.length }));
  setStep('check', 'active');
  const v = await scanFacts({ alive });
  if (!alive()) return;
  setStep('check', 'done', v ? t('progress.sum', { sat: v.sat, total: v.total }) : '');
  if (ex.solution) reveal('solutionCard');
}

function zoomCommand(v) {
  const f = (x) => Number(x.toFixed(4));
  return `ZoomIn(${f(v.x0)}, ${f(v.y0)}, ${f(v.x1)}, ${f(v.y1)})`;
}

// 核对不过，再修正：第一次作图把 A 放偏了（A = (1.2, 4)），AB = 5、AC = 5 两条不满足；
// 模拟模型按核对结果改好后，A 从旧位置移到新位置，两条变成 ✓
async function repairRun() {
  const ex = findExample('isosceles');
  if (!ex) return;
  const alive = newRun();
  resetResults();
  startExample(ex);
  const good = ex.analysis.commands;
  const wrong = good.map((c) => (/^A\s*=\s*Point\(PerpendicularBisector/.test(c) ? 'A = (1.2, 4)' : c));
  reveal('progress');
  setStep('ocr', 'done', t('ocr.chars', { n: [...ex.problem].length }));
  setStep('analyze', 'active');
  showProblem(ex.problem);
  reveal('figureCard');
  showAnalysis(ex.analysis);
  $('cmdText').value = wrong.join('\n');
  reveal('commandsCard');
  drawMain(wrong);
  if (matchMedia(NARROW).matches) {
    const y = $('figureCard').getBoundingClientRect().top + scrollY - 68;
    scrollTo({ top: Math.max(0, y), behavior: motion.reduce ? 'auto' : 'smooth' });
  }
  await playConstruct(alive);
  if (!alive()) return;
  setStep('analyze', 'done', t('analyze.cmds', { n: wrong.length }));
  setStep('check', 'active');
  const before = await scanFacts({ alive });
  if (!alive() || !before) return;
  setStep('check', 'active', t('progress.repairing'));
  await sleep(REPAIR_WAIT);
  if (!alive()) return;
  await morphTo(good, alive);
  if (!alive()) return;
  const after = await scanFacts({ alive, before });
  if (!alive() || !after) return;
  setStep('check', 'done', t('progress.sum', { sat: after.sat, total: after.total }));
  // 改好的几样用“满足”的颜色描一下，--m-sequence 后退掉
  const fixedRefs = after.results.flatMap((r, i) => (before.results[i]?.ok === false && r.ok === true && app.factRefs[i] ? [app.factRefs[i]] : []));
  if (fixedRefs.length && app.fig) {
    app.fig.focus(mergeRefs(fixedRefs), { tone: 'ok', dim: false });
    clearTimeout(app.holdTimer);
    app.holdTimer = setTimeout(() => { if (alive()) restoreFocus(); }, motion.ms('sequence') * 1.2);
  }
  reveal('solutionCard');
}

// ====================== 解题思路：步骤滚动，图固定并跟着高亮 ======================
function closeSolution() {
  app.pin?.destroy();
  app.pin = null;
  app.pinScene = null;
  app.steps = [];
  app.active = -1;
  app.pointerY = null;
  clearTimeout(app.hoverTimer);
  $('solution').innerHTML = '';
}

function openSolution() {
  const ex = app.ex;
  if (!ex?.solution || !app.scene) return;
  closeSolution();
  const out = $('solution');
  out.setAttribute('lang', htmlLang());
  out.innerHTML = `<div class="solve-layout">
      <aside class="solve-pin" aria-label="${esc(t('card.figure'))}">
        <div class="figure" id="pinFigure"></div>
        <div class="pin-refs" id="pinRefs" aria-live="polite"></div>
      </aside>
      <div class="solve-steps md" id="solveSteps">${renderMarkdown(ex.solution)}<span class="step-rail" aria-hidden="true"></span><div class="step-spacer" aria-hidden="true"></div></div>
    </div>`;
  $('solveBtn').disabled = true;
  // 旁边的图：同一组命令另建一个场景，和主图共用 app.state（拖动的点、滑块），所以两边始终一致
  app.pinScene = buildScene([...app.commands, ...app.extra], app.state);
  try {
    app.pin = drawFigure($('pinFigure'), app.pinScene, { onChange: () => app.fig?.update() });
  } catch (e) {
    console.error(e);
    $('pinFigure').innerHTML = `<div class="placeholder">${esc(t('fig.error', { msg: e.message }))}</div>`;
  }
  const stepsEl = $('solveSteps');
  const els = [...stepsEl.querySelectorAll(':scope > p, :scope > ol > li, :scope > ul > li, :scope > h4')];
  const blocks = splitBlocks(ex.solution);
  if (blocks.length !== els.length) console.warn(`解题思路分段数对不上：Markdown ${blocks.length} 段，页面上 ${els.length} 段`);
  const idx = indexScene(app.pinScene);
  app.steps = els.map((el, i) => {
    el.tabIndex = 0;
    el.dataset.step = String(i);
    return { el, refs: blocks[i] !== undefined ? refsOfStep(blocks[i], idx) : null };
  });
  stepsEl.addEventListener('click', (e) => {
    const el = e.target.closest('[data-step]');
    if (el) setActive(Number(el.dataset.step));
  });
  // 桌面（有鼠标）：鼠标停在哪一步上，哪一步就是当前步。停 --m-quick 才换——鼠标斜着划向旁边的图时，
  // 路过的几步不会一个个亮一下。鼠标离开步骤（比如去拖图）时保持当前这一步，不跳回阅读线算出来的那一步。
  stepsEl.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    app.pointerY = e.clientY;
    clearTimeout(app.hoverTimer);
    app.hoverTimer = setTimeout(() => { if (app.pointerY !== null) updateActiveFromScroll(); }, motion.ms('quick'));
  });
  stepsEl.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse') return;
    app.pointerY = null;
    clearTimeout(app.hoverTimer);
  });
  stepsEl.addEventListener('focusin', (e) => {
    const el = e.target.closest('[data-step]');
    if (!el) return;
    app.lockUntil = performance.now() + 400; // 浏览器为了让聚焦的步骤露出来会滚一下，这时不按滚动位置改
    setActive(Number(el.dataset.step));
  });
  stepsEl.addEventListener('keydown', (e) => {
    const el = e.target.closest('[data-step]');
    if (!el || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    const j = Number(el.dataset.step) + (e.key === 'ArrowDown' ? 1 : -1);
    if (j < 0 || j >= app.steps.length) return;
    e.preventDefault();
    const target = app.steps[j].el;
    app.lockUntil = performance.now() + (motion.reduce ? 100 : 700);
    target.focus({ preventScroll: true });
    const line = readingLine() ?? innerHeight * 0.4;
    scrollBy({ top: target.getBoundingClientRect().top - line + 4, behavior: motion.reduce ? 'auto' : 'smooth' });
    setActive(j);
  });
  // 整块解题思路只淡入一次（不逐段上滑）
  out.animate([{ opacity: 0 }, { opacity: 1 }], { duration: motion.ms(motion.reduce ? 'quick' : 'enter'), easing: 'linear' });
  layoutSpacer();
  // 公式字体后载完时步骤会变高：再算一次留白和指示条
  document.fonts?.ready.then(() => { if (app.steps.length) { layoutSpacer(); moveRail(app.steps[app.active]?.el); } });
  updateActiveFromScroll();
}

// 阅读线：鼠标在步骤上时就是鼠标的高度（滚动时鼠标下面的那一步是当前步）；
// 否则桌面在窗口高度的 40%，手机上在固定的图下面 24 px。
// （试过“滚到最后一屏时阅读线往下移”来省掉底部留白：解题思路在页面最底下时，步骤换了、图的下半截却还在屏幕外，
//   而且整段步骤在一百来像素的滚动里就全换完，太灵敏。改成在最后一步后面留空，见 layoutSpacer。）
function readingLine() {
  if (app.pointerY !== null) return app.pointerY;
  const pin = document.querySelector('.solve-pin');
  if (matchMedia(NARROW).matches && pin) return pin.getBoundingClientRect().bottom + 24;
  return innerHeight * 0.4;
}

// 阅读线在“图已经粘在顶上”时的位置（算留白用）
function stuckLine() {
  const pin = document.querySelector('.solve-pin');
  if (matchMedia(NARROW).matches && pin) return (parseFloat(getComputedStyle(pin).top) || 56) + pin.offsetHeight + 24;
  return innerHeight * 0.4;
}

// 最后一步后面留多少空：刚好让最后一步的顶边能滚到阅读线上（页面本来就够长时为 0）
function layoutSpacer() {
  const spacer = document.querySelector('#solveSteps .step-spacer');
  const last = app.steps[app.steps.length - 1]?.el;
  if (!spacer || !last) return;
  // 桌面上步骤和图并排：图比步骤高时，留白先要填满图多出来的那一截，页面才开始变长，所以多量几次
  let h = 0;
  for (let k = 0; k < 4; k++) {
    spacer.style.height = `${h}px`;
    const lastTop = last.getBoundingClientRect().top + scrollY;
    const need = lastTop + innerHeight - stuckLine() - document.documentElement.scrollHeight + 8;
    if (need <= 0.5) break;
    h += Math.ceil(need);
  }
}

function updateActiveFromScroll() {
  if (!app.steps.length) return;
  const line = readingLine();
  if (line === null) return;
  let idx = -1;
  for (let i = 0; i < app.steps.length; i++) {
    if (app.steps[i].el.getBoundingClientRect().top <= line) idx = i;
    else break;
  }
  setActive(idx);
}

function moveRail(el) {
  const rail = document.querySelector('#solveSteps .step-rail');
  if (!rail) return;
  if (!el) { rail.style.opacity = '0'; return; }
  const tf = `translateY(${el.offsetTop}px) scaleY(${el.offsetHeight / 100})`;
  if (rail.style.opacity !== '1') {
    // 第一次出现：直接放到位置上再淡入，不从顶上滑下来
    rail.style.transition = 'none';
    rail.style.transform = tf;
    void rail.offsetWidth;
    rail.style.transition = '';
    rail.style.opacity = '1';
    return;
  }
  rail.style.transform = tf;
}

function setActive(i) {
  if (i === app.active || !app.steps.length) return;
  app.active = i;
  app.steps.forEach((s, j) => {
    s.el.classList.toggle('is-active', j === i);
    if (j === i) s.el.setAttribute('aria-current', 'step');
    else s.el.removeAttribute('aria-current');
  });
  const s = app.steps[i] || null;
  moveRail(s?.el);
  meter.begin('step');
  const mark = app.active;
  setTimeout(() => { if (app.active === mark) meter.end('step'); }, motion.ms('move') + 100);
  showStep(s);
}

// 标签里的点名和步骤里排出来的一样带下标（B1C → B₁C）；参数值、图上的文字、函数名照原样
function chipHtml(c) {
  const text = esc(c.text);
  return ['point', 'seg', 'tri', 'angle', 'poly'].includes(c.kind) ? text.replace(/([A-Za-z])(\d+)/g, '$1<sub>$2</sub>') : text;
}

function showStep(s) {
  const box = $('pinRefs');
  if (!app.pin || !box) return;
  const refs = s?.refs;
  if (!s || !refs || (isEmptyRefs(refs) && !refs.params.size)) {
    app.pin.unfocus();
    box.innerHTML = s ? `<span class="pin-label">${esc(P('nothingInStep'))}</span>` : '';
    return;
  }
  if (isEmptyRefs(refs)) app.pin.unfocus();
  else app.pin.focus(refs);
  setParams(refs.params);
  box.innerHTML = `<span class="pin-label">${esc(P('thisStep'))}</span>`
    + refs.chips.map((c, k) => `<button type="button" class="pin-chip${c.kind === 'param' ? ' param' : ''}" data-k="${k}">${chipHtml(c)}</button>`).join('');
  for (const b of box.querySelectorAll('.pin-chip')) {
    const chip = refs.chips[Number(b.dataset.k)];
    if (chip.kind === 'param') {
      b.addEventListener('click', () => setParams(new Map(chip.sub.params)));
      continue;
    }
    const on = () => app.pin?.focus(subRefs(chip.sub));
    const off = () => { if (app.steps[app.active] === s) app.pin?.focus(refs); };
    b.addEventListener('mouseenter', on);
    b.addEventListener('mouseleave', off);
    b.addEventListener('focus', on);
    b.addEventListener('blur', off);
  }
}

let scrollQueued = false;
addEventListener('scroll', () => {
  if (!app.steps.length || scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(() => {
    scrollQueued = false;
    if (performance.now() < app.lockUntil) return;
    updateActiveFromScroll();
  });
}, { passive: true });

addEventListener('resize', () => {
  if (!app.steps.length) return;
  layoutSpacer();
  moveRail(app.steps[app.active]?.el);
  updateActiveFromScroll();
});

// ====================== 语言、查看方式 ======================
const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');

function applyReduce() {
  const sys = reduceQuery.matches;
  const on = sys || userReduce;
  root.classList.toggle('reduce-motion', on);
  $('reduceToggle').checked = on;
  $('reduceToggle').disabled = sys;
  $('reduceSys').textContent = P(sys ? 'reduceSysOn' : 'reduceSysOff');
}

function meterFmt(s) {
  const seg = P('seg');
  return P('meterLast')({ ...s, name: seg[s.name] ?? s.name });
}

function applyMeter() {
  const on = $('meterToggle').checked;
  const panel = $('meterPanel');
  panel.hidden = !on;
  meter.setPanel(on ? panel : null, meterFmt);
  if (on && !globalThis.__motion?.stats.length) panel.textContent = P('meterEmpty');
}

function applyLanguage(lang) {
  setLang(lang);
  $('langSelect').value = getLang();
  document.title = P('title');
  applyDom();
  applyProto();
  applyReduce();
  applyMeter();
  renderExampleChips();
}

function init() {
  const q = new URLSearchParams(location.search);
  applyLanguage(q.get('lang') || 'zh');
  userReduce = q.get('reduce') === '1';
  applyReduce();
  $('slowToggle').checked = q.get('slow') === '1';
  root.classList.toggle('slow-motion', $('slowToggle').checked);
  $('meterToggle').checked = q.get('meter') === '1';
  applyMeter();

  $('langSelect').addEventListener('change', () => {
    applyLanguage($('langSelect').value);
    // 换语言：当前的题直接按新语言显示，不重放作图（换语言不是“新结果”）
    if (app.ex) loadExample(findExample(app.ex.id), { instant: true });
  });
  $('exampleList').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (b) loadExample(findExample(b.dataset.id));
  });
  $('streamBtn').addEventListener('click', () => streamRun());
  $('repairBtn').addEventListener('click', () => repairRun());
  $('solveBtn').addEventListener('click', () => openSolution());
  $('reduceToggle').addEventListener('change', () => { userReduce = $('reduceToggle').checked; applyReduce(); });
  reduceQuery.addEventListener('change', applyReduce);
  $('slowToggle').addEventListener('change', () => root.classList.toggle('slow-motion', $('slowToggle').checked));
  $('meterToggle').addEventListener('change', applyMeter);
  for (const id of ['figure', 'sliders']) $(id).addEventListener('pointerdown', skipChoreography, true);

  const ex = q.get('ex') ? findExample(q.get('ex')) : null;
  const demo = q.get('demo');
  if (demo === 'stream') streamRun(q.get('ex'));
  else if (demo === 'repair') repairRun();
  else if (ex) {
    const done = loadExample(ex);
    if (q.get('solve') === '1') done.then(() => openSolution());
  }
}

// 验证用：截图脚本、浏览器里的检查从这里读状态（App 里没有这个）。
// settle()：把正在播的动画、逐条核对、参数弹簧都直接跳到结束——屏幕外的 WebKit 里页面算“隐藏”，
// 动画时钟和 requestAnimationFrame 都不走（定时器照走），只能这样看各段结束时的样子。
function settle() {
  for (const a of document.getAnimations()) { try { a.finish(); } catch { /* 无限循环的动画（转圈）不能 finish */ } }
  app.construct?.finish(); // 立体图按定时器逐个显示，也直接显示完
  app.scan?.stop();
  for (const s of app.springs.values()) if (s.moving) s.jump(s.target);
  return 'settled';
}
globalThis.__proto = { app, loadExample, openSolution, findExample, streamRun, repairRun, setActive, updateActiveFromScroll, readingLine, settle };

init();
