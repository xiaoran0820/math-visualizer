#!/bin/sh
# 只删词表的第 ② 个数（docs/team/README.md 21:02 一节第 22 条）：原模型（手机上现在的三个文件）在校准输入
# （train/logs/prune/calib.jsonl，100 条）上整段喂入，每个位置算被删词的概率合计（tfcheck.swift --removed）。
# 要显卡（Metal，沙箱里开不了）：先拿锁（owner.txt 写任务一），插着电源、别合盖：
#   caffeinate -is sh train/prune/removed-run.sh
# 开跑前、跑完各和 docs/team/fingerprints/ 里最新的那份代码指纹逐个文件对一次，不同就停。
# 结果：train/logs/prune/removed-orig-v3.jsonl（每条一行）、removed-orig-v3.md（汇总表）。
set -u
cd "$(dirname "$0")/../.."
say() { echo "== $(date +%H:%M:%S) $*"; }
grep -q "任务一" train/logs/gpu.lock/owner.txt 2>/dev/null || { say "显卡锁不在任务一手里，停止"; exit 1; }
fp() {
  LF=$(ls -t docs/team/fingerprints/* | head -1)
  if grep -E '^[0-9a-f]{64}  ' "$LF" | shasum -a 256 -c --quiet > "train/logs/prune/removed-fp-$1.txt" 2>&1; then
    say "和 $LF 逐个相同（$1）"
  else
    say "和 $LF 不同（$1），停止："; head -20 "train/logs/prune/removed-fp-$1.txt"; return 1
  fi
}
fp before || exit 1
D=train/out/phone/c2-orig-v3
# 手机上现在的三个文件（和 C2 的基准一样）
for pair in model.gguf:20cb277f0967ace4 adapter.gguf:ddd33a449cd3c231 mmproj.gguf:5ddf560e34046fd9; do
  f=${pair%%:*}; want=${pair#*:}
  got=$(shasum -a 256 "$D/$f" | cut -c1-16)
  [ "$got" = "$want" ] || { say "$D/$f 的 sha256 是 $got，不是 $want，停止"; exit 1; }
done
say "模型文件对上：model $(echo 20cb277f0967ace4)、adapter ddd33a449cd3c231、mmproj 5ddf560e34046fd9"
OUT=train/logs/prune/removed-orig-v3
sh train/prune/tfcheck.sh "$D" train/logs/prune/calib.jsonl "$OUT.jsonl" --removed train/prune/keep-all-ascii.json > "$OUT.md" 2>&1
RC=$?
cat "$OUT.md"
fp after || RC=1
if pgrep -fl "tfcheck|llm-cli|ollama"; then say "还有上面这些进程"; else say "没有残留进程"; fi
say "跑完，退出码 $RC"
exit $RC
