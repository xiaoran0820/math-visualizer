#!/bin/sh
# 第五版衡量（在 train/ 目录下运行；由 after-v5.sh 调用，也可以单独跑；每一步结束在标准输出打一行，供进度提醒用）。
#   sh v5-eval.sh >> logs/after-v5.progress 2>&1
# 办法 2026-12-01 17:03 定在 eval/LOG.md，这里照做，不改：
#   1. 主要数字：过去问第二组测试集（29 题 × 2 轮 = 58 题次），第三版、第五版同一版代码、同样的识别文字（--ocr-model phone-base），
#      best3，按题配对的符号检验。测试集只看汇总（eval/exam/summarize.mjs --split test、train/paired.mjs --split test）。
#   2. 第二个数字：题库测试集里能严格批改的 54 题（train/bank_eval.mjs，App 的 best3 流程，verify.mjs 严格批改 App 最后给出的图），各 2 轮。
#   3. 京大 28 题：现在的批改一道也判不了（答案都是完整解答），看第五版结果之前写不出判分（要逐题读题，题集规则不允许），不用。
#   4. 同一版代码重跑第三版：保留集、新题型集、过去问第一组，以及开发集、第二组开发集（第二组开发集在 1 里一起跑了）。第五版同样各跑一遍。
# 第三版和第五版交替着跑，顺序按 ABBA 排（3 5 | 5 3 | 3 5 | …），让时间、机器状态的变化两边各占一半。
# 开跑前、跑完各算一遍代码指纹（fingerprint.sh），逐行比较。评测日志里有逐题结果，不要读；这里只往进度里写汇总行。
set -u
T=$(cd "$(dirname "$0")" && pwd)
cd "$T"
say() { echo "$(date +%H:%M) $*"; }
row() { grep -E "^\| (qwen|shuxing)" "$1" | grep -v "字元/秒" | head -1; }
O=/Applications/Ollama.app/Contents/Resources/ollama
V3=shuxing-2b-v3; V5=shuxing-2b-v5

[ -f logs/gpu.lock/owner.txt ] || { say "还没拿显卡锁，停止"; exit 1; }
[ -s out/$V5/model.gguf ] && [ -s out/$V3/model.gguf ] || { say "第三版或第五版的模型文件不在，停止"; exit 1; }
.venv/bin/python -c "import mlx.core as mx; (mx.ones((2, 2)) @ mx.ones((2, 2))).tolist()" > /dev/null 2>&1 || {
  say "显卡建不了命令队列，停止（看是不是模拟器等程序占满了：ioreg -r -c AGXDeviceUserClient -l | grep CommandQueueCount）"; exit 1; }

say "代码指纹（开跑前）"
sh fingerprint.sh > logs/v5-code-fingerprint.txt 2>&1 || { say "算指纹失败，停止"; exit 1; }
say "  $(wc -l < logs/v5-code-fingerprint.txt | tr -d ' ') 行 → logs/v5-code-fingerprint.txt"

# Ollama 整个衡量期间一直开着（eval_model.sh 发现已经在运行，就不会自己开、关）
STARTED=
if ! curl -s 127.0.0.1:11434/api/version > /dev/null; then
  OLLAMA_HOST=127.0.0.1:11434 "$O" serve > logs/ollama.log 2>&1 &
  STARTED=$!
  trap 'kill $STARTED 2>/dev/null' EXIT
  for i in $(seq 60); do curl -s 127.0.0.1:11434/api/version > /dev/null && break; sleep 1; done
fi
for M in $V3 $V5; do
  if ! "$O" list | grep -qE "^${M}[: ]"; then
    { echo "FROM $T/out/$M/model.gguf"; "$O" show --modelfile qwen3.5:2b-q4_K_M | grep -v "^#\|^FROM"; } > out/$M/Modelfile
    "$O" create "$M" -f out/$M/Modelfile > /dev/null 2>&1 && say "Ollama 里建好了 $M" || { say "Ollama 建 $M 失败，停止"; exit 1; }
  fi
done

