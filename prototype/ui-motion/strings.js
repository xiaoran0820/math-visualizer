// 原型自己的界面文字（App 已有的文字直接用 public/lib/i18n.js 的 t()）。三种语言的键保持一致。
import { getLang } from '../../public/lib/i18n.js';

const S = {
  zh: {
    title: '数形 · 动效原型',
    tag: '动效原型',
    lang: '界面语言',
    examples: '示例题',
    examplesNote: '点一下：图按作图顺序画出来，再逐条核对题目条件。',
    demos: '模拟模型作答',
    stream: '边识别边作图',
    repair: '核对不过，再修正',
    demoNote: '按真实流程的节奏模拟：题目文字流式出现，作图命令一条条到达。不连模型。',
    repairNote: '“核对不过，再修正”用“等腰三角形”演示：第一次作图把 A 放偏了。',
    switches: '查看方式',
    reduce: '减少动态效果',
    reduceSysOn: '系统设置里已经打开，原型按打开处理。',
    reduceSysOff: '系统设置里没有打开；勾上可以看打开后的样子。',
    slow: '慢放 4 倍',
    meter: '显示掉帧',
    meterEmpty: '还没有量过：播放一段动画后这里显示结果。',
    meterLast: (s) => `${s.name}：${s.frames} 帧（刷新间隔 ${s.refreshMs} ms），掉 ${s.dropped} 帧，最长一帧 ${s.max} ms${s.longFrames ? `，长帧 ${s.longFrames} 个` : ''}${s.hidden ? '（页面在后台，不算数）' : ''}`,
    note: '这是动效原型，不是 App：题目、图形和解题思路都来自 App 的内置示例，不连模型；“模拟模型作答”按真实流程的节奏演示。',
    thisStep: '这一步说到',
    nothingInStep: '这一步没有说到图里的具体对象，图显示完整。',
    seg: { construct: '作图', stream: '边识别边作图', check: '核对', repair: '修正', step: '换步骤', inertia: '惯性' },
    fixedNote: '修正后保持展开：可以看到哪几条从 ✗ 变成了 ✓。',
  },
  ja: {
    title: '数形 · モーション試作',
    tag: 'モーション試作',
    lang: '表示言語',
    examples: '例題',
    examplesNote: 'クリックすると、作図の順に図が描かれ、問題の条件を 1 つずつ確認します。',
    demos: 'モデルの解答を再現',
    stream: '読み取りながら作図',
    repair: '確認で不一致→修正',
    demoNote: '実際の流れと同じテンポで再現します：問題文が少しずつ表示され、作図コマンドが 1 行ずつ届きます。モデルには接続しません。',
    repairNote: '「確認で不一致→修正」は二等辺三角形で再現します：最初の作図で A の位置がずれています。',
    switches: '表示の切り替え',
    reduce: '視差効果を減らす',
    reduceSysOn: 'システム設定でオンになっているため、オンとして扱います。',
    reduceSysOff: 'システム設定ではオフです。チェックするとオンのときの動きを確認できます。',
    slow: '4 倍スロー',
    meter: 'コマ落ちを表示',
    meterEmpty: 'まだ計測していません。アニメーションを再生するとここに結果が出ます。',
    meterLast: (s) => `${s.name}：${s.frames} フレーム（更新間隔 ${s.refreshMs} ms）、コマ落ち ${s.dropped}、最長 ${s.max} ms${s.longFrames ? `、長いフレーム ${s.longFrames} 個` : ''}${s.hidden ? '（バックグラウンドのため参考外）' : ''}`,
    note: 'これはモーションの試作で、アプリ本体ではありません。問題・図・解き方はアプリ内蔵の例題を使い、モデルには接続しません。「モデルの解答を再現」は実際の流れのテンポで動かしています。',
    thisStep: 'この手順で見るもの',
    nothingInStep: 'この手順は図の特定の対象に触れていないので、図全体を表示しています。',
    seg: { construct: '作図', stream: '読み取りながら作図', check: '確認', repair: '修正', step: '手順の切り替え', inertia: '慣性' },
    fixedNote: '修正後は開いたままにして、どの条件が ✗ から ✓ になったか分かるようにしています。',
  },
  en: {
    title: 'MathViz · Motion prototype',
    tag: 'Motion prototype',
    lang: 'Language',
    examples: 'Examples',
    examplesNote: 'Click one: the figure is drawn in construction order, then each condition of the problem is checked.',
    demos: 'Simulate a model run',
    stream: 'Draw while reading',
    repair: 'Failed check, then repair',
    demoNote: 'Runs at the pace of the real pipeline: the problem text streams in and drawing commands arrive one by one. No model is used.',
    repairNote: '“Failed check, then repair” uses the isosceles triangle: the first drawing puts A in the wrong place.',
    switches: 'View options',
    reduce: 'Reduce motion',
    reduceSysOn: 'It is on in your system settings, so the prototype treats it as on.',
    reduceSysOff: 'It is off in your system settings. Tick it to see what happens when it is on.',
    slow: 'Slow motion ×4',
    meter: 'Show dropped frames',
    meterEmpty: 'Nothing measured yet. Play an animation and the result appears here.',
    meterLast: (s) => `${s.name}: ${s.frames} frames (refresh ${s.refreshMs} ms), ${s.dropped} dropped, longest ${s.max} ms${s.longFrames ? `, ${s.longFrames} long frames` : ''}${s.hidden ? ' (page in background, not valid)' : ''}`,
    note: 'This is a motion prototype, not the app. Problems, figures and solutions come from the app’s built-in examples; no model is used. “Simulate a model run” follows the pace of the real pipeline.',
    thisStep: 'In this step',
    nothingInStep: 'This step doesn’t refer to anything specific in the figure, so the whole figure is shown.',
    seg: { construct: 'drawing', stream: 'draw while reading', check: 'checking', repair: 'repair', step: 'step change', inertia: 'inertia' },
    fixedNote: 'After a repair the list stays open, so you can see which conditions went from ✗ to ✓.',
  },
};

export function P(key, lang = getLang()) {
  const v = S[lang]?.[key] ?? S.zh[key];
  return v === undefined ? key : v;
}

export function applyProto(root = document) {
  for (const el of root.querySelectorAll('[data-p]')) el.textContent = P(el.dataset.p);
}

export const PROTO_KEYS = S;
