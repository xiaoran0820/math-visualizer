# 训练数形自己的模型（LoRA 微调，全程本地）

目标：让小模型（Qwen3.5 2B、0.8B）第一次就画对图，少修正、少重新生成；输出更短；系统提示从约 2700 token 缩到约 220 token。全部在这台 Mac 上用 MLX 完成，不用云端。

训练出来的是一个“LoRA”（约 30 MB 的附加权重），加在原来的量化模型上：

- **手机上**：把 `adapter.gguf` 放进模型文件夹（和 `model.gguf` 放在一起）。App 在分析题意、修正命令时启用它，并改用短系统提示（`ANALYZE_SYSTEM_TUNED`）；拍照识别、解题思路仍用原模型，不受训练影响。
- **电脑上（Ollama）**：Ollama 0.40 起不能加载 LoRA，所以把 LoRA 合并进模型再量化，得到一个普通的模型文件。模型名里带 `shuxing` 时，服务端自动用短系统提示。

## 目录

| 路径 | 内容 |
|---|---|
| `gen/` | 训练数据生成器：46 类题型随机出题（第三版加了 `more4.js` 的 6 类，第四版加了 `more5.js` 的 5 类），参考答案由程序算出，逐题用 App 的引擎校验（`gen/build.js`），再整理成对话数据（`gen/dataset.js`，最后打印每个命令出现在多少道题里） |
| `data/mlx-v2/` | 第二版训练数据（`train.jsonl`、`valid.jsonl`、`meta.json`）；`data/mlx-v2a/` 是补足少见命令之前的版本（0.8B 用的），`data/mlx/` 是最近一次生成的 |
| `lora-2b.yaml`、`lora-2b-v2.yaml`、`lora-2b-v3.yaml`、`lora-2b-v4.yaml`、`lora-0.8b.yaml` | 作图（分析题意）的训练配置（2B 第一～四版、0.8B） |
| `ocr/` | 第三版新增的“看图识别”训练：`texts.mjs`（试卷式题目文字）、`render.swift`（WebKit + KaTeX 渲染成图片）、`augment.py`（做成拍照/扫描的样子）、`make-data.mjs`（生成 `data/ocr/`、`data/ocr-test.jsonl`）、`eval_ocr.mjs`（用手机引擎评测识别）。2026-12-03 任务一加的：`apple_ocr.swift`、`apple_ocr.mjs`（苹果系统自带的文字识别和模型逐张比，只量不进 App，结果见 `docs/model-compression.md` 最后一节） |
| `lora-ocr.yaml`、`train_ocr.py`、`vlm_processor.py` | 识别 LoRA 的训练配置和入口（mlx-vlm；先把循环层换成核对过的分块算法，图片处理器换成不依赖 PyTorch 的版本） |
| `after-v3.sh` | 第三版训练结束后的全部转换和评测 |
| `after-v4.sh` | 第四版的训练、转换和评测（`--eval-only` 只跑评测；评测前先检查显卡能不能用） |
| `after-v5.sh` | 第五版：训练、转换、衡量（`--train-only` 只训练和转换，`--eval-only` 只衡量）。先拿显卡锁 `logs/gpu.lock`（见 `docs/team/README.md`） |
| `v5-eval.sh` | 第五版衡量，办法见 `eval/LOG.md` 2026-12-01 17:03。第三版、第五版用同一版代码，按 ABBA 交替跑：<br>• 主要数字：过去问第二组测试集<br>• 第二个数字：题库测试集 54 题<br>• 另外还跑保留集、新题型集、过去问第一组、开发集、手机引擎核对<br>开跑前、跑完各算一遍代码指纹。只往进度文件里写汇总行 |
| `bank_eval.mjs` | 题库评测：题库里能严格批改的题（测试集 54 道）走 App 的 best3 流程，用 `practice/verify.mjs` 严格批改 App 最后给出的图。`--set train --show` 只用于在练习题上试通 |
| `paired.mjs` | 两个结果文件按题配对，做符号检验，只出汇总。标准误按题算。加 `--split dev` 或 `--split test` 时，只比过去问第二组的这一个划分 |
| `fingerprint.sh` | 代码指纹：评测用到的代码、提示、题集、模型文件逐个算 SHA-256，再加上 Ollama、Node 的版本。前后两次逐行比较，确认是同一版代码 |
| `datacard.mjs` | 数据卡（leader 12-03 19:35 第 16 条：每次训练之前先出，leader 看过才训）。新加的数据按“来源 × 答法”各有多少行、占多少，和原有数据并排；和原有数据比是 0、少一半以上、多一半以上、原来没有的格，要在 `--reasons` 里写原因，没写全退出码是 1；再从挑题用的练习记录里列出批改判不了的答法（判对率不到整体的一半，20:11 第 18 条）。“场景是空的”（一个有值的对象都没画出来，只看模型自己的命令）单独一类，不算“只有文字”，是画图失败、不当答法标（22:04 第 30 条）。判对默认用练习记录里存的判定；加 `--rejudge` 用现在的 `train/practice/verify.mjs` 重判（读表格跟着 `VERIFY_TABLES`），第六版挑题时用这个。例：`node train/datacard.mjs train/data/mlx-v3 train/data/mlx-v5 --sources train/real/practice/v5-items.jsonl --reasons train/logs/datacard-v3-v5-reasons.json --out train/logs/datacard-v3-v5.md`（加 `--rejudge` 的出在 `datacard-v3-v5-rejudge.md`；原因文件现在只写了立体图三格，22:04 第 31 条） |
| `v5_why.mjs` | 第五版在过去问上为什么变差（回答 leader 12-03 18:20 的问题）。只读 12-03 衡量的结果文件，只看两个开发集。数的是：两版各有多少题次在图里算所求、其中多少出错；判错的没过哪条条件；把算所求的行去掉再核对，判定变不变；要表格的题上有没有列表格 |
| `v5_steps.mjs` | 方案 1（2026-12-04）：第五版 214、428、642、855 步和第三版，在过去问第二组开发集要表格的题上，有多少题次列了表格、判对多少。只读结果文件，只看这个开发集，只出汇总 |
| `dup_eval.mjs` | 训练用过的、准备用的题（各版作图数据、识别数据、可看的练习题），和各评测集之间有没有同一道题（2026-12-04，总表第 43 条）。比法照 `docs/team/review/dup-scan.mjs`。评测一侧只数个数，训练一侧列题号。输出 `logs/dup-eval-output.txt` |
| `checkpoints.sh` | 中间版本评测：训练时存下的中间版本逐个做成模型，和最终版一起用现在的代码在开发集上评测，看训练到第几步就够了 |
| `bank/split.mjs` | 高中数学题库（`real/inbox/`，不对外发布）按题型分出测试集和训练题，写进 `eval/bank-split.json` |
| `test_chunked_vlm.py` | 核对换进 mlx-vlm 的分块算法和它自带的逐 token 算法一致（输出、状态、梯度） |
| `train_lora.py` | 启动训练；把 Qwen3.5 的循环层换成分块并行算法（`chunked_delta.py`），否则每步 20 秒 |
| `chunked_delta.py`、`test_chunked_delta.py` | 分块并行算法，以及它和 MLX 原来逐 token 算法的核对（输出、状态、梯度） |
| `verify_mapping.py` | 核对原始权重里的线性层和 GGUF 里的张量是否一一对应（LoRA 只能加在一一对应的层上） |
| `make_model.sh` | LoRA → `out/<名字>/adapter.gguf`（手机用）和 `out/<名字>/model.gguf`（合并后重新量化，Ollama 用） |
| `eval_model.sh` | 在 Ollama 里建模型并评测（Ollama 只在评测期间运行）；题集可选 `dev`（开发集）、`holdout`（保留题）、`fresh`（新题型集，`eval/fresh.js`） |
| `cli_eval.mjs` | 用手机上的同一份引擎（Mac 版 llm-cli）跑题集的第一次分析，核对“原模型 + `adapter.gguf`”这种手机上的用法 |
| `adapter_to_gguf.py`、`merge_lora.py` | 上面两个脚本用到的转换程序（只用 llama.cpp 的 gguf-py，不需要 PyTorch） |
| `prune/` | 压缩手机上的模型（2026-12-01，见 `eval/LOG.md`）。选定的做法：词表只删其他语言（`prune_vocab.py keep --all-ascii` → `keep-all-ascii.json`，再 `apply <原 model.gguf> <新 model.gguf> train/prune/keep-all-ascii.json`，只删词向量的行），看图部分改成 8 位（`mmproj_q8.py`）；结果在 `out/phone/vpa-q8/`，三个文件 1,977 → 1,569 MB。`prompt-texts.mjs` 拼出 App 的完整提示放进语料（先运行它，再 `keep`）。核对：`tokcheck.sh`（手机的分词器逐段比较）、`compare_analyze.mjs`、`compare_solve.mjs`、`compare.mjs`（贪心解码逐字比较），全部核对 `run-checks.sh`。对照文件夹在 `out/phone/`（orig 原模型、orig-q8 只换 8 位看图、vp / vp-q8 是按编号留英文的激进版，英文常用词会拼错，没有采用），用硬链接，不要用软链接（引擎的系统提示缓存按链接本身的修改时间算） |
| `prune/` 里 2026-12-03 加的 | 任务一 C1、C2 用，结果和结论见 `docs/model-compression.md`。<br>**核对**<br>• `items.mjs`：核对输入<br>• `check_more.mjs`：修正、解题思路、翻译，真生成后逐字比较<br>• `compare_ocr_acc.mjs`：识别准确率升降<br>• `judge.mjs`：按 C1 判甲乙丙丁<br>• `c0-finish.sh`：补完 12-01 断掉的识别核对<br>• `c2-run.sh`：C2 的显卡部分<br>**做候选**<br>• `make_candidate.py`：只改指定张量的量化类型，其余逐字节照抄。外壳是 `requant.swift`、`requant.sh`，调 App 同一份 llama.cpp<br>• `mmproj_q8.py --only`<br>• `adapter_variant.py`：LoRA 截秩、A 改 8 位<br>**量影响**<br>• `tfcheck.swift`、`tfcheck.sh`：整段喂入，比每个位置的第一名和 KL，也能收集重要性矩阵。`--removed keep-all-ascii.json`：原模型每个位置上被删词的概率合计，并按手机的采样链（top_k 20 → top_p 0.95）比两边留下的候选集、算总变差距离（只删词表的第 ② 个数）；`--cpu` 只用处理器。别同时跑两个：脚本会在源文件更新时重新编译<br>• `removed-run.sh`：② 的显卡部分（不拿锁也不放锁）；`removed-verify.mjs`：不用 Swift 的代码，把 ② 每个位置复算一遍<br>• `with-gpu-lock.sh`：拿显卡锁、跑、放锁一条命令做完（锁连续空约 3 分钟才拿；跑完、出错、被中断都放）<br>• `aq8-run.sh`：作图 LoRA 的 A 改 8 位的真生成核对（分析、修正）；`queue-1204.sh`：12-04 排队跑的方案 1 + A 改 8 位<br>• 2026-12-04 起 `compare_analyze.mjs`、`items.mjs` 的练习题去掉预留题（200 → 153 道），名单读不到或少于 500 道就停<br>• `tok-texts.mjs` + `tokcheck.sh`：只删词表的第 ① 个数，会发给模型的文字按来源分组，两个词表各分一次<br>• `calib.mjs`：校准输入，不和核对输入重叠<br>• `scan.mjs`：敏感度扫描<br>• `quant_error.py`：权重误差<br>• `gguf_diff.py`：逐个张量比较两个 GGUF<br>• `pack_sizes.sh`：无损压缩后的大小 |
| `pfetch.py`、`fetch-ms.sh` | 下载原始权重（ModelScope，8 段并行、可续传、SHA-256 校验） |
| `base/` | 原始权重；`.venv/` Python 虚拟环境（mlx-lm）；`adapters/` 训练结果；`out/` 做好的模型；`logs/` 训练日志 |

