#!/bin/sh
# 开关对比：自查开（best3-selfcheck）、关（best3），第三版，同一版代码（docs/self-evolve.md 第 7 节第 2 条）。
# 办法开跑前记在 eval/LOG.md（2026-12-03 21:02 那条），这里照做：
#   开发集 关 → 开；过去问第二组开发集 开 → 关（识别文字用缓存的 phone-base）；保留集 关 → 开；每个 2 轮，--no-ocr。
#   每个题集跑完用 train/paired.mjs 按题配对（只出汇总，不列题号）。
# 用法（要先拿显卡锁 train/logs/gpu.lock，owner.txt 里写明“任务二”）：
#   RUN_DIR=train/evolve/runs/switch-<时间> caffeinate -is sh train/evolve/switch-eval.sh > <RUN_DIR>/progress.txt 2>&1
# 进度里只写汇总行。评测日志（RUN_DIR/*.log）里有逐题结果，保留集的不要读。
set -u
cd "$(dirname "$0")/../.."
say() { echo "$(date +%H:%M:%S) $*"; }
row() { grep -E "^\| (qwen|shuxing)" "$1" | grep -v "字元/秒" | head -1; }
hashes() { grep -E '^[0-9a-f]{64}  ' "$1"; }
O=/Applications/Ollama.app/Contents/Resources/ollama
M=shuxing-2b-v3
R=${RUN_DIR:?要给 RUN_DIR}
mkdir -p "$R"

grep -q '任务二' train/logs/gpu.lock/owner.txt 2>/dev/null || { say "显卡锁不在任务二手里，停止"; exit 1; }
[ -s train/out/$M/model.gguf ] && [ -s train/out/$M/Modelfile ] || { say "第三版的模型文件不在，停止"; exit 1; }

LATEST=$(ls -t docs/team/fingerprints/*.txt | head -1)
say "代码指纹（开跑前），和 $LATEST 比"
sh train/fingerprint.sh > "$R/fp-before.txt" 2>&1 || { say "算指纹失败，停止"; exit 1; }
hashes "$LATEST" > "$R/fp-latest.hashes"; hashes "$R/fp-before.txt" > "$R/fp-before.hashes"
if diff "$R/fp-latest.hashes" "$R/fp-before.hashes" > "$R/fp-before.diff"; then
  say "  哈希行逐行相同（$(wc -l < "$R/fp-before.hashes" | tr -d ' ') 行）"
else
  say "  和最新的指纹不同，停止（见 $R/fp-before.diff）"; exit 1
fi

# Ollama：没在运行就自己开，跑完关掉；已经在运行（别人开的）就不动
STARTED=
if ! curl -s 127.0.0.1:11434/api/version > /dev/null; then
  OLLAMA_HOST=127.0.0.1:11434 "$O" serve > "$R/ollama.log" 2>&1 &
  STARTED=$!
  trap 'kill $STARTED 2>/dev/null' EXIT
  for i in $(seq 60); do curl -s 127.0.0.1:11434/api/version > /dev/null && break; sleep 1; done
  say "Ollama 开了（进程 $STARTED）"
fi
# 名字要完全一样（后面跟“:标签”或空格）。没登记就用 train/out 里现成的 Modelfile 登记（不改那个文件）
if ! "$O" list | grep -qE "^${M}[: ]"; then
  "$O" create "$M" -f train/out/$M/Modelfile > "$R/ollama-create.log" 2>&1 && say "Ollama 里登记了 $M（train/out/$M/model.gguf）" || { say "Ollama 登记 $M 失败，停止"; exit 1; }
fi

: > "$R/results.txt"
one() { # 题集 流程 [其他参数]
  SET=$1; P=$2; shift 2
  L="$R/$SET-$P.log"
  node scripts/eval.js --models $M --pipelines $P --set $SET --runs 2 --no-ocr "$@" > "$L" 2>&1
  F=$(grep -o 'eval/results/[0-9T-]*\.md' "$L" | tail -1)
  [ -n "$F" ] || { say "$SET · $P：没出结果（见 $L 末尾）"; return 1; }
  echo "$SET $P ${F%.md}.json" >> "$R/results.txt"
  say "$SET · $P：$(row "$L")（$F）"
}
pair() { # 题集
  A=$(awk -v s="$1" '$1==s && $2=="best3" {print $3}' "$R/results.txt")
  B=$(awk -v s="$1" '$1==s && $2=="best3-selfcheck" {print $3}' "$R/results.txt")
  if [ -n "$A" ] && [ -n "$B" ]; then
    say "$1 · 按题配对（关 $A，开 $B）："
    node train/paired.mjs "$A" "$B" --name-a 关 --name-b 开 | sed 's/^/    /'
  else
    say "$1 · 缺结果文件，没法配对"
  fi
}

say "开始：$M，best3（关）和 best3-selfcheck（开），各 2 轮"
one dev best3; one dev best3-selfcheck; pair dev
one exam2-dev best3-selfcheck --ocr-model phone-base; one exam2-dev best3 --ocr-model phone-base; pair exam2-dev
one holdout best3; one holdout best3-selfcheck; pair holdout

if [ -n "$STARTED" ]; then kill $STARTED; sleep 2; fi
pgrep -fl "ollama serve" > /dev/null && say "Ollama 还在运行（不是这个脚本开的，没关）" || say "Ollama 已关掉"

say "代码指纹（跑完）"
sh train/fingerprint.sh > "$R/fp-after.txt" 2>&1
hashes "$R/fp-after.txt" > "$R/fp-after.hashes"
if diff "$R/fp-before.hashes" "$R/fp-after.hashes" > "$R/fp-after.diff"; then
  say "  和开跑前哈希行逐行相同：同一版代码"
else
  say "  和开跑前不同（见 $R/fp-after.diff）"
fi
say "完成；残留进程：$(ps -axo comm | grep -ciE 'ollama|llm-cli') 个"
