#!/bin/sh
# 12-04 早上排在任务二开关对比后面的两件（leader 12-04 的信）：先方案 1，再 A 改 8 位。结果只当参考。
# 由 with-gpu-lock.sh 调用，锁已经拿着：
#   caffeinate -is sh train/prune/with-gpu-lock.sh queue-1204 "<在跑什么>" "<预计>" sh train/prune/queue-1204.sh > train/logs/queue-1204.log 2>&1
# 方案 1：第五版训练时存的 214、428、642 步，做成模型，加上训练结束的版本，在 exam2-dev、dev 上各跑 2 轮（train/checkpoints.sh）。
#   只用开发集。新做的模型在 train/out/shuxing-2b-v5-s<步数>/，Ollama 里也会多三个模型。
# 开跑前、两件之间、跑完都和 docs/team/fingerprints/ 里最新的那份代码指纹逐个文件比（第二件自己比前后两次）。
set -u
cd "$(dirname "$0")/../.."
say() { echo "== $(date +%H:%M:%S) $*"; }
fp() {
  LF=$(ls -t docs/team/fingerprints/* | head -1)
  if grep -E '^[0-9a-f]{64}  ' "$LF" | shasum -a 256 -c --quiet > "train/logs/queue-1204-fp-$1.txt" 2>&1; then
    say "和 $LF 逐个相同（$1）"
  else
    say "和 $LF 不同（$1），停止："; head -20 "train/logs/queue-1204-fp-$1.txt"; return 1
  fi
}
fp before || exit 1
say "磁盘：$(df -h /System/Volumes/Data | tail -1 | awk '{print "可用 " $4}')"
RC=0
say "方案 1：第五版 214、428、642 步和训练结束的版本，exam2-dev、dev 各 2 轮"
(cd train && sh checkpoints.sh adapters/2b-v5 shuxing-2b-v5 "214 428 642" exam2-dev dev > logs/shuxing-2b-v5-steps.progress 2>&1) || RC=1
cat train/logs/shuxing-2b-v5-steps.progress
say "方案 1 结束，残留进程：$(pgrep -fl 'ollama serve|llm-cli' | grep -v pgrep | tr '\n' ';')"
say "A 改 8 位：真生成核对，日志 train/logs/prune/aq8-run.log"
sh train/prune/aq8-run.sh > train/logs/prune/aq8-run.log 2>&1 || RC=1
cat train/logs/prune/aq8-run.log
fp after || RC=1
say "磁盘：$(df -h /System/Volumes/Data | tail -1 | awk '{print "可用 " $4}')"
say "两件都结束，退出码 $RC"
exit $RC
