#!/bin/sh
# 下载包的无损压缩能省多少（只减下载体积，装好以后的体积不变；压缩前后逐字节相同，所以输出一定不变）。
#   sh train/prune/pack_sizes.sh <文件…>
# deflate（zip / .ipa 用的，gzip -9）、lzfse（苹果自带，compression_tool）、lzma（xz，Python 自带，预设 6）。只算大小，不留压缩文件。
set -u
for f in "$@"; do
  s=$(stat -f %z "$f")
  g=$(gzip -9 -c "$f" | wc -c | tr -d ' ')
  l=$(compression_tool -encode -a lzfse -i "$f" -o /dev/stdout 2>/dev/null | wc -c | tr -d ' ')
  x=$("$(dirname "$0")/../.venv/bin/python" -c "import lzma,sys;c=lzma.LZMACompressor(preset=6);n=0
with open(sys.argv[1],'rb') as h:
  while True:
    b=h.read(1<<24)
    if not b: break
    n+=len(c.compress(b))
n+=len(c.flush());print(n)" "$f")
  awk -v f="$f" -v s="$s" -v g="$g" -v l="$l" -v x="$x" 'BEGIN{printf "%s：%.1f MB；deflate %.1f MB（%.1f%%），lzfse %.1f MB（%.1f%%），lzma %.1f MB（%.1f%%）\n", f, s/1e6, g/1e6, 100*g/s, l/1e6, 100*l/s, x/1e6, 100*x/s}'
done
