# 数形 · 动效原型

给用户看动效方向用的独立页面，**不是 App**。界面照 App 摆：用的是同一份 `public/styles.css`、同一套界面文字和作图引擎，题目、图和解题思路都来自 App 的内置示例。不连模型，不用显卡。规范见 `docs/ui-motion.md`。

## 怎么打开

在 `math-visualizer/` 目录下：

```bash
node prototype/ui-motion/serve.mjs
```

然后打开 <http://127.0.0.1:4317/>。看完在终端按 Ctrl+C 关掉服务。

这个服务只读地提供原型页面、`public/lib/`、`public/examples.js`、`public/styles.css`，以及 KaTeX 和 JSXGraph 两个前端库，别的地址一律 404。它不经过 App 的 `server.js`。

想在 Claude 桌面应用的内置浏览器里打开，可以在 `math-visualizer` 上一层的 `.claude/launch.json`（`java_project/.claude/launch.json`）的 `configurations` 里加一项。这个文件这次没有改，因为本会话没有权限改它：

```json
{ "name": "ui-motion-prototype", "runtimeExecutable": "node", "runtimeArgs": ["math-visualizer/prototype/ui-motion/serve.mjs"], "port": 4317 }
```

## 演示的五段

| 怎么看 | 演示什么 |
|---|---|
| 左边「示例题」点一道 | **作图**：按作图命令的先后一个个画出来。点由小变大，线从第一个点长到第二个点，函数图像从左往右展开，标签最后淡入。整张图不超过 1 秒，点一下图就直接画完。接着**逐条核对**题目条件：每扫到一条，图上同时描出它说到的线段、点、角。 |
| 「模拟模型作答 → 边识别边作图」 | 按真实流程的节奏：题目文字每 45 ms 出 2～4 个字，作图命令每 320 ms 到一条，到一条画一条，画面范围不跟着跳。 |
| 「模拟模型作答 → 核对不过，再修正」 | 等腰三角形第一次把 A 放偏了。核对出 2 条不满足，图上用琥珀色的色带标出 AB、AC。然后「请模型修改」，A 从旧位置滑到新位置，其余对象跟着重算，不整张重画。改好的两条底色亮一下。 |
| 结果里「查看解题思路」 | **图固定、步骤滚动**。往下滚时，图停在旁边（手机上停在顶上），跟着当前这一步高亮说到的线、点、角，或者把参数滑到这一步说的值。点一步、用键盘上下键、桌面上鼠标停在某一步上，都能换步骤。图下面列出「这一步说到」的对象；鼠标移到（或点、用 Tab 选中）其中一个上，图上只突出它；点参数那一个，参数滑到那个值。 |
| 立体图（正方体、三棱锥）拖一下再松手 | **惯性**：松手后接着转一会儿再停，手指再按下就停住。 |

左边「查看方式」里还有三个开关：

- **减少动态效果**：系统设置里打开时自动勾上，改不了。
- **慢放 4 倍**：只为看清楚，App 里不会有。
- **显示掉帧**：右下角显示刚播完的那段动画量到的帧数。

右上角可以换中文、日文、英文。

## 地址栏参数（验证、截图用）

| 参数 | 作用 |
|---|---|
| `lang=zh\|ja\|en` | 界面语言 |
| `ex=示例 id` | 一打开就载这道题（`quadratic`、`isosceles`、`cube`、`moving-point`、`ellipse`、`meeting`、`sphere`） |
| `demo=stream\|repair` | 一打开就跑「边识别边作图」或「核对不过，再修正」 |
| `solve=1` | 载完题直接打开解题思路 |
| `reduce=1` | 当作打开了「减少动态效果」 |
| `slow=1` | 慢放 4 倍 |
| `meter=1` | 显示掉帧面板 |

页面上有一个只给验证用的入口 `window.__proto`：`settle()` 让所有动画立刻停到终点，还能拿到 `app`、`setActive()`、`readingLine()` 等。量帧的结果在 `window.__motion.stats`。

## 文件

| 文件 | 做什么 |
|---|---|
| `index.html` | 页面骨架，照 App 的结构摆 |
| `motion.css` | 全部动效参数（`--m-*` 时长、`--ease-*` 缓动）和出处，以及原型自己的几个控件 |
| `tokens.js` | 脚本从 `motion.css` 读参数（只写一份） |
| `main.js` | 主流程：载题、作图编排、逐条核对、修正、解题思路、模拟作答、开关 |
| `figure.js` | 图形层：在 render2d / render3d 外面加「按顺序出现」「聚焦」「叠加层描线」「惯性」 |
| `refs.js` | 从一步解题思路、一条题目条件里找出它说到的图中对象和参数值 |
| `spring.js` | 临界阻尼弹簧（参数滑块）和指数衰减的惯性（立体图） |
| `meter.js` | 掉帧量法（每帧的间隔；Chromium 另记长帧） |
| `stream-text.js` | 流式文字里没闭合的公式先不显示 |
| `strings.js` | 原型自己的文字（三种语言） |
| `serve.mjs` | 只读的本地服务 |
| `check-refs.mjs` | 在 Node 里查：每道示例、三种语言、每一步找到了哪些对象；页面段数对不对；流式公式的每个前缀 |
| `verify/` | 在 WebKit 里截图、量帧的工具和步骤文件，以及 12-03 两轮量帧的原始记录，用法见 `verify/README.md` |

`check-refs.mjs` 的用法：在 `math-visualizer/` 下 `node prototype/ui-motion/check-refs.mjs`。

## 已知的限制

- render2d 现在不告诉外面「哪个对象画成了哪几个元素」。原型不改引擎，用两个只在作图那一刻生效的钩子拿到这个对应（`figure.js` 的 `withElementMap`）。改 App 时先沿用这个办法、加测试盯住，`public/lib/` 开窗口时再让 render2d 直接给出，见规范「改 App 的计划」。
- render3d 每次整张重画，没有逐个对象的元素。立体图聚焦时，只能把说到的棱换成强调色，不能把其余的调淡。
- 在屏幕外的 WebKit（截图工具）里，页面算「看不见」：`requestAnimationFrame` 不回调，动画的时间轴也不走，所以那里只能看停好的样子和脚本有没有报错。动画顺不顺，要在看得见的窗口里量。
