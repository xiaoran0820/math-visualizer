import { buildScene } from './lib/scene.js';
import { render2d } from './lib/render2d.js';
import { render3d } from './lib/render3d.js';
import { renderMarkdown, renderInline, esc } from './lib/markdown.js';
import { parsePartialJSON, PARTIAL } from './lib/partial-json.js';
import { ImageEditor } from './lib/image.js';
import { RunController } from './lib/runs.js';
import { createApi, normalizeBaseUrl } from './lib/api.js';
import { createDeviceApi, createOllamaDevicePlugin } from './lib/api-device.js';
import { runPipeline, isPerfect, fixAnalysisText } from './lib/pipeline.js';
import { extractFacts, verifyFacts } from './lib/constraints.js';
import { tooLittleText, ocrQuality, ocrRetryHintFor, pickBetterOcr, ocrLangFor, ocrLangOf, dedupeOcr, dropOcrPreamble, cleanModelText, dropRunawayFigure, ocrRunawayWatch } from './lib/prompts.js';
import { examplesFor } from './examples.js';
import { t, applyDom, setLang, getLang, resolveLang, say, factText, addedText, errorText, categoryText, htmlLang } from './lib/i18n.js';
import { setDisplayWords } from './lib/display-words.js';
import { buildTranslateRequest, applyTranslation, parseTranslation } from './lib/translate.js';
import { holdOpenMath } from './motion/stream-text.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d = null) { try { return localStorage.getItem(`mv.${k}`) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`mv.${k}`, v); } catch { /* 隐私模式等情况下忽略 */ } },
};

const app = {
  mode: 'photo',
  model: null,
  health: null,
  editor: null,
  problem: '',
  image: null,
  hint: '',
  analysis: null,
  source: null,
  example: null,
  sceneState: {},
  scene: null,
  view: null,
  players: new Map(),
  commands: [],
  facts: [], // 从题目文字里提取的、可以自动核对的条件（lib/constraints.js）
  added: [], // 程序按题目补画的内容
  ocrQuality: null, // 最近一次识别的质量（lib/prompts.js 的 ocrQuality）
  perf: [], // 最近几次模型请求的分阶段耗时，设置里的“性能数据”
  steps: {}, // 进度条每一步的状态和说明（换界面语言时按新语言重写说明）
  lastError: null, // 正在显示的报错（换语言时重新显示）
  solveKey: 'solve.generate', // “解题思路”按钮当前的文字
  // 第二档多语言：模型写的中文原文（作图、核对都用它），以及按界面语言翻好的版本
  original: null, // { analysis, commands }
  translated: {}, // { ja: { analysis, commands, report }, en: … }
  shownLang: 'zh', // 现在显示的是哪种语言的版本
};

// ====================== 界面语言 ======================
// 设置里存 'auto'（跟随系统）或 'zh' / 'ja' / 'en'。第一次打开这一版时：这台设备以前用过数形（存过数据）
// 就记成 'zh'，保持原来的中文界面；新用户记成 'auto'，跟随系统语言。
function langSetting() {
  let v = store.get('lang', null);
  if (v === null) {
    let used = false;
    try { used = ['mode', 'model', 'text', 'ocrLang', 'ocrLastLang', 'server', 'engine'].some((k) => localStorage.getItem(`mv.${k}`) !== null); } catch { /* 读不到就当新用户 */ }
    v = used ? 'zh' : 'auto';
    store.set('lang', v);
  }
  return v;
}

function applyLang() {
  const lang = setLang(resolveLang(langSetting(), navigator.languages?.length ? navigator.languages : [navigator.language]));
  setDisplayWords({ yes: t('word.yes'), no: t('word.no'), otherwise: t('word.otherwise') });
  applyDom(document);
  document.title = t('app.title');
  $('appTitleMeta')?.setAttribute('content', t('app.name'));
  // 安装到主屏幕时用的名字：网页清单按语言分三份
  $('manifestLink')?.setAttribute('href', lang === 'zh' ? '/manifest.webmanifest' : `/manifest-${lang}.webmanifest`);
  document.documentElement.classList.remove('i18n-pending');
  return lang;
}

// 在设置里换了语言：页面上已经显示的东西也换成新语言（模型写的内容除外）
function relocalize() {
  applyLang();
  renderExampleChips();
  markExample(app.example?.id || null);
  setMode(app.mode);
  updatePrivacy(app.health);
  for (const [name, st] of Object.entries(app.steps)) setStep(name, st.status, st.meta);
  if (app.lastError && !$('errorBox').hidden) showError(app.lastError);
  if (app.source === 'example' && app.example) {
    const ex = examplesFor(getLang()).find((e) => e.id === app.example.id);
    if (ex) loadExample(ex);
  } else if (app.analysis) {
    if (app.analysis.category) $('figCategory').textContent = categoryText(app.analysis.category);
    if (!app.analysis.layout) $('layoutText').innerHTML = `<span class="muted">${esc(t('card.none'))}</span>`;
    if (!solves.running) $('solveBtn').textContent = t(app.solveKey);
    if (app.ocrQuality) showOcrWarning(app.ocrQuality);
    // 模型写的说明该显示哪个版本：中文界面或关了翻译显示原文；其它语言用翻好的版本，还没翻过的现在翻（不影响图形）
    const want = getLang() === 'zh' || !translateEnabled() ? 'zh' : getLang();
    if (app.original && want !== app.shownLang) {
      if (want === 'zh') showVersion(null, 'zh');
      else if (app.translated[want]) { showVersion(app.translated[want], want); setStep('translate', app.translated[want].step.status, app.translated[want].step.meta); }
      else { drawFigure(app.commands); translateLater(); }
    } else drawFigure(app.commands);
  }
  updateTranslateStep();
  if ($('figTitle').dataset.default) $('figTitle').textContent = t('card.figure');
  checkHealth();
}

// 模型在哪里运行：
//   默认：连接服务端（网页版同源；手机 App 里填写电脑上服务的地址）
//   ?engine=device：本机模型客户端。打包成 App 后使用原生插件 LocalModel（llama.cpp）；
//                   在电脑浏览器里调试时由 Ollama 扮演这个插件
function makeApi() {
  // 打包成 App 且带有本机模型插件时，默认在手机上运行；否则默认连接服务
  const nativeModel = !!window.Capacitor?.Plugins?.LocalModel && !!window.Capacitor?.isNativePlatform?.();
  const engine = new URLSearchParams(location.search).get('engine') || store.get('engine', nativeModel ? 'device' : 'server');
  if (engine === 'device') {
    const native = window.Capacitor?.Plugins?.LocalModel;
    const plugin = native || createOllamaDevicePlugin({ model: store.get('model') || undefined });
    return createDeviceApi({ plugin, model: store.get('model') || 'qwen3.5:2b-q4_K_M' });
  }
  return createApi({ baseUrl: store.get('server', '') });
}
let api = makeApi();
// 是否运行在打包后的 App 里（Capacitor 会注入 window.Capacitor）
const isNativeApp = () => !!window.Capacitor?.isNativePlatform?.();
// 页面不是由本项目的服务提供时（打包进 App，或 capacitor:// / file:// 打开），必须先设置服务地址
const needsServer = () => api.kind !== 'device' && !api.baseUrl && (isNativeApp() || !/^https?:$/.test(location.protocol));

// 识别/分析流程、解题思路各用一个任务控制器：新任务开始时旧任务自动作废，旧回调不会再改界面
const runs = new RunController({ onRunningChange: (on) => setRunning(on) });
const solves = new RunController({ onRunningChange: (on) => setSolving(on) });

