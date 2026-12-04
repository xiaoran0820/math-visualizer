#!/bin/sh
# C0：补完 12-01 夜里断掉的核对（run-checks.sh vpa-q8 在 00:42 后停在“过去问第二组识别 · 原模型”，见 train/logs/prune/run-checks-vpa-q8.log）。
# 剩下的：过去问第二组（原模型）、过去问两组（vpa-q8）的识别，以及全部逐字比较。贪心解码（温度 0），和 12-01 同一套工具。
# 过去问的识别结果写在 eval/exam/ocr/prune-*/（冻结期间不能新增文件，要等 leader 解冻后再跑）。过去问只看汇总：
# compare.mjs 对过去问只打相同/不同的题数，只列第二组开发集里不同的题号。
#   sh train/prune/c0-finish.sh > train/logs/prune/c0-finish.log 2>&1
# 要先拿显卡锁；跑完不关锁（由调用的人决定）。
set -u
cd "$(dirname "$0")/../.."
P=train/out/phone
[ -f train/logs/gpu.lock/owner.txt ] || { echo "还没拿显卡锁，停止"; exit 1; }
echo "== $(date +%H:%M) 手机引擎：识别（过去问；原模型的第一组 12-01 已跑完，不重跑）"
node train/ocr/eval_ocr.mjs $P orig exam2 --name prune-orig-t0 --temperature 0
for s in exam exam2; do node train/ocr/eval_ocr.mjs $P vpa-q8 $s --name prune-vpa-q8-t0 --temperature 0; done
echo "== $(date +%H:%M) 逐字比较"
node train/prune/compare.mjs analyze dev orig vpa-q8
node train/prune/compare.mjs analyze practice orig vpa-q8
node train/prune/compare.mjs ocr-test prune-orig-t0 prune-orig-q8-t0
node train/prune/compare.mjs ocr-test prune-orig-q8-t0 prune-vpa-q8-t0
node train/prune/compare.mjs ocr-test prune-orig-t0 prune-vpa-q8-t0
node train/prune/compare.mjs ocr-exam prune-orig-t0 prune-vpa-q8-t0
node train/prune/compare_ocr_acc.mjs prune-orig-t0 prune-vpa-q8-t0
echo "== $(date +%H:%M) 跑完"
pgrep -fl "ollama serve|llm-cli" || echo "没有残留进程"
