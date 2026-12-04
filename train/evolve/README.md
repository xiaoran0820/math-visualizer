# train/evolve：自查和进化流程（任务二）

设计、数字和理由在 `docs/self-evolve.md`。这里只说文件和用法。阶段一（2026-12-03）只能空跑：不调用模型、不训练、不往 `train/data/` 写东西。

## 文件

| 文件 | 做什么 |
|---|---|
| `selfcheck.js` | 只转出 `public/lib/selfcheck.js`（不依赖标准答案的自查，纯函数）：12-03 20:51 第二个窗口挪过去了，见下面“解冻后”。这里留着，`parity.mjs`、特征不用改引用 |
| `selfcheck.i18n.js` | 自查说明的日文、英文草稿（键 `selfcheck.*`），以后并进 `public/lib/i18n/ja.js`、`en.js` |
| `features.mjs` | 自动批改：算出每一遍练习输出的特征（答案核对、10 组图上的毛病、自洽用的关键数、人工结论、题目里提取到几条条件、“所求有没有算”的信号），存成 `runs/<练习文件名>/features.jsonl` |
| `analyze.mjs` | 离线分析：三种口径（误放（界面口径）/ 流程停手 / 没有核对）和分析一至四，读特征文件，写 `runs/<练习文件名>/analysis.md`、`analysis.json`。分析四另读任务四的错因分层 `train/teacher/runs/<练习文件名>/layers.jsonl`（只读，没有就跳过那几列） |
| `parity.mjs` | 核对 `selfcheck.js` 和 `train/practice/verify.mjs` 不依赖答案的那几项在全部练习输出上逐条一致 |
| `evolve.mjs` | 整条流程：练习 → 自动批改 → 筛选 → 人工核对 → 拼数据 → 数据卡 → 训练 → 闸门 → 采用。现在只接受 `--dry-run`。第 2 步用存下来的特征时，先拿现在的批改逐遍核对判定，对不上就停；数据卡调任务一的 `train/datacard.mjs --rejudge`；闸门对 12-01 正式练习默认用真的第三版 → 第五版结果 |
| `lib/data.mjs` | 读练习题、练习输出、人工结论；按 App 的方式解析、建图 |
| `lib/features.mjs` | 每一遍的特征；“真对 / 真错 / 不知道”的判法（`truthOf`） |
| `lib/keynums.mjs` | 图里算出的关键数，几遍之间是否一致（自洽） |
| `lib/asked.mjs` | 不依赖答案的“所求有没有算”：四个信号和变体 3′（`docs/self-evolve.md` 2.5、第 9 节）；12-04 加了 cmdOwn（命令里的数，口径丁，leader 第 40 条），只多返回 `cmdOwn`、`cmdNums` 两个字段，原有字段不变。测试在 `test/asked.test.js` |
| `lib/select.mjs` | 筛选：能直接用的、改写说明后能用的、排队等人工核对的 |
| `lib/build.mjs` | 拼数据：清理、改写、四项检查，做成训练样本（`build-v5.mjs` 的做法推广到任意一批） |
| `lib/gate.mjs` | 闸门：开发集类逐题配对比，保留集只比汇总；`V3_V5` 是第一次用真的两版走闸门的输入 |
| `lib/exprcheck.mjs` | 式子逐点对照（`docs/self-evolve.md` 9.5）：`#expr(滑块, 量)` 配对合不合约定，滑块走不少于 20 个位置（含分段点两侧）逐点比 |
| `exprcheck.mjs` | 式子逐点对照在开发集上的试验：任务四的理想命令（`train/teacher/ideal/dev.json`，只读）加故意写错的式子和配对，逐条列结论 |
| `window1.mjs` | 第一个窗口落地前的证明：副本（`../.staging/任务二`）和线上逐条比，开关关着时流程、发给模型的完整请求、条件提取、自查、文字表一字不差。完整请求经真的服务器和手机端渲染，脚本在本机 127.0.0.1 起两个临时服务，跑完关掉 |
| `gate.mjs` | 拿真的新旧两版的评测结果走闸门（`lib/gate.mjs` 的规则）；默认是任务一 12-03 衡量第三版、第五版的结果文件，记录写在 `runs/gate-<旧>-<新>-<UTC 时间>/gate.json` |
| `switch-eval.sh` | 开关对比：第三版上自查开（`best3-selfcheck`）、关（`best3`），开发集、过去问第二组开发集、保留集各 2 轮，按 ABBA 交替，每个题集用 `train/paired.mjs` 按题配对（只出汇总）。开跑前、跑完各算一次指纹。要先拿显卡锁；办法记在 `eval/LOG.md` 12-03 21:02 那条 |
| `cmdnums.mjs` | leader 第 36 条：约定检查要不要加“命令里的数”。在任务五的示范、任务四的理想命令（`--practice` 另加 12-01 正式练习）上，按四种口径（紧贴字母 / 全部 / 全部 ∩ 所求的来路 / 去掉位置、范围、起点和 `#expr` 行）数多报几份、几处，按人工判定分真报、误报。结果和建议在 `docs/team/report-2-evolve.md` 的“第 36 条”一节。12-04 第 40 条采用丁、加进 `lib/asked.mjs` 以后，取数的函数改从那里引，每一遍核对丁和 `cmdNums` 一致 |
| `review/cmdnums.tsv` | `cmdnums.mjs` 报出的每一处的人工判定（真报 / 误报 / 说不清，类别，一句说明；不含答案） |
| `switch-report.mjs` | 开关对比跑完以后报数：照 `eval/LOG.md` 12-03 21:02、22:07 两条开跑前登记的口径，算逐题配对（两个开发集分开、合起来）、保留集只出合计、代价、自查报了几条和其中“组合数当成点”几条，按开跑前定的规则给“变差 / 变好 / 看不出差别”。存成 `RUN_DIR/report.md` |
| `review/<练习文件名>.layout-171.tsv` | 171 遍“说明里算错”的逐条分类（分析三用） |
| `runs/` | 每次运行的记录 |

