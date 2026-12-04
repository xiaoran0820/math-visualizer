#!/bin/sh
# 作图 LoRA 的 A 改 8 位（aq8，省 6.1 MB）的真生成核对。C2 的敏感度扫描里它整段喂入一处没变，要真生成才能定级。
# leader 12-04 的信：排在任务二的开关对比后面跑，结果只当参考。
#   分析：开发集 19 + 练习题 153（items.mjs 的 practiceItems：C2 那 200 道去掉预留题 47 道）；
#   修正：输入取自基准的分析输出（check_more.mjs --base）；
#   基准和候选在这一次里都重跑（C2 以后 public/lib/pipeline.js、constraints.js 改过），贪心解码，逐字比，
#   按 C1 判级（judge.mjs --classes analyze,repair）。
# 要显卡（Metal，沙箱里开不了）；锁要已经在任务一手里，插着电源、别合盖：
#   caffeinate -is sh train/prune/aq8-run.sh > train/logs/prune/aq8-run.log 2>&1
# 文件夹（train/out/phone/，全用硬链接）：
#   aq8-orig-v3：原模型 + 16 位看图 + 第三版 adapter。和 C2 的 c2-orig-v3 是同样三个文件，换个名字，不覆盖 C2 的输出。
#   aq8-a8-v3：同上，只是 adapter 换成 adapter_variant.py --q8a 做的那份（sha256 开头 e3633ecdd160bd73，和 12-03 扫描用的相同）。
# 结果：train/logs/prune/analyze-{dev,practice}-aq8-*.jsonl、repair-aq8-*.jsonl，判定打在日志末尾。
set -u
cd "$(dirname "$0")/../.."
P=train/out/phone; O=aq8-orig-v3; B=aq8-a8-v3
say() { echo "== $(date +%H:%M:%S) $*"; }
grep -q "任务一" train/logs/gpu.lock/owner.txt 2>/dev/null || { say "显卡锁不在任务一手里，停止"; exit 1; }
train/.venv/bin/python -c "import mlx.core as mx; (mx.ones((2, 2)) @ mx.ones((2, 2))).tolist()" > /dev/null 2>&1 || { say "显卡建不了命令队列，停止"; exit 1; }
fp() {
  LF=$(ls -t docs/team/fingerprints/* | head -1)
  if grep -E '^[0-9a-f]{64}  ' "$LF" | shasum -a 256 -c --quiet > "train/logs/prune/aq8-fp-$1.txt" 2>&1; then
    say "和 $LF 逐个相同（$1）"
  else
    say "和 $LF 不同（$1），停止："; head -20 "train/logs/prune/aq8-fp-$1.txt"; return 1
  fi
}
fp before || exit 1
mkdir -p $P/$O $P/$B
ln -f $P/orig/model.gguf $P/$O/model.gguf; ln -f $P/orig/mmproj.gguf $P/$O/mmproj.gguf; ln -f train/out/shuxing-2b-v3/adapter.gguf $P/$O/adapter.gguf
ln -f $P/orig/model.gguf $P/$B/model.gguf; ln -f $P/orig/mmproj.gguf $P/$B/mmproj.gguf
for pair in $O/model.gguf:20cb277f0967ace4 $O/mmproj.gguf:5ddf560e34046fd9 $O/adapter.gguf:ddd33a449cd3c231 \
            $B/model.gguf:20cb277f0967ace4 $B/mmproj.gguf:5ddf560e34046fd9 $B/adapter.gguf:e3633ecdd160bd73; do
  f=${pair%%:*}; want=${pair#*:}
  got=$(shasum -a 256 "$P/$f" | cut -c1-16)
  [ "$got" = "$want" ] || { say "$P/$f 的 sha256 是 $got，不是 $want，停止"; exit 1; }
done
say "模型文件对上：基准 $O、候选 $B，只有 adapter 不同"
RC=0
say "分析（基准、候选都重跑）"
for d in $O $B; do for s in dev practice; do node train/prune/compare_analyze.mjs $P $d $s || RC=1; done; done
say "修正（输入取自基准的分析输出）"
for d in $O $B; do node train/prune/check_more.mjs $P $d repair --base $O || RC=1; done
say "判定"
node train/prune/judge.mjs $O $B --classes analyze,repair || RC=1
fp after || RC=1
if pgrep -fl "llm-cli|tfcheck" | grep -v pgrep; then say "还有上面这些进程"; else say "没有残留进程"; fi
say "跑完，退出码 $RC"
exit $RC
