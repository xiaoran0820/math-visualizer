// 界面多语言（中文 / 日文 / 英文）：文字表齐全、页面里没有漏掉的中文、程序给出的说明都能按语言显示，
// 以及最要紧的一条——发给模型的文字和中文界面一字不变（模型是用中文提示词训练的）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, LANGS, t, say, factText, addedText, errorText, categoryText, detectLang, resolveLang, applyDom, setLang } from '../public/lib/i18n.js';
import { buildScene } from '../public/lib/scene.js';
import { runCheck, describeCheck, fmtNum } from '../public/lib/checks.js';
import { extractFacts, verifyFacts, completeFigure, describeViolations } from '../public/lib/constraints.js';
import { EXAMPLES, examplesFor } from '../public/examples.js';
import { SOLVE_SYSTEM, SOLVE_SYSTEM_JA, SOLVE_SYSTEM_EN, solveSystemFor, solveUserText, repairUserText, CATEGORIES } from '../public/lib/prompts.js';
import { setDisplayWords, WORDS } from '../public/lib/display-words.js';
import { createApp } from '../src/app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const { zh, ja, en } = CATALOGS;
const HAN = /[㐀-鿿]/;
const KANA = /[ぁ-ヿ]/;
const params = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
// 去掉注释后的源码（检查有没有写死的中文）
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

test('三种语言的文字表：日文、英文有中文的全部键，日文和英文的键完全相同', () => {
  for (const k of Object.keys(zh)) {
    assert.ok(k in ja, `ja 缺 ${k}`);
    assert.ok(k in en, `en 缺 ${k}`);
  }
  assert.deepEqual(Object.keys(ja).sort(), Object.keys(en).sort());
});

test('带 {参数} 的文字：日文、英文用到的参数和中文一致（函数写的跳过）', () => {
  for (const [k, v] of Object.entries(zh)) {
    if (typeof v !== 'string') continue;
    for (const [name, cat] of [['ja', ja], ['en', en]]) {
      if (typeof cat[k] !== 'string') continue;
      assert.deepEqual(params(cat[k]), params(v), `${name} 的 ${k} 参数不一致`);
    }
  }
});

test('英文文字表里没有汉字（专有名词以外）；日文的句子都有假名或只是名词', () => {
  const allowEn = new Set(['help.md', 'syntax.md']); // 帮助里举了中文说法的例子（“D为BC的中点”）
  for (const [k, v] of Object.entries(en)) {
    if (typeof v !== 'string' || allowEn.has(k)) continue;
    assert.ok(!HAN.test(v), `en 的 ${k} 有汉字：${v}`);
  }
  assert.ok(!HAN.test(en['help.md'].replace('“D为BC的中点”', '')), 'en 帮助里除了举例不该有汉字');
  // 日文：和中文完全相同的只能是名称、单位，以及两种语言写法本来就一样的词（保存、停止、不等式……），不能是漏翻的句子
  const same = Object.keys(zh).filter((k) => typeof zh[k] === 'string' && zh[k] === ja[k]);
  const sameWord = ['app.name', 'unit.seconds', 'server.okWarn', 'btn.save', 'btn.stop', 'cat.inequality', 'cat.sequence', 'perf.analyze', 'perf.generate', 'perf.repair'];
  assert.deepEqual(same.sort(), sameWord.sort());
  for (const k of sameWord) assert.ok(String(zh[k]).length <= 6 || k === 'unit.seconds', k);
});

