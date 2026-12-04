#!/bin/sh
# 编译并运行分词核对工具（和 App 共用 llama.xcframework 的 macOS 版本），用法见 tokcheck.swift
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
FW="$HERE/../../native/local-model/ios/Frameworks/llama.xcframework/macos-arm64_x86_64"
OUT="$HERE/build"
mkdir -p "$OUT"
if [ ! -x "$OUT/tokcheck" ] || [ "$HERE/tokcheck.swift" -nt "$OUT/tokcheck" ]; then
  xcrun swiftc -O -o "$OUT/tokcheck" -F "$FW" -framework llama -Xlinker -rpath -Xlinker "$FW" "$HERE/tokcheck.swift"
fi
exec "$OUT/tokcheck" "$@"
