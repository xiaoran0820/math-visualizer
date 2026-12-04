# 任务四：错因分层和老师模型试跑

两件事：

1. **错因分层**（已做完，不用显卡）：把练习、开发集的输出按“最先卡在哪一关”分层，结果在 `docs/accuracy-roadmap.md` 和 `eval/LOG.md`（2026-12-03 16:50 “错因分层”）。
2. **老师模型试跑**（阶段二，等显卡）：用本机已有的 `qwen3.5:4b-q4_K_M`（原版 4B，不下载）在固定的 120 道练习题上做题，按严格标准（`eval/LOG.md` 2026-12-03 16:27）和第三版比。回答两个问题：
   - 拿 4B 当老师造训练数据（蒸馏）值不值得：4B 能做对多少道第三版一道都没做对的题；
   - 手机上换成 4B 值不值得：同样的题，App 给用户的那一版，4B 做对的比例比第三版高多少。

## 文件

| 文件 | 干什么 |
|---|---|
| `layers.mjs` | 错因分层：读一份练习记录，用现在的批改重判，每一遍归到最先卡住的那一关；按遍、按题、App 说“核对通过”的、多做几遍再选、假想引擎兼容（`--whatif`） |
| `dev-answers.json` | 开发集 19 题的标准答案（任务四手算，开发集可以逐题看） |
| `devcheck.mjs` | 用上面的答案核对开发集评测记录里的图（`eval/results/*.json`，只认 set 为 dev 的）；`--detail` 打印命令和图里的数，供人工下结论 |
| `pick.mjs` → `ids-120.txt` | 试跑题单：12-01 练习做过的 948 道练习题（train 划分）里，按来源各抽 60 道，种子 1；题单里混进预留题（`docs/team/reserved-ids.txt`）就停，`run.mjs` 读题单时也查 |
| `run.mjs` | 让模型做题单上的题：每道直接作答 4 遍（温度 0.7）+ App 完整流程 2 遍，自动批改，存下来 |
| `run.sh` | `run.mjs` 的外壳：拿显卡锁、查显卡、起停 Ollama、`caffeinate`，跑完放锁 |
| `summary.mjs` | 汇总和比较几份记录；`--todo` 列出要人工核对的，`--show` 打印一遍的完整内容 |
| `census.mjs` → `census.md`、`census.jsonl` | 所求普查（12-03 17:50 之后）：练习 948 道题问的是哪类量、现在的引擎能不能从画对的图里算出来、缺什么；引擎要补的能力按解锁题数排序 |
| `ideal/` | 开发集上限试验：Claude 按第六版约定草稿手写的理想命令（**不是模型输出，不进训练数据**）和跑法 `ideal/check.mjs`，结果在 `ideal/README.md` |
| `runs/` | 试跑记录（不对外发布）。`runs/<记录名>/extra-verdicts.jsonl` 是手写的人工结论，`layers.jsonl` 是分层结果 |

## 题从哪来、为什么是这些

- 只用练习题的 train 划分（可以逐题看）。测试集（题库测试题、保留集、新题型集、过去问、过去问第二组测试集）不用来试跑，也不逐题看。
- `ids-120.txt`：bank 60、gaokao 60。其中第五版训练用过 13 道（bank 8、gaokao 5），第三版有人工核对全对的 6 道。
- 报数时分两种：
  - **和第三版比**：用全部 120 道（第三版没用这些题训练过）。第三版的数从 12-01 练习记录里取，再补跑它的 App 完整流程（下面第 2 步）。
  - **能给训练添多少新数据**：只看第五版没用过的 107 道。第五版的 145 道正好是第三版做对的 78 道和只错说明的 67 道，所以这 107 道上第三版一道都没做对。
- 以后：老师的输出如果拿去训练，`ids-120.txt` 里的题以后量新版本时要去掉（和第五版的 145 道一样）。

## 怎么跑（阶段二）

**12-03 19:27 起的做法（leader `docs/team/README.md` 19:27 一节第 15 条）**：
- 用线上现在的代码跑（第一个窗口没落成，就是第五版衡量时那一版）。开跑前、跑完各对一次指纹，下面两条都要没有输出、版本两行一样：

  ```bash
  grep -E '^[0-9a-f]{64}  ' docs/team/fingerprints/code-2026-12-03-1922.txt | shasum -a 256 -c --quiet
  ```

  ```bash
  grep -vE '^[0-9a-f]{64}  ' docs/team/fingerprints/code-2026-12-03-1922.txt; /Applications/Ollama.app/Contents/Resources/ollama --version; node --version
  ```

- 第 2 步先**不带** `DEV_EVAL=1`：开发集那一步要用第一个窗口的 `scripts/eval.js`（存题意分析），等它落地后补跑。读表格的重判也等落地后离线做。
- 显卡：谁先备好谁先拿锁（`run.sh` 自己拿）。拿锁时告诉 leader，写上预计多久。`run.sh` 里命令前面是 `caffeinate -is`。

先决条件：leader 通知显卡轮到任务四；`train/logs/gpu.lock` 不存在（`run.sh` 会自己拿锁、跑完放锁，被占用就退出，不等也不拆）；电脑盖子开着。不下载任何东西：本机没有的模型 `run.sh` 直接跳过。

1. **先跑 5 道量速度**（约 5 分钟），看进度文件里的用时，估整轮要多久：

   ```bash
   sh train/teacher/run.sh "qwen3.5:4b-q4_K_M" --limit 5 > train/logs/teacher-4b.progress 2>&1
   ```

