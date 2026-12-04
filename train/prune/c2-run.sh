#!/bin/sh
# C2 的显卡部分（轮到任务一 C2 时跑，先问 leader、拿锁；别合上电脑盖子）：
#   sh train/prune/c2-run.sh <v3|v5> [scan|verify|all] > train/logs/prune/c2-run.log 2>&1
# all：先 verify（决定能不能用的那部分），再 scan。连跑几个小时，命令前面加 caffeinate -is（leader 19:35 第 15 条）。
# <v3|v5>：手机最后用的作图 LoRA。第五版衡量（2026-12-03）的结论是第三版，所以正式跑 v3。核对输入、判定见 eval/LOG.md 12-03 的 C1。
# scan：敏感度扫描（scan.mjs：每组张量单独降一档，整段喂入比第一名和 KL；不和核对输入重叠的校准输入）。
# verify：“只删词表”（vpa，看图部分保持 16 位）的甲级核对，真生成、贪心解码，和原模型逐字比较：
#   分析（开发集 19 + 练习题 200，带选定的 adapter）、修正（原模型分析输出里出错/没满足条件的）、解题思路 35、翻译 38、
#   识别（生成图 150 张、过去问两组 131 题只看汇总）。
# 文件夹（train/out/phone/，全用硬链接，不要用软链接）：
#   c2-orig-<v>：原模型 + 16 位看图 + 选定的 adapter；c2-vpa-<v>：只删词表 + 16 位看图 + 选定的 adapter。
#   用单独的文件夹，输出都按文件夹名存（analyze-*-c2-orig-v3.jsonl、prune-c2-orig-v3-t0 等），不覆盖 12-01 和 C0 的记录。
#   引擎的系统提示缓存按文件夹名 + 文件大小 + 修改时间 + adapter 区分，不同文件夹不会串。
# 基准和候选在这一次里都重跑，不沿用旧输出（2026-12-03 改）：解冻以后 public/lib/ 会改，旧输出和新输出不是同一版代码。
#   开跑前、跑完各存一份代码指纹（train/fingerprint.sh），不一样就说明这次核对不成立。
set -u
cd "$(dirname "$0")/../.."
V=${1:-}; MODE=${2:-all}
P=train/out/phone
[ "$V" = v3 ] || [ "$V" = v5 ] || { echo "用法：sh train/prune/c2-run.sh <v3|v5> [scan|verify|all]"; exit 2; }
[ -f train/logs/gpu.lock/owner.txt ] || { echo "还没拿显卡锁，停止"; exit 1; }
train/.venv/bin/python -c "import mlx.core as mx; (mx.ones((2, 2)) @ mx.ones((2, 2))).tolist()" > /dev/null 2>&1 || { echo "显卡建不了命令队列，停止"; exit 1; }
say() { echo "== $(date +%H:%M) $*"; }
# leader 关窗口时在 docs/team/fingerprints/ 留一份代码指纹（README 18:40 第 13 条、18:50 那节）。开跑前、跑完各对一次：
# 取最新的一份，把里面每一行“哈希  路径”拿现在的文件重算；有一个不同就停（说明窗口关着时有文件变了，先报 leader）。
leaderfp() {
  FPD=${C2_FPDIR:-docs/team/fingerprints}  # 只在试这个函数时换目录
  LF=$(ls -t "$FPD"/* 2>/dev/null | head -1)
  [ -n "$LF" ] || { say "$FPD/ 里还没有 leader 的指纹，停止"; exit 1; }
  N=$(grep -cE '^[0-9a-f]{64}  ' "$LF")
  [ "$N" -gt 0 ] || { say "$LF 里没有“哈希  路径”格式的行，停止，先问 leader 格式"; exit 1; }
  if grep -E '^[0-9a-f]{64}  ' "$LF" | shasum -a 256 -c --quiet > train/logs/prune/c2-$V-vs-leader-$1.txt 2>&1; then
    say "和 leader 的指纹（$LF，$N 个文件）逐个相同（$1）"
  else
    say "和 leader 的指纹（$LF）不同（$1），停止："; head -20 train/logs/prune/c2-$V-vs-leader-$1.txt; exit 1
  fi
}
leaderfp before

AD=train/out/shuxing-2b-$V/adapter.gguf
[ -s $AD ] || { echo "没有 $AD"; exit 1; }
O=c2-orig-$V; B=c2-vpa-$V
mkdir -p $P/$O $P/$B
ln -f $P/orig/model.gguf $P/$O/model.gguf; ln -f $P/orig/mmproj.gguf $P/$O/mmproj.gguf; ln -f $AD $P/$O/adapter.gguf
ln -f $P/vpa/model.gguf $P/$B/model.gguf;  ln -f $P/orig/mmproj.gguf $P/$B/mmproj.gguf; ln -f $AD $P/$B/adapter.gguf
say "基准 $O，只删词表 $B（作图 LoRA：$V，$AD）"

if [ "$MODE" != scan ]; then
  sh train/fingerprint.sh > train/logs/prune/c2-$V-fingerprint-before.txt 2>&1
  say "甲级核对：分析（基准、候选都重跑）"
  for d in $O $B; do for s in dev practice; do node train/prune/compare_analyze.mjs $P $d $s; done; done
  say "甲级核对：修正、解题思路、翻译"
  for d in $O $B; do
    node train/prune/check_more.mjs $P $d repair --base $O
    node train/prune/check_more.mjs $P $d solve
    node train/prune/check_more.mjs $P $d translate --base $O
  done
  say "甲级核对：识别（生成图 150 张、过去问两组）"
  for d in $O $B; do
    node train/ocr/eval_ocr.mjs $P $d test --name prune-$d-t0 --temperature 0
    for s in exam exam2; do node train/ocr/eval_ocr.mjs $P $d $s --name prune-$d-t0 --temperature 0; done
  done
  say "判定"
  node train/prune/judge.mjs $O $B
  sh train/fingerprint.sh > train/logs/prune/c2-$V-fingerprint-after.txt 2>&1
  if diff -q train/logs/prune/c2-$V-fingerprint-before.txt train/logs/prune/c2-$V-fingerprint-after.txt > /dev/null; then
    say "代码指纹前后相同：基准和候选是同一版代码"
  else
    say "代码指纹前后不同，这次核对不成立："; diff train/logs/prune/c2-$V-fingerprint-before.txt train/logs/prune/c2-$V-fingerprint-after.txt | head -20
  fi
fi

if [ "$MODE" != verify ]; then
  say "敏感度扫描"
  node train/prune/scan.mjs $P/$B --tag $V
fi
leaderfp after
say "跑完"
pgrep -fl "ollama serve|llm-cli|tfcheck" || echo "没有残留进程"