## 步骤

```sh
# 0. 只需一次：虚拟环境 + 权重
sh train/setup.sh && sh train/fetch-ms.sh

# 1. 生成训练数据（在项目根目录）；第二版用的是种子 11，生成后复制成 data/mlx-v2
node train/gen/dataset.js 30 11 && cp -R train/data/mlx train/data/mlx-v2

# 2. 核对算法和权重（在 train/ 目录）
.venv/bin/python test_chunked_delta.py
.venv/bin/python verify_mapping.py base/Qwen3.5-2B ../ios/iphone-install/models/qwen3.5-2b-q4_K_M/model.gguf

# 3. 训练（2B 约 40 分钟，M4 Pro）；第二版 2B 用 lora-2b-v2.yaml，0.8B 用 lora-0.8b.yaml
.venv/bin/python train_lora.py -c lora-2b-v2.yaml

# 4. 做成模型文件，评测
sh make_model.sh adapters/2b-v1 shuxing-2b-v1          # 第三个参数可以指定中间版本的步数，如 260
sh eval_model.sh shuxing-2b-v1 dev 2                    # 先开发集
sh eval_model.sh shuxing-2b-v1 fresh 2                  # 新题型集：训练里没有的题型，看会不会变差
sh eval_model.sh shuxing-2b-v1 holdout 2                # 最后保留题（只看总数）
BASE_OLLAMA=qwen3.5:0.8b-q8_0 sh eval_model.sh shuxing-0.8b-v1 dev 2   # 0.8B：指定原模型（用它的 Modelfile）
sh checkpoints.sh adapters/2b-v3 shuxing-2b-v3 "195 390 585" exam2-dev dev   # 中间版本逐个评测：训练到第几步就够了（只用开发集；评测时别合上电脑盖子）

# 5. 手机引擎核对（项目根目录；models-cli 下每个文件夹里是 model.gguf，可选 adapter.gguf）
node train/cli_eval.mjs train/out/models-cli qwen3.5-2b-lora-v1 dev --lora
```