// ====================== 初始化 ======================
// 翻译模型写的说明（第二档多语言）：设置里可以关；中文界面不需要。
// 没设置过时默认打开，只有“手机上的本机模型 + 日文界面”默认关：手机上 2B 原模型的日文译文常用错词、中日混杂
// （开发集和过去问开发集共 20 道题逐条核对过，见 eval/LOG.md），日文读者看模型写的中文原文反而不容易误解。
function translateDefault() { return api.kind === 'device' && getLang() === 'ja' ? 'off' : 'on'; }
function translateEnabled() { return (store.get('translateOutput') || translateDefault()) !== 'off'; }
function updateTranslateStep() {
  const el = document.querySelector('.step[data-step="translate"]');
  if (el) el.hidden = getLang() === 'zh' || !translateEnabled() || !app.steps.translate || app.steps.translate.status === 'skip';
}

function init() {
  applyLang();
  updatePrivacy(null);
  app.editor = new ImageEditor($('imgCanvas'), { onChange: updatePhotoUI });

  document.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('pickBtn').addEventListener('click', () => $('fileInput').click());
  $('replaceBtn').addEventListener('click', () => $('fileInput').click());
  $('cameraBtn').addEventListener('click', openCamera);
  $('rotateBtn').addEventListener('click', () => app.editor.rotate());
  $('clearCropBtn').addEventListener('click', () => app.editor.clearCrop());
  for (const id of ['fileInput', 'cameraInput']) {
    $(id).addEventListener('change', (e) => { const f = e.target.files?.[0]; if (f) loadImage(f); e.target.value = ''; });
  }
  const drop = $('drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) loadImage(f);
  });
  document.addEventListener('paste', (e) => {
    const item = [...(e.clipboardData?.items || [])].find((x) => x.type.startsWith('image/'));
    if (!item) return;
    e.preventDefault();
    setMode('photo');
    loadImage(item.getAsFile());
  });

  buildSymbols();
  const ta = $('textInput');
  ta.value = store.get('text', '');
  ta.addEventListener('input', () => { store.set('text', ta.value); updateTextPreview(); });
  updateTextPreview();

  $('runBtn').addEventListener('click', runFromInput);
  $('stopBtn').addEventListener('click', () => runs.stop());
  ta.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') runFromInput(); });

  buildExamples();
  $('figTitle').dataset.default = '1';
  $('editBtn').addEventListener('click', () => toggleEdit(true));
  $('cancelEditBtn').addEventListener('click', () => toggleEdit(false));
  $('reanalyzeBtn').addEventListener('click', () => {
    const text = $('problemText').value.trim();
    if (!text) return;
    toggleEdit(false);
    start({ text, image: app.image, hint: app.hint, skipOcr: true });
  });
  $('applyCmdBtn').addEventListener('click', applyCommandEdits);
  $('cmdText').addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') applyCommandEdits(); });
  $('syntaxBtn').addEventListener('click', () => openHelp('syntax'));
  $('helpBtn').addEventListener('click', () => openHelp('help'));
  $('settingsBtn').addEventListener('click', openSettings);
  $('serverTestBtn').addEventListener('click', testServer);
  $('settingsForm').addEventListener('submit', saveSettings);
  $('perfClearBtn')?.addEventListener('click', () => { app.perf.length = 0; renderPerf(); });
  $('solveBtn').addEventListener('click', solve);
  $('modelSelect').addEventListener('change', (e) => { app.model = e.target.value; store.set('model', app.model); });

  setMode(store.get('mode', 'photo'));
  checkHealth();
  if (needsServer()) openSettings();
  registerServiceWorker();
  setInterval(() => { if (!app.health?.connected) checkHealth(); }, 15000);

  let lastW = window.innerWidth;
  window.addEventListener('resize', debounce(() => {
    if (Math.abs(window.innerWidth - lastW) < 40) return;
    lastW = window.innerWidth;
    if (app.commands.length) drawFigure(app.commands);
  }, 250));
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (app.commands.length) drawFigure(app.commands); });

  // 动效（规范 docs/ui-motion.md）：卡片淡入播完就去掉标记（见 reveal）
  document.addEventListener('animationend', (e) => { if (e.animationName === 'mv-fade') e.target.classList.remove('is-entering'); });
  // iOS 上，页面里没有 touchstart 监听时，按钮按下的 :active 样式不出现（Apple《Safari Web Content Guide》：
  // :active 只在元素或它的上层有 touch 事件监听时才触发），按下的反馈就看不到。空的被动监听不拦滚动。真机上还没验过。
  document.addEventListener('touchstart', () => {}, { passive: true });
}

// 系统设置里打开了“减少动态效果”（iOS：设置 → 辅助功能 → 动态效果 → 减弱动态效果）。每次用的时候现查，设置改了马上跟着变
function reduceMotion() {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// 卡片、进度出现：只在从隐藏变成显示的那一下淡入 150 ms，不上滑（规范 4.5；动画在 styles.css 的 .is-entering）。
// 已经显示的不再播；中途又被隐藏的，下次显示时从头播（display: none 会取消正在播的动画）。减少动态效果时直接出现
function reveal(id) {
  const el = $(id);
  if (!el.hidden) return;
  if (!reduceMotion()) el.classList.add('is-entering');
  el.hidden = false;
}

// PWA：只有在安全环境（https 或 localhost）下浏览器才允许注册；打包进 App 时由 App 自己负责离线，不需要它
function registerServiceWorker() {
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!('serviceWorker' in navigator) || !secure || !/^https?:$/.test(location.protocol) || isNativeApp()) return;
  navigator.serviceWorker.register('/sw.js').catch(() => { /* 不影响正常使用 */ });
}

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
function throttle(fn, ms) {
  let last = 0, timer = null, pending = null;
  const run = () => { last = performance.now(); timer = null; const a = pending; pending = null; fn(...a); };
  const wrapped = (...a) => {
    pending = a;
    if (timer) return;
    const wait = Math.max(0, ms - (performance.now() - last));
    timer = setTimeout(run, wait);
  };
  wrapped.flush = () => { if (timer) { clearTimeout(timer); run(); } };
  wrapped.cancel = () => { clearTimeout(timer); timer = null; pending = null; };
  return wrapped;
}

// ====================== 本地模型状态 ======================
function updatePrivacy(h) {
  const el = document.querySelector('.privacy');
  if (api.kind === 'device') {
    el.textContent = t('privacy.device');
    el.classList.remove('warn');
  } else if (h && h.local === false) {
    el.innerHTML = t('privacy.remote', { host: esc(h.endpointHost || t('privacy.otherMachine')) });
    el.classList.add('warn');
  } else {
    el.textContent = t('privacy.default');
    el.classList.remove('warn');
  }
}

