// 连续量（参数值、视角）用的两种运动：
// 1. 临界阻尼弹簧：从当前位置和速度出发走向目标，不越过目标（参数越过目标会短暂显示一个步骤没说的情况，
//    例如 a 从 −0.5 调到 1 时冲过头，图会先变成 a > 1 的样子）。中途换目标时位置、速度都接着用，不跳。
// 2. 指数衰减的惯性：松手时的速度每过 τ 秒剩 1/e，用于立体图甩动后的继续旋转。
// 都按真实经过的时间算（不是按帧数），所以 60 Hz、120 Hz 屏幕上快慢一样。

// 临界阻尼弹簧的精确解（每帧用解析式推进，帧间隔不稳也不会发散）：
//   x(t) = (x0 + (v0 + ω·x0)·t)·e^(−ωt)，   v(t) = (v0 − ω·t·(v0 + ω·x0))·e^(−ωt)     （x 是离目标的偏差）
// 偏差降到 2% 需要 ω·t ≈ 5.83，所以 ω = 5.83 / 稳定时间。
export const omegaFor = (settleMs) => 5.83 / (settleMs / 1000);

export class Spring {
  constructor({ value = 0, settleMs = 400, onUpdate = () => {}, onRest = () => {} } = {}) {
    this.x = value;
    this.v = 0;
    this.target = value;
    this.omega = omegaFor(settleMs);
    this.onUpdate = onUpdate;
    this.onRest = onRest;
    this.raf = 0;
    this.last = 0;
    this.span = 1; // 用来判断“停下”的尺度（滑块范围）
  }

  // 直接到位（减少动态效果、或用户自己拖了滑块）
  jump(value) {
    this.stop();
    this.x = this.target = value;
    this.v = 0;
    this.onUpdate(value);
    this.onRest(value);
  }

  to(target) {
    this.target = target;
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame((t) => this.tick(t));
    }
  }

  tick(now) {
    const dt = Math.min(0.064, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const w = this.omega;
    const x0 = this.x - this.target;
    const v0 = this.v;
    const e = Math.exp(-w * dt);
    const c = v0 + w * x0;
    const x = (x0 + c * dt) * e;
    this.v = (v0 - w * dt * c) * e;
    this.x = this.target + x;
    const eps = 1e-4 * this.span;
    if (Math.abs(x) < eps && Math.abs(this.v) < eps * 10) {
      this.x = this.target;
      this.v = 0;
      this.raf = 0;
      this.onUpdate(this.x);
      this.onRest(this.x);
      return;
    }
    this.onUpdate(this.x);
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  get moving() { return !!this.raf; }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.v = 0;
  }
}

// 指数衰减：v(t) = v0·e^(−t/τ)；总共还会走 v0·τ。返回 stop()。
export function coast({ vx, vy, tauMs = 200, minSpeed = 20, onMove, onEnd }) {
  let raf = 0;
  let last = performance.now();
  const tau = tauMs / 1000;
  const step = (now) => {
    const dt = Math.min(0.064, Math.max(0, (now - last) / 1000));
    last = now;
    const k = Math.exp(-dt / tau);
    // 这一帧走过的距离 = ∫v dt = v·τ·(1 − e^(−dt/τ))
    const dx = vx * tau * (1 - k), dy = vy * tau * (1 - k);
    vx *= k;
    vy *= k;
    onMove(dx, dy);
    if (Math.hypot(vx, vy) < minSpeed) { raf = 0; onEnd?.(); return; }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return {
    stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; onEnd?.(); } },
    get active() { return !!raf; },
  };
}