test('index.html：每段写死的文字都带 data-i18n，默认文字就是中文文字表里的那句', () => {
  const html = read('public/index.html');
  // 标签里的文字
  for (const m of html.matchAll(/<(\w+)[^>]*\sdata-i18n="([\w.]+)"[^>]*>([^<]*)</g)) {
    assert.ok(m[2] in zh, `zh 没有 ${m[2]}`);
    assert.equal(m[3], zh[m[2]], `index.html 里 ${m[2]} 的默认文字和 zh.js 不一致`);
  }
  for (const [attr, key] of [['title', 'title'], ['placeholder', 'placeholder'], ['aria-label', 'aria-label']]) {
    for (const m of html.matchAll(new RegExp(`<[^>]*\\s${attr}="([^"]*)"[^>]*\\sdata-i18n-${key}="([\\w.]+)"`, 'g'))) {
      assert.equal(m[1].replace(/&#10;/g, '\n'), zh[m[2]], `${attr} ${m[2]} 和 zh.js 不一致`);
    }
  }
  // 去掉带 data-i18n 的元素、属性、注释和脚本之后，不应再有中文（语言选单里的“中文”“日本語”是语言名，不翻译）
  const rest = html
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<(\w+)[^>]*\sdata-i18n(?:-html)?="[\w.]+"[^>]*>[\s\S]*?<\/\1>/g, '')
    .replace(/\s(?:title|placeholder|aria-label|content)="[^"]*"/g, '')
    .replace(/<option value="(?:zh|ja)" lang="[\w-]+">[^<]*<\/option>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const left = rest.split('\n').filter((l) => HAN.test(l));
  // 由 app.js 按语言写入的几处：运行按钮、隐私说明、题目卡标题、解题按钮、帮助标题、性能数据（启动时就会被换掉）
  const dynamic = ['id="runBtn"', 'class="privacy"', 'id="figTitle"', 'id="solveBtn"', 'id="helpTitle"', 'id="perfBody"'];
  assert.deepEqual(left.filter((l) => !dynamic.some((d) => l.includes(d))), []);
  // 有写死文字的属性都要带对应的 data-i18n-*
  for (const m of html.matchAll(/<[^>]*\s(title|placeholder|aria-label)="([^"]*[㐀-鿿][^"]*)"[^>]*>/g)) {
    assert.ok(m[0].includes(`data-i18n-${m[1]}=`), `没有 data-i18n-${m[1]}：${m[0].slice(0, 80)}`);
  }
});

test('applyDom 按当前语言替换页面文字、带标签的文字和属性', () => {
  const make = () => {
    const el = { dataset: { i18n: 'btn.stop' }, textContent: '' };
    const html = { dataset: { i18nHtml: 'empty.f1' }, innerHTML: '' };
    const attr = { dataset: { i18nTitle: 'settings.title', i18nPlaceholder: 'hint.placeholder' }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
    const pick = { '[data-i18n]': [el], '[data-i18n-html]': [html], '[data-i18n-title]': [attr], '[data-i18n-placeholder]': [attr] };
    return { el, html, attr, root: { querySelectorAll: (sel) => pick[sel] || [] } };
  };
  try {
    for (const [lang, stop, title] of [['zh', '停止', '设置'], ['ja', '停止', '設定'], ['en', 'Stop', 'Settings']]) {
      setLang(lang);
      const d = make();
      applyDom(d.root);
      assert.equal(d.el.textContent, stop, lang);
      assert.equal(d.attr.attrs.title, title, lang);
      assert.equal(d.attr.attrs.placeholder, CATALOGS[lang]['hint.placeholder'], lang);
      assert.equal(d.html.innerHTML, CATALOGS[lang]['empty.f1'], lang);
    }
  } finally {
    setLang('zh');
  }
});

test('app.js 去掉注释后没有写死的中文：页面上的文字都从文字表来', () => {
  const src = stripComments(read('public/app.js'));
  const lines = src.split('\n').filter((l) => HAN.test(l));
  assert.deepEqual(lines, []);
});

test('系统语言 → 界面语言：中文（含繁体）、日文、英文；其它语言用英文；设置优先', () => {
  assert.equal(detectLang(['zh-Hans-CN', 'en']), 'zh');
  assert.equal(detectLang(['zh-TW']), 'zh');
  assert.equal(detectLang(['ja-JP']), 'ja');
  assert.equal(detectLang(['en-US']), 'en');
  assert.equal(detectLang(['fr-FR', 'ja-JP']), 'ja'); // 按偏好顺序找第一个认识的
  assert.equal(detectLang(['fr-FR']), 'en');
  assert.equal(detectLang([]), 'en');
  assert.equal(resolveLang('auto', ['ja']), 'ja');
  assert.equal(resolveLang('zh', ['ja']), 'zh');
  assert.equal(resolveLang('xx', ['en-GB']), 'en');
});

test('题型名：模型输出的中文题型名在三种语言里都有显示名', () => {
  for (const c of CATEGORIES) {
    for (const lang of LANGS) {
      const v = categoryText(c, lang);
      assert.ok(v && !v.startsWith('cat.'), `${lang} 缺题型 ${c}`);
      if (lang === 'zh') assert.equal(v, c);
      if (lang === 'en') assert.ok(!HAN.test(v));
    }
  }
  assert.equal(categoryText('没见过的题型', 'en'), '没见过的题型');
});

// ---------------- 作图引擎的报错 ----------------
const BAD = [
  'X = Foo(A, B)', 'h(x) = k x', 'ZoomIn(1, 2)', 'Segment(A, B', 'If(1)', 'q = Slider(3, 1, 2)', 'P = (1, 2, 3, 4)', 'l: y = = 2', 't = "abc',
  'A = (0, 0)', 'A = (1, 1)', 'sin = 2', 'Slider(1, 2, 3)', 'ShowAxes(true) + 1', 'Function()', 'Curve(1, 2)', 'Region(1)', 'sqrt(1, 2)', 'B = 3 @ 4',
  'f(x) = (x', 'g = 1 +', 'Text("a") "b" 3', 'Rotate(Circle((0, 0), 1), 30°)', 'Q = x == 1',
];
const SCENE_KEYS = [...read('public/lib/scene.js').matchAll(/new ParseError\([^;]*?,\s*'(\w+)'/g), ...read('public/lib/expr.js').matchAll(/new ParseError\([^;]*?,\s*'(\w+)'/g)].map((m) => m[1]);

test('作图引擎的每一种报错都带键，日文、英文都有对应的说法', () => {
  assert.ok(SCENE_KEYS.length >= 25);
  for (const k of [...SCENE_KEYS, 'internal']) {
    for (const [name, cat] of [['ja', ja], ['en', en]]) assert.ok(`scene.${k}` in cat, `${name} 缺 scene.${k}`);
  }
});

test('命令报错：发给模型的中文原文不变（JSON 里只有 line、src、message），界面按语言显示', () => {
  const sc = buildScene(BAD, {});
  assert.ok(sc.errors.length >= 15, `只出了 ${sc.errors.length} 个错`);
  for (const e of sc.errors) {
    assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(e))), ['line', 'src', 'message']);
    assert.ok(Array.isArray(e.ui), `第 ${e.line + 1} 行没有界面用的键`);
    assert.equal(say('scene', e.ui, e.message, 'zh'), e.message);
    for (const lang of ['ja', 'en']) {
      const s = say('scene', e.ui, e.message, lang);
      assert.notEqual(s, e.message, `${lang} 没有翻译：${e.message}`);
      // 英文报错 “undefined name” 本来就含 undefined 这个词，其余地方出现说明参数没填上
      assert.ok(!/\{\w+\}|undefined/.test(s.replace('undefined name', '')), `${lang}：${s}`);
      if (lang === 'en') assert.ok(!HAN.test(s), s);
    }
  }
  // 程序自己读报错里的名字（先用后定义的命令推迟执行、提取条件时找参数名）：中文原文的格式不能变
  assert.ok(sc.errors.some((e) => /^未定义的名称「k」$/.test(e.message)));
});

// ---------------- 核对题目条件 ----------------
const scene = buildScene([
  'A = (0, 0)', 'B = (4, 0)', 'C = (0, 3)', 'Polygon(A, B, C)', 'D = (2, 0.4)', 'O = (0, 0)', 'c = Circle(O, 2)', 'P = (1, 1)',
  'a = Slider(0, 2, 1)', 'f(x) = x^2', 'Table(t)', 'Row(x, 0.5, 1/3)', 'Region(x + y <= 4, x >= 0, y >= 0)', 'Cylinder((0, 0, 0), (0, 0, 2), 1)',
], {});
const CHECKS = [
  { type: 'mode', value: '2d' }, { type: 'kind', kind: 'row', min: 2 }, { type: 'kind', kind: 'slider', min: 1 },
  { type: 'dist', a: 'A', b: 'B', value: 5 }, { type: 'dist', a: 'A', b: 'Z', value: 5 }, { type: 'equal', segs: [['A', 'B'], ['A', 'C']] },
  { type: 'angle', pts: ['B', 'A', 'C'], deg: 60 }, { type: 'perp', l1: ['A', 'B'], l2: ['A', 'C'] }, { type: 'parallel', l1: ['A', 'B'], l2: ['A', 'C'] },
  { type: 'collinear', pts: ['A', 'D', 'B'] }, { type: 'midpoint', m: 'D', of: ['A', 'B'] }, { type: 'at', p: 'P', x: 2, y: 2 },
  { type: 'circle', center: 'O', r: 3 }, { type: 'circle', center: 'B', r: 3 }, { type: 'onCircle', p: 'P', center: 'O' }, { type: 'onCircle', p: 'P', center: 'B' },
  { type: 'solid', kind: 'cone', r: 1 }, { type: 'solid', kind: 'cylinder', r: 2, h: 2 }, { type: 'moving', p: 'P' }, { type: 'moving', p: 'Q' },
  { type: 'cells', values: [0.5, 0.7] }, { type: 'point', at: [9, 9] }, { type: 'onCurve', p: 'P', src: 'y = x^2' },
  { type: 'shape', n: 3 }, { type: 'plain' }, { type: 'any', of: [{ type: 'point', at: [9, 9] }, { type: 'dist', a: 'A', b: 'C', value: 9 }] },
  { type: 'curve', src: 'y = x^3', vars: [] }, { type: 'curve', src: 'y = k x', vars: ['k'] }, { type: 'region', src: 'x + y <= 2, x >= 0, y >= 0' },
  { type: 'fn', at: [[0, 0], [1, 1]] }, { type: 'through', pts: [[0, 0]], count: 1 }, { type: 'nope' },
];

test('核对结果：中文 detail 原样（发给模型、写进评测），界面按语言显示，JSON 里没有多余字段', () => {
  for (const c of CHECKS) {
    const r = runCheck(scene, c);
    assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(r))), ['type', 'ok', 'detail'], c.type);
    assert.ok(Array.isArray(r.ui), `${c.type} 没有界面用的键`);
    assert.equal(say('check', r.ui, r.detail, 'zh'), r.detail);
    for (const lang of ['ja', 'en']) {
      const s = say('check', r.ui, r.detail, lang);
      assert.ok(s && !/\{\w+\}|undefined|NaN/.test(s), `${lang} ${c.type}：${s}`);
      if (lang === 'en') assert.ok(!HAN.test(s), `${c.type}：${s}`);
      if (HAN.test(r.detail) && lang === 'en') assert.notEqual(s, r.detail);
    }
  }
});

