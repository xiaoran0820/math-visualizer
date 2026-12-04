#!/bin/zsh
# 按步骤文件截原型的图：桌面、手机宽度，浅色、深色，立体图。
# 用法（在哪个目录下跑都行）：prototype/ui-motion/verify/run-all.sh <存图的文件夹，建议放在仓库外面>
# 第一次跑、或者改过 webkit-snapshot.swift 以后，会先编译一遍（要 Xcode 的命令行工具，约 1 分钟）。
# 量帧（measure-*.json、idle-d.json）和 App 改前的截图（before-*.json）不在这里跑，见同目录的 README.md。
out=${1:?用法：run-all.sh <存图的文件夹>}
out=${out:A}   # 先换成绝对路径，下面要换目录
cd "$(dirname "$0")"
# 工具放在单独的文件夹里：WKWebView 会在临时目录下按进程名建自己的缓存文件夹（$TMPDIR/webkit-snapshot/WebKit），
# 工具本身要是也放在 $TMPDIR/webkit-snapshot，两者撞名，编译会失败
bin=${TMPDIR:-/tmp}/ui-motion-verify/webkit-snapshot
mkdir -p ${bin:h}
if [[ ! -f $bin || webkit-snapshot.swift -nt $bin ]]; then
  echo "编译截图工具 → $bin"
  swiftc -O -parse-as-library webkit-snapshot.swift -o $bin || exit 1
fi
for spec in "desktop light" "mobile light" "dark dark" "darkm dark" "cube3d-d light" "cube3d-m light"; do
  set -- ${=spec}
  echo "===== $1（$2）"
  $bin steps/$1.json $out/$1 $2 2>&1 | grep -v "^js → settled$"
done
