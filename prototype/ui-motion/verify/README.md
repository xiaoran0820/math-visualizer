# 原型的截图和量帧

`docs/ui-motion.md` 第 7 节和 `eval/screenshots/2026-12-03_1844_任务三_*` 里的截图、帧数，`2026-12-03_1955_任务三_*` 的动图，都是用这里的工具和步骤文件得到的。以后改 App，每一步也照这个办法验（规范第 9 节）。

## 文件

| 文件 | 做什么 |
|---|---|
| `webkit-snapshot.swift` | 在屏幕外开一个 WKWebView（App 在 iPhone 上也是 WKWebView），按步骤载页面、点、截图，最后打印页面上没接住的脚本错误。来自设计准则 skill 里的同名脚本，这次加了五样，见下 |
| `run-all.sh` | 编译工具，再按 6 个步骤文件截原型的图 |
| `make-gif.py` | 把连拍的图按真实时刻拼成动图（要 Pillow） |
| `steps/` | 步骤文件，`root` 都是 `../../../..`，也就是 `math-visualizer/` |
| `results/` | 2026-12-03 三轮量帧的原始输出，和页面静止时的底噪（`baseline.txt` 开头写了每一项是什么、每个文件是哪一轮） |

这次给 `webkit-snapshot.swift` 加的五样：

- `"raf": true`：屏幕外的页面 `requestAnimationFrame` 一次也不回调，靠它重画的 SVG 会停在第一次画的样子。打开这一项，就把它换成 16 ms 的定时器，截图用。这时帧是定时器给的，**不能用来量帧**。
- `"visible": true`：窗口贴着屏幕边只露出 2 点宽的一条，并关掉 WebKit 的窗口遮挡检测（`_setWindowOcclusionDetectionEnabled:`，WebKit 给测试用的开关，不是公开接口）。页面算「看得见」，`requestAnimationFrame` 按屏幕刷新走，量帧用。跑的时候屏幕边上会有一条很细的窗口。
- 能载本机服务的地址（`http://127.0.0.1:…`、`http://localhost:…`），拍 App 改前的样子用。
- `{"film": 名字, "every": 秒, "seconds": 秒, "width": 点}`：连拍。一张接一张地截 WebKit 画出来的样子，存成 `<名字>-000.png`、`<名字>-001.png`……，每张开始截、截完的时刻记在 `<名字>.times.txt`。
  - `every` 是两张之间至少隔多久，0 就是截完马上截下一张。这台 Mac 上一张约 10 ms，每秒 35–50 张。
  - `seconds` 是拍多久；`width` 省略就是窗口宽，2 倍屏上图是 2 倍。
  - 要和 `"visible": true` 一起用，不然动画的时间轴不走，拍到的全是同一张。
- `{"mouse": "down", "at": [x, y]}`、`{"mouse": "up", "at": [x, y]}`：鼠标在页面上这一点按下、松开（CSS 像素，从可见区域左上角算）。照 WebKit 自己的测试工具（WebKitTestRunner）的做法，造一个鼠标事件交给那一点上的视图。按住时元素是 `:active`，用来看按下的反馈；脚本里的 `click()` 看不到这个状态。

## 步骤文件

| 文件 | 做什么 | 要先开什么 |
|---|---|---|
| `desktop.json`、`mobile.json` | 原型，浅色，1280×860、375×812：五段演示、三种语言、减少动态效果 | 不用 |
| `dark.json`、`darkm.json` | 原型，深色 | 不用 |
| `cube3d-d.json`、`cube3d-m.json` | 立体图读解题思路时，说到的棱换成强调色 | 不用 |
| `before-d.json`、`before-m.json` | App 改前：示例题的结果，读到解题第 2 条时图在哪 | App 的服务（接假模型），见下 |
| `measure-d.json`、`measure-m.json` | 量帧：作图、核对、修正、换步骤、边识别边作图、减少动态效果 | 不用；屏幕边上会露出一条 |
| `idle-d.json` | 页面静止时的底噪 | 同上 |
| `film-draw-m.json` | 实速连拍，手机宽 375：点「等腰三角形」→ 按顺序作图 → 逐条核对（4.6 s） | 同上 |
| `film-repair-m.json` | 实速连拍：核对不过 → 琥珀色带 → 模拟模型修正 → A 滑到新位置、改好的描绿（7.6 s） | 同上 |
| `film-solve-m.json` | 实速连拍：读解题思路，图粘在顶上，依次滚到第 1、2、3 步和答案，再一下滚回第 1 步（滚动是脚本排的，8.8 s） | 同上 |
| `app1-example-m.json`、`app1-example-d.json` | 改 App 第 1 步：点示例题，连拍卡片淡入；同时记哪几张卡片淡入了（这里记的帧受连拍拖累，不算数） | 假模型和副本的 App（3013 端口），见下 |
| `app1-frames-m.json` | 第 1 步：只记帧、不连拍，点示例题；记下每个超过 20 ms 的帧离点击多久，看卡顿是不是落在淡入那段 | 同上 |
| `app1-press-m.json` | 第 1 步：鼠标按住示例题、页签，看按下时缩到 0.97、松开回原大 | 同上 |
| `app1-ocr-m.json` | 第 1 步：放一张题目图片、点识别，连拍文字流式出现；记下题目文字每次更新时有没有露出 `$`。手机宽时题目卡片在屏幕下面，要看文字就把 `size` 改成 `[1280, 860]` | 同上 |
| `app1-reduce-m.json` | 第 1 步：模拟「减少动态效果」（把样式表里这一段的条件改成一直生效，脚本里的 `matchMedia` 也当成打开），看卡片、按下、转圈、对勾、光标 | 同上 |