# 一个题集：两个模型按给定顺序各跑一遍
one() { # 模型 题集 日志名后缀 [其他参数]
  M=$1; SET=$2; TAG=$3; shift 3
  L=logs/v5cmp-$TAG-$M.log
  sh eval_model.sh "$M" "$SET" 2 "$@" > "$L" 2>&1
  say "$M · $SET：$(row "$L")"
}
bank() { # 模型
  M=$1
  L=logs/v5cmp-bank-$M.log
  (cd "$T/.." && node train/bank_eval.mjs --model "$M" --set test --runs 2) > "$L" 2>&1
  say "$M · 题库测试集：$(grep -E '^\| ' "$L" | head -1)"
}
pair() { # 标签 题集说明 [--split dev|test]
  A=$(grep -o 'eval/results/[0-9T-]*\.md' logs/v5cmp-$1-$V3.log | tail -1 | sed 's/\.md$/.json/')
  B=$(grep -o 'eval/results/[0-9T-]*\.md' logs/v5cmp-$1-$V5.log | tail -1 | sed 's/\.md$/.json/')
  TITLE=$2; shift 2
  if [ -n "$A" ] && [ -n "$B" ]; then
    say "$TITLE · 按题配对（第三版 $A，第五版 $B）："
    (cd "$T/.." && node train/paired.mjs "$A" "$B" --name-a 第三版 --name-b 第五版 "$@") | sed 's/^/    /'
  else
    say "$TITLE · 缺结果文件，没法配对"
  fi
}

say "开始交替衡量（第三版 $V3、第五版 $V5，best3，各 2 轮）"
# 1. 过去问第二组（开发集 29 题 + 测试集 29 题，一起跑；测试集只看汇总）
one $V3 exam2 exam2 --ocr-model phone-base
one $V5 exam2 exam2 --ocr-model phone-base
pair exam2 "过去问第二组测试集（主要数字）" --split test
pair exam2 "过去问第二组开发集" --split dev
for M in $V3 $V5; do
  F=$(grep -o 'eval/results/[0-9T-]*\.md' logs/v5cmp-exam2-$M.log | tail -1 | sed 's/\.md$/.json/')
  [ -n "$F" ] && (cd "$T/.." && node eval/exam/summarize.mjs "$F" --split test) | grep -E "^## |^\| (全部|需要图的题|不需要图的题) " | sed 's/^/    /'
done
# 2. 题库测试集 54 题（第五版先跑：ABBA）
bank $V5
bank $V3
A=$(grep -o 'eval/results/bank-test-[^ ]*\.json' logs/v5cmp-bank-$V3.log | tail -1)
B=$(grep -o 'eval/results/bank-test-[^ ]*\.json' logs/v5cmp-bank-$V5.log | tail -1)
if [ -n "$A" ] && [ -n "$B" ]; then
  say "题库测试集 · 按题配对："
  (cd "$T/.." && node train/paired.mjs "$A" "$B" --name-a 第三版 --name-b 第五版) | sed 's/^/    /'
fi
# 3. 保留集、新题型集
one $V3 holdout holdout; one $V5 holdout holdout; pair holdout "保留集"
one $V5 fresh fresh; one $V3 fresh fresh; pair fresh "新题型集"
# 4. 过去问第一组
one $V3 exam exam --ocr-model phone-base; one $V5 exam exam --ocr-model phone-base; pair exam "过去问第一组"
# 5. 开发集
one $V5 dev dev; one $V3 dev dev; pair dev "开发集"

if [ -n "$STARTED" ]; then kill $STARTED; sleep 2; fi
pgrep -fl "ollama serve" > /dev/null && say "Ollama 还在运行（不是这个脚本开的，没关）" || say "Ollama 已关掉"

# 6. 手机引擎核对（原模型 + adapter.gguf，开发集 19 题，第一次生成）
cd "$T/.."
for M in qwen3.5-2b-v3 qwen3.5-2b-v5; do
  node train/cli_eval.mjs train/out/models-cli $M dev --lora > train/logs/v5cmp-cli-$M-dev.log 2>&1
  say "手机引擎 · $(tail -1 train/logs/v5cmp-cli-$M-dev.log)"
done
cd "$T"

say "代码指纹（跑完）"
sh fingerprint.sh > logs/v5-code-fingerprint-after.txt 2>&1
if diff -q logs/v5-code-fingerprint.txt logs/v5-code-fingerprint-after.txt > /dev/null; then
  say "  和开跑前逐行相同：同一版代码"
else
  say "  和开跑前不同（同一版代码不成立）："
  diff logs/v5-code-fingerprint.txt logs/v5-code-fingerprint-after.txt | sed 's/^/    /'
fi
say "衡量全部完成；残留进程：$(ps -axo comm | grep -ciE 'ollama|llm-cli') 个"
