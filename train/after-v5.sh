#!/bin/sh
# 第五版：训练作图 LoRA，转换，衡量（在 train/ 目录下运行；每一步结束在标准输出打一行，供进度提醒用）。
#   sh after-v5.sh --train-only > logs/after-v5.progress 2>&1     # 只训练、转换
#   sh after-v5.sh --eval-only >> logs/after-v5.progress 2>&1     # 已经训练、转换好，只跑衡量
#   sh after-v5.sh > logs/after-v5.progress 2>&1                  # 整条链
# 1. 训练（logs/2b-v5.log）→ out/shuxing-2b-v5/（adapter.gguf + 合并后的 model.gguf）、out/models-cli/qwen3.5-2b-v5/（手机引擎用）
# 2. 衡量：v5-eval.sh。办法 2026-12-01 17:03 已经在 eval/LOG.md 里定好（第三版和第五版用同一版代码、交替着跑），
#    这个文件只负责调用，不在这里改办法。
# 开始前先拿显卡锁（docs/team/README.md 规则 2）：mkdir logs/gpu.lock 并写 owner.txt；整条链跑完再放。
# 跑的时候别合上电脑盖子（2026-11-15：合盖后显卡满载过热，系统强制睡眠）。
# 评测日志里有逐题结果，不要读；各测试集只看汇总。
set -u
T=$(cd "$(dirname "$0")" && pwd)
cd "$T"
say() { echo "$(date +%H:%M) $*"; }
BASE=$T/../ios/iphone-install/models/qwen3.5-2b-q4_K_M
D=out/models-cli/qwen3.5-2b-v5
MODE=${1:-all}

[ -f logs/gpu.lock/owner.txt ] || { say "还没拿显卡锁（logs/gpu.lock/owner.txt 不存在），停止"; exit 1; }
# 先确认显卡能用：2026-11-13 模拟器占满了全系统的显卡命令队列（约 2048 个），训练和评测都加载不了模型。
.venv/bin/python -c "import mlx.core as mx; (mx.ones((2, 2)) @ mx.ones((2, 2))).tolist()" > /dev/null 2>&1 || {
  say "显卡建不了命令队列，停止（看是不是模拟器等程序占满了：ioreg -r -c AGXDeviceUserClient -l | grep CommandQueueCount）"; exit 1; }

if [ "$MODE" != "--eval-only" ]; then
  # 不覆盖已有的训练结果
  [ -e adapters/2b-v5/adapters.safetensors ] && { say "adapters/2b-v5 里已经有训练结果，不覆盖，停止"; exit 1; }
  say "开始训练作图（第五版）"
  { echo "开始 $(date +%T)"; caffeinate -i .venv/bin/python train_lora.py -c lora-2b-v5.yaml; echo "训练结束，退出码 $?"; echo "结束 $(date +%T)"; } > logs/2b-v5.log 2>&1
  grep -q "退出码 0" logs/2b-v5.log || { say "作图训练失败，停止（见 logs/2b-v5.log）"; exit 1; }
  say "作图训练结束：验证损失 $(sed 's/\x1b\[[0-9;]*m//g' logs/2b-v5.log | awk '$2=="val"{printf "%s→", $3}')"
  sh make_model.sh adapters/2b-v5 shuxing-2b-v5 > logs/make-2b-v5.log 2>&1 || { say "作图模型转换失败，见 logs/make-2b-v5.log"; exit 1; }
  # make_model.sh 里量化那一步失败不会改变退出码，所以再看一眼两个文件是不是真的在
  [ -s out/shuxing-2b-v5/model.gguf ] && [ -s out/shuxing-2b-v5/adapter.gguf ] || { say "作图模型转换失败（文件不全），见 logs/make-2b-v5.log"; exit 1; }
  # 手机引擎用的文件夹：原模型 + 第五版的 adapter.gguf。用硬链接，不用软链接
  # （引擎的系统提示缓存按链接本身的大小和修改时间算，软链接换了目标可能恢复出旧结果，见 eval/LOG.md 2026-12-01 22:15）。
  mkdir -p "$D"
  for f in model.gguf mmproj.gguf; do [ -e "$D/$f" ] || ln "$BASE/$f" "$D/$f"; done
  ln -f "$T/out/shuxing-2b-v5/adapter.gguf" "$D/adapter.gguf"
  say "作图模型做好了：$(ls -la out/shuxing-2b-v5 | awk '/gguf/ {printf "%s %.0f MB  ", $NF, $5/1048576}')"
fi

if [ "$MODE" != "--train-only" ]; then
  [ -f v5-eval.sh ] || { say "v5-eval.sh 还没写好，衡量没有开始"; exit 1; }
  sh v5-eval.sh
fi
