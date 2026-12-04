#!/bin/sh
# 老师试跑的外壳：拿显卡锁 → 确认显卡能用 → 没有 Ollama 就启动 → （微调模型没建就建）→ 依次跑 run.mjs → 关掉自己启动的 Ollama → 放锁。
#   sh train/teacher/run.sh "qwen3.5:4b-q4_K_M" [run.mjs 的参数…] > train/logs/teacher.progress 2>&1
#   sh train/teacher/run.sh "qwen3.5:4b-q4_K_M shuxing-2b-v3" …     多个模型依次跑同一份题单，参数相同
# 只用本机已有的模型，不下载：本机没有的原版模型直接跳过（要下载先问 leader）。
# 显卡锁按 docs/team/README.md 的约定：mkdir 成功才算拿到；被占用就退出，不等、不拆别人的锁。
# 跑的时候别合上电脑盖子（2026-11-15：合盖后显卡满载过热，系统强制睡眠）。
set -u
T=$(cd "$(dirname "$0")/.." && pwd)   # train/
MODELS=$1; shift
O=/Applications/Ollama.app/Contents/Resources/ollama
LOCK=$T/logs/gpu.lock
if ! mkdir "$LOCK" 2>/dev/null; then
  echo "显卡锁被占用，没有跑（等对方放锁，不要自己拆）："; cat "$LOCK/owner.txt" 2>/dev/null; exit 1
fi
printf '会话：任务四（准确率路线）\n在跑：老师试跑 sh train/teacher/run.sh "%s" %s\n开始：%s\n预计：见 train/teacher/README.md（4B 跑 120 道约 2 小时）\n进程：%s\n' \
  "$MODELS" "$*" "$(date '+%Y-%m-%d %H:%M')" "$$" > "$LOCK/owner.txt"
STARTED=
cleanup() {
  if [ -n "$STARTED" ]; then kill "$STARTED" 2>/dev/null; sleep 1; fi
  rm -r "$LOCK"
  pgrep -fl "ollama serve" || echo "Ollama 已关掉"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
"$T/.venv/bin/python" -c "import mlx.core as mx; (mx.ones((2, 2)) @ mx.ones((2, 2))).tolist()" > /dev/null 2>&1 || {
  echo "显卡建不了命令队列，停止（看是不是模拟器等程序占满了：ioreg -r -c AGXDeviceUserClient -l | grep CommandQueueCount）"; exit 1; }
if ! curl -s 127.0.0.1:11434/api/version > /dev/null; then
  OLLAMA_HOST=127.0.0.1:11434 "$O" serve > "$T/logs/ollama.log" 2>&1 &
  STARTED=$!
  for i in $(seq 60); do curl -s 127.0.0.1:11434/api/version > /dev/null && break; sleep 1; done
fi
cd "$T/.."
for NAME in $MODELS; do
  if ! "$O" list | grep -qE "^${NAME}[: ]"; then
    case "$NAME" in
      shuxing-*)
        if [ ! -f "$T/out/$NAME/model.gguf" ]; then echo "没有 train/out/$NAME/model.gguf，跳过 $NAME"; continue; fi
        MF="$T/teacher/runs/Modelfile-$NAME"
        mkdir -p "$T/teacher/runs"
        { echo "FROM $T/out/$NAME/model.gguf"; "$O" show --modelfile qwen3.5:2b-q4_K_M | grep -v "^#\|^FROM"; } > "$MF"
        "$O" create "$NAME" -f "$MF" 2>&1 | tail -1 ;;
      *) echo "本机没有 $NAME，不下载，跳过（要下载先问 leader）"; continue ;;
    esac
  fi
  caffeinate -is node train/teacher/run.mjs --model "$NAME" "$@"
  # DEV_EVAL=1：再跑一遍开发集评测（和 12-01 第三版的开发集记录同样设置：best3、2 轮、不识别图片），之后用 devcheck.mjs 核对
  if [ "${DEV_EVAL:-0}" = 1 ]; then caffeinate -is node scripts/eval.js --models "$NAME" --set dev --runs 2 --no-ocr; fi
done