### 第三版：看图识别（mlx-vlm）

```sh
# 1. 识别的训练数据（项目根目录；渲染工具第一次用时编译：xcrun swiftc -O -o train/ocr/build/render train/ocr/render.swift）
node train/ocr/make-data.mjs 2000          # → train/data/ocr/（训练、验证）、train/data/ocr-test.jsonl（评测，带标准答案）

# 2. 核对换进 mlx-vlm 的循环层算法（在 train/ 目录）
.venv/bin/python test_chunked_vlm.py

# 3. 训练（约 50 分钟，M4 Pro）；不需要 PyTorch（vlm_processor.py 换了图片处理器）
.venv/bin/python train_ocr.py -c lora-ocr.yaml

# 4. 转成手机用的文件 adapter-ocr.gguf（放进手机上 2B 的模型文件夹才会启用；ocr-v1 在真实过去问上比原模型差，没有放进手机，见下面的结果）
.venv/bin/python adapter_to_gguf.py adapters/ocr-v1 ../ios/iphone-install/models/qwen3.5-2b-q4_K_M/model.gguf out/ocr-v1/adapter-ocr.gguf

# 5. 评测识别（项目根目录；文件夹里要有 model.gguf、mmproj.gguf、adapter-ocr.gguf）
node train/ocr/eval_ocr.mjs train/out/models-cli qwen3.5-2b-v3 test --lora --name shuxing-ocr-v1
node train/ocr/eval_ocr.mjs train/out/models-cli qwen3.5-2b-v3 exam --lora --name shuxing-ocr-v1

# 6. 过去问的识别结果要对照原图逐题核对（结论写进 eval/exam/ocr-review-v3.md），再查公式能不能在 App 里显示
node train/ocr/compare_ocr.mjs qwen3.5_2b-q4_K_M phone-base shuxing-ocr-v1 --only kyudai-2025-1
node train/ocr/latex_check.mjs qwen3.5_2b-q4_K_M phone-base shuxing-ocr-v1 --list
```

