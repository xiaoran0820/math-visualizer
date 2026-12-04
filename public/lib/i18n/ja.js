// 日本語の画面表示。キーは zh.js と同じ（テストで確認）。
// check.* / scene.* / fact.* / err.*（snake_case）は、作図エンジン・条件チェック・サーバー・スマホのプラグインが
// 中国語の原文と一緒に返す [キー, パラメータ] を日本語にしたもの（中国語の画面では原文をそのまま表示する）。
const SOLID = { cylinder: '円柱', cone: '円錐', sphere: '球' };
const SHAPE = { 正方形: '正方形', 矩形: '長方形', 长方形: '長方形', 平行四边形: '平行四辺形', 菱形: 'ひし形' };
const pts = (list, h) => h.list(list.map(([x, y]) => `(${h.fmt(x)}, ${h.fmt(y)})`));

export default {
  // ---- 名前 ----
  'app.name': '数形',
  'app.sub': '数学問題の可視化',
  'app.title': '数形 · 数学問題の可視化',

  // ---- 上のバー ----
  'model.status': 'ローカルモデルの状態',
  'model.label': 'ローカルモデル',
  'model.choose': 'ローカルモデルを選ぶ',
  'model.connecting': 'ローカルモデルに接続しています…',
  'model.notConnected': 'ローカルモデル未接続',
  'model.noVision': '（画像非対応）',
  'model.titleOllama': 'ローカルモデル（Ollama {version}）',
  'settings.title': '設定',
  'help.title': '使い方',

  // ---- 入力 ----
  'input.aria': '問題の入力',
  'mode.photo': '写真 / 画像',
  'mode.text': '問題を入力',
  'drop.title': '問題を撮影するか、画像を選んでください',
  'drop.sub': '画像をここにドラッグしたり、スクリーンショットを貼り付けたりもできます',
  'btn.camera': '撮影',
  'btn.pick': '画像を選ぶ',
  'img.rotate': '回転',
  'img.rotateTitle': '90° 回転',
  'img.clearCrop': '選択を解除',
  'img.replace': '別の画像',
  'img.tip': '1 枚に複数の問題があるときは、画像の上をドラッグして読み取る問題を囲んでください',
  'hint.placeholder': '補足（任意）　例：第 2 問だけ読み取る',
  'symbols.aria': 'よく使う記号',
  'symbols.latex': 'LaTeX の数式を挿入',
  'text.placeholder': '問題を入力または貼り付けてください。例：関数 f(x)=x²-2ax+3 の区間 [0,2] における最小値を求めよ。\nLaTeX の数式も使えます：$\\frac{x^2}{4}+\\frac{y^2}{3}=1$',
  'run.photo': '読み取って図にする',
  'run.text': '分析して図にする',
  'btn.stop': '停止',
  'examples.label': '例題',
  'examples.note': '（モデル不要。クリックするとすぐ見られます）',
  'privacy.default': '初期設定では、すべてこのコンピューターの中で処理されます。画像と問題文は、このプロジェクトを動かしているコンピューターのローカルモデルにだけ送られ、クラウドにはアップロードされません。',
  'privacy.device': 'モデルはこの端末で動いています。画像と問題文はこの端末の外に出ません。',
  'privacy.remote': '注意：いま設定されているモデルのサーバーは <b>{host}</b> にあります。画像と問題文はそのマシンに送られて処理されます。',
  'privacy.otherMachine': '別のマシン',

  // ---- まだ結果がないとき ----
  'empty.title': '数学の問題を、手で動かせる図に',
  'empty.body': '問題の写真を撮るか、問題を直接入力してください。ローカルモデルが問題を読み取って条件を整理し、点やパラメータを動かせる関数のグラフ・平面図形・立体図を作ります。',
  'empty.f1': '<b>写真から読み取り</b>：範囲選択・回転に対応し、数式は自動で LaTeX に',
  'empty.f2': '<b>動かせる</b>：点やスライダーをドラッグして、図がどう変わるかを観察',
  'empty.f3': '<b>空間図形</b>：回転でき、隠れた辺は自動で点線に',

  // ---- 進み具合 ----
  'step.ocr': '問題の読み取り',
  'step.analyze': '問題の分析と作図',
  'step.check': '問題の条件の確認',
  'step.translate': '説明の翻訳',
  'translate.kept': '{n} か所は中国語のまま',
  'translate.failed': '翻訳できなかったため中国語で表示',
  'step.stopped': '停止しました',
  'step.failed': '失敗',
  'unit.seconds': '{s} 秒',
  'ocr.chars': '{n} 文字',
  'ocr.retrying': '読み取りが不完全なので読み直し中',
  'ocr.runaway': '出力が脱線したため停止',
  'ocr.reading': '読み取り中…',
  'analyze.cmds': '作図コマンド {n} 行を生成',
  'analyze.speed': ' · {n} トークン/秒',
  'analyze.badFormat': '出力の形式が正しくありません',
  'progress.sum': '条件 {sat}/{total}',
  'progress.cmdErrors': 'コマンドのエラー {n} 件',
  'progress.added': 'プログラムが {n} か所を描き足し',
  'progress.calls': 'モデル呼び出し {n} 回',
  'progress.seeBelow': '。詳しくは図の下をご覧ください',
  'progress.repairing': '確認結果に沿ってモデルに修正を依頼中',
  'progress.regenerating': '{n} 版目を作り直し中',

  // ---- 結果のカード ----
  'card.problem': '問題',
  'btn.edit': '修正',
  'btn.reanalyze': '再分析',
  'btn.cancel': 'キャンセル',
  'card.figure': '図',
  'card.analysis': '問題の分析',
  'card.knowns': '条件',
  'card.goal': '求めるもの',
  'card.layout': '作図の根拠',
  'card.none': '（なし）',
  'card.commands': '作図コマンド',
  'card.commandsNote': 'ここで直接書き換えて、描き直せます',
  'btn.redraw': '描き直す',
  'btn.syntax': 'コマンドの説明',
  'card.solution': '解き方',
  'solve.generate': '解き方を生成',
  'solve.show': '解き方を見る',
  'solve.stop': '生成を停止',
  'solve.regenerate': 'もう一度生成',
  'solve.note': 'ローカルモデルが生成したものです。参考にとどめ、必ず確かめてください。',
  'solve.stopped': '生成を停止しました。',
  'solve.empty': '今回はモデルが解答を出しませんでした。「もう一度生成」で再試行できます。',
  'solve.emptyThoughts': '今回はモデルが解答を出しませんでした（思考過程だけを出力）。「もう一度生成」で再試行できます。',
  'solve.showThinking': '思考過程を見る',
  'btn.close': '閉じる',

  // ---- 図 ----
  'fig.generating': '図を生成中…',
  'fig.nothing': 'この問題では描ける図が生成されませんでした。下の「作図コマンド」で書き足すことができます。',
  'fig.error': '描画エラー：{msg}',
  'tip.tableSliders': 'スライダーを動かすと、表の数値も変わります。',
  'tip.3dTouch': '1 本指のドラッグで回転、2 本指のピンチで拡大縮小、ダブルタップで最初の向きに戻ります。',
  'tip.3dMouse': 'ドラッグで回転、ホイールで拡大縮小、ダブルクリックで最初の向きに戻ります。',
  'tip.drag': '青い点はドラッグできます。',
  'tip.2dTouch': '2 本指でピンチすると拡大縮小、2 本指でドラッグすると移動します。',
  'tip.2dMouse': 'ホイールで拡大縮小、何もないところをドラッグすると移動します。',
  'formulas.title': 'プログラムが解釈した式',
  'facts.na': '確認できません：{detail}',
  'facts.added': '問題文に書かれているのにモデルが正しく描けなかった部分は、プログラムが問題に従って描き足しました：{list}',
  'facts.allOk': 'すべて満たしています',
  'facts.someBad': '{n} 件が満たされていません。「作図コマンド」で修正できます',
  'tool.front': '正面',
  'tool.frontTitle': '正面図（前から見る）',
  'tool.side': '側面',
  'tool.sideTitle': '側面図（左から見る）',
  'tool.top': '真上',
  'tool.topTitle': '平面図（真上から見る）',
  'tool.spin': '自動回転',
  'tool.zoomIn': '拡大',
  'tool.zoomOut': '縮小',
  'tool.reset': 'リセット',
  'tool.resetTitle': '図と視点を最初の状態に戻す',
  'slider.play': 'アニメーション再生',
  'sep.comma': '、',
  'sep.semicolon': '／',
  'cmdErr.line': '{line} 行目「{src}」：{msg}',
  'word.yes': 'はい',
  'word.no': 'いいえ',
  'word.otherwise': 'それ以外',

  // ---- 問題の種類 ----
  'cat.function': '関数',
  'cat.plane': '平面図形',
  'cat.analytic': '解析幾何',
  'cat.solid': '空間図形',
  'cat.equation': '方程式',
  'cat.inequality': '不等式',
  'cat.sequence': '数列',
  'cat.trig': '三角関数',
  'cat.vector': 'ベクトル',
  'cat.probability': '確率・統計',
  'cat.word': '文章題',
  'cat.other': 'その他',

  // ---- 設定 ----
  'settings.lang': '表示言語 / Language',
  'settings.langAuto': 'システムに合わせる',
  'settings.langHelp': '画面の表示と解き方にこの言語を使います。モデルが書く問題の分析と図のラベルは、作図が終わってから日本語に翻訳します（次の項目）。',
  'settings.translate': 'モデルが書いた説明の翻訳',
  'settings.translateOn': '翻訳する（作図のあと数秒かかる）',
  'settings.translateOff': '翻訳しない（モデルが書いた中国語のまま）',
  'settings.translateHelp': '作図と確認はモデルが書いた中国語のまま行うので、翻訳しても図は変わりません。訳文はプログラムが確認し（数式と数字が原文と同じか、訳されていない中国語が混じっていないか）、問題のある部分は中国語のまま残します。スマートフォンの端末内モデルでは、日本語への翻訳は最初はオフです（小さなモデルの日本語訳は用語の誤りが多いため）。',
  'settings.engine': 'モデルを動かす場所',
  'settings.engineServer': 'サーバーに接続（モデルはコンピューターで動く）',
  'settings.engineDevice': 'この端末（モデルをこの端末で動かす・試験的機能）',
  'settings.ocrLang': '問題の言語',
  'settings.ocrAuto': '自動（前の問題が日本語なら、中国語に翻訳されていないか確認）',
  'settings.ocrJa': '日本語（毎回、中国語に翻訳されていないか確認）',
  'settings.ocrZh': '中国語（確認しない）',
  'settings.ocrHelp': '写真から読み取ったとき、結果が翻訳されていないかの判定にだけ使います。ほかの機能には影響しません。日本語の問題を続けて解くなら「日本語」がおすすめです。',
  'settings.server': 'サーバーのアドレス',
  'settings.serverPlaceholder': '空欄 = このページのサーバーを使う　例：http://192.168.1.5:3000',
  'settings.serverHelp': 'コンピューターで <code>npm run lan</code> を実行してサーバーを起動し、ターミナルに表示される「スマホからのアクセス」のアドレスをここに入力します。Web 版では通常は空欄で構いません。',
  'perf.title': 'パフォーマンス（直近 12 回）',
  'perf.empty': 'まだデータがありません。読み取りか分析を一度行うと、読み込み・プリフィル・生成にかかった時間がここに表示されます。',
  'perf.ocr': '読み取り',
  'perf.analyze': '分析',
  'perf.repair': '修正',
  'perf.translate': '翻訳',
  'perf.request': 'リクエスト',
  'perf.load': '読み込み',
  'perf.prompt': 'プリフィル',
  'perf.generate': '生成',
  'perf.io': '入力/出力',
  'perf.cached': 'キャッシュ',
  'perf.total': '合計',
  'btn.clear': 'クリア',
  'btn.test': '接続テスト',
  'btn.save': '保存',
  'btn.shoot': '撮影',
  'engine.helpNative': 'アプリに内蔵の小さなモデルを使います。コンピューターもネット接続も要りません。',
  'engine.helpDebug': 'いまはスマホアプリではありません。このコンピューターの Ollama を直接呼び出して「この端末のモデル」を再現します（デバッグ用）。',
  'engine.helpServer': '画像と問題文を、コンピューターで動いているサーバーに送って処理します。',
  'server.current': '現在：{url}',
  'server.currentSame': '現在：このページと同じ（{origin}）',
  'server.testing': '接続しています…',
  'server.ok': '接続しました：ローカルモデル {n} 個、既定は {model}',
  'server.okWarn': '（{w}）',
  'server.noModel': 'サーバーには接続できましたが、サーバーがローカルモデルに接続できていません：{error}',

  // ---- モデルにつながっていないときのお知らせ ----
  'health.needServer': '先に「設定」で、コンピューターのサーバーのアドレスを入力してください。',
  'banner.notConnectedServer': '<b>まだサーバーに接続していません。</b>',
  'banner.notConnectedModel': '<b>まだローカルモデルに接続していません。</b>',
  'banner.tryExamples': 'それまでは、例題をクリックして図の様子を見ることができます。',
  'banner.openSettings': '設定を開く',
  'banner.installSteps': 'インストール手順を見る',
  'banner.noModels': '<b>Ollama は動いていますが、モデルがまだダウンロードされていません。</b>ターミナルで <code>ollama pull {model}</code> を実行し、終わったらページを再読み込みしてください。',
  'banner.noVision': '<b>いまのローカルモデルはどれも画像の読み取りに対応していません。</b>「問題を入力」は使えます。写真から読み取るには、画像に対応したモデルをダウンロードしてください（例：<code>ollama pull qwen3.5:4b-q4_K_M</code>）。',

  // ---- ページが自分で見つけた問題 ----
  'err.noImage': '先に問題を撮影するか、画像を選んでください。',
  'err.noText': '先に問題を入力してください。',
  'err.ocrEmpty': '問題を読み取れませんでした。もっと鮮明な写真にするか、画像の上で問題の範囲を囲んでからやり直してください。',
  'err.solveNoModel': 'ローカルモデルに接続していないため、解き方を生成できません。',
  'err.afterDownload': 'ダウンロードが終わったら、ページを再読み込みしてください。',

  // ---- 読み取り結果への注意 ----
  'ocrWarn.tooLittle': '読み取れた文字がとても少ないです。もっと鮮明な写真にするか、「修正」で補ってください。',
  'ocrWarn.incomplete': '読み取り結果が数式の途中で切れているかもしれません。「修正」で確認して補ってください。',
  'ocrWarn.translatedJa': '読み取り結果が中国語に翻訳されているようです（自動で読み直しても同じでした）。「修正」で元の問題と照らし合わせるか、撮り直してください。',
  'ocrWarn.translatedAuto': '読み取り結果に仮名がありません。元の問題が日本語なら中国語に翻訳された可能性があるので、「修正」で元の問題と照らし合わせてください。中国語の問題なら、この注意は無視して構いません。',
  'ocrWarn.figureMissing': '問題文は図に触れていますが、読み取り結果に図の説明がありません。「修正」で補うか、読み直してください。',

  // ---- ターミナルに出す起動メッセージ（server.js） ----
  'console.started': '\n  数形 · 数学問題の可視化 を起動しました',
  'console.local': '  このコンピューターから：http://localhost:{port}',
  'console.lan': '  スマホからのアクセス（同じ Wi-Fi）：http://{addr}:{port}',
  'console.lanWarn': '  注意：LAN モードでは、同じネットワークのどの端末からもこのサーバーを使えます。信頼できるネットワークでだけ有効にしてください。',
  'console.model': '  ローカルモデル：{provider} @ {endpoint}、既定のモデル {model}',
  'console.remote': '  注意：モデルのサーバーはこのコンピューターの外にあります。画像と問題文はそのアドレスに送られます。',
  'console.stop': '  Ctrl+C で停止します。\n',

  // ---- ヘルプ ----
  'syntax.title': '作図コマンドの説明',
  'help.md': `### はじめて使うとき
1. [Ollama](https://ollama.com)（大規模言語モデルをローカルで動かすツール）をインストールして起動します。
2. ターミナルで画像対応のモデル（約 3.3 GB）をダウンロードします：\`ollama pull qwen3.5:4b-q4_K_M\`
3. プロジェクトのフォルダで \`npm start\` を実行し、ブラウザで http://localhost:3000 を開きます。

### 使い方
- **写真 / 画像**：撮影、画像の選択、画像のドラッグ、スクリーンショットの貼り付けのどれでも使えます。1 枚に複数の問題があるときは、プレビューの上をドラッグして読み取る問題を囲みます。写真が横向きなら「回転」を押します。
- **問題を入力**：問題を直接入力するか貼り付けます。数式には x²、√、π などの記号も、LaTeX も使えます。
- 読み取り結果が違うときは、問題の右上の「修正」で直してから「再分析」を押します。
- 図がよくないときは、「作図コマンド」を直接書き換えて「描き直す」を押します。

### 問題の条件の確認
プログラムが問題文から長さ・角度・垂直・平行・中点・座標・方程式・連立不等式などの条件を見つけ、描き終えたあとで 1 つずつ確認します。結果は図の下に表示されます。
- コマンドにエラーがあるときや条件を満たしていないときは、具体的な問題点をモデルに送って 1 回修正させます。それでも満たさなければ作り直し（最大 3 版）、問題にいちばん合う版を残します。
- 問題文に書かれている方程式・連立不等式・平行四辺形の頂点をモデルが正しく描けなかったときは、プログラムが問題に従って描き足します。
- 確認するのは問題文にはっきり書かれた条件だけです。「すべて満たしています」でも、図が完璧とは限りません。
- 条件の読み取りは、いまのところ中国語の言い回し（「D为BC的中点」など）と記号（AB = 5、DE ⊥ AC など）が中心です。日本語や英語の問題では、記号で書かれた条件だけが確認されることがあります。

### スマホで撮影する
\`npm run lan\` を実行し、スマホを同じ Wi-Fi につないで、ターミナルに表示される「スマホからのアクセス」のアドレスを開くと、そのまま撮影してアップロードできます。スマホアプリにした場合は、右上の「設定」にこのアドレスを入力します。

### モデルを動かす場所
右上の「設定」で選べます：**サーバーに接続**（モデルはコンピューターで動く。初期設定）または **この端末**（モデルをこの端末で動かす。コンピューターのブラウザでは Ollama を直接呼び出し、スマホアプリではスマホ上のモデルを使います）。

### モデルを切り替える
右上でダウンロード済みのモデルを切り替えられます。メモリに余裕があれば、より大きなモデル（例：\`qwen3.5:9b\`）にすると作図は正確になりますが、少し遅くなります。

### 表示言語
右上の「設定」で、画面の言語（中国語・日本語・英語）を選べます。解き方もこの言語で書かれます。モデルは中国語で学習させているので、作図と確認はモデルが書いた中国語で行い、作図が終わってから問題の分析（条件・求めるもの・作図の根拠・図の見どころ）と図のラベルを日本語に翻訳します。進み具合に「説明の翻訳」が加わり、数秒余分にかかります。訳文はプログラムが確認し（数式と数字が原文と同じか、訳されていない中国語が混じっていないか）、問題のある部分は中国語のまま残します。不要なら「設定」で翻訳をオフにできます。スマートフォンの端末内モデルでは、日本語への翻訳は最初はオフです（小さなモデルの日本語訳は用語の誤りが多いため）。必要なら「設定」でオンにできます。

### 問題の言語
読み取った文字が少なすぎる、数式の途中で切れている、同じ行がくり返されている、といったときは、言い方を変えて自動でもう一度読み取り、質のよい方を選びます（どの設定でも同じです）。日本語の問題では、中国語に翻訳されていないかも確認します：「日本語」を選ぶと毎回、「自動」では前の問題が日本語だったときだけ確認します。中国語の問題なら「自動」か「中国語」で構いません。読み取り結果の下に黄色の注意が出たら、まず問題の右上の「修正」で確認してください。`,

  'syntax.md': `1 行に 1 つのコマンドを書きます。書き方は GeoGebra に似ています。

- **点**：\`A = (2, 3)\`、\`M = Midpoint(A, B)\`、\`H = Foot(P, Line(A, B))\`、\`P = Intersect(a, b, 1)\`、\`P = Point(c, (1, 2))\`（ドラッグできる動点）
- **線**：\`Segment(A, B)\`、\`Line(A, B)\`、\`Ray(A, B)\`、\`Vector(A, B)\`、\`Perpendicular(P, l)\`、\`Parallel(P, l)\`、\`l: y = 2x + 1\`
- **円と曲線**：\`c = Circle(O, 2)\`、\`Arc(O, A, B)\`、\`f(x) = x^2 - 2x\`、\`g(x) = Function(x^2, 0, 2)\`、\`E: x^2/4 + y^2/3 = 1\`
- **関数の重要な点**（プログラムが計算）：\`Root(f, 1)\` 1 番目の零点、\`Extremum(f, 1)\` 1 番目の極値点、\`Vertex(f)\` 放物線の頂点、\`Intersect(f, xAxis, 1)\` x 軸との交点
- **2 変数関数**：\`f(x, y) = 2x + y\`。点を代入して \`f(B)\` のように値を求められます（線形計画法の目的関数など）
- **多角形**：\`Polygon(A, B, C)\`
- **注記**：\`Angle(B, A, C) "α"\`、\`Text("AB = {Distance(A, B)}", (1, 3))\`、\`Brace(A, B, "360 km")\`
- **表**（確率・統計の問題）：\`Table(タイトル)\` で表を始め、\`Row(性別, 近視, 近視でない)\` を 1 行ずつ書きます（最初の行が見出し。文字に引用符は不要）。\`Row(男子, 0.6*0.3, 0.6*0.7)\` の数値はプログラムが計算し、割り算で書いたものは分数で表示します（例：\`1/8\`）。スライダーのパラメータを含むと一緒に変わります
- **パラメータ**：\`a = Slider(-2, 4, 1)\`（最小値、最大値、初期値）。右の再生ボタンでアニメーションになります
- **表示**：\`ShowAxes(false)\`、\`ZoomIn(xmin, ymin, xmax, ymax)\`
- **立体**：\`A = (1, 0, 2)\`、\`Sphere(O, r)\`、\`Cylinder(A, B, r)\`、\`Cone(A, B, r)\`
- **タグ**（行末に書く）：\`#aux\` 補助線、\`#hl\` 強調、\`#result\` 結論、\`#eq1\` \`#eq2\` 等しい長さの印、\`#open\` 白抜きの点、\`#fixed\` ドラッグ不可、\`#hidden\` 計算だけして表示しない

\`{ }\` の中の式はその場で計算されます。例：\`Text("面積 = {Area(Polygon(A, B, C))}", (0, 5))\`。`,

  // ======== 以下はプログラムが返す説明（中国語の原文と一緒に返る [キー, パラメータ]） ========

  // ---- 条件の確認結果（checks.js） ----
  'check.missingPoints': ({ names }, h) => `点 ${h.list(names)} がありません`,
  'check.mode3d': '立体図になっています',
  'check.mode2d': '平面図になっています',
  'check.tableRows': '表は {n} 行',
  'check.noTable': '図に表がありません',
  'check.count': '{n}',
  'check.figDist': '図では {seg} = {d}',
  'check.figLens': ({ items }, h) => `図では ${items.map(([g, l]) => `${g} = ${l}`).join(h.sep)}`,
  'check.figAngle': '図では ∠{name} = {d}°',
  'check.figBetween': '図での角度 {d}°',
  'check.onLine': '直線上にあります',
  'check.notOnLine': '{p} が直線 {line} 上にありません',
  'check.isMidpoint': '中点です',
  'check.midOff': '{m} は {seg} の中点から {d} ずれています',
  'check.figPoint': '図では {p}({coords})',
  'check.drawn': '描かれています',
  'check.figRadius': '図では半径 {r}',
  'check.noCircleAt': '図に {c} を中心とする円がありません',
  'check.noSuchCircle': '図にそのような円がありません',
  'check.onCircle': '円周上にあります',
  'check.notOnCircle': '{p} が円周上にありません',
  'check.noSolid': ({ kind }) => `図に${SOLID[kind] || kind}がありません`,
  'check.figSolid': ({ r, h }) => `図では半径 ${r}${h !== null && h !== undefined ? `、高さ ${h}` : ''}`,
  'check.hasSlider': 'スライダーがあります',
  'check.noSlider': '動点をスライダーで動かしていません',
  'check.noTableCells': '表がありません',
  'check.cellsMissing': ({ values }, h) => `表に ${h.list(values)} がありません`,
  'check.cellsOk': '表の数値は正しいです',
  'check.hasPoint': 'その点があります',
  'check.noPoint': '図にその点がありません',
  'check.eqUnparsable': '方程式を解釈できません',
  'check.onCurve': '{p} は曲線上にあります',
  'check.notOnCurve': '{p} が曲線上にありません',
  'check.hasRegular': 'その正多角形があります',
  'check.noRegular': '多角形 {n} 個、条件に合うものはありません',
  'check.plainOk': '関係のない図は描かれていません',
  'check.plainBad': '図形が {n} 個描かれています',
  'check.any': ({ parts }, h) => parts.map((p) => h.say('check', p, '')).join(h.semi),
  'check.fnCount': '関数・直線 {n} 個',
  'check.ratio': '{n}/{m}',
  'check.unknownType': '不明な確認の種類',
  'check.checkError': '確認中のエラー：{msg}',
  'check.noParam': '図にパラメータ {name} がありません',
  'check.eqNoGraph': 'この方程式はグラフを描けません',
  'check.noCurve': '図にこの曲線がありません',
  'check.noRegion': '図に領域が描かれていません',
  'check.ineqUnparsable': '不等式を解釈できません',
  'check.regionMismatch': '図の領域が連立不等式と一致しません（重なり {pct}%）',

  // ---- 自己チェック（selfcheck.js が返す ui）。中国語の画面では selfcheck.js の中国語の原文をそのまま出す ----
  'selfcheck.emptyTemplate': '文字の {{expr}} が空欄で表示されています',
  'selfcheck.noValue': '文字の {{expr}} が「{shown}」と表示されています',
  'selfcheck.reversedInterval': '文字の区間 {text} は左端が右端より大きくなっています',
  'selfcheck.specialOffGraph': '「{label}」とした点 ({x}, {y}) が関数のグラフ上にありません',
  'selfcheck.zeroNotZero': '「{label}」とした点の y 座標が 0 ではありません',
  'selfcheck.notExtremum': ({ label, x, y, kind }) => `「${label}」とした点 (${x}, ${y}) は${kind === 'max' ? '極大' : '極小'}点ではありません`,
  'selfcheck.textPointMissing': '説明にある {text} という点が図にありません',
  'selfcheck.textFnValue': '説明では {f}({x}) = {written} ですが、図の関数の値は {actual} です',
  'selfcheck.namedValue': '説明では {name} = {written} ですが、図で計算した値は {actual} です',
  'selfcheck.zeroSegment': '線分 {name} の長さが 0 です',
  'selfcheck.polygonDup': '多角形 {name} に重なっている頂点があります',
  'selfcheck.signWrong': ({ name, axis, sign, value }) => `問題では ${name} の ${axis} 座標は${sign === 'pos' ? '正' : '負'}ですが、図では ${value} です`,
  'selfcheck.unresolved': '文字の {…} が計算できず、「{text}」のまま表示されています',

  // ---- 問題の条件の書き方（AB = 5 のような記号の条件は各言語共通、i18n.js で作る） ----
  'fact.collinear': (c) => `点 ${c.pts[1]} は直線 ${c.pts[0]}${c.pts[2]} 上にある`,
  'fact.midpoint': (c) => `${c.m} は ${c.of.join('')} の中点`,
  'fact.circle': (c, h) => (c.center ? `円 ${c.center} の半径は ${h.fmt(c.r)}` : `半径 ${h.fmt(c.r)} の円`),
  'fact.onCircle': (c) => `点 ${c.p} は円 ${c.center} の周上にある`,
  'fact.solid': (c, h) => `${SOLID[c.kind] || c.kind}${c.r !== undefined ? `：半径 ${h.fmt(c.r)}` : ''}${c.h !== undefined ? `、高さ ${h.fmt(c.h)}` : ''}`,
  'fact.moving': (c) => `動点 ${c.p}（スライダーで動かす）`,
  'fact.region': (c) => `不等式 ${c.desc || c.src} の表す領域`,
  'fact.mode': (c) => (c.value === '3d' ? '立体図で描く' : '平面図で描く'),
  'fact.kind': (c) => (c.kind === 'slider' ? '変化する量をスライダーで表す' : c.kind === 'row' ? '表にまとめる' : `${c.kind} が ${c.min || 1} 個以上`),
  'fact.cells': (c, h) => `表に ${h.list(c.values)} がある`,
  'fact.fn': (c, h) => `関数のグラフが ${pts(c.at, h)} を通る`,
  'fact.through': (c, h) => `曲線が ${pts(c.pts, h)} を通る`,
  'fact.point': (c, h) => `点 (${c.at.map((v) => h.fmt(v)).join(', ')}) がある`,
  'fact.onCurve': (c) => `点 ${c.p} は ${c.src} 上にある`,
  'fact.shape': (c, h) => `正 ${c.n} 角形${c.side !== undefined ? `（1 辺 ${h.fmt(c.side)}）` : ''}`,
  'fact.plain': '関係のない図を描かない',
  'fact.any': (c, h) => c.of.map(h.fact).join(' または '),
  'fact.tableCases': '表で場合を整理する',
  'fact.curveEq': ({ name, eq, domain }) => `${name ? `${name}：` : ''}${eq}${domain ? `（${domain}）` : ''}`,
  'fact.regionOf': ({ ineqs }) => `${ineqs.join('、')} の表す領域`,
  'fact.addedVertex': ({ shape, poly, v }) => `${SHAPE[shape] || shape} ${poly} の頂点 ${v}`,

  // ---- 作図コマンドのエラー（scene.js / expr.js） ----
  'scene.unterminatedString': '文字列の終わりの引用符がありません',
  'scene.badChar': '認識できない文字「{c}」',
  'scene.missingToken': '「{v}」がありません',
  'scene.missingComma': '引数の間にカンマか閉じかっこがありません',
  'scene.incomplete': '式が途中で終わっています',
  'scene.unexpected': '予期しない記号「{v}」',
  'scene.extra': '余分な内容「{v}」',
  'scene.noTransform': 'この種類の図形はまだ変換できません',
  'scene.maxCoords': '点の座標は 3 つまでです',
  'scene.noEquals': 'ここに等号は書けません',
  'scene.badExpr': '理解できない式です',
  'scene.undefinedName': '未定義の名前「{name}」',
  'scene.ifArgs': 'If には引数が 2 つ以上必要です',
  'scene.functionExpr': 'Function に式がありません',
  'scene.curveFormat': 'Curve の書き方は Curve(x(t), y(t), t, 始点, 終点) です',
  'scene.sliderInline': 'Slider は「名前 = Slider(最小値, 最大値, 初期値)」の形でしか書けません',
  'scene.ownLine': '{name} は 1 行に単独で書いてください',
  'scene.oneArg': '{name} の引数は 1 つだけです',
  'scene.unknownCommand': '不明なコマンド「{name}」',
  'scene.regionArgs': 'Region の引数は不等式にしてください（例：x + y <= 4）',
  'scene.duplicateName': '名前「{name}」はすでに定義されています',
  'scene.reservedName': '「{name}」は予約語です。別の名前にしてください',
  'scene.zoomFormat': 'ZoomIn の書き方は ZoomIn(xmin, ymin, xmax, ymax) です',
  'scene.sliderName': 'スライダーには名前が必要です（例：a = Slider(-2, 4, 1)）',
  'scene.sliderFormat': 'Slider の書き方は Slider(最小値, 最大値, 初期値) です',
  'scene.whatToDraw': 'このコマンドで何を描くのか判断できません',
  'scene.internal': 'エラー：{msg}',

  // ---- サーバー・スマホのプラグイン・作図の流れが返すエラー ----
  'err.busy': 'ローカルモデルはほかのリクエストを処理中です（同時に {max} 件まで）。しばらくしてからもう一度お試しください。',
  'err.no_image': '有効な画像を受け取れませんでした（JPG / PNG / WebP、20MB まで）',
  'err.empty_text': '問題文が空です',
  'err.bad_params': 'パラメータが不足しています',
  'err.unreachable_ollama': 'ローカルモデルのサーバー Ollama（{host}）に接続できません。Ollama アプリを開くか、ターミナルで ollama serve を実行してください。',
  'err.unreachable_openai': 'ローカルモデルのサーバー（{host}）に接続できません。LM Studio や llama.cpp などのサーバーが起動しているか確認してください。',
  'err.timeout_first': 'ローカルモデルが {s} 秒以内に応答を始めませんでした（モデルを読み込み中か、コンピューターの負荷が高いのかもしれません）。しばらくしてからもう一度お試しください。',
  'err.timeout_idle': 'ローカルモデルの出力が {s} 秒以上止まったため、中止しました。',
  'err.timeout_total': 'このリクエストは {s} 秒を過ぎても終わらなかったため、中止しました。より速いモデルに替えるか、LLM_TIMEOUT を大きくしてください。',
  'err.model_missing': 'モデル「{model}」がローカルにありません。先にダウンロードしてください：ollama pull {model}',
  'err.no_vision': 'モデル「{model}」は画像の読み取りに対応していません。画像に対応したモデル（例：qwen3.5:4b）に替えてください。',
  'err.llm_status': 'ローカルモデルがエラーを返しました（{status}）：{msg}',
  'err.llm_error': 'ローカルモデルのエラー：{msg}',
  'err.http_status': 'リクエストに失敗しました（{status}）',
  'err.server_status': 'サーバーがエラーを返しました（{status}）',
  'err.server_unreachable_base': 'サーバー {base} に接続できません。コンピューターでサーバーが動いているか（npm run lan）、スマホとコンピューターが同じ Wi-Fi につながっているか、アドレスとポートが正しいかを確認してください。',
  'err.server_unreachable_local': 'このプロジェクトのサーバーに接続できません。npm start が動いているか確認してください。',
  'err.server_newer': 'サーバーのバージョンがこのページより新しいです。ページを再読み込みするか、アプリを更新してください。',
  'err.device_not_ready': 'この端末のモデルの準備がまだできていません',
  'err.ollama_no_models': 'Ollama にまだモデルがありません',
  'err.device_status': 'この端末のモデルでエラーが起きました（{status}）',
  'err.no_result': 'ローカルモデルから有効な分析結果が返ってきませんでした。もう一度試すか、より大きなモデルに替えてください。',
  'err.image_unreadable': 'この画像を読み込めません',
  'err.no_models': 'スマホにまだモデルファイルがありません。説明に従って、アプリの「書類」フォルダ（models フォルダ）にモデルを入れてください',
  'err.image_invalid': '画像データが無効です',
  'err.load_model': 'モデルファイルを読み込めません（{name}）。ファイルが不完全か、メモリが足りないのかもしれません',
  'err.load_context': 'モデルのコンテキストを作れませんでした。メモリが足りないのかもしれません',
  'err.load_lora': 'LoRA ファイル {file} を読み込めません（モデルと合っていないのかもしれません）',
  'err.load_mmproj': '画像用のプロジェクターファイルを読み込めません',
  'err.not_loaded': 'モデルが読み込まれていません',
  'err.no_mmproj': '画像用のプロジェクターファイル mmproj.gguf がないため、今は問題を文字で入力することしかできません',
  'err.no_model': 'スマホにまだモデルファイルがありません。アプリの「書類」フォルダにモデルを入れてください：{dir}',
  'err.image_read': '画像を読み込めません（JPG・PNG に対応）',
  'err.image_process': '画像の処理に失敗しました',
  'err.image_process_rc': '画像の処理に失敗しました（{rc}）',
  'err.too_long_image': '問題か画像が大きすぎて、モデルのコンテキスト長を超えています',
  'err.too_long': '問題が長すぎて、モデルのコンテキスト長を超えています',
  'err.bad_grammar': '出力形式の文法が無効です',
  'err.decode_image': '画像と問題の処理中にエラーが起きました',
  'err.decode_prompt': '問題の処理中にエラーが起きました',
  'err.decode_generate': '生成中にエラーが起きました',
  'err.decode_system': 'システムプロンプトの処理中にエラーが起きました',
  'err.cancelled': 'キャンセルしました',
};
