// 中文界面文字。页面原来写死的中文都搬到了这里，内容一字未改（index.html 里的默认文字和这里一致，有测试检查）。
// 作图引擎、核对条件、服务端、手机插件给出的说明不在这里：中文界面直接显示它们自己的原文（见 ../i18n.js）。
export default {
  // ---- 名称 ----
  'app.name': '数形',
  'app.sub': '数学题可视化',
  'app.title': '数形 · 数学题可视化',

  // ---- 顶栏 ----
  'model.status': '本地模型状态',
  'model.label': '本地模型',
  'model.choose': '选择本地模型',
  'model.connecting': '正在连接本地模型…',
  'model.notConnected': '未连接本地模型',
  'model.noVision': '（不支持图片）',
  'model.titleOllama': '本地模型（Ollama {version}）',
  'settings.title': '设置',
  'help.title': '使用说明',

  // ---- 输入 ----
  'input.aria': '输入题目',
  'mode.photo': '拍照 / 图片',
  'mode.text': '输入题目',
  'drop.title': '拍照或选择一张题目图片',
  'drop.sub': '也可以把图片拖到这里，或直接粘贴截图',
  'btn.camera': '拍照',
  'btn.pick': '选择图片',
  'img.rotate': '旋转',
  'img.rotateTitle': '旋转 90°',
  'img.clearCrop': '取消框选',
  'img.replace': '换一张',
  'img.tip': '一张图里有多道题时，可以在图上拖动框选要识别的那一道',
  'hint.placeholder': '补充说明（可选），例如：只识别第 2 题',
  'symbols.aria': '常用符号',
  'symbols.latex': '插入 LaTeX 公式',
  'text.placeholder': '输入或粘贴题目，例如：已知函数 f(x)=x²-2ax+3，求 f(x) 在 [0,2] 上的最小值。\n也支持 LaTeX 公式：$\\frac{x^2}{4}+\\frac{y^2}{3}=1$',
  'run.photo': '识别并可视化',
  'run.text': '分析并可视化',
  'btn.stop': '停止',
  'examples.label': '示例题',
  'examples.note': '（不需要模型，点击即可查看效果）',
  'privacy.default': '默认配置下全部在本机运行：图片和题目只发送给运行本项目的电脑上的本地模型，不会上传到云端。',
  'privacy.device': '模型在这台设备上运行：图片和题目不会离开这台设备。',
  'privacy.remote': '注意：当前配置的模型服务位于 <b>{host}</b>，图片和题目会发送到那台机器处理。',
  'privacy.otherMachine': '其他机器',

  // ---- 还没有结果时 ----
  'empty.title': '把数学题变成可以动手的图形',
  'empty.body': '拍一张题目照片，或者直接输入题目。本地模型会识别题目、分析已知条件，并生成可拖动、可调参数的函数图像、几何图形和立体图。',
  'empty.f1': '<b>拍照识别</b>：支持框选、旋转，公式自动转成 LaTeX',
  'empty.f2': '<b>可交互</b>：拖动点、拖动滑块，观察图形怎样变化',
  'empty.f3': '<b>立体几何</b>：可旋转，被遮挡的棱自动画成虚线',

  // ---- 进度 ----
  'step.ocr': '识别题目',
  'step.analyze': '分析题意并作图',
  'step.check': '核对题目条件',
  'step.translate': '翻译题意分析',
  'translate.kept': '{n} 处保留中文',
  'translate.failed': '没有翻译成功，显示中文',
  'step.stopped': '已停止',
  'step.failed': '失败',
  'unit.seconds': '{s} 秒',
  'ocr.chars': '{n} 字',
  'ocr.retrying': '识别不完整，重新识别',
  'ocr.runaway': '输出跑偏，已停下',
  'ocr.reading': '正在识别…',
  'analyze.cmds': '已生成 {n} 条作图命令',
  'analyze.speed': ' · {n} 字元/秒',
  'analyze.badFormat': '输出格式不对',
  'progress.sum': '题目条件 {sat}/{total}',
  'progress.cmdErrors': '{n} 处命令出错',
  'progress.added': '程序补画 {n} 处',
  'progress.calls': '共调用模型 {n} 次',
  'progress.seeBelow': '，详情见图下方',
  'progress.repairing': '正在请模型按核对结果修改',
  'progress.regenerating': '重新生成第 {n} 版',

  // ---- 结果卡片 ----
  'card.problem': '题目',
  'btn.edit': '修改',
  'btn.reanalyze': '重新分析',
  'btn.cancel': '取消',
  'card.figure': '图形',
  'card.analysis': '题意分析',
  'card.knowns': '已知',
  'card.goal': '所求',
  'card.layout': '作图依据',
  'card.none': '（无）',
  'card.commands': '作图命令',
  'card.commandsNote': '可以直接修改，然后重新绘制',
  'btn.redraw': '重新绘制',
  'btn.syntax': '命令说明',
  'card.solution': '解题思路',
  'solve.generate': '生成解题思路',
  'solve.show': '查看解题思路',
  'solve.stop': '停止生成',
  'solve.regenerate': '重新生成',
  'solve.note': '由本地模型生成，仅供参考，请注意核对。',
  'solve.stopped': '已停止生成。',
  'solve.empty': '模型这次没有给出解答，可以点“重新生成”再试。',
  'solve.emptyThoughts': '模型这次没有给出解答（只输出了思考过程），可以点“重新生成”再试。',
  'solve.showThinking': '查看思考过程',
  'btn.close': '关闭',

  // ---- 图 ----
  'fig.generating': '正在生成图形…',
  'fig.nothing': '这道题没有生成可以画的图形。可以在下方“作图命令”里手动补充。',
  'fig.error': '绘图出错：{msg}',
  'tip.tableSliders': '拖动滑块，表格里的数值会跟着变化。',
  'tip.3dTouch': '单指拖动旋转，双指捏合缩放，双击回到默认视角。',
  'tip.3dMouse': '按住拖动可以旋转，滚轮缩放，双击回到默认视角。',
  'tip.drag': '蓝色的点可以拖动；',
  'tip.2dTouch': '双指捏合缩放、双指拖动平移。',
  'tip.2dMouse': '滚轮缩放，按住空白处拖动可以平移。',
  'formulas.title': '程序理解的公式',
  'facts.na': '无法核对：{detail}',
  'facts.added': '题目里写明、模型没有画对的部分，已由程序按题目补画：{list}',
  'facts.allOk': '全部满足',
  'facts.someBad': '{n} 条不满足，可以在“作图命令”里修改',
  'tool.front': '正视',
  'tool.frontTitle': '正视图（从前往后看）',
  'tool.side': '侧视',
  'tool.sideTitle': '侧视图（从左往右看）',
  'tool.top': '俯视',
  'tool.topTitle': '俯视图（从上往下看）',
  'tool.spin': '自动旋转',
  'tool.zoomIn': '放大',
  'tool.zoomOut': '缩小',
  'tool.reset': '复位',
  'tool.resetTitle': '恢复初始的图形和视角',
  'slider.play': '播放动画',
  'sep.comma': '，',
  'sep.semicolon': '；',
  'cmdErr.line': '第 {line} 行「{src}」：{msg}',
  'word.yes': '是',
  'word.no': '否',
  'word.otherwise': '其他',

  // ---- 题型（模型按中文题型名输出，界面按这里显示） ----
  'cat.function': '函数',
  'cat.plane': '平面几何',
  'cat.analytic': '解析几何',
  'cat.solid': '立体几何',
  'cat.equation': '代数方程',
  'cat.inequality': '不等式',
  'cat.sequence': '数列',
  'cat.trig': '三角函数',
  'cat.vector': '向量',
  'cat.probability': '概率统计',
  'cat.word': '应用题',
  'cat.other': '其他',

  // ---- 设置 ----
  'settings.lang': '界面语言 / Language',
  'settings.langAuto': '跟随系统',
  'settings.langHelp': '界面文字和解题思路用这种语言。选日文或英文时，模型写的题意分析和图上的标签在作图完成后翻译过去（见下一项）。',
  'settings.translate': '翻译模型写的说明',
  'settings.translateOn': '翻译（作图完成后多等几秒）',
  'settings.translateOff': '不翻译（显示模型写的中文）',
  'settings.translateHelp': '作图、核对仍用模型写的中文，所以翻译不影响图形。译文由程序检查：公式、数字要和原文一样，也不能夹着没翻的中文；不合格的那一处保留中文。手机上用本机模型时，日文默认不翻译：小模型的日文译文常用错词。',
  'settings.engine': '模型运行位置',
  'settings.engineServer': '连接服务（模型在电脑上运行）',
  'settings.engineDevice': '本机（模型在这台设备上运行，实验功能）',
  'settings.ocrLang': '题目语言',
  'settings.ocrAuto': '自动（上一道是日文题时，检查是否被译成中文）',
  'settings.ocrJa': '日文（每道题都检查是否被译成中文）',
  'settings.ocrZh': '中文（不检查）',
  'settings.ocrHelp': '只在拍照识别时用来判断结果是否被翻译，不影响其它功能。一直做日文题时建议选“日文”。',
  'settings.server': '服务地址',
  'settings.serverPlaceholder': '留空 = 使用当前网页所在的服务；例如 http://192.168.1.5:3000',
  'settings.serverHelp': '在电脑上用 <code>npm run lan</code> 启动服务后，把终端里显示的“手机访问”地址填在这里。网页版一般留空。',
  'perf.title': '性能数据（最近 12 次）',
  'perf.empty': '还没有数据。做一次识别或分析后，这里会显示加载、预填、生成各花了多久。',
  'perf.ocr': '识别',
  'perf.analyze': '分析',
  'perf.repair': '修正',
  'perf.translate': '翻译',
  'perf.request': '请求',
  'perf.load': '加载',
  'perf.prompt': '预填',
  'perf.generate': '生成',
  'perf.io': '输入/输出',
  'perf.cached': '缓存',
  'perf.total': '总耗时',
  'btn.clear': '清空',
  'btn.test': '测试连接',
  'btn.save': '保存',
  'btn.shoot': '拍摄',
  'engine.helpNative': '使用 App 内置的小模型，不需要电脑，也不需要联网。',
  'engine.helpDebug': '当前不是手机 App：会直接调用这台电脑上的 Ollama 来模拟“本机模型”，用于调试。',
  'engine.helpServer': '图片和题目发送给电脑上运行的服务处理。',
  'server.current': '当前：{url}',
  'server.currentSame': '当前：与页面相同（{origin}）',
  'server.testing': '正在连接…',
  'server.ok': '连接成功：{n} 个本地模型，默认 {model}',
  'server.okWarn': '（{w}）',
  'server.noModel': '已连上服务，但服务没有连上本地模型：{error}',

  // ---- 没连上模型时的横幅 ----
  'health.needServer': '请先在“设置”里填写电脑上服务的地址。',
  'banner.notConnectedServer': '<b>还没有连接到服务。</b>',
  'banner.notConnectedModel': '<b>还没有连接到本地模型。</b>',
  'banner.tryExamples': '在此之前，可以先点击示例题查看可视化效果。',
  'banner.openSettings': '打开设置',
  'banner.installSteps': '查看安装步骤',
  'banner.noModels': '<b>Ollama 已运行，但还没有下载模型。</b>请在终端运行 <code>ollama pull {model}</code>，完成后刷新页面。',
  'banner.noVision': '<b>当前的本地模型都不支持识别图片。</b>“输入题目”可以正常使用；要拍照识别，请下载支持视觉的模型，例如 <code>ollama pull qwen3.5:4b-q4_K_M</code>。',

  // ---- 页面自己发现的问题 ----
  'err.noImage': '请先拍照或选择一张题目图片。',
  'err.noText': '请先输入题目内容。',
  'err.ocrEmpty': '没有识别出题目内容。可以换一张更清晰的照片，或在图上框选题目区域后重试。',
  'err.solveNoModel': '还没有连接到本地模型，无法生成解题思路。',
  'err.afterDownload': '下载完成后刷新页面即可。',

  // ---- 识别结果的提醒 ----
  'ocrWarn.tooLittle': '识别出的文字很少，建议换一张更清晰的照片，或点“修改”补全。',
  'ocrWarn.incomplete': '识别结果可能在公式中间断了，建议点“修改”检查补全。',
  'ocrWarn.translatedJa': '识别结果看起来被译成了中文，自动重新识别后仍然这样。建议点“修改”对照原题，或者重新拍一张。',
  'ocrWarn.translatedAuto': '识别结果里没有假名。如果原题是日文，可能被译成了中文，建议点“修改”对照原题；如果是中文题，可以忽略这条提醒。',
  'ocrWarn.figureMissing': '题目里提到了图形，但识别结果没有图形描述；可以点“修改”补充，或重新识别。',

  // ---- 终端里的启动信息（server.js） ----
  'console.started': '\n  数形 · 数学题可视化 已启动',
  'console.local': '  本机访问：http://localhost:{port}',
  'console.lan': '  手机访问（同一 Wi-Fi）：http://{addr}:{port}',
  'console.lanWarn': '  注意：局域网模式下同一网络里的设备都能使用本服务，请只在可信的网络中开启。',
  'console.model': '  本地模型：{provider} @ {endpoint}，默认模型 {model}',
  'console.remote': '  注意：模型服务地址不在本机，图片和题目会发送到该地址。',
  'console.stop': '  按 Ctrl+C 停止。\n',

  // ---- 帮助 ----
  'syntax.title': '作图命令说明',
  'help.md': `### 第一次使用
1. 安装 [Ollama](https://ollama.com)（本地运行大模型的工具），打开它；
2. 在终端下载识图模型（约 3.3 GB）：\`ollama pull qwen3.5:4b-q4_K_M\`
3. 在项目目录运行 \`npm start\`，浏览器打开 http://localhost:3000

### 怎么用
- **拍照 / 图片**：拍照、选择图片、拖入图片或粘贴截图都可以。一张图有多道题时，在预览图上拖动框选要识别的那一道；照片是横的可以点“旋转”。
- **输入题目**：直接输入或粘贴题目，公式可以用 x²、√、π 这些符号，也可以写 LaTeX。
- 识别结果不对时，点题目右上角的“修改”，改好后“重新分析”。
- 图形不理想时，可以在“作图命令”里直接修改，点“重新绘制”。

### 核对题目条件
程序会从题目文字里找出长度、角度、垂直、平行、中点、坐标、方程、不等式组等条件，画完后逐条核对，结果显示在图的下方。
- 有命令出错或条件不满足时，会把具体问题发给模型修改一次；还不满足就重新生成（最多 3 版），保留最符合题意的一版。
- 题目里写明的方程、不等式组、平行四边形的顶点，模型没画对时由程序直接按题目补画。
- 核对只针对题目文字里明确写出的条件，“全部满足”不代表图形一定完美。
- 目前主要认中文的说法（如“D为BC的中点”）和符号写法（AB = 5、DE ⊥ AC 等）；日文、英文题目往往只核对用符号写出的条件。

### 手机拍照
运行 \`npm run lan\`，手机连同一个 Wi-Fi，打开终端里显示的“手机访问”地址即可直接拍照上传。打包成手机 App 后，在右上角的“设置”里填写这个地址。

### 模型在哪里运行
右上角“设置”里可以选：**连接服务**（模型在电脑上运行，默认）或 **本机**（模型在这台设备上运行；在电脑浏览器里会直接调用 Ollama，打包成手机 App 后使用手机上的模型）。

### 换模型
右上角可以切换已下载的模型。电脑内存较大时可以换更大的模型（如 \`qwen3.5:9b\`），作图更准确，但速度会慢一些。

### 界面语言
右上角“设置”里可以选界面语言（中文、日文、英文），解题思路也用这种语言写。模型是用中文训练的，作图、核对都用它写的中文；选日文或英文时，作图完成后再把题意分析（已知、所求、作图依据、看图要点）和图上的标签翻译过去，进度里多一步“翻译”，要多等几秒。译文由程序检查（公式、数字要和原文一样，也不能夹着没翻的中文），不合格的那一处保留中文；不需要时可以在“设置”里关掉翻译。手机上用本机模型时，日文默认不翻译（小模型的日文译文常用错词），需要时可以在“设置”里打开。

### 题目语言
识别出的文字太少、公式在中间断掉或整行重复时，会自动换一种说法再识别一次，并按质量选更好的一版；任何设置下都是这样。日文题还会检查是否被译成了中文：选“日文”时每道题都查，选“自动”时上一道是日文题才查。中文题选“自动”或“中文”即可。识别结果下面如果出现黄色提醒，可以先点题目右上角的“修改”检查。`,

  'syntax.md': `每行一条命令，格式和 GeoGebra 类似。

- **点**：\`A = (2, 3)\`、\`M = Midpoint(A, B)\`、\`H = Foot(P, Line(A, B))\`、\`P = Intersect(a, b, 1)\`、\`P = Point(c, (1, 2))\`（可拖动的动点）
- **线**：\`Segment(A, B)\`、\`Line(A, B)\`、\`Ray(A, B)\`、\`Vector(A, B)\`、\`Perpendicular(P, l)\`、\`Parallel(P, l)\`、\`l: y = 2x + 1\`
- **圆与曲线**：\`c = Circle(O, 2)\`、\`Arc(O, A, B)\`、\`f(x) = x^2 - 2x\`、\`g(x) = Function(x^2, 0, 2)\`、\`E: x^2/4 + y^2/3 = 1\`
- **函数的关键点**（由程序计算）：\`Root(f, 1)\` 第 1 个零点、\`Extremum(f, 1)\` 第 1 个极值点、\`Vertex(f)\` 抛物线顶点、\`Intersect(f, xAxis, 1)\` 与 x 轴的交点
- **二元函数**：\`f(x, y) = 2x + y\`，可以代入点求值 \`f(B)\`（例如线性规划的目标函数）
- **多边形**：\`Polygon(A, B, C)\`
- **标注**：\`Angle(B, A, C) "α"\`、\`Text("AB = {Distance(A, B)}", (1, 3))\`、\`Brace(A, B, "360 千米")\`
- **表格**（概率、统计题）：\`Table(标题)\` 开始一个表格，\`Row(性别, 近视, 不近视)\` 每行一条（第一行是表头，文字不用加引号），\`Row(男生, 0.6*0.3, 0.6*0.7)\` 数值由程序计算，写了除号的显示成分数（如 \`1/8\`），含滑块参数时跟着变化
- **参数**：\`a = Slider(-2, 4, 1)\`（最小值、最大值、初始值），右侧的播放按钮可以生成动画
- **视图**：\`ShowAxes(false)\`、\`ZoomIn(xmin, ymin, xmax, ymax)\`
- **立体**：\`A = (1, 0, 2)\`、\`Sphere(O, r)\`、\`Cylinder(A, B, r)\`、\`Cone(A, B, r)\`
- **标记**（写在行尾）：\`#aux\` 辅助线、\`#hl\` 重点、\`#result\` 结论、\`#eq1\` \`#eq2\` 等长记号、\`#open\` 空心点、\`#fixed\` 不可拖动、\`#hidden\` 只计算不显示

\`{ }\` 里的表达式会实时计算，例如 \`Text("面积 = {Area(Polygon(A, B, C))}", (0, 5))\`。`,
};