第三版的全部转换和评测写在 `after-v3.sh` 里（两段训练结束后自动依次运行）。

## 训练数据怎么保证是对的

- 题目和参考答案都由程序生成：坐标、交点、极值点由程序算，不是人写的，也不是模型写的。
- 每道题用 App 自己的引擎校验三件事：命令全部能执行；从题目文字里提取出的条件全部满足；程序不需要再补画。还要满足输出格式的长度上限。
- 和开发集、保留题太像的题（字的三元组重合超过一半）自动去掉。保留题的内容不参与任何调整。
- 约一成的样本是“修正”：把正确的命令故意改错，附上引擎报的错误，答案是正确的命令。
- 每道题有键盘输入、拍照识别（LaTeX）两种写法，一部分题型还有日文写法。

## 已验证

- 分块并行算法和 MLX 原来的算法：输出、状态、6 个输入的梯度，相对误差都在 1e-6 以内（包括遗忘门小到 1e-14 的情况）；真模型上每一步的损失几乎相同。
- 原始权重和 GGUF 里的张量：2B、0.8B 都一一对应。
- B = 0 的 LoRA：手机引擎直接加载时输出和原模型一字不差；合并后重新量化，320 个张量里 236 个逐字节相同，其余平均相对差约 0.18%。

## 结果（2026-11-11，详见 `docs/model-eval.md` 的“结果三”）