## 用法

```bash
node train/evolve/features.mjs                 # 自动批改，约 60 秒；默认 12-01 正式练习，重跑结果逐字节相同
node train/evolve/analyze.mjs                  # 离线分析（约 4 秒）
node train/evolve/parity.mjs                   # 自查和 verify.mjs 逐条对照，约 20 秒，不一致时退出码非零
node train/evolve/evolve.mjs --dry-run         # 空跑整条流程，约 30 秒（核对特征、数据卡重判各十几秒），记录在 runs/dry-<UTC 时间>/（含数据卡 datacard.md）
node train/evolve/exprcheck.mjs                # 式子逐点对照在开发集上的 27 种试验，不到 1 秒，结论和预期不同时退出码非零
node train/evolve/window1.mjs                  # 线上和副本逐条比，约 60 秒，有不一样的退出码非零（--limit 20 先试 20 道）
RUN_DIR=train/evolve/runs/switch-<时间> caffeinate -is sh train/evolve/switch-eval.sh > <RUN_DIR>/progress.txt 2>&1   # 开关对比，约 30 分钟，要先拿显卡锁
node train/evolve/switch-report.mjs <RUN_DIR>  # 开关对比报数，几秒；存成 <RUN_DIR>/report.md
node train/evolve/gate.mjs                     # 闸门；换两版用 --dev-base/--dev-new/--exam2-base/--exam2-new/--holdout-base/--holdout-new/--model-base/--model-new
node train/evolve/cmdnums.mjs                  # 第 36 条：命令里的数，约 4 秒；--list 逐处列出，--practice 另算 12-01 练习（约 45 秒），--practice-list 列出练习里要判的那些处
```

换一批输出（以后老师模型的、新一轮练习的）：`--attempts <文件>`，人工结论默认找 `train/real/practice/review/<同名>.verdicts.jsonl`，也可以 `--verdicts` 指定。输出的格式和 `train/practice/attempt.mjs` 的一样就行，流程不认是哪个模型做的；题目必须是练习题（train 划分），别的划分会报错。

说明改写是对着某一批里某一遍的原文写的：`--rewrites` 默认只给 12-01 正式练习用 `rewrite-67.mjs`，别的批次要自己给；而且只套用到这一批 text-only 清单（`--text-only`，默认 `<同名>.text-only.tsv`）里列着的那几遍，题号、第几遍碰巧相同的别批输出不套用。已经用 12-01 试跑（60 遍）和 11-20 试练（240 遍）两批空跑过：都走通，11-20 那批排出 8 道等人工核对。12-03 19:43 加了数据卡以后重跑，仍走通；这两批没拼出新数据，不出卡，闸门记“没做”。

