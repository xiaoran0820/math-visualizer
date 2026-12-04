#!/usr/bin/env python3
"""把连拍的图拼成动图。

连拍（步骤文件里的 "film"）存下 <名字>-000.png、<名字>-001.png……，每张截完的时刻记在 <名字>.times.txt。
这里按真实时刻排：每一拍取那一刻之前最近的一张，所以动图的快慢和页面里一样（连拍是实速拍的，没有慢放）。

用法（要 Pillow）：
  python3 make-gif.py <连拍的文件夹> <名字> <输出.gif> [--fps 30] [--scale 0.5] [--start 毫秒] [--end 毫秒] [--hold 毫秒]

  --scale 0.5：2 倍屏截的图缩成 1 倍（375 宽），文件小一些
  --start / --end：只要这一段（从连拍开始算的毫秒）
  --hold：最后一帧多停多久，看清停好的样子
"""
import argparse
import os

from PIL import Image


def main():
    p = argparse.ArgumentParser()
    p.add_argument('dir')
    p.add_argument('name')
    p.add_argument('out')
    p.add_argument('--fps', type=float, default=30)
    p.add_argument('--scale', type=float, default=0.5)
    p.add_argument('--start', type=float, default=0)
    p.add_argument('--end', type=float, default=None)
    p.add_argument('--hold', type=float, default=1500)
    a = p.parse_args()

    times = []  # (帧号, 截完的时刻 ms)
    for line in open(os.path.join(a.dir, a.name + '.times.txt'), encoding='utf-8'):
        if line.startswith('#') or not line.strip():
            continue
        i, _t0, t1 = line.split()
        times.append((int(i), float(t1)))
    end = a.end if a.end is not None else times[-1][1]
    step = 1000 / a.fps

    picks, t, j = [], a.start, 0
    while t <= end:
        while j + 1 < len(times) and times[j + 1][1] <= t:
            j += 1
        picks.append(times[j][0])
        t += step

    frames = []
    for idx in picks:
        im = Image.open(os.path.join(a.dir, f'{a.name}-{idx:03d}.png')).convert('RGB')
        if a.scale != 1:
            im = im.resize((round(im.width * a.scale), round(im.height * a.scale)), Image.LANCZOS)
        frames.append(im)

    # 所有帧共用一份调色板（从均匀取的 24 帧里算），颜色不会一帧一帧地跳；不抖动，界面的平色块保持干净
    sample = sorted(set(range(0, len(frames), max(1, len(frames) // 24))) | {len(frames) - 1})
    w, h = frames[0].size
    strip = Image.new('RGB', (w, h * len(sample)))
    for k, s in enumerate(sample):
        strip.paste(frames[s], (0, k * h))
    pal = strip.quantize(colors=255, method=Image.Quantize.MEDIANCUT)
    out = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]

    # GIF 的时长以 10 ms 为单位：按累计时刻取整，总时长不会越走越偏
    durs = [round((k + 1) * step / 10) * 10 - round(k * step / 10) * 10 for k in range(len(out))]
    durs[-1] += round(a.hold / 10) * 10
    out[0].save(a.out, save_all=True, append_images=out[1:], duration=durs, loop=0, disposal=1)

    size = os.path.getsize(a.out)
    print(f'{a.out}：{len(out)} 拍（{a.fps:g} 帧/秒），{w}×{h}，共 {sum(durs) / 1000:.2f} s，{size / 1e6:.2f} MB')


if __name__ == '__main__':
    main()
