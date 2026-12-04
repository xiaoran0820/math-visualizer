#!/bin/sh
# 练习的外壳：确认显卡能用 → 没有 Ollama 就启动 → 模型没建就建 → 跑 attempt.mjs → 自己启动的 Ollama 结束时关掉。
#   sh train/practice/run.sh shuxing-2b-v3 --k 4 --temp 0.7 --limit 60 --verifiable > train/logs/practice.progress 2>&1
# 跑的时候别合上电脑盖子（2026-11-15：合盖后显卡满载过热，系统强制睡眠）。
set -u
T=$(cd "$(dirname "$0")/.." && pwd)
NAME=$1; shift
O=/Applications/Ollama.app/Contents/Resources/ollama
"$T/.venv/bin/python" -c "import mlx.core as mx; (mx.ones((2, 2)) @ mx.ones((2, 2))).tolist()" > /dev/null 2>&1 || {
  echo "显卡建不了命令队列，停止（看是不是模拟器等程序占满了：ioreg -r -c AGXDeviceUserClient -l | grep CommandQueueCount）"; exit 1; }
STARTED=
if ! curl -s 127.0.0.1:11434/api/version > /dev/null; then
  OLLAMA_HOST=127.0.0.1:11434 "$O" serve > "$T/logs/ollama.log" 2>&1 &
  STARTED=$!
  trap 'kill $STARTED 2>/dev/null' EXIT
  for i in $(seq 60); do curl -s 127.0.0.1:11434/api/version > /dev/null && break; sleep 1; done
fi
if ! "$O" list | grep -qE "^${NAME}[: ]"; then
  { echo "FROM $T/out/$NAME/model.gguf"; "$O" show --modelfile qwen3.5:2b-q4_K_M | grep -v "^#\|^FROM"; } > "$T/out/$NAME/Modelfile"
  "$O" create "$NAME" -f "$T/out/$NAME/Modelfile" 2>&1 | tail -1
fi
cd "$T/.."
caffeinate -i node train/practice/attempt.mjs --model "$NAME" "$@"
if [ -n "$STARTED" ]; then kill $STARTED; sleep 1; pgrep -fl "ollama serve" || echo "Ollama 已关掉"; fi