## 每一步的输入、输出，哪里要人

| 步 | 输入 | 输出 | 谁定 |
|---|---|---|---|
| 1 练习 | 练习题（train 划分） | 练习输出 `.jsonl` | 跑多少、用哪个模型：leader（要显卡） |
| 2 自动批改 | 练习输出 | `features.jsonl`（已有就直接读，但先拿现在的 `train/practice/verify.mjs` 逐遍核对判定；批改换过、对不上就停，要先重跑 `features.mjs`） | 程序 |
| 3 筛选 | 特征、人工结论、改写 | `selection.json`、`review-queue.jsonl` | 程序 |
| 4 人工核对 | 队里的每一遍 | 人工结论 `.verdicts.jsonl`、改写 | **人**：自动批改判对的第一遍只有约 35% 真对 |
| 5 拼数据 | 筛出来的 + 改写 | 训练样本（空跑只在内存里和第五版比） | 程序；四项检查不过的不进 |
| 5′ 数据卡 | 原有数据（默认 `train/data/mlx-v3`）、拼好的数据、挑题用的练习记录 | `runs/dry-*/datacard.md`（`train/datacard.mjs --rejudge`，任务一写的：第 3 节用现在的批改重判，和第 2 步同一份判定；拼好的数据只放 `train/` 以外的临时目录，用完删掉） | 程序出表；占比是 0 或少一半以上的格要写原因（`--datacard-reasons`），**leader 看过才训**（`docs/self-evolve.md` 5.1） |
| 6 训练 | 训练数据 | `adapter.gguf`（约 31 MB） | **leader 和用户**；显卡归任务一 |
| 7 闸门 | 新旧两版的评测结果 | `gate.json` | 程序判；“要人看”的题由人看 |
| 8 采用 | 过了闸门的 adapter | 手机上换 adapter | **用户点头**；旧的留着能换回去 |

空跑记录（`runs/dry-*/evolve.json`）里每一步一条：做没做、要不要人、数字。

## 解冻后（leader 通知“冻结解除、显卡可用”以后）

三条都在 12-03 第二个窗口（20:49～20:51）落了，8 个文件、`npm test` 238 个全过（`docs/team/report-2-evolve.md` 第 3 条）：

1. `selfcheck.js` 挪到 `public/lib/selfcheck.js`，开头的 `import … from '../../public/lib/scene.js'` 改成 `'./scene.js'`；`public/sw.js` 的 SHELL 加一行 `'/lib/selfcheck.js'`；`test/selfcheck.test.js` 改从 `public/lib/` 引。`train/evolve/selfcheck.js` 改成转出那一份，`parity.mjs` 的 import 不用改。
2. `selfcheck.i18n.js` 的两组文字并进 `public/lib/i18n/ja.js`、`en.js`（中文界面显示原文，`zh.js` 不加）。
3. 接进 `public/lib/pipeline.js`：选项控制，默认关；默认关时和落地前逐字相同，由 `window1.mjs` 重放已有的命令语料证明（不一样的 0 处）。

## 注意

- 批改（`train/practice/verify.mjs`）换了以后，特征文件要重算（`evolve.mjs` 第 2 步会拦下来提示）。12-03 20:51 换成读表格那份以后重算过一次：旧的留作 `runs/shuxing-2b-v3-2026-12-01T08-03-37/features.verify-0e2beb8451a8.jsonl`，`docs/self-evolve.md` 第 2 节的数是用它算的；`features.jsonl` 已按现在的批改重算（判对 353 → 364 遍）。

- `runs/` 和 `review/` 里有题号（能对回不公开的练习题）和对模型输出的简短说明，没有题目原文和模型输出全文。项目放进 git 时，这两个目录要加进 `.gitignore`（现在的 `.gitignore` 只管 `train/data/`、`train/real/`）。
- 自查规则是看着 12-01 那 398 遍人工结论定的，在这批数据上的拦截率、误伤率偏乐观；阶段二在没参与定规则的新练习上再量（`docs/self-evolve.md`）。
