#!/bin/sh
# 编译并运行 tfcheck.swift（和 App 共用 llama.xcframework 的 macOS 版本），用法见 tfcheck.swift 开头
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
FW="$HERE/../../native/local-model/ios/Frameworks/llama.xcframework/macos-arm64_x86_64"
OUT="$HERE/build"
mkdir -p "$OUT"
if [ ! -x "$OUT/tfcheck" ] || [ "$HERE/tfcheck.swift" -nt "$OUT/tfcheck" ]; then
  xcrun swiftc -O -o "$OUT/tfcheck" -F "$FW" -framework llama -Xlinker -rpath -Xlinker "$FW" "$HERE/tfcheck.swift"
fi
exec "$OUT/tfcheck" "$@"