async function checkHealth() {
  let h;
  if (needsServer()) {
    h = { connected: false, models: [], error: t('health.needServer'), needsServer: true };
  } else {
    try {
      h = await api.health();
    } catch (e) {
      h = { connected: false, models: [], error: errorText(e), serverDown: true };
    }
  }
  app.health = h;
  updatePrivacy(h);
  const sel = $('modelSelect');
  const dot = $('modelDot');
  const banner = $('banner');
  if (!h.connected) {
    dot.className = 'dot bad';
    sel.innerHTML = `<option>${esc(t('model.notConnected'))}</option>`;
    sel.disabled = true;
    const toServer = h.serverDown || h.needsServer;
    // 服务端、手机插件给出的原因带 errorKey 时按当前语言显示（中文界面显示原文）
    const why = h.errorKey ? errorText({ message: h.error || '', key: h.errorKey, params: h.errorParams }) : (h.error || '');
    banner.innerHTML = `${t(toServer ? 'banner.notConnectedServer' : 'banner.notConnectedModel')}${esc(why)} ${t('banner.tryExamples')} <a href="#" id="bannerHelp">${t(toServer ? 'banner.openSettings' : 'banner.installSteps')}</a>`;
    banner.hidden = false;
    $('bannerHelp')?.addEventListener('click', (e) => { e.preventDefault(); if (h.serverDown || h.needsServer) openSettings(); else openHelp('help'); });
    return;
  }
  dot.className = 'dot ok';
  sel.disabled = false;
  const saved = store.get('model');
  const names = h.models.map((m) => m.name);
  app.model = names.includes(saved) ? saved : h.defaultModel;
  sel.innerHTML = h.models.map((m) => `<option value="${esc(m.name)}"${m.name === app.model ? ' selected' : ''}>${esc(m.name)}${m.vision ? '' : esc(t('model.noVision'))}</option>`).join('');
  sel.title = t('model.titleOllama', { version: h.version || '' });
  if (!h.models.length) {
    banner.innerHTML = t('banner.noModels', { model: esc(h.configuredModel || 'qwen3.5:4b-q4_K_M') });
    banner.hidden = false;
  } else if (!h.models.some((m) => m.vision)) {
    banner.innerHTML = t('banner.noVision');
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
}

// ====================== 输入 ======================
function setMode(mode) {
  app.mode = mode === 'text' ? 'text' : 'photo';
  store.set('mode', app.mode);
  document.querySelectorAll('.seg-btn').forEach((b) => {
    const on = b.dataset.mode === app.mode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  $('photoPane').hidden = app.mode !== 'photo';
  $('textPane').hidden = app.mode !== 'text';
  $('runBtn').textContent = t(app.mode === 'photo' ? 'run.photo' : 'run.text');
  if (app.mode === 'photo') app.editor.draw();
}

async function loadImage(file) {
  try {
    setMode('photo');
    await app.editor.load(file);
  } catch (e) {
    showError(e);
  }
}

function updatePhotoUI() {
  const has = app.editor.hasImage;
  $('dropEmpty').hidden = has;
  $('dropPreview').hidden = !has;
  $('clearCropBtn').hidden = !app.editor.crop;
  if (has) requestAnimationFrame(() => app.editor.draw());
}

const SYMBOLS = ['²', '³', '√', 'π', '≤', '≥', '≠', '±', '∠', '△', '⊥', '∥', '°', '∈', '∞', 'α', 'θ', '·'];
function buildSymbols() {
  const box = $('symbols');
  box.innerHTML = SYMBOLS.map((s) => `<button type="button" data-s="${s}">${s}</button>`).join('') + `<button type="button" data-s="$  $" title="${esc(t('symbols.latex'))}" data-i18n-title="symbols.latex">$…$</button>`;
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const ta = $('textInput');
    const s = b.dataset.s;
    const { selectionStart: a, selectionEnd: z, value } = ta;
    ta.value = value.slice(0, a) + s + value.slice(z);
    const caret = s === '$  $' ? a + 2 : a + s.length;
    ta.focus();
    ta.setSelectionRange(caret, caret);
    ta.dispatchEvent(new Event('input'));
  });
}

const updateTextPreview = debounce(() => {
  const v = $('textInput').value;
  const show = /\$|\\\(|\\\[/.test(v);
  $('textPreview').hidden = !show;
  if (show) $('textPreview').innerHTML = renderMarkdown(v);
}, 150);

async function openCamera() {
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch || !navigator.mediaDevices?.getUserMedia) { $('cameraInput').click(); return; }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
  } catch {
    $('fileInput').click();
    return;
  }
  const dlg = $('cameraDialog'), video = $('cameraVideo');
  video.srcObject = stream;
  const stop = () => { stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  $('shootBtn').onclick = () => {
    const c = document.createElement('canvas');
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    c.toBlob((blob) => { if (blob) loadImage(blob); }, 'image/jpeg', 0.92);
    dlg.close();
  };
  $('cameraCancelBtn').onclick = () => dlg.close();
  dlg.addEventListener('close', stop, { once: true });
  dlg.showModal();
}

// ====================== 流程 ======================
function runFromInput() {
  if (app.mode === 'photo') {
    if (!app.editor.hasImage) { showError(new Error(t('err.noImage'))); return; }
    start({ image: app.editor.toDataURL(1600, 0.9), hint: $('hint').value.trim() });
  } else {
    const text = $('textInput').value.trim();
    if (!text) { showError(new Error(t('err.noText'))); $('textInput').focus(); return; }
    start({ text });
  }
}

function setRunning(on) {
  $('runBtn').disabled = on;
  $('stopBtn').hidden = !on;
  $('reanalyzeBtn').disabled = on;
}

async function start({ image = null, text = '', hint = '', skipOcr = false }) {
  const run = runs.begin(); // 先作废上一个任务：它之后的回调、报错、收尾都不会再改动界面
  resetResults();
  app.source = 'model';
  app.example = null;
  markExample(null);
  app.image = image;
  app.hint = hint;
  const needOcr = !!image && !skipOcr;
  $('empty').hidden = true;
  reveal('progress');
  setStep('ocr', needOcr ? 'wait' : 'skip');
  setStep('analyze', 'wait');
  setStep('check', 'skip');
  setStep('translate', 'skip');
  updateTranslateStep();
  if (window.innerWidth < 900) $('results').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  let failed = needOcr ? 'ocr' : 'analyze';
  try {
    let problem = text;
    if (needOcr) problem = await recognize(run, image, hint);
    else showProblem(problem);
    if (!run.alive()) return;
    app.problem = problem;
    failed = 'analyze';
    await runAnalysis(run, problem, analysisImage(problem, image), hint, (step) => { failed = step; });
    if (!run.alive() || !app.analysis) return;
    // 作图、核对、修正都用模型写的中文完成；界面是日文、英文时，再把说明文字和图上的标签翻过去（失败也不影响图形）
    app.original = { analysis: { ...app.analysis }, commands: app.commands.slice() };
    app.translated = {};
    app.shownLang = 'zh';
    await translateShown(run);
  } catch (e) {
    if (!run.alive()) return; // 已被新任务取代
    if (run.signal.aborted) {
      setStep(failed, 'error', () => t('step.stopped'));
    } else {
      setStep(failed, 'error', () => t('step.failed'));
      showError(e);
    }
  } finally {
    runs.finish(run); // 只有仍是当前任务时才会关闭“运行中”状态
  }
}

// 分析题意只用识别出的文字（自动评测也是这样测的）：2026-11-10 在 Mac 上实测，附上原图时 2B 的输出多了一倍
// （585 → 1247 token），而且开始重复绕圈子。只有识别结果里几乎没有题目文字时（R7-1 只识别出「【图形】没有图形。」），
// 才把原图交给分析，作为补救（识别时已经重试过一次）。
function analysisImage(problem, image) {
  return image && tooLittleText(problem) ? image : null;
}

// meta 可以是文字，也可以是返回文字的函数：步骤结束后的说明写成函数，换界面语言时按新语言重写
function setStep(name, status, meta = '') {
  const el = document.querySelector(`.step[data-step="${name}"]`);
  if (!el) return;
  app.steps[name] = { status, meta };
  el.className = `step ${status === 'wait' ? '' : status}`;
  el.querySelector('.meta').textContent = typeof meta === 'function' ? meta() : meta;
}

// 步骤计时器：stop() 可以重复调用；任务被取代后自动停止，不会一直在后台刷新
function ticker(step, run) {
  const t0 = performance.now();
  let extra = '', secs = null;
  const show = () => setStep(step, 'active', `${t('unit.seconds', { s: ((performance.now() - t0) / 1000).toFixed(1) })}${extra}`);
  const id = setInterval(() => { if (run.alive()) show(); else stop(); }, 200);
  function stop() {
    if (secs === null) { clearInterval(id); secs = (performance.now() - t0) / 1000; }
    return secs;
  }
  if (run.alive()) show();
  return { note(s) { extra = s ? ` · ${s}` : ''; }, stop };
}

async function recognize(run, image, hint) {
  const tk = ticker('ocr', run);
  const setting = store.get('ocrLang', 'auto');
  // “自动”时按上一道题的语言：上一道是日文题，这道也检查是否被译成了中文
  const lang = ocrLangFor(setting, store.get('ocrLastLang', ''));
  let text = '';
  try {
    text = await recognizeOnce(run, image, hint, tk);
    // 不只看字数：公式在中间断掉、整题被译成中文时也重试，并按质量而不是长度选结果。
    let q = ocrQuality(text, { lang });
    if (run.alive() && q.needsRetry) {
      let again = '';
      try {
        again = await recognizeOnce(run, image, ocrRetryHintFor(q.reasons, hint), tk, t('ocr.retrying'));
      } catch (e) {
        if (run.signal.aborted || !text) throw e; // 重试出错时，用第一次的结果
      }
      if (run.alive() && again && pickBetterOcr(again, text, { lang })) text = again;
      q = ocrQuality(text, { lang });
    }
    app.ocrQuality = { ...q, langSetting: setting };
    if (run.alive() && text) store.set('ocrLastLang', ocrLangOf(q, store.get('ocrLastLang', '')));
  } finally {
    tk.stop();
  }
  const secs = tk.stop();
  if (!run.alive()) return '';
  if (!text) throw new Error(t('err.ocrEmpty'));
  showProblem(text);
  showOcrWarning(app.ocrQuality);
  setStep('ocr', 'done', () => t('unit.seconds', { s: secs.toFixed(1) }));
  return text;
}

// 识别一次，边生成边显示。【图形】部分跑偏（同一行出现第 3 次，或超过 350 字）或正文整行重复时停下，去掉跑偏的图形描述
async function recognizeOnce(run, image, hint, tk, label = '') {
  let text = '', looped = false;
  showProblem('', true);
  const render = throttle(() => { if (run.alive()) showProblem(text, true); }, 120);
  const ac = new AbortController();
  const stopWithRun = () => ac.abort();
  if (run.signal.aborted) ac.abort();
  else run.signal.addEventListener('abort', stopWithRun, { once: true });
  const watch = ocrRunawayWatch(() => { looped = true; tk.note([label, t('ocr.runaway')].filter(Boolean).join(' · ')); ac.abort(); });
  try {
    await api.recognize({ image, hint, model: app.model }, ac.signal, (ev) => {
      if (ev.t === 'done') { recordPerf('ocr', ev.stats, { attempt: label ? 2 : 1 }); return; }
      if (!run.alive() || looped) return;
      if (ev.t !== 'delta') return;
      text += ev.v;
      tk.note([label, t('ocr.chars', { n: text.length })].filter(Boolean).join(' · '));
      render();
      watch(text);
    });
  } catch (e) {
    if (!looped || run.signal.aborted) throw e;
  } finally {
    render.cancel();
    run.signal.removeEventListener('abort', stopWithRun);
  }
  // 去掉开场白要在去重之前：开场白只出现一次，留着的话整段抄两遍就认不出来
  return dropRunawayFigure(dedupeOcr(dropOcrPreamble(cleanText(text))));
}

const cleanText = cleanModelText;

// 分析 → 核对题目条件 → 必要时修正或重新生成（流程在 lib/pipeline.js，评测脚本用的是同一份）
async function runAnalysis(run, problem, image, hint, setFailed) {
  const tk = ticker('analyze', run);
  let latest = '', shownCount = -1, checkTk = null, best = null;
  const live = throttle(() => {
    if (!run.alive()) return;
    const a = parsePartialJSON(latest);
    if (!a || typeof a !== 'object') return;
    applyAnalysis(fixAnalysisText(a), false); // 预览的说明文字和最终结果一样还原反斜杠（命令照旧）
    const cmds = completeCommands(a.commands);
    if (cmds.length !== shownCount && cmds.length) {
      shownCount = cmds.length;
      tk.note(t('analyze.cmds', { n: cmds.length }));
      drawFigure(cmds, { live: true });
    }
  }, 350);
  const progress = (note) => {
    if (!checkTk) { checkTk = ticker('check', run); setFailed('check'); }
    const sum = best && best.total ? t('progress.sum', { sat: best.sat, total: best.total }) : best?.errors.length ? t('progress.cmdErrors', { n: best.errors.length }) : '';
    checkTk.note([sum, note].filter(Boolean).join(t('sep.comma')));
  };
  let res;
  try {
    res = await runPipeline({
      text: problem, image, hint, model: app.model, api, signal: run.signal,
      onEvent: (ev) => {
        if (!run.alive()) return;
        if (ev.type === 'facts') app.facts = ev.facts;
        else if (ev.type === 'delta' && ev.attempt === 1) { latest = ev.text; live(); }
        else if (ev.type === 'analyze-done') {
          recordPerf('analyze', ev.stats, { attempt: ev.attempt });
          if (ev.attempt === 1) {
            live.cancel();
            const secs = tk.stop();
            const tps = ev.stats?.tokensPerSecond ? Math.round(ev.stats.tokensPerSecond) : 0;
            setStep('analyze', ev.candidate ? 'done' : 'error', ev.candidate
              ? () => `${t('unit.seconds', { s: secs.toFixed(1) })}${tps ? t('analyze.speed', { n: tps }) : ''}`
              : () => t('analyze.badFormat'));
          }
        } else if (ev.type === 'best') {
          best = ev.candidate;
          showCandidate(best);
        } else if (ev.type === 'repair-start') progress(t('progress.repairing'));
        else if (ev.type === 'repair-done') recordPerf('repair', ev.stats);
        else if (ev.type === 'analyze-start' && ev.attempt > 1) progress(t('progress.regenerating', { n: ev.attempt }));
      },
    });
  } finally {
    live.cancel();
    tk.stop();
    checkTk?.stop();
  }
  if (!run.alive()) return;
  const b = res.best;
  if (app.shown !== b) showCandidate(b);
  if (!b.total && !b.errors.length && res.calls === 1 && !b.added.length) return; // 没有可核对的条件，命令也没出错
  const checkSecs = checkTk ? checkTk.stop() : null;
  const summary = () => [
    b.total ? t('progress.sum', { sat: b.sat, total: b.total }) : '',
    b.added.length ? t('progress.added', { n: b.added.length }) : '',
    b.errors.length ? t('progress.cmdErrors', { n: b.errors.length }) : '',
    res.calls > 1 ? t('progress.calls', { n: res.calls }) : '',
    checkSecs !== null ? t('unit.seconds', { s: checkSecs.toFixed(1) }) : '',
  ].filter(Boolean).join(' · ') + (isPerfect(b) ? '' : t('progress.seeBelow'));
  setStep('check', isPerfect(b) ? 'done' : 'warn', summary);
}

// ====================== 翻译模型写的说明（第二档多语言） ======================
// 只换给人看的文字：title、knowns、goal、layout、insight 和图上的标签；命令和坐标不变，所以图形、核对结果都和原来一样。
// 每一处译文都要保住原文的公式和数字（lib/translate.js 检查），不过关的那一处保留中文。
async function translateShown(run, lang = getLang()) {
  if (lang === 'zh' || !translateEnabled() || !app.original) return;
  const req = buildTranslateRequest(app.original.analysis, app.original.commands);
  if (req.empty) return; // 模型这次写的都不是中文（例如只有公式），不用翻
  const tk = ticker('translate', run);
  updateTranslateStep();
  let text = '', failed = null;
  try {
    await api.translate({ payload: req.payload, lang, model: app.model }, run.signal, (ev) => {
      if (ev.t === 'done') { recordPerf('translate', ev.stats); return; }
      if (ev.t !== 'delta' || !run.alive()) return;
      text += ev.v;
      tk.note(t('ocr.chars', { n: text.length }));
    });
  } catch (e) {
    failed = e;
  }
  const secs = tk.stop();
  if (!run.alive()) return;
  if (failed && run.signal.aborted) { setStep('translate', 'error', () => t('step.stopped')); return; }
  let parsed = null;
  if (!failed) parsed = parseTranslation(cleanText(text)); // 不是完整的 JSON 时为 null：全部保留中文
  const out = applyTranslation(app.original.analysis, app.original.commands, req, parsed, lang);
  const kept = out.report.fieldsKept.length + out.report.labelsKept;
  const total = out.report.fields + out.report.labels;
  // 进度里这一步的说明跟着这个语言版本走（换回这个语言时显示它自己的用时）
  out.step = {
    status: parsed && !kept ? 'done' : 'warn',
    meta: () => [
      t('unit.seconds', { s: secs.toFixed(1) }),
      !parsed || kept >= total ? t('translate.failed') : kept ? t('translate.kept', { n: kept }) : '',
    ].filter(Boolean).join(' · '),
  };
  if (parsed && kept < total) {
    app.translated[lang] = out;
    if (getLang() === lang) showVersion(out, lang);
  }
  setStep('translate', out.step.status, out.step.meta);
}

// 换语言后补翻（结果已经显示出来的时候）
async function translateLater() {
  const run = runs.begin();
  try { await translateShown(run); } finally { runs.finish(run); }
}

// 显示某个语言版本的说明和标签；out 为 null 时显示模型写的中文原文
function showVersion(out, lang) {
  const src = out || app.original;
  if (!src) return;
  const keep = new Set(out ? out.report.fieldsKept : TRANSLATE_KEYS_ALL);
  const solveKey = app.solveKey, solveDisabled = $('solveBtn').disabled;
  applyAnalysis({ ...app.analysis, ...src.analysis, commands: src.commands }, true, (key) => (keep.has(key) ? 'zh-CN' : htmlLang(lang)));
  setSolveLabel(solveKey); // 已经生成的解题思路不受影响
  $('solveBtn').disabled = solveDisabled;
  app.shownLang = out ? lang : 'zh';
}
const TRANSLATE_KEYS_ALL = ['title', 'goal', 'layout', 'insight', ...Array.from({ length: 20 }, (_, i) => `knowns[${i}]`)];

// 显示一版作图结果（随时可能被更好的一版替换）
function showCandidate(c) {
  app.shown = c;
  for (const k of Object.keys(app.sceneState)) delete app.sceneState[k];
  app.added = c.added || [];
  applyAnalysis({ ...c.analysis, commands: c.commands }, true);
}

function completeCommands(cmds) {
  if (!Array.isArray(cmds)) return [];
  const list = cmds[PARTIAL] ? cmds.slice(0, -1) : cmds.slice();
  return list.map(String).filter((c) => c.trim());
}

// ====================== 结果展示 ======================
function resetResults() {
  solves.supersede();
  setSolveLabel('solve.generate');
  $('solveBtn').disabled = false;
  stopPlayers();
  app.view?.destroy();
  app.view = null;
  app.scene = null;
  app.analysis = null;
  app.commands = [];
  app.facts = [];
  app.added = [];
  app.ocrQuality = null;
  app.lastError = null;
  app.original = null;
  app.translated = {};
  app.shownLang = 'zh';
  for (const k of Object.keys(app.sceneState)) delete app.sceneState[k];
  ['problemCard', 'figureCard', 'analysisCard', 'commandsCard', 'solutionCard', 'errorBox'].forEach((id) => { $(id).hidden = true; });
  $('ocrWarn').hidden = true;
  $('ocrWarn').textContent = '';
  $('figure').innerHTML = '';
  $('sliders').innerHTML = '';
  $('figTools').innerHTML = '';
  $('formulas').hidden = true;
  $('facts').hidden = true;
  $('tables').hidden = true;
  $('tables').innerHTML = '';
  $('figure').hidden = false;
  $('figTip').textContent = '';
  $('insight').hidden = true;
  $('solution').innerHTML = '';
  $('thinking').hidden = true;
  $('cmdErrors').innerHTML = '';
  $('cmdText').value = '';
  $('figCategory').hidden = true;
  $('figTitle').textContent = t('card.figure');
  $('figTitle').dataset.default = '1';
  for (const id of ['figTitle', 'knowns', 'goal', 'layoutText', 'insight']) $(id).removeAttribute('lang');
  toggleEdit(false);
}

// streaming：还在收。这时没闭合的公式先不显示，免得露出“$BC”这样的原文（规范 4.4）；收完再调一次（streaming = false）照原文显示
function showProblem(text, streaming = false) {
  reveal('problemCard');
  const v = $('problemView');
  const shown = streaming ? holdOpenMath(text) : text;
  v.innerHTML = shown ? renderMarkdown(shown) : `<span class="muted" data-i18n="ocr.reading">${esc(t('ocr.reading'))}</span>`;
  v.classList.toggle('streaming', streaming);
  $('editBtn').hidden = streaming;
  $('ocrWarn').hidden = true;
}

function toggleEdit(on) {
  $('problemEdit').hidden = !on;
  $('problemView').hidden = on;
  $('editBtn').hidden = on;
  if (on) {
    $('problemText').value = app.problem;
    $('problemText').focus();
  }
}

function showError(e) {
  const box = $('errorBox');
  app.lastError = e;
  let html = esc(errorText(e));
  if (e.code === 'model_missing') html += `<br>${esc(t('err.afterDownload'))}`;
  if (e.code === 'unreachable') html += `<br><a href="#" data-help>${esc(t('banner.installSteps'))}</a>`;
  box.innerHTML = html.replace(/ollama pull (\S+)/, 'ollama pull <code>$1</code>');
  box.hidden = false;
  box.querySelector('[data-help]')?.addEventListener('click', (ev) => { ev.preventDefault(); openHelp('help'); });
  if (e.code === 'unreachable') checkHealth();
}

// 识别结果可能有问题时给一句提醒；不影响继续分析，只让用户有机会先检查。
function showOcrWarning(q) {
  const el = $('ocrWarn');
  if (!el) return;
  if (!q) { el.hidden = true; el.textContent = ''; return; }
  const msgs = [];
  if (q.tooLittle) msgs.push(t('ocrWarn.tooLittle'));
  else if (q.incomplete) msgs.push(t('ocrWarn.incomplete'));
  // 只有按日文检查时才会判成被翻译（选了“日文”，或“自动”且上一道是日文题），这时已经自动重新识别过一次
  if (q.likelyTranslated) msgs.push(t(q.langSetting === 'ja' ? 'ocrWarn.translatedJa' : 'ocrWarn.translatedAuto'));
  if (q.figureMissing) msgs.push(t('ocrWarn.figureMissing'));
  el.hidden = !msgs.length;
  el.textContent = msgs.join(' ');
}

// ====================== 性能数据 ======================
// 手机上到底慢在“加载 / 预填 / 生成”哪一段，只靠猜会改错地方。这里记录每次请求的分阶段耗时，
// 在设置里显示最近 12 次；手机原生端和服务端的 stats 字段都兼容。
const PERF_LABEL = { ocr: 'perf.ocr', analyze: 'perf.analyze', repair: 'perf.repair', translate: 'perf.translate' };
function recordPerf(kind, stats, extra = {}) {
  if (!stats || typeof stats !== 'object') return;
  app.perf.unshift({ kind, at: Date.now(), ...extra, ...stats });
  if (app.perf.length > 12) app.perf.length = 12;
}
const fmtPerf = (v, unit = '') => (Number.isFinite(v) ? `${v.toFixed(v < 10 ? 1 : 0)}${unit}` : '—');
function renderPerf() {
  const box = $('perfBody');
  if (!box) return;
  if (!app.perf.length) {
    box.textContent = t('perf.empty');
    return;
  }
  const rows = app.perf.map((p) => {
    const sub = [p.loadSeconds, p.promptSeconds, p.generateSeconds].filter((v) => Number.isFinite(v));
    const total = Number.isFinite(p.wallSeconds) ? p.wallSeconds
      : Number.isFinite(p.seconds) ? p.seconds
        : sub.length ? sub.reduce((a, b) => a + b, 0) : NaN;
    const io = `${Number.isFinite(p.promptTokens) ? p.promptTokens : '—'} / ${Number.isFinite(p.outputTokens) ? p.outputTokens : '—'}`;
    const label = `${PERF_LABEL[p.kind] ? esc(t(PERF_LABEL[p.kind])) : esc(p.kind)}${p.attempt > 1 ? `#${p.attempt}` : ''}`;
    return `<tr><td>${label}</td><td>${fmtPerf(p.loadSeconds, 's')}</td><td>${fmtPerf(p.promptSeconds, 's')}</td><td>${fmtPerf(p.generateSeconds, 's')}</td><td>${io}</td><td>${Number.isFinite(p.cachedTokens) ? p.cachedTokens : '—'}</td><td>${fmtPerf(total, 's')}</td></tr>`;
  }).join('');
  const head = ['perf.request', 'perf.load', 'perf.prompt', 'perf.generate', 'perf.io', 'perf.cached', 'perf.total'].map((k) => `<th>${esc(t(k))}</th>`).join('');
  box.innerHTML = `<table class="perf-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

// fieldLang(key)：每个字段用哪种语言的字体显示（key 是 title、goal、layout、insight、knowns[i]）。
// 不传时：示例题按界面语言写好；模型写的是中文（日文界面里也用中文字体）
function applyAnalysis(a, final, fieldLang = null) {
  reveal('figureCard');
  const langOf = fieldLang || (() => (app.source === 'example' ? htmlLang() : 'zh-CN'));
  for (const [id, key] of [['figTitle', 'title'], ['goal', 'goal'], ['layoutText', 'layout'], ['insight', 'insight']]) $(id).setAttribute('lang', langOf(key));
  $('knowns').setAttribute('lang', langOf('knowns[0]'));
  if (a.title) { $('figTitle').textContent = a.title; delete $('figTitle').dataset.default; }
  if (a.category) { $('figCategory').textContent = categoryText(a.category); $('figCategory').hidden = false; }
  if (Array.isArray(a.knowns) && a.knowns.length || a.goal) {
    reveal('analysisCard');
    $('knowns').innerHTML = (a.knowns || []).map((k, i) => `<li lang="${langOf(`knowns[${i}]`)}">${renderInline(k)}</li>`).join('');
    $('goal').innerHTML = renderInline(a.goal || '');
  }
  $('layoutText').innerHTML = a.layout ? renderMarkdown(a.layout) : `<span class="muted">${esc(t('card.none'))}</span>`;
  if (a.insight) { $('insight').hidden = false; $('insight').innerHTML = renderMarkdown(a.insight); }
  if (final) {
    app.analysis = a;
    reveal('commandsCard');
    $('cmdText').value = (a.commands || []).join('\n');
    drawFigure(a.commands || []);
    reveal('solutionCard');
    setSolveLabel(app.source === 'example' ? 'solve.show' : 'solve.generate');
    $('solveBtn').disabled = false;
  }
}

// ====================== 表格 ======================
// Table("标题") 开始一个表格，后面的 Row(…) 依次是它的行（第一行是表头）；没有 Table 时自动建一个
function collectTables(scene) {
  const tables = [];
  let cur = null;
  for (const o of scene.objects) {
    if (o.tags.has('hidden') || !o.value) continue;
    if (o.value.T === 'table') { cur = { title: o.value.title, rows: [] }; tables.push(cur); }
    else if (o.value.T === 'row') {
      if (!cur) { cur = { title: '', rows: [] }; tables.push(cur); }
      cur.rows.push(o.value.cells);
    }
  }
  return tables.filter((t) => t.rows.length);
}

function renderTables(scene) {
  const box = $('tables');
  const tables = scene ? collectTables(scene) : [];
  box.hidden = !tables.length;
  box.innerHTML = tables.map((t) => {
    const n = Math.max(...t.rows.map((r) => r.length));
    const pad = (r) => [...r, ...Array(n - r.length).fill('')];
    const cell = (c, tag) => `<${tag}>${renderInline(c)}</${tag}>`;
    const [head, ...body] = t.rows;
    return `<div class="mtable-wrap">${t.title ? `<div class="mtable-title">${renderInline(t.title)}</div>` : ''}<table class="mtable">`
      + `<thead><tr>${pad(head).map((c) => cell(c, 'th')).join('')}</tr></thead>`
      + `<tbody>${body.map((r) => `<tr>${pad(r).map((c, i) => cell(c, i === 0 ? 'th' : 'td')).join('')}</tr>`).join('')}</tbody></table></div>`;
  }).join('');
  return tables.length;
}

// 滑块变化后：重算图形和表格里的数
function refreshFigure() {
  if (app.view) app.view.update(); else app.scene?.recompute();
  if (app.scene) renderTables(app.scene);
}

// ====================== 作图 ======================
function drawFigure(commands, { live = false } = {}) {
  stopPlayers();
  app.view?.destroy();
  app.view = null;
  app.commands = commands.slice();
  if (!live) $('cmdText').value = commands.join('\n');
  const scene = buildScene(commands, app.sceneState);
  app.scene = scene;
  if (!live) showCmdErrors(scene.errors);
  const box = $('figure');
  const tableCount = renderTables(scene);
  box.hidden = false;
  const drawable = scene.objects.filter((o) => !['number', 'boolean', 'string', 'table', 'row'].includes(o.kind) && !o.tags.has('hidden'));
  if (!drawable.length && tableCount) {
    // 只有表格（概率、统计题）：不画空白的坐标系
    box.hidden = true;
    box.innerHTML = '';
    $('figTools').innerHTML = '';
    buildSliders(scene);
    showFormulas(scene);
    if (!live) showFacts(scene);
    $('figTip').textContent = scene.sliders().length ? t('tip.tableSliders') : '';
    return;
  }
  if (!drawable.length) {
    box.innerHTML = `<div class="placeholder">${esc(t(live ? 'fig.generating' : 'fig.nothing'))}</div>`;
    $('sliders').innerHTML = '';
    $('figTools').innerHTML = '';
    return;
  }
  try {
    const opts = { onChange: syncSliders };
    app.view = scene.mode === '3d' ? render3d(box, scene, opts) : render2d(box, scene, opts);
  } catch (e) {
    console.error(e);
    box.innerHTML = `<div class="placeholder">${esc(t('fig.error', { msg: e.message }))}</div>`;
    return;
  }
  buildTools(scene);
  buildSliders(scene);
  showFormulas(scene);
  if (!live) showFacts(scene);
  const hasDrag = scene.objects.some((o) => (o.role === 'free' || o.role === 'glider') && !o.tags.has('fixed') && !o.tags.has('hidden'));
  const touch = matchMedia('(pointer: coarse)').matches;
  $('figTip').textContent = scene.mode === '3d'
    ? t(touch ? 'tip.3dTouch' : 'tip.3dMouse')
    : `${hasDrag ? t('tip.drag') : ''}${t(touch ? 'tip.2dTouch' : 'tip.2dMouse')}`;
}

// “程序理解的公式”：把函数、方程按程序实际的解析结果显示出来，方便核对（例如 1/2x 被理解为 ½x）
function showFormulas(scene) {
  const box = $('formulas');
  const list = scene.objects.filter((o) => o.tex && !o.tags.has('hidden')).slice(0, 8);
  box.hidden = !list.length;
  box.innerHTML = list.length
    ? `<span class="formulas-title">${esc(t('formulas.title'))}</span>${list.map((o) => `<span class="formula">${renderInline(`$${o.tex}$`)}</span>`).join('')}`
    : '';
}

// “核对题目条件”：逐条显示题目里的条件在图中是否成立（手动修改命令后会重新核对）
function showFacts(scene) {
  const box = $('facts');
  const facts = app.facts || [];
  if (!facts.length) { box.hidden = true; box.innerHTML = ''; return; }
  const v = verifyFacts(scene, facts);
  const items = v.results.map((r) => {
    const cls = r.ok === true ? 'ok' : r.ok === false ? 'bad' : 'na';
    const mark = r.ok === true ? '✓' : r.ok === false ? '✗' : '–';
    // 中文界面显示核对结果的原文（和发给模型的一样）；其它语言按结果附带的 [键, 参数] 显示
    const text = say('check', r.ui, r.detail);
    const detail = r.ok === false ? `<span class="fact-detail">${esc(text)}</span>` : r.ok === null ? `<span class="fact-detail">${esc(t('facts.na', { detail: text }))}</span>` : '';
    return `<li class="${cls}"><span class="fact-mark">${mark}</span><span>${esc(factText(r.fact))}</span>${detail}</li>`;
  }).join('');
  const added = app.added?.length ? `<p class="facts-added">${esc(t('facts.added', { list: app.added.map((x) => addedText(x)).join(t('sep.semicolon')) }))}</p>` : '';
  const allOk = v.sat === v.total;
  box.innerHTML = `<details${allOk ? '' : ' open'}><summary>${esc(t('step.check'))} <b>${v.sat}/${v.total}</b> <span class="${allOk ? 'all-ok' : 'some-bad'}">${esc(allOk ? t('facts.allOk') : t('facts.someBad', { n: v.total - v.sat }))}</span></summary><ul>${items}</ul></details>${added}`;
  box.hidden = false;
}

function buildTools(scene) {
  const box = $('figTools');
  const btn = (label, title, fn) => {
    const b = document.createElement('button');
    b.className = 'btn ghost small';
    b.textContent = label;
    b.title = title;
    b.addEventListener('click', () => fn(b));
    box.appendChild(b);
    return b;
  };
  box.innerHTML = '';
  if (scene.mode === '3d') {
    btn(t('tool.front'), t('tool.frontTitle'), () => app.view.setView('front'));
    btn(t('tool.side'), t('tool.sideTitle'), () => app.view.setView('side'));
    btn(t('tool.top'), t('tool.topTitle'), () => app.view.setView('top'));
    btn(t('tool.spin'), t('tool.spin'), (b) => b.classList.toggle('on', app.view.toggleSpin()));
  } else {
    btn(t('tool.zoomIn'), t('tool.zoomIn'), () => app.view.zoom(1.2));
    btn(t('tool.zoomOut'), t('tool.zoomOut'), () => app.view.zoom(1 / 1.2));
  }
  btn(t('tool.reset'), t('tool.resetTitle'), () => {
    for (const k of Object.keys(app.sceneState)) delete app.sceneState[k];
    drawFigure(app.commands);
  });
}

function sliderText(v, step) {
  const digits = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
  return Number(v).toFixed(digits);
}

function buildSliders(scene) {
  const box = $('sliders');
  box.innerHTML = '';
  for (const o of scene.sliders()) {
    const { min, max, step } = o.slider;
    const row = document.createElement('div');
    row.className = 'slider-row';
    const id = `sl-${o.name}`;
    row.innerHTML = `<label for="${id}">${o.labelText ? renderInline(o.labelText) : `<i>${esc(o.name)}</i>`}</label>
      <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${scene.values[o.name]}">
      <output>${sliderText(scene.values[o.name], step)}</output>
      <button class="play" type="button" title="${esc(t('slider.play'))}" aria-label="${esc(t('slider.play'))}"><svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z"/></svg></button>`;
    const input = row.querySelector('input'), out = row.querySelector('output'), play = row.querySelector('.play');
    input.addEventListener('input', () => {
      app.sceneState[o.name] = Number(input.value);
      out.textContent = sliderText(input.value, step);
      refreshFigure();
    });
    play.addEventListener('click', () => togglePlay(o, input, out, play));
    box.appendChild(row);
  }
}

function syncSliders() { /* 拖动点不会改变滑块，预留 */ }

const PLAY_ICON = '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 16 16"><path d="M4 2.5h3v11H4zM9 2.5h3v11H9z"/></svg>';
function togglePlay(o, input, out, btn) {
  if (app.players.has(o.name)) {
    cancelAnimationFrame(app.players.get(o.name).raf);
    app.players.delete(o.name);
    btn.innerHTML = PLAY_ICON;
    return;
  }
  const { min, max, step } = o.slider;
  let v = Number(input.value);
  let dir = v >= max ? -1 : 1;
  let last = performance.now();
  const player = { raf: 0 };
  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    v += dir * (max - min) * dt / 4;
    if (v >= max) { v = max; dir = -1; }
    if (v <= min) { v = min; dir = 1; }
    app.sceneState[o.name] = v;
    input.value = v;
    out.textContent = sliderText(v, step);
    refreshFigure();
    player.raf = requestAnimationFrame(tick);
  };
  player.raf = requestAnimationFrame(tick);
  app.players.set(o.name, player);
  btn.innerHTML = PAUSE_ICON;
}

