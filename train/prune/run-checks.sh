#!/bin/sh
# 修剪后的模型全部核对一遍（显卡依次跑，别同时跑别的评测；别合上电脑盖子）：
#   手机引擎贪心解码（温度 0，同一个模型每次输出相同），和原模型逐字比较：
#     分析（开发集 19 题、练习题 200 道）；识别（程序生成的 150 张，另跑“只换 8 位看图”的 orig-q8 区分两项改动；过去问两组 131 题只看汇总）
#   sh train/prune/run-checks.sh [新文件夹，默认 vpa-q8] > train/logs/prune/run-checks-<名>.log 2>&1
# 文件夹在 train/out/phone/：orig 原模型；orig-q8 只换 8 位看图；vpa-q8 只删其他语言的词表 + 8 位看图（2026-12-01 选定）；
# vp / vp-q8 是按编号留英文的激进版（英文常用词会拼错，没有采用）。
# 2026-12-01 第一次跑的是激进版，先跑了 Ollama 开发集、保留集（修剪词表的第三版合并模型，结果见 eval/LOG.md）；
# 选定的版本保留的词是激进版的超集，激进版输出和原模型相同的地方，它一定也相同，所以没有重跑 Ollama。
set -u
cd "$(dirname "$0")/../.."
NEW=${1:-vpa-q8}
P=train/out/phone
echo "== $(date +%H:%M) 手机引擎：分析（原模型的练习题结果已有就不重跑）"
node train/prune/compare_analyze.mjs $P $NEW dev
[ -s train/logs/prune/analyze-practice-orig.jsonl ] && [ "$(wc -l < train/logs/prune/analyze-practice-orig.jsonl)" -ge 200 ] || node train/prune/compare_analyze.mjs $P orig practice
node train/prune/compare_analyze.mjs $P $NEW practice
echo "== $(date +%H:%M) 手机引擎：识别（程序生成的 150 张）"
for m in orig orig-q8 $NEW; do node train/ocr/eval_ocr.mjs $P $m test --name prune-$m-t0 --temperature 0; done
echo "== $(date +%H:%M) 手机引擎：识别（过去问两组，只看汇总）"
for m in orig $NEW; do for s in exam exam2; do node train/ocr/eval_ocr.mjs $P $m $s --name prune-$m-t0 --temperature 0; done; done
echo "== $(date +%H:%M) 逐字比较"
node train/prune/compare.mjs analyze dev orig $NEW
node train/prune/compare.mjs analyze practice orig $NEW
node train/prune/compare.mjs ocr-test prune-orig-t0 prune-orig-q8-t0
node train/prune/compare.mjs ocr-test prune-orig-q8-t0 prune-$NEW-t0
node train/prune/compare.mjs ocr-test prune-orig-t0 prune-$NEW-t0
node train/prune/compare.mjs ocr-exam prune-orig-t0 prune-$NEW-t0
echo "== $(date +%H:%M) 跑完"
pgrep -fl "ollama serve|llm-cli" || echo "没有残留进程"
