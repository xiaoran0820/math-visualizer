#!/bin/sh
# 第五版衡量用到的代码、题集、模型文件的指纹（sha256）。开跑前、跑完各算一遍，逐行比较，确认“同一版代码”。
#   sh train/fingerprint.sh > train/logs/v5-code-fingerprint.txt
# 包括：public/lib/ 全部、src/ 全部、server.js、scripts/eval.js、eval/ 的题集和核对、eval/exam/（不含压缩核对另存的 ocr/prune-* 识别结果）、
# train/practice/verify.mjs、评测和衡量脚本、练习题文件；模型文件（第三版、第五版、手机原模型）；Ollama、Node 的版本。
set -eu
cd "$(dirname "$0")/.."
{
  find public/lib src -type f
  echo server.js scripts/eval.js
  echo eval/problems.js eval/holdout.js eval/fresh.js eval/exam.js eval/exam2.js eval/exam-sets.js eval/checks.js eval/bank-split.json
  find eval/exam -type f -not -path 'eval/exam/ocr/prune-*'
  echo train/practice/verify.mjs train/eval_model.sh train/make_model.sh train/cli_eval.mjs train/bank_eval.mjs train/paired.mjs train/v5-eval.sh train/after-v5.sh train/gen/util.js
  echo train/real/practice/problems.jsonl
} | tr ' ' '\n' | grep -v '^$' | grep -v '/\.DS_Store$' | LC_ALL=C sort | while read -r f; do shasum -a 256 "$f"; done
for f in train/out/shuxing-2b-v3/model.gguf train/out/shuxing-2b-v3/adapter.gguf train/out/shuxing-2b-v5/model.gguf train/out/shuxing-2b-v5/adapter.gguf \
         ios/iphone-install/models/qwen3.5-2b-q4_K_M/model.gguf ios/iphone-install/models/qwen3.5-2b-q4_K_M/mmproj.gguf; do
  if [ -f "$f" ]; then shasum -a 256 "$f"; else echo "（没有） $f"; fi
done
echo "ollama $(/Applications/Ollama.app/Contents/Resources/ollama --version 2>&1 | tail -1 | sed 's/.*version is //')"
echo "node $(node --version)"
