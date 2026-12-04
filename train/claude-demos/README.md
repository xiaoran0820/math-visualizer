# 任务五：Claude 会话按第六版约定写的示范解答（60 道）

任务说明：`docs/team/task-5-claude-demos.md`；汇报：`docs/team/report-5-claude-demos.md`。
示范是 Claude 会话（AI）手写的：每题先只看题目写第一稿，用程序核对，没过才看标准答案。
**示范只用来量“产出率”，不进任何训练集；题目、答案、示范不对外发布。**

## 结果（`node train/claude-demos/check.mjs` 的汇总）

| 状态 | 题库 | 高考 | 合计 |
|---|---|---|---|
| 通过（五条核对全过） | 24 | 17 | 41 |
| 写了没过 | 0 | 2 | 2 |
| 写了程序核对不了 | 4 | 1 | 5 |
| 没写 | 2 | 10 | 12 |

不看答案、第一稿就通过 39 道。先定的线：≥ 18 道值得放大，≤ 6 道不值得。保守口径（去掉有疑问的 18 道）还剩 23 道，见汇报。

## 文件

| 文件 | 是什么 | 怎么重出 |
|---|---|---|
| `demos.jsonl` | 每题一行，60 行，按题单顺序 | `node train/claude-demos/add.mjs`（由 `drafts/` 拼成） |
| `drafts/题号.mjs` | 每题一份草稿（JS，因为命令里有双引号）；改过稿的题，前一稿在 `versions` 里 | 手写 |
| `check.mjs` | 五条核对，每题一行 + 汇总表 | `node train/claude-demos/check.mjs` |
| `check-output.txt` | 上一行的输出 | `node train/claude-demos/check.mjs > train/claude-demos/check-output.txt` |
| `analyze.mjs` | 和普查逐题对照、命令和写法清单、保守口径、数据卡 | `node train/claude-demos/analyze.mjs` |
| `analyze-output.txt` | 上一行的输出 | `node train/claude-demos/analyze.mjs > train/claude-demos/analyze-output.txt` |
| `question.mjs` | 按题号只打印题目、不打印答案（写第一稿时用）；只认题单里的 60 个题号 | `node train/claude-demos/question.mjs 题号…`，或 `--list N M` |
| `times.txt` | 开始、每做完 10 道、结束的时间（shell 的 `date` 写的） | — |

`check.mjs` 另有两种看法：`--blind 题号…`（逐项细节，不显示答案；批改的毛病里提到答案的只报条数）和 `--detail 题号…`（含标准答案原文和程序从答案里取出的数）。

## 五条核对（全过才算“通过”）

1. 拼得成训练条目：`train/evolve/lib/build.mjs` 的 `buildItem(题目, { output })` 不抛错（含严格批改判 correct、没有图上的毛病、长度不超）。
2. 引擎没报错、没有程序补画。
3. 合约定：`train/evolve/lib/asked.mjs` 的 `noResult`、`constOwn`、`ownText` 都是 false。
4. 所求对象对上答案：`numbersFromAnswer(答案)` 的每个数都等于某个 `#result` 对象的值（`near` 的误差）；答案里的点、曲线由 `#result` 对象画出来。
5. 程序把答案读对了：人工对着标准答案原文看第 4 条取出的数，结论记在 `answerRead`。

答案是区间、范围，或者程序读错答案的，记“写了程序核对不了”，不算通过。

## `demos.jsonl` 的字段

| 字段 | 意思 |
|---|---|
| `id` | 题号 |
| `status` | 通过 / 写了没过 / 写了程序核对不了 / 没写 |
| `how` | 自己判断的所求类别：命令、公式、推导、反问题、缺能力、只能核对、判不出（看普查之前写的） |
| `asks`、`cat` | 题目问什么、所求属于哪一类量（类名大多沿用普查） |
| `need` | 没写的题缺哪一项能力 |
| `blind` | 不看答案写的第一稿就通过 |
| `tries` | 写了几稿 |
| `sawAnswer` | 定稿前看过标准答案没有（第一稿没过以后才看） |
| `answerRead` | 第 5 条：程序把答案读对了没有（没写的为 null） |
| `approxShown` | 所求在界面上只显示近似小数（等引擎的“精确值显示”） |
| `output` | 示范：七个字段的 JSON 字符串（没写为空） |
| `reason` | 没过、核对不了、没写的原因 |
| `note` | 备注：模型自己做的一步变形、答案只读到一部分等 |
| `versions` | 前几稿（`why` 是没过的原因） |
