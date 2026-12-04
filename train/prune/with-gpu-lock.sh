#!/bin/sh
# 拿显卡锁、跑、放锁写在同一条命令里（2026-12-04 起任务一的做法：12-03 夜里锁拿了一夜，见 eval/LOG.md 12-04 07:45）。
#   caffeinate -is sh train/prune/with-gpu-lock.sh <记录名> "<在跑什么>" "<预计多久>" <命令…>
# - 等锁：锁（train/logs/gpu.lock）连续空着约 3 分钟才拿。给刚放锁的人接着跑的机会，也不插到先排的人前面（任务二的做法）。
#   每 15 秒看一次，最多等 4 小时。
# - 拿到以后在 owner.txt 写会话、在跑什么、开始时间、预计、这个脚本的进程号。
# - 命令跑完，不管成没成功、包括被中断（INT、TERM、HUP），都在 owner.txt 补一行放锁时间，
#   另存为 train/logs/<记录名>-gpu-lock-owner.txt，再删掉锁。只删自己拿的锁：owner.txt 里的进程号不是自己就不动。
# - 跑之前、跑完各记一次 ollama、llm-cli、tfcheck 进程。不是这个命令开的不关。
# 用到显卡（Metal）的命令在沙箱里开不了，要在沙箱外跑。插着电源、别合盖。
set -u
cd "$(dirname "$0")/../.."
[ $# -ge 4 ] || { echo "用法：sh train/prune/with-gpu-lock.sh <记录名> \"<在跑什么>\" \"<预计多久>\" <命令…>"; exit 2; }
NAME=$1; WHAT=$2; ETA=$3; shift 3
L=train/logs/gpu.lock
ME=$$
# 只在试这个脚本时改：锁要连续空多少秒、多久看一次、最多等多少秒
FREE=${GPU_LOCK_FREE_SECS:-180}; POLL=${GPU_LOCK_POLL_SECS:-15}; MAXW=${GPU_LOCK_MAX_WAIT:-14400}
say() { echo "== $(date '+%m-%d %H:%M:%S') $*"; }
procs() { pgrep -fl "ollama serve|llm-cli|tfcheck" | grep -v pgrep | tr '\n' ';' ; }

say "开始等锁（连续空着 $FREE 秒才拿，最多等 $MAXW 秒）：$WHAT"
start=$(date +%s); since=
while :; do
  now=$(date +%s)
  # since：从哪一刻起每次看锁都空着；看到一次有锁就清掉重来
  if [ -d $L ]; then since=; elif [ -z "$since" ]; then since=$now; fi
  if [ -n "$since" ] && [ $((now - since)) -ge $FREE ]; then mkdir $L 2>/dev/null && break; since=; fi
  [ $((now - start)) -ge $MAXW ] && { say "等锁超过 $MAXW 秒，没跑"; exit 1; }
  sleep $POLL
done
waited=$(( $(date +%s) - start ))
printf '会话：任务一（模型训练）\n在跑：%s\n开始：%s\n预计：%s\n进程：%s（with-gpu-lock.sh，跑完自己放锁）\n' \
  "$WHAT" "$(date '+%Y-%m-%d %H:%M')" "$ETA" "$ME" > $L/owner.txt

release() {
  RC=$?
  if grep -q "^进程：$ME（" $L/owner.txt 2>/dev/null; then
    echo "放锁：$(date '+%Y-%m-%d %H:%M:%S')，退出码 $RC" >> $L/owner.txt
    cp $L/owner.txt "train/logs/$NAME-gpu-lock-owner.txt"
    rm -rf $L
    say "放锁（退出码 $RC），记录另存为 train/logs/$NAME-gpu-lock-owner.txt"
  else
    say "锁不是这个进程拿的，没动"
  fi
  say "放锁以后的进程：$(procs)"
}
trap release EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

say "拿到锁（等了约 $waited 秒）"
say "跑之前的进程：$(procs)"
"$@"
RC=$?
say "命令结束，退出码 $RC"
exit $RC