`app1-example-*`、`app1-ocr-m` 连拍前先跑一步「改在主线程上算」：给页面里每段关键帧动画加一个合成器画不了的属性（`outline-color: transparent`）。原因见下面「这个办法量不到的」第一条。

## 怎么跑

截原型的图（在 `math-visualizer/` 下；图存在仓库外面）：

```bash
prototype/ui-motion/verify/run-all.sh /tmp/ui-motion-shots
```

量帧。先确认机器上没有模型在跑，否则数会差一倍（规范 7.4）。只查进程名会漏掉别的会话新做的工具（12-03 第三轮就漏了 `llm-cli`），所以再读几次显卡占用，和时刻一起记下来；别的会话在跑模型时，这台 Mac 上读到 92–97%：

```bash
pgrep -fl "ollama|llama|llm-cli"
```

```bash
for i in 1 2 3 4 5; do ioreg -r -d 1 -w 0 -c IOAccelerator | grep -o '"Device Utilization %"=[0-9]*' | head -1; done
```

```bash
"${TMPDIR:-/tmp}/ui-motion-verify/webkit-snapshot" prototype/ui-motion/verify/steps/measure-d.json /tmp/ui-motion-measure-d light
```

结果在命令行里，`js → {"vis":"visible","stats":[…]}` 那几行就是。`vis` 不是 `visible` 的话，页面被当成看不见，这次的数不能用。

实速连拍（规范 7.6），以「点示例题→作图→核对」为例；另外两段把 `draw` 换成 `repair`、`solve`。拍完再拼成动图：

```bash
"${TMPDIR:-/tmp}/ui-motion-verify/webkit-snapshot" prototype/ui-motion/verify/steps/film-draw-m.json /tmp/ui-motion-film light
```

```bash
python3 prototype/ui-motion/verify/make-gif.py /tmp/ui-motion-film draw /tmp/ui-motion-film/draw.gif --scale 1
```

- `make-gif.py` 每 1/30 s 取那一刻之前最近的一张，所以动图的快慢和页面里一样；最后一张多停 1.5 s。
- `eval/screenshots/2026-12-03_1955_任务三_*` 的三张动图用的是 `--scale 1`（750×1624，手机上看得清）；不写就是 0.5，375 宽。
- 只看一小段用 `--start`、`--end`（毫秒，从连拍开始算）。逐帧看的时候，把动图里不同的帧拼成联系表，一张张看，不只看动图。

App 改前的截图要先开假模型和 App 的服务（两个终端各一条），截完按 Ctrl+C 关掉，再用 `pgrep -fl "server.js|mock-llm"` 确认没有留下：

```bash
npm run mock
```

```bash
OLLAMA_HOST=127.0.0.1:11435 VISION_MODEL=mock-vision node server.js
```

```bash
"${TMPDIR:-/tmp}/ui-motion-verify/webkit-snapshot" prototype/ui-motion/verify/steps/before-d.json /tmp/ui-motion-before light
```

改 App 第 1 步的验证（`app1-*.json`）载的是副本 `.staging/任务三/` 里的 App：先用预览配置 mock-llm 开假模型，再在副本里开 App（端口 3013，免得和线上的 3000 撞），用完 Ctrl+C 关掉：

```bash
OLLAMA_HOST=127.0.0.1:11435 VISION_MODEL=mock-vision PORT=3013 node server.js
```

改前的样子用线上的 App（预览配置 app-with-mock，3000 端口）：把步骤文件里的 `3013` 换成 `3000` 再跑。

## 这个办法量不到的

- **屏幕外截图拍不到合成器上跑的动画**。只动透明度、位移的 CSS 动画和过渡，WebKit 交给合成器画，主线程不是每帧都更新样式；截图是按页面当时的样式重画一遍，拍到的是上一次算样式时的旧值。12-03 拍 App 的卡片淡入，连拍里是 0.13 停两张、0.37 停三张再跳到 1，页面里同时读到的是匀速（`eval/LOG.md` 12-03 21:22）。
  - 连拍前给关键帧加一个合成器画不了的属性，整段动画改在主线程上算，截图就跟得上（`app1-*` 步骤文件里的「改在主线程上算」）。只在关键帧动画上试过。过渡（`transition`）没试：每个属性是单独的一段动画，估计加一个属性也不会把位移拉回主线程，按下的缩放这类过渡就只看停好以后的截图。
  - 要知道动画本身走得对不对，在页面里每帧读 `getComputedStyle` 和 `getAnimations()` 的 `currentTime`，这两个是按动画时间轴算的。
  - SVG 里的元素（作图的线和点）和脚本逐帧改位置的（弹簧）都在主线程上，不受影响。第一轮原型的 3 张动图里，HTML 元素上的淡入、位移可能一停一跳，比真实的差；没有重拍。
- **机器忙时连拍不能当时间轴**。显卡被别的会话占着（80–100%）时，一张 2 倍图要截 100–300 ms，拍到的是截图开始前后的样子，`times.txt` 里记的“截完”时刻晚了一截（12-03 有一张记的是点击后 240 ms，进度上写的却是「0.0 秒」）。这时连拍只用来看出现了什么，时间上的结论用页面里逐帧读的数。
- 量到的是页面自己记下的 `requestAnimationFrame` 时间戳，说明页面有没有按时交帧。连拍拍的是 WebKit 画出来的样子，能看动画本身对不对，但每秒 35–50 张，比 60 Hz 少，也不是屏幕上逐帧显示的结果。屏幕上是不是真的每帧都显示了，要录屏逐帧数（ScreenCaptureKit），没做。
- 这台 Mac 是 60 Hz；120 Hz 和真 iPhone 都没量（规范 7.5）。
- WKWebView 在 Mac 上按鼠标算（`pointer: fine`），手机上按触摸放大的样式（`@media (pointer: coarse)`）在这里看不到。