电脑上，Ollama，best3 流程，各跑 2 轮；“保留集”的题没有参与训练，“新题型集”的题型不在训练数据里。

| | 保留集完全正确 | 新题型集完全正确 | 平均耗时（保留集） |
|---|---|---|---|
| 原 2B | 39% | 50% | 13.1 秒 |
| 2B 第一版（`adapters/2b-v1`） | 63% | 59% | 4.3 秒 |
| 2B 第二版（`adapters/2b-v2`） | 71% | 56% | 4.2 秒 |
| **2B 第三版（`adapters/2b-v3`）** | **74%** | **59%** | **3.9 秒** |
| 2B 第四版（`adapters/2b-v4`） | 74% | 66% | 3.7 秒 |
| 原 0.8B | 39% | 38% | 12.9 秒 |
| 0.8B（`adapters/0.8b-v1`） | 50% | 50% | 3.7 秒 |

- 第三版（2026-11-12，详见 `docs/model-eval.md` 的“结果四”）：同一版代码重跑第二版是 68%、53%，第三版各题集持平或略好、更快；过去问第一组 56%（第二版 50%，原 2B 38%）；过去问第二组测试集（没有参与设计题型）67%（第二版 53%，原 2B 33%）。
- 第四版（2026-11-13，详见 `docs/model-eval.md` 的“结果五”）：照着过去问第二组开发集的错题加了 5 类题型，没有提高。第二组测试集 66%（第三版 67%），开发集 79%（第三版 86%；用同一版代码重跑是 83%），过去问第一组 60%（第三版 62%）。作图仍以第三版为准。
- 训练步数（2026-11-15，详见 `docs/model-eval.md` 的“结果六”）：第三版 195、390、585、780 步，过去问第二组开发集 78%、81%、86%、83%，开发集 97%、95%、100%、100%，逐题比较分不出高低；195 步第一次写的命令错得多、要多修正。训练一半左右就够了。
- 第五版（2026-12-03，详见 `docs/model-eval.md` 的“结果七”）：第三版的数据加 145 道核对过的真题，训练 855 步，验证损失 0.007。和第三版用同一版代码交替跑：
  - 过去问第二组测试集 32/58，第三版 40/58，p = 0.039，**明显变差**；
  - 题库测试集 35/108，第三版 20/108，p = 0.057，分不出；
  - 其余题集都分不出。

  主要原因是挑题的批改不读表格，新加的真题里一个表格都没有。**手机继续用第三版。**
- 第五版的中间版本（2026-12-04，详见 `docs/model-eval.md` 结果七末尾，结果只当参考）：214、428、642、855 步在过去问第二组开发集上 42～43/58，第三版 49/58。214 步时，要表格的题就有一半多题次不列表格。变差一开始就有，不是越训越差。
- 手机上推荐用 2B 第三版：把 `out/shuxing-2b-v3/adapter.gguf` 放进手机上 2B 的模型文件夹（还没放，等真机测试）。识别 LoRA（`out/ocr-v1/adapter-ocr.gguf`）在真实考题上变差，不放。
- 手机引擎核对（`cli_eval.mjs`，开发集 19 题，只看第一次生成）：原模型 + 第二版 `adapter.gguf` 完全正确 18/19，原 2B 用长提示 10/19；输入 282 token 对 2806 token。
- 没学过的题型上，微调做到的是“不变差、快约 3 倍”；要让更多题型做对，需要扩大训练数据覆盖的题型。