test('核对结果的键都在日文、英文文字表里', () => {
  const keys = new Set([...read('public/lib/checks.js').matchAll(/(?:say\('|ui: \[(?:ok \? )?')(\w+)'/g)].map((m) => m[1]));
  keys.add('drawn'); keys.add('noCurve'); keys.add('regionMismatch');
  for (const k of keys) for (const [name, cat] of [['ja', ja], ['en', en]]) assert.ok(`check.${k}` in cat, `${name} 缺 check.${k}`);
});

test('题目条件的写法：每种条件在日文、英文里都有说法；符号写法（AB = 5）三种语言相同', () => {
  for (const c of CHECKS.filter((x) => x.type !== 'nope')) {
    const fact = { check: c, desc: describeCheck(c) };
    assert.equal(factText(fact, 'zh'), fact.desc);
    for (const lang of ['ja', 'en']) {
      const s = factText(fact, lang);
      assert.ok(s && !/\{\w+\}|undefined|NaN/.test(s), `${lang} ${c.type}：${s}`);
      if (lang === 'en') assert.ok(!HAN.test(s), `${c.type}：${s}`);
    }
  }
  const dist = { check: { type: 'dist', a: 'A', b: 'B', value: 2.5 }, desc: 'AB = 2.5' };
  assert.equal(factText(dist, 'en'), 'AB = 2.5');
  assert.equal(factText({ check: { type: 'angle', pts: ['A', 'B', 'C'], deg: 90 }, desc: '' }, 'ja'), '∠ABC = 90°');
  for (const x of [0, 1, 2.5, 1 / 3, -0.125, 12.3456]) assert.equal(factText({ check: { type: 'dist', a: 'A', b: 'B', value: x }, desc: '' }, 'en'), `AB = ${fmtNum(x)}`);
});

test('从题目提取的条件、程序补画的内容：中文 desc 不变，日文、英文按条件重写', () => {
  const text = '平行四边形 ABCD 中，A(0, 0)，B(4, 0)，D(1, 2)。已知 y = x^2 - 1，x + y <= 4，x >= 0，y >= 0。某校学生中男生占 60%，求概率。';
  const ex = extractFacts(text);
  assert.ok(ex.facts.length >= 6);
  for (const f of ex.facts) {
    assert.ok(!('ui' in JSON.parse(JSON.stringify(f))), 'ui 不能进 JSON');
    assert.equal(factText(f, 'zh'), f.desc);
    assert.ok(!HAN.test(factText(f, 'en')), factText(f, 'en'));
  }
  const done = completeFigure(['A = (0, 0)', 'B = (4, 0)', 'D = (1, 2)'], ex);
  assert.ok(done.added.length >= 2, '应补画顶点 C、方程和区域');
  for (const a of done.added) {
    assert.equal(addedText(a, 'zh'), a.desc);
    const s = addedText(a, 'en');
    assert.ok(s && !HAN.test(s), s);
  }
  assert.ok(done.added.some((a) => addedText(a, 'en') === 'vertex C of parallelogram ABCD'));
  assert.ok(done.added.some((a) => addedText(a, 'ja') === '平行四辺形 ABCD の頂点 C'));
});

test('发给模型的修正请求不受界面语言影响：同样的题目、命令得到同样的中文文字', () => {
  const text = '如图，在△ABC中，AB=AC=5，BC=6，D为BC的中点，DE⊥AC于点E，求DE的长。';
  const cmds = ['A = (0, 3)', 'B = (-3, 0)', 'C = (3, 0)', 'D = Midpoint(B, C)', 'E = Foo(D)'];
  const run = () => {
    const sc = buildScene(cmds, {});
    const v = verifyFacts(sc, extractFacts(text).facts);
    return repairUserText(text, cmds, sc.errors.map((e) => ({ line: e.line, src: e.src, message: e.message })), describeViolations(v.results));
  };
  const before = run();
  setDisplayWords({ yes: 'はい', no: 'いいえ', otherwise: 'それ以外' });
  try {
    assert.equal(run(), before);
  } finally {
    setDisplayWords({ yes: '是', no: '否', otherwise: '其他' });
  }
  assert.match(before, /未知命令「Foo」/);
  assert.match(before, /AB = 5（图中 AB = 4\.24）/);
  assert.equal(WORDS.otherwise, '其他');
});

test('界面语言只改变图里由程序写出的词（分段函数的“其他”、布尔值）', () => {
  const sc = () => buildScene(['f(x) = If(x < 0, -x, x^2)', 'b = 1 < 2', 'Text("{b}", (0, 0))'], {});
  assert.match(sc().byName.get('f').tex, /\\text\{其他\}/);
  setDisplayWords({ yes: 'yes', no: 'no', otherwise: 'otherwise' });
  try {
    assert.match(sc().byName.get('f').tex, /\\text\{otherwise\}/);
    assert.ok(sc().objects.some((o) => o.value?.text === 'yes'));
  } finally {
    setDisplayWords({ yes: '是', no: '否', otherwise: '其他' });
  }
});

// ---------------- 示例题 ----------------
test('示例题：每种语言的命令都能执行，从这一版题目提取的条件全部满足', () => {
  for (const lang of LANGS) {
    const list = examplesFor(lang);
    assert.deepEqual(list.map((e) => e.id), EXAMPLES.map((e) => e.id));
    for (const ex of list) {
      const sc = buildScene(ex.analysis.commands, {});
      assert.deepEqual(sc.errors.map((e) => e.message), [], `${lang} ${ex.id}`);
      const v = verifyFacts(sc, extractFacts(ex.problem).facts);
      assert.equal(v.sat, v.total, `${lang} ${ex.id}：${describeViolations(v.results).join('；')}`);
    }
  }
});

test('示例题：英文版没有汉字，日文版的句子有假名；中文版还是原来那份', () => {
  assert.equal(examplesFor('zh'), EXAMPLES);
  const fields = (ex) => [ex.label, ex.problem, ex.solution, ex.analysis.title, ...ex.analysis.knowns, ex.analysis.goal, ex.analysis.layout, ex.analysis.insight, ...ex.analysis.commands];
  for (const ex of examplesFor('en')) for (const s of fields(ex)) assert.ok(!HAN.test(s), `${ex.id}：${s}`);
  for (const ex of examplesFor('ja')) {
    for (const s of [ex.problem, ex.solution, ex.analysis.goal, ex.analysis.layout, ex.analysis.insight]) assert.ok(KANA.test(s), `${ex.id}：${s}`);
    assert.ok(!/[这们图题时]/.test(fields(ex).join('')), `${ex.id} 里混进了简体中文`);
    assert.match(ex.solution, /^\*\*方針\*\*：[\s\S]*\*\*答え\*\*：/);
  }
  for (const ex of examplesFor('en')) assert.match(ex.solution, /^\*\*Idea\*\*: [\s\S]*\*\*Answer\*\*: /);
});

// ---------------- 解题思路 ----------------
test('解题思路：中文的提示词和以前一字不差；日文、英文整段用对应语言写', () => {
  assert.equal(solveSystemFor('zh'), SOLVE_SYSTEM);
  assert.equal(solveSystemFor(undefined), SOLVE_SYSTEM);
  assert.equal(solveSystemFor('xx'), SOLVE_SYSTEM);
  assert.equal(solveUserText(' 题 '), '题目：\n题');
  assert.equal(solveUserText('题', ['A = (1, 2)']), '题目：\n题\n\n已画出的图形（作图命令）：\nA = (1, 2)');
  assert.equal(solveSystemFor('ja'), SOLVE_SYSTEM_JA);
  assert.equal(solveSystemFor('en'), SOLVE_SYSTEM_EN);
  assert.ok(KANA.test(SOLVE_SYSTEM_JA) && SOLVE_SYSTEM_JA.includes('**方針**') && SOLVE_SYSTEM_JA.includes('**答え**'));
  assert.ok(!HAN.test(SOLVE_SYSTEM_EN) && SOLVE_SYSTEM_EN.includes('**Idea**') && SOLVE_SYSTEM_EN.includes('**Answer**'));
  // 日文、英文在最后再说一遍用什么语言写（题目是中文时，小模型只看系统提示会跟着题目写中文）
  assert.equal(solveUserText('Q', [], 'en'), 'Problem:\nQ\n\nWrite the whole solution in English.');
  assert.equal(solveUserText('問', ['A = (1, 2)'], 'ja'), '問題：\n問\n\n描いた図（作図コマンド）：\nA = (1, 2)\n\n解答はすべて日本語で書いてください。');
});

async function withServer(deps, fn) {
  const app = createApp({ config: { provider: 'ollama', visionModel: 'fake', textModel: '', solveThink: false }, listModels: async () => ({ connected: true, models: [] }), ...deps });
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  try { await fn(`http://127.0.0.1:${server.address().port}`); } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
}

test('服务端：解题按 lang 选系统提示（不认识的语言用中文），识别、分析、修正的提示词不变', async () => {
  const seen = [];
  async function* chatStream(p) { seen.push(p.messages); yield { type: 'done', stats: {} }; }
  await withServer({ chatStream }, async (url) => {
    const post = (p, body) => fetch(url + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.text());
    await post('/api/solve', { text: '题', lang: 'ja' });
    await post('/api/solve', { text: '题', lang: 'en' });
    await post('/api/solve', { text: '题', lang: 'fr' });
    await post('/api/solve', { text: '题' });
    await post('/api/analyze', { text: '题', lang: 'en' });
  });
  assert.equal(seen[0][0].content, SOLVE_SYSTEM_JA);
  assert.match(seen[0][1].content, /^問題：/);
  assert.equal(seen[1][0].content, SOLVE_SYSTEM_EN);
  assert.equal(seen[2][0].content, SOLVE_SYSTEM);
  assert.equal(seen[3][0].content, SOLVE_SYSTEM);
  assert.match(seen[4][1].content, /^题目：/); // 分析不看 lang
});

test('服务端报错带键和参数：界面能按语言显示，中文原文不变', async () => {
  let release;
  async function* chatStream() { await new Promise((r) => { release = r; }); yield { type: 'done', stats: {} }; }
  await withServer({ chatStream, maxConcurrent: 1 }, async (url) => {
    const post = (p, body) => fetch(url + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const first = post('/api/solve', { text: '题' });
    await new Promise((r) => setTimeout(r, 50));
    const busy = await post('/api/solve', { text: '题' }).then((r) => r.json());
    assert.equal(busy.code, 'busy');
    assert.equal(busy.key, 'busy');
    assert.deepEqual(busy.params, { max: 1 });
    assert.match(busy.error, /^本地模型正在处理其他请求（最多同时 1 个）/);
    assert.equal(errorText({ message: busy.error, key: busy.key, params: busy.params }, 'en'), 'The local model is busy with other requests (at most 1 at a time). Please try again shortly.');
    assert.equal(errorText({ message: busy.error, key: busy.key, params: busy.params }, 'zh'), busy.error);
    const empty = await post('/api/analyze', { text: '' }).then((r) => r.json());
    assert.equal(empty.key, 'empty_text');
    release();
    await (await first).text();
  });
});

test('服务端、手机插件、作图流程会给出的报错键，日文、英文都有说法', () => {
  const srcs = ['src/app.js', 'src/llm.js', 'public/lib/api.js', 'public/lib/api-device.js', 'public/lib/pipeline.js', 'public/lib/image.js'].map(read).join('\n');
  const keys = new Set([
    ...[...srcs.matchAll(/key: '(\w+)'/g)].map((m) => m[1]),
    ...[...srcs.matchAll(/new (?:LlmError|ApiError)\([^;]*?'\w+', '(\w+)'/g)].map((m) => m[1]),
    ...[...srcs.matchAll(/errorKey: (?:[^,]*?)'(\w+)'/g)].map((m) => m[1]),
    ...[...srcs.matchAll(/warningKey = '(\w+)'/g)].map((m) => m[1]),
  ]);
  const swift = ['native/local-model/ios/Sources/LocalModelPlugin/LlamaEngine.swift', 'native/local-model/ios/Sources/LocalModelPlugin/LocalModelPlugin.swift'].map(read).join('\n');
  for (const m of swift.matchAll(/key: "(\w+)"/g)) keys.add(m[1]);
  for (const m of swift.matchAll(/"errorKey"\] = "(\w+)"/g)) keys.add(m[1]);
  assert.ok(keys.size >= 40, `只找到 ${keys.size} 个键`);
  for (const k of keys) for (const [name, cat] of [['ja', ja], ['en', en]]) assert.ok(`err.${k}` in cat, `${name} 缺 err.${k}`);
});

test('离线缓存（sw.js）包含 public/lib 下的每个文件和三份网页清单', () => {
  const sw = read('public/sw.js');
  const walk = (d) => fs.readdirSync(path.join(root, 'public', d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`/${d}/${e.name}`]));
  for (const f of walk('lib')) assert.ok(sw.includes(`'${f}'`), `sw.js 缺 ${f}`);
  for (const f of ['/manifest.webmanifest', '/manifest-ja.webmanifest', '/manifest-en.webmanifest']) assert.ok(sw.includes(`'${f}'`), f);
  for (const lang of ['ja', 'en']) {
    const m = JSON.parse(read(`public/manifest-${lang}.webmanifest`));
    assert.equal(m.short_name, t('app.name', {}, lang));
    assert.equal(m.lang, lang);
  }
});