function stopPlayers() {
  for (const p of app.players.values()) cancelAnimationFrame(p.raf);
  app.players.clear();
}

function showCmdErrors(errors) {
  // 报错原文（中文）会原样发给模型修正；界面按当前语言显示（e.ui 是作图引擎附带的 [键, 参数]）
  $('cmdErrors').innerHTML = errors.map((e) => `<li>${esc(t('cmdErr.line', { line: e.line + 1, src: e.src, msg: say('scene', e.ui, e.message) }))}</li>`).join('');
  if (errors.length && app.source === 'model') $('cmdDetails').open = true;
}

function applyCommandEdits() {
  const lines = $('cmdText').value.split('\n').map((s) => s.trim()).filter(Boolean);
  for (const k of Object.keys(app.sceneState)) delete app.sceneState[k];
  if (app.analysis) app.analysis.commands = lines;
  if (app.original) { app.original.commands = lines; app.translated = {}; }
  app.added = [];
  $('figureCard').hidden = false;
  drawFigure(lines);
}

// ====================== 示例 ======================
function renderExampleChips() {
  $('exampleList').innerHTML = examplesFor(getLang()).map((e) => `<button class="chip" data-id="${e.id}">${esc(e.label)}</button>`).join('');
}

function buildExamples() {
  renderExampleChips();
  $('exampleList').addEventListener('click', (ev) => {
    const b = ev.target.closest('.chip');
    if (!b) return;
    loadExample(examplesFor(getLang()).find((e) => e.id === b.dataset.id));
  });
}