2. **正式跑**（接着上一步的文件，做过的 5 道跳过）。4B 做完再给第三版补 App 完整流程（直接作答 12-01 已经做过），开发集评测一起跑：

   ```bash
   DEV_EVAL=1 sh train/teacher/run.sh "qwen3.5:4b-q4_K_M" --resume train/teacher/runs/<第 1 步的文件>.jsonl >> train/logs/teacher-4b.progress 2>&1
   ```

   ```bash
   DEV_EVAL=1 sh train/teacher/run.sh shuxing-2b-v3 --k 0 > train/logs/teacher-v3.progress 2>&1
   ```

   （leader 12-03 17:50：原版 2B 对照这一轮不跑。）可选的对照（原版 2B、长提示，用来分清“4B 好”是因为模型大还是因为提示长）：`sh train/teacher/run.sh "qwen3.5:2b-q4_K_M" > train/logs/teacher-2b.progress 2>&1`。

   预计时间（估的，第 1 步会量出实际速度）：旧评测里 4B 一次分析约 7 秒、开发集一题完整流程约 12 秒（`docs/model-eval.md`）。120 道 ×（4 遍直接作答 + 2 遍完整流程，约 9 次调用）≈ 1,080 次调用，约 2～3 小时；第三版补 App 完整流程约 20 分钟；原版 2B 对照约 1～1.5 小时；开发集评测每个模型约 10 分钟。

3. **判**（不用显卡）。先看自动判的汇总，再逐条人工核对，全部核对完才报“做对”：

   ```bash
   node train/teacher/summary.mjs train/teacher/runs/<4B 文件>.jsonl train/teacher/runs/<v3 文件>.jsonl train/real/practice/attempts/shuxing-2b-v3-2026-12-01T08-03-37.jsonl
   ```

   ```bash
   node train/teacher/summary.mjs train/teacher/runs/<4B 文件>.jsonl --todo
   ```

   - “按题”那一列：用 `node train/practice/review.mjs train/teacher/runs/<4B 文件>.jsonl --next 10` 看、`--record` 记（和 12-01 一样，结论写在 `train/real/practice/review/<4B 文件名>.verdicts.jsonl`）。
   - “App 那一版”那一列：用 `node train/teacher/summary.mjs <文件> --show <题号> app <k>` 看，结论按 review.mjs 的格式追加进 `train/teacher/runs/<文件名>/extra-verdicts.jsonl`，`kind` 写 `"app"`：`{"id":"…","kind":"app","k":0,"ok":false,"cat":"图错","reason":"…","by":"…"}`。
   - 三条都对才算 ok（图符合题意；图里算出了所求；说明文字没错，措辞不当也算错）。每一条自动判对的都看，不抽查。
   - 核对完再跑一遍第一条命令，得到“做对”的数和两两比较（按题配对，符号检验）。
   - 错因：`node train/teacher/layers.mjs train/teacher/runs/<4B 文件>.jsonl`，和第三版的分层（`docs/accuracy-roadmap.md` 附录）对比。
   - 开发集：`node train/teacher/devcheck.mjs eval/results/<4B 的开发集记录>.json --detail`，每题人工下结论（评测记录不存说明文字，只核对图）。

4. **跑完**：`pgrep -fl "ollama serve"` 确认没有残留（`run.sh` 会关掉自己启动的 Ollama）；锁已放（`ls train/logs/gpu.lock` 应该不存在）。

## 先定好的结论规则（看结果之前写下，之后不改；要改另记一条写明原因）

（12-03 19:10 leader 第 14 条补的口径，不改线：“≥ 11 道”按旧判法（`VERIFY_TABLES=0`，也就是现在线上的批改）挑出的候选来算；第一个窗口落地后按读表格的默认档重判，多挑出来的另列一行，不混进这条线。）

- **4B 当老师值得做**：第五版没用过的 107 道里，4B 有人工核对全对的一遍的题 ≥ 11 道（≥10%）。理由：按这个比例，4B 把 803 道第五版没用过的练习题做一遍，能多出约 80 道做对的题，是第五版训练数据（145 道）的一半以上；跑一遍约 803 × 1 分钟 ≈ 13 小时显卡。低于 5 道（<5%）就不值得，钱和时间先花在“程序代算”上。
- **手机上换 4B 值得再往下查**：120 道上，App 那一版人工核对做对的遍数，4B 比第三版多，按题配对的符号检验 p < 0.05，并且做对的比例至少高 5 个百分点。满足了才去量手机上的速度和内存（4B 约 3.3 GB，第三版手机包 1.6～2.0 GB），并在保留集、新题型集、过去问上按“符合条件”只看汇总。
- 自动判对只写成“自动判对 X（上限）”；人工没核对完不报“做对”。

## 注意

- 只用本地模型，不接云端；不下载。
- 测试集只看汇总：评测结果用 `grep` 取汇总行或 `node eval/exam/summarize.mjs`，不打开结果 `.md` 全文，不读评测日志。
- 试跑记录和人工结论不对外发布。
- 老师的输出以后要拿去训练的话（等用户定），按第五版的经验（leader 12-03 18:20 补充）：核对过的示范在同类题上看起来有用（题库测试集 20/108 → 35/108，p = 0.057），在过去问第二组上变差的原因还没查清（任务一在查）。所以先过任务二的闸门，并单独看过去问。