function markExample(id) {
  document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.dataset.id === id));
}

function loadExample(ex) {
  runs.supersede();
  resetResults();
  app.source = 'example';
  app.example = ex;
  app.image = null;
  app.problem = ex.problem;
  app.facts = extractFacts(ex.problem).facts;
  markExample(ex.id);
  $('empty').hidden = true;
  $('progress').hidden = true;
  showProblem(ex.problem);
  applyAnalysis(JSON.parse(JSON.stringify(ex.analysis)), true);
  if (window.innerWidth < 900) $('results').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
}

// ====================== 解题思路 ======================
// 按钮文字记成键，换界面语言时按新语言重写
function setSolveLabel(key) {
  app.solveKey = key;
  $('solveBtn').textContent = t(key);
}

function setSolving(on) {
  if (on) $('solveBtn').textContent = t('solve.stop');
}

async function solve() {
  const out = $('solution');
  const btn = $('solveBtn');
  if (solves.running) { solves.stop(); return; } // 生成过程中再点一次 = 停止
  if (app.source === 'example' && app.example?.solution) {
    out.setAttribute('lang', htmlLang());
    out.innerHTML = renderMarkdown(app.example.solution);
    btn.disabled = true;
    return;
  }
  if (!app.health?.connected) { showError(Object.assign(new Error(t('err.solveNoModel')), { code: 'unreachable' })); return; }
  const run = solves.begin();
  const think = $('thinking');
  let text = '', thoughts = '';
  out.innerHTML = '';
  // 和识别一样，还在收时没闭合的公式先不显示（规范 4.4）；收完以后照原文显示
  const render = throttle(() => { if (run.alive()) out.innerHTML = renderMarkdown(holdOpenMath(text)); }, 150);
  // 说明文字带上 data-i18n：换界面语言时跟着换（解答本身是模型按当时的语言写的，不变）
  const note = (key) => `<p class="muted" style="font-size:12px;margin-top:10px" data-i18n="${key}">${esc(t(key))}</p>`;
  try {
    // 不把作图命令交给解题：模型自己算错的坐标（例如画错的交点）会被照抄进解答，只按题目本身解题
    // lang：解题思路按界面语言写（只有解题这样做；识别、分析、修正的提示词永远是中文，见 lib/i18n.js 开头）
    await api.solve({ text: app.problem, model: app.model, lang: getLang() }, run.signal, (ev) => {
      if (!run.alive()) return;
      if (ev.t === 'think') {
        thoughts += ev.v;
        think.hidden = false;
        think.textContent = thoughts.slice(-1200);
        think.scrollTop = think.scrollHeight;
      }
      if (ev.t === 'delta') { think.hidden = true; text += ev.v; render(); }
    });
    render.cancel();
    if (!run.alive()) return;
    think.hidden = true;
    const answer = cleanText(text);
    if (answer) {
      out.setAttribute('lang', htmlLang());
      out.innerHTML = renderMarkdown(answer) + note('solve.note');
    } else {
      // 小模型偶尔只“思考”、一直没有给出解答：说明情况，并把思考过程放在折叠框里
      const key = thoughts ? 'solve.emptyThoughts' : 'solve.empty';
      out.innerHTML = `<p class="error-text" data-i18n="${key}">${esc(t(key))}</p>`
        + (thoughts ? `<details><summary class="muted" data-i18n="solve.showThinking">${esc(t('solve.showThinking'))}</summary><pre class="thinking-dump">${esc(thoughts.slice(-4000))}</pre></details>` : '');
    }
    setSolveLabel('solve.regenerate');
  } catch (e) {
    render.cancel();
    if (!run.alive()) return; // 已切换到别的题目
    think.hidden = true;
    if (run.signal.aborted) {
      out.innerHTML = renderMarkdown(cleanText(text)) + note('solve.stopped');
      setSolveLabel('solve.regenerate');
    } else {
      showError(e);
      setSolveLabel('solve.generate');
    }
  } finally {
    solves.finish(run);
  }
}

// ====================== 设置（服务地址） ======================
function engineHelp() {
  const native = !!window.Capacitor?.Plugins?.LocalModel;
  $('engineHelp').textContent = $('engineSelect').value === 'device'
    ? t(native ? 'engine.helpNative' : 'engine.helpDebug')
    : t('engine.helpServer');
}

function openSettings() {
  $('engineSelect').value = api.kind === 'device' ? 'device' : 'server';
  $('engineSelect').onchange = engineHelp;
  engineHelp();
  $('serverInput').value = api.kind === 'device' ? store.get('server', '') : api.baseUrl;
  $('serverStatus').textContent = api.baseUrl ? t('server.current', { url: api.baseUrl }) : t('server.currentSame', { origin: location.origin });
  $('serverStatus').className = 'muted';
  $('ocrLangSelect').value = store.get('ocrLang', 'auto');
  $('langSelect').value = langSetting();
  $('translateSelect').value = translateEnabled() ? 'on' : 'off';
  $('translateField').hidden = getLang() === 'zh'; // 中文界面不需要翻译
  renderPerf();
  $('settingsDialog').showModal();
}

async function testServer() {
  const st = $('serverStatus');
  const candidate = createApi({ baseUrl: $('serverInput').value });
  st.className = 'muted';
  st.textContent = t('server.testing');
  try {
    const h = await candidate.health();
    st.className = 'ok-text';
    const warning = h.warningKey ? errorText({ message: h.warning, key: h.warningKey }) : h.warning;
    const why = h.errorKey ? errorText({ message: h.error || '', key: h.errorKey, params: h.errorParams }) : (h.error || '');
    st.textContent = h.connected
      ? `${t('server.ok', { n: h.models.length, model: h.defaultModel })}${warning ? t('server.okWarn', { w: warning }) : ''}`
      : t('server.noModel', { error: why });
  } catch (e) {
    st.className = 'error-text';
    st.textContent = errorText(e);
  }
}

function saveSettings(e) {
  e.preventDefault();
  const v = normalizeBaseUrl($('serverInput').value);
  store.set('server', v);
  store.set('engine', $('engineSelect').value);
  store.set('ocrLang', $('ocrLangSelect').value);
  const langChanged = $('langSelect').value !== langSetting();
  const translateChanged = ($('translateSelect').value === 'on') !== translateEnabled();
  store.set('lang', $('langSelect').value);
  if (translateChanged) store.set('translateOutput', $('translateSelect').value); // 没动过就不存：默认值随运行位置和语言变
  api = makeApi();
  $('settingsDialog').close();
  if (langChanged || translateChanged) relocalize(); // 里面也会重新检查连接
  else checkHealth();
}

// ====================== 帮助 ======================
// 使用说明、作图命令说明的正文在 lib/i18n/ 下（help.md、syntax.md），按界面语言显示
function openHelp(kind) {
  $('helpTitle').textContent = t(kind === 'syntax' ? 'syntax.title' : 'help.title');
  $('helpBody').innerHTML = renderMarkdown(t(kind === 'syntax' ? 'syntax.md' : 'help.md')).replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  $('helpDialog').showModal();
}

init();
