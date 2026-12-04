// 原型的图形层。作图仍用 App 的 render2d / render3d（只读引用，不改），在上面加三件事：
//   1. 按作图顺序出现：每个对象按命令的先后依次出现（点由小变大、直线从第一个点长到第二个点、
//      函数图像从左往右展开、填充和记号淡入、标签最后淡入）；
//   2. 聚焦：把一段文字说到的对象保持清楚，其余调淡（只改透明度）；
//   3. 临时描线：文字说到、但图里没有单独对象的东西（多边形的一条边、△ADC、∠AEF），画在叠加层上。
// App 的 render2d 现在不告诉外面“哪个对象画成了哪几个元素”。原型不改引擎，用两个只在本次作图期间
// 生效的钩子拿到这个对应（见 withElementMap）；以后改 App 时应改成 render2d 直接给出（见 docs/ui-motion.md）。
/* global JXG */
import { render2d } from '../../public/lib/render2d.js';
import { render3d } from '../../public/lib/render3d.js';
import { motion, clamp } from './tokens.js';
import { coast } from './spring.js';
import * as meter from './meter.js';

const NS = 'http://www.w3.org/2000/svg';
let clipId = 0;

export function drawFigure(container, scene, opts = {}) {
  if (scene.mode === '3d') return new Fig3d(container, scene, render3d(container, scene, opts));
  const map = new Map();
  const view = withElementMap(map, scene, () => render2d(container, scene, opts));
  return new Fig2d(container, scene, view, map);
}

// render2d 按“填充 → 线 → 角 → 点 → 文字”的顺序给每个对象调用 board.create。
// 钩子一：把 scene.objects 暂时换成代理，render2d 读到哪个对象的属性，就记下“现在在画它”；
// 钩子二：包住这一次新建的画板的 create，最外层的每次调用都记到“现在在画的对象”名下。
// 坐标轴原点的“O”是在画对象之前单独建的（cssClass 为 jxg-axisname），跳过。
function withElementMap(map, scene, fn) {
  let current = null;
  let recording = true;
  const objects = scene.objects;
  scene.objects = objects.map((o) => new Proxy(o, { get(t, k, r) { if (recording) current = t.name; return Reflect.get(t, k, r); } }));
  const init = JXG.JSXGraph.initBoard;
  let board = null;
  JXG.JSXGraph.initBoard = function patchedInit(...args) {
    board = init.apply(this, args);
    const create = board.create;
    let depth = 0;
    board.create = function patchedCreate(type, parents, attrs) {
      const outer = depth === 0;
      depth += 1;
      try {
        const el = create.call(this, type, parents, attrs);
        if (recording && outer && current && !(attrs && attrs.cssClass === 'jxg-axisname')) {
          if (!map.has(current)) map.set(current, []);
          map.get(current).push(el);
        }
        return el;
      } finally {
        depth -= 1;
      }
    };
    return board;
  };
  try {
    return fn();
  } finally {
    recording = false;
    JXG.JSXGraph.initBoard = init;
    scene.objects = objects;
    if (board) delete board.create; // 恢复成原型链上的 create
  }
}

function controller(anims, extra = {}) {
  const done = Promise.all(anims.map((a) => a.finished.catch(() => {})));
  return {
    finished: done,
    finish() { for (const a of anims) { try { a.finish(); } catch { /* 已结束 */ } } extra.finish?.(); },
    get running() { return anims.some((a) => a.playState === 'running' || a.playState === 'pending'); },
  };
}

// ======================= 二维 =======================
class Fig2d {
  constructor(container, scene, view, map) {
    this.mode = '2d';
    this.container = container;
    this.scene = scene;
    this.view = view;
    this.board = view.board;
    this.map = map;
    this.host = container.querySelector('.board2d');
    this.fades = new Map();
    this.overlay = new Overlay(this);
    this.board.on('update', () => this.overlay.place());
  }

  // 按场景里的先后（= 作图命令的先后）排好的对象名
  names() { return this.scene.objects.map((o) => o.name).filter((n) => this.map.has(n)); }
  has(name) { return this.map.has(name); }
  objectOf(name) { return this.scene.byName.get(name) || this.scene.objects.find((o) => o.name === name); }

  nodesOf(name) {
    const out = [];
    for (const el of this.map.get(name) || []) {
      if (el.rendNode) out.push(el.rendNode);
      if (el.label?.rendNode) out.push(el.label.rendNode);
    }
    return out;
  }

  screen(name) {
    const v = this.scene.values[name];
    if (!v || v.T !== 'point' || !Number.isFinite(v.x) || !Number.isFinite(v.y)) return null;
    const b = this.board;
    return { x: b.origin.scrCoords[1] + v.x * b.unitX, y: b.origin.scrCoords[2] - v.y * b.unitY };
  }

  // ---------- 按作图顺序出现 ----------
  // order：要出现的对象（按先后）；total：整段的时长上限（默认 --m-sequence）；
  // 每个对象 --m-enter，相邻两个错开 (total − enter) / (n − 1)，限制在 --m-stagger-min～max（30～90 ms：对象少时不拖、多时不挤成一团）
  construct(order, { total } = {}) {
    const anims = [];
    if (!order.length) return controller(anims);
    if (motion.reduce) {
      // 减少动态效果：整张图一起淡入，不分先后、不位移、不缩放
      for (const name of order) for (const n of this.nodesOf(name)) anims.push(n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: motion.ms('quick'), easing: 'linear', fill: 'backwards' }));
      return controller(anims);
    }
    const per = motion.ms('enter');
    const budget = total ?? motion.ms('sequence');
    const stagger = order.length > 1 ? clamp((budget - per) / (order.length - 1), motion.ms('stagger-min'), motion.ms('stagger-max')) : 0;
    order.forEach((name, i) => {
      (this.map.get(name) || []).forEach((el, j) => anims.push(...this.enter(name, el, j, i * stagger, per)));
    });
    return controller(anims);
  }

  enter(name, el, j, delay, per) {
    const out = [];
    const node = el.rendNode;
    if (!node) return out;
    const o = this.objectOf(name);
    const std = motion.ease('standard');
    const path = motion.ease('path');
    const opt = (duration, d = delay, easing = std) => ({ duration, delay: d, easing, fill: 'backwards' });
    if (el.elType === 'point') {
      // 点：从 0.3 倍大小长到原大小（以点的中心为原点）
      node.style.transformBox = 'fill-box';
      node.style.transformOrigin = 'center';
      out.push(node.animate([{ opacity: 0, transform: 'scale(0.3)' }, { opacity: 1, transform: 'scale(1)' }], opt(per)));
    } else if (el.elType === 'text') {
      // 对象的标签、文字框：对象画到一半时淡入，从下面 --m-rise 处落定
      out.push(node.animate([{ opacity: 0, transform: `translateY(${motion.rise}px)` }, { opacity: 1, transform: 'none' }], opt(per * 0.6, delay + (j ? per * 0.5 : 0))));
    } else if (j > 0) {
      // 同一对象的附属记号（向量箭头、等长记号）：线画到七成时淡入
      out.push(node.animate([{ opacity: 0 }, { opacity: 1 }], opt(per * 0.6, delay + per * 0.7)));
    } else if (o?.kind === 'line' && !node.getAttribute('stroke-dasharray')) {
      out.push(this.grow(node, delay, per, path));
    } else if (['function', 'curve', 'implicit', 'polyline'].includes(o?.kind)) {
      out.push(this.wipe(node, delay, per * 1.6, path));
    } else if (o?.kind === 'circle' || o?.kind === 'arc') {
      const v = this.scene.values[name];
      const b = this.board;
      if (v && v.c) {
        node.style.transformBox = 'view-box';
        node.style.transformOrigin = `${b.origin.scrCoords[1] + v.c.x * b.unitX}px ${b.origin.scrCoords[2] - v.c.y * b.unitY}px`;
      }
      out.push(node.animate([{ opacity: 0, transform: 'scale(0.86)' }, { opacity: 1, transform: 'scale(1)' }], opt(per)));
    } else {
      // 填充（多边形、扇形、区域）、角的记号、虚线：只淡入
      out.push(node.animate([{ opacity: 0 }, { opacity: 1 }], opt(per)));
    }
    if (el.label?.rendNode) {
      out.push(el.label.rendNode.animate([{ opacity: 0, transform: `translateY(${motion.rise}px)` }, { opacity: 1, transform: 'none' }], opt(per * 0.6, delay + per * 0.5)));
    }
    return out;
  }

  // 直线、线段：以第一个点为原点，沿线的方向从 0 拉长到 1（只用 transform）
  grow(node, delay, dur, easing) {
    let L = 0;
    try { L = node.getTotalLength(); } catch { L = 0; }
    if (!(L > 1)) return node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur, delay, easing, fill: 'backwards' });
    const a = node.getPointAtLength(0);
    const b = node.getPointAtLength(L);
    const th = Math.atan2(b.y - a.y, b.x - a.x);
    node.style.transformBox = 'view-box';
    node.style.transformOrigin = `${a.x}px ${a.y}px`;
    const R = `rotate(${th}rad)`, Rm = `rotate(${-th}rad)`;
    return node.animate([
      { transform: `${R} scaleX(0.001) ${Rm}`, opacity: 0 },
      { opacity: 1, offset: 0.12 },
      { transform: `${R} scaleX(1) ${Rm}`, opacity: 1 },
    ], { duration: dur, delay, easing, fill: 'backwards' });
  }

  // 函数、曲线：用一个裁剪矩形从左往右展开（动的是矩形的 transform）
  wipe(node, delay, dur, easing) {
    const svg = node.ownerSVGElement;
    let bb = null;
    try { bb = node.getBBox(); } catch { bb = null; }
    if (!svg || !bb || !(bb.width > 0)) return node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur, delay, easing, fill: 'backwards' });
    const id = `mv-wipe-${++clipId}`;
    const pad = 8;
    const cp = document.createElementNS(NS, 'clipPath');
    cp.setAttribute('id', id);
    cp.setAttribute('clipPathUnits', 'userSpaceOnUse');
    const rect = document.createElementNS(NS, 'rect');
    rect.setAttribute('x', bb.x - pad);
    rect.setAttribute('y', bb.y - pad);
    rect.setAttribute('width', bb.width + pad * 2);
    rect.setAttribute('height', bb.height + pad * 2);
    rect.style.transformBox = 'fill-box';
    rect.style.transformOrigin = 'left center';
    cp.appendChild(rect);
    (svg.querySelector('defs') || svg).appendChild(cp);
    node.setAttribute('clip-path', `url(#${id})`);
    const a = rect.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: dur, delay, easing, fill: 'backwards' });
    const cleanup = () => { node.removeAttribute('clip-path'); cp.remove(); };
    a.finished.then(cleanup, cleanup);
    return a;
  }

  // ---------- 聚焦 ----------
  // refs 来自 refs.js；dim=false 时不调淡其它对象，只在叠加层上描出说到的东西（逐条核对、标出不满足的条件）
  // exit：上一次的描线退场用多久，见 Overlay.set。不给时按「换焦点」处理：焦点从一处换到另一处，
  //   旧的描线用进入时长的三分之一（≈ 83 ms）线性退掉，新的照常 250 ms 淡入——旧的先退、新的再出来，两拨不叠着。
  //   先慢后快的 150 ms 退场会让旧的在头 70～100 ms 里比新的还亮（12-03 连拍里往回滚步骤时看到的）。
  //   只是清掉焦点（unfocus，没有新的要出来）时仍用 --m-quick 和离开的缓动。
  focus(refs, { tone = 'accent', dim = true, exit } = {}) {
    const keep = refs?.names || new Set();
    const to = dim ? motion.dim : 1;
    const dur = motion.reduce ? motion.ms('quick') : motion.ms('enter');
    const jobs = [];
    for (const name of this.map.keys()) {
      const on = !dim || keep.has(name);
      for (const n of this.nodesOf(name)) jobs.push([n, on ? 1 : to]);
    }
    this.fadeAll(jobs, dur);
    this.overlay.set(refs, tone, { all: !dim, exit: exit ?? motion.ms('enter') / 3 });
  }

  unfocus({ exit } = {}) {
    const jobs = [];
    for (const name of this.map.keys()) for (const n of this.nodesOf(name)) jobs.push([n, 1]);
    this.fadeAll(jobs, motion.ms('quick'));
    this.overlay.set(null, 'accent', { exit });
  }

  // 一批节点各自从当前的透明度（包括还没做完的上一次）接着变，不跳。
  // 先把要读的当前透明度一起读完，再一起取消旧动画、建新动画：读一个改一个地交替，
  // 每取消一次样式就作废，下一次读又要重算一遍样式（一张图几十个节点就是几十遍）
  fadeAll(jobs, dur) {
    const from = jobs.map(([n]) => (this.fades.has(n) ? Number(getComputedStyle(n).opacity) : 1));
    jobs.forEach(([n, to], i) => this.fade(n, from[i], to, dur));
  }

  fade(node, from, to, dur) {
    const prev = this.fades.get(node);
    if (prev) prev.cancel();
    if (Math.abs(from - to) < 0.005) {
      if (to < 1) this.fades.set(node, node.animate([{ opacity: to }, { opacity: to }], { duration: 1, fill: 'forwards' }));
      else this.fades.delete(node);
      return;
    }
    const a = node.animate([{ opacity: from }, { opacity: to }], { duration: dur, easing: motion.ease('standard'), fill: 'forwards' });
    this.fades.set(node, a);
    if (to === 1) a.finished.then(() => { if (this.fades.get(node) === a) { a.cancel(); this.fades.delete(node); } }, () => {});
  }

  // 修正：把自由点从当前位置移到新位置（其余对象由场景重算，跟着动）
  movePoints(moves, { dur, onFrame } = {}) {
    if (!(dur > 0)) {
      // 减少动态效果：直接到位，不等下一帧
      for (const m of moves) this.scene.state[m.name] = { x: m.to.x, y: m.to.y };
      this.view.update();
      onFrame?.();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const t0 = performance.now();
      const ease = cubicFromCss(motion.ease('path'));
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur);
        const e = ease(p);
        for (const m of moves) this.scene.state[m.name] = { x: m.from.x + (m.to.x - m.from.x) * e, y: m.from.y + (m.to.y - m.from.y) * e };
        this.view.update();
        onFrame?.();
        if (p < 1) requestAnimationFrame(step); else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  update() { this.view.update(); }
  zoom(f) { this.view.zoom(f); }
  destroy() { this.fades.clear(); this.view.destroy(); }
}

// 叠加层上一条描线是哪一条：种类 + 颜色 + 说到的点。线段、三角形不分点的先后；角的顶点在中间，两边不分先后
function overlayKey(kind, pts, tone) {
  let p = pts;
  if (kind === 'seg' || kind === 'tri') p = [...pts].sort();
  else if (kind === 'angle') p = [pts[1], ...[pts[0], pts[2]].sort()];
  return `${kind}|${tone}|${p.join(',')}`;
}

// 叠加层：画在图上面的临时描线（不接收点击，图照常可以拖动）
class Overlay {
  constructor(fig) {
    this.fig = fig;
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'fig-overlay');
    this.svg.setAttribute('aria-hidden', 'true');
    fig.host.appendChild(this.svg);
    this.items = [];
  }

  // all：说到的线段、角全都描（不调淡其余对象时用）；否则只描图里没有单独对象的。
  // 前后两次都有、颜色也一样的描线原地留着，不退了再进：比如核对「DE ⊥ AC」接着核对「点 E 在直线 AC 上」，AC 一直亮着。
  // 只有上一次才有的退场，这一次才有的淡入。
  // exit：退场的时长，给了就线性退。不给就是 --m-quick、离开的缓动（先慢后快），只在清掉焦点时这样（见 Fig2d.focus）。
  //   逐条核对每条只有 1000 / 7 ≈ 143 ms，先慢后快的 150 ms 会让上一条在下一条的前一半里比新的还亮，
  //   看着图比列表慢半条（12-03 实速连拍逐帧看到的），所以那里传这一条时长的三分之一，见 main.js 的 scanFacts。
  set(refs, tone = 'accent', { all = false, exit } = {}) {
    const want = [];
    if (refs) {
      for (const t of refs.tris || []) want.push(['tri', t, 'polygon', 'ov-tri']);
      for (const s of (all ? refs.allSegs : refs.segs) || []) want.push(['seg', s, 'line', 'ov-seg']);
      for (const a of (all ? refs.allAngles : refs.angles) || []) want.push(['angle', a, 'path', 'ov-ang']);
      for (const p of refs.rings || []) want.push(['ring', [p], 'circle', 'ov-ring']);
    }
    const keys = new Set(want.map(([kind, pts]) => overlayKey(kind, pts, tone)));
    const stay = new Map();
    const timing = exit != null ? { duration: exit, easing: 'linear' } : { duration: motion.ms('quick'), easing: motion.ease('exit') };
    for (const it of this.items) {
      if (keys.has(it.key) && !stay.has(it.key)) { stay.set(it.key, it); continue; }
      const el = it.el;
      if (motion.reduce) { el.remove(); continue; }
      // 只写终点：从它此刻的透明度（色带是 0.35、线是 0.85，进入的淡入可能还没做完）退到 0，不先跳到 1
      el.animate([{ opacity: 0 }], { ...timing, fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
    }
    this.items = [];
    for (const [kind, pts, tag, cls] of want) {
      const key = overlayKey(kind, pts, tone);
      const old = stay.get(key);
      if (old) { stay.delete(key); this.items.push(old); continue; }
      const el = document.createElementNS(NS, tag);
      el.setAttribute('class', `${cls} ov-in`);
      // 颜色记在每一条上：换一种标法（不满足 → 修正好）时，正在退场的旧描线保持原来的颜色，和新的交叉淡变
      el.dataset.tone = tone;
      this.svg.appendChild(el);
      this.items.push({ kind, pts, el, key });
    }
    this.place();
  }

  // 换成新命令重画时（修正），把还亮着的描线交给新图的叠加层：它们在新图上接着亮着，
  // 下一次 set 时照常退场（或者新旧都有就留着），能和改好后的绿色交叉淡变，不随旧图一起一下子消失。
  // 那一刻两张图的画面相同（见 main.js 的 morphTo），位置由新图重算。
  handOver(to) {
    for (const it of this.items) {
      it.el.classList.remove('ov-in'); // 进入的淡入早就做完了；移进新的 svg 会从头再播一遍，所以去掉
      to.svg.appendChild(it.el);
      to.items.push(it);
    }
    this.items = [];
    to.place();
  }

  place() {
    for (const it of this.items) {
      const P = it.pts.map((n) => this.fig.screen(n));
      const ok = P.every(Boolean);
      it.el.style.display = ok ? '' : 'none';
      if (!ok) continue;
      if (it.kind === 'seg') {
        it.el.setAttribute('x1', P[0].x); it.el.setAttribute('y1', P[0].y);
        it.el.setAttribute('x2', P[1].x); it.el.setAttribute('y2', P[1].y);
      } else if (it.kind === 'tri') {
        it.el.setAttribute('points', P.map((p) => `${p.x},${p.y}`).join(' '));
      } else if (it.kind === 'ring') {
        it.el.setAttribute('cx', P[0].x); it.el.setAttribute('cy', P[0].y); it.el.setAttribute('r', 9);
      } else if (it.kind === 'angle') {
        const [A, B, C] = P;
        const r = 22;
        const a1 = Math.atan2(A.y - B.y, A.x - B.x), a2 = Math.atan2(C.y - B.y, C.x - B.x);
        let d = a2 - a1;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        const s = { x: B.x + r * Math.cos(a1), y: B.y + r * Math.sin(a1) };
        const e = { x: B.x + r * Math.cos(a1 + d), y: B.y + r * Math.sin(a1 + d) };
        it.el.setAttribute('d', `M${s.x} ${s.y} A${r} ${r} 0 0 ${d > 0 ? 1 : 0} ${e.x} ${e.y}`);
      }
    }
  }
}

// ======================= 立体 =======================
// render3d 每次都把整张 SVG 重画一遍，元素和对象没有对应。原型里：
//   - 按作图顺序出现：先画出所有的点（定下画面大小，免得镜头跟着跳），其余对象按先后一个个去掉“隐藏”；
//   - 聚焦：给说到的棱、点临时加上 hl 标记（显示成强调色），不能调淡其它对象——要做到和二维一样，需要 render3d 支持（见规范）；
//   - 惯性：松手后用一个“虚拟手指”接着发 pointermove，速度按指数衰减，render3d 自己的拖动代码照常旋转。
const GHOST = 9731;
class Fig3d {
  constructor(container, scene, view) {
    this.mode = '3d';
    this.container = container;
    this.scene = scene;
    this.view = view;
    this.svg = view.svg();
    this.tagged = [];
    this.hiddenByUs = new Set();
    this.timers = [];
    this.coasting = null;
    this.inertia = true;
    this.setupInertia();
  }

  names() { return this.scene.objects.filter((o) => !o.tags.has('hidden') || this.hiddenByUs.has(o)).map((o) => o.name); }
  has(name) { return this.names().includes(name); }
  objectOf(name) { return this.scene.byName.get(name) || this.scene.objects.find((o) => o.name === name); }

  construct(order, { total } = {}) {
    const svgFade = this.svg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: motion.reduce ? motion.ms('quick') : motion.ms('enter'), easing: 'linear', fill: 'backwards' });
    if (motion.reduce) return controller([svgFade]);
    const later = order.map((n) => this.objectOf(n)).filter((o) => o && o.kind !== 'point' && !o.tags.has('hidden'));
    for (const o of later) { o.tags.add('hidden'); this.hiddenByUs.add(o); }
    this.view.update();
    const per = motion.ms('enter');
    const budget = total ?? motion.ms('sequence');
    const stagger = later.length ? clamp((budget - per) / later.length, motion.ms('stagger-min'), motion.ms('stagger-max')) : 0;
    let resolveDone;
    const done = new Promise((r) => { resolveDone = r; });
    const showAll = () => {
      for (const t of this.timers) clearTimeout(t);
      this.timers = [];
      for (const o of this.hiddenByUs) o.tags.delete('hidden');
      this.hiddenByUs.clear();
      this.view.update();
      resolveDone();
    };
    later.forEach((o, i) => {
      this.timers.push(setTimeout(() => {
        o.tags.delete('hidden');
        this.hiddenByUs.delete(o);
        this.view.update();
        if (!this.hiddenByUs.size) resolveDone();
      }, per * 0.5 + i * stagger));
    });
    if (!later.length) resolveDone();
    const self = this;
    return {
      finished: done,
      finish() { svgFade.finish(); showAll(); },
      get running() { return self.hiddenByUs.size > 0; },
    };
  }

  focus(refs) {
    this.clearTags();
    for (const name of refs?.names || []) {
      const o = this.objectOf(name);
      if (o && ['line', 'point', 'angle'].includes(o.kind) && !o.tags.has('hl')) { o.tags.add('hl'); this.tagged.push(o); }
    }
    this.view.update();
  }

  unfocus() { this.clearTags(); this.view.update(); }
  clearTags() { for (const o of this.tagged) o.tags.delete('hl'); this.tagged = []; }

  setupInertia() {
    const svg = this.svg;
    const wrap = svg.parentElement;
    let track = [];
    let down = 0;
    let dragging = false;
    wrap.addEventListener('pointerdown', (e) => {
      if (e.pointerId === GHOST) return;
      this.coasting?.stop(); // 手指按下：惯性立刻停，从当前角度接着拖
      down += 1;
      dragging = down === 1;
      track = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }];
    }, true);
    wrap.addEventListener('pointermove', (e) => {
      if (e.pointerId === GHOST || !dragging) return;
      track.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
      while (track.length > 2 && e.timeStamp - track[0].t > 100) track.shift();
    }, true);
    const up = (e) => {
      if (e.pointerId === GHOST) return;
      down = Math.max(0, down - 1);
      const was = dragging;
      dragging = false;
      if (!was || down || motion.reduce || !this.inertia || e.type === 'pointercancel') return;
      // 松手前 80 ms 内的平均速度（px/s）
      const recent = track.filter((p) => e.timeStamp - p.t <= 80);
      if (recent.length < 2) return;
      const a = recent[0], b = recent[recent.length - 1];
      const dt = (b.t - a.t) / 1000;
      if (dt <= 0) return;
      const vx = (b.x - a.x) / dt / motion.k, vy = (b.y - a.y) / dt / motion.k;
      if (Math.hypot(vx, vy) < 150 / motion.k) return; // 慢慢松手的：不甩
      let gx = e.clientX, gy = e.clientY;
      const fire = (type) => svg.dispatchEvent(new PointerEvent(type, { pointerId: GHOST, clientX: gx, clientY: gy, bubbles: true, isPrimary: false }));
      fire('pointerdown');
      meter.begin('inertia');
      this.coasting = coast({
        vx, vy, tauMs: 200 * motion.k, minSpeed: 20 / motion.k,
        onMove: (dx, dy) => { gx += dx; gy += dy; fire('pointermove'); },
        onEnd: () => { fire('pointerup'); this.coasting = null; meter.end('inertia'); },
      });
    };
    wrap.addEventListener('pointerup', up, true);
    wrap.addEventListener('pointercancel', up, true);
  }

  update() { this.view.update(); }
  zoom(f) { this.view.zoom(f); }
  destroy() {
    this.coasting?.stop();
    for (const t of this.timers) clearTimeout(t);
    for (const o of this.hiddenByUs) o.tags.delete('hidden');
    this.hiddenByUs.clear();
    this.clearTags();
    this.view.destroy();
  }
}

// 三次贝塞尔缓动（和 CSS 的 cubic-bezier 相同），给脚本里逐帧推进的位置用
function cubic(x1, y1, x2, y2) {
  const bx = (t) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3;
  const by = (t) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  return (x) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (bx(m) < x) lo = m; else hi = m; }
    return by((lo + hi) / 2);
  };
}

// 从 motion.css 里读到的 "cubic-bezier(a, b, c, d)" 变成上面的函数：缓动也只在 motion.css 里写一份。
// 读不出来时用 --ease-path 的值
function cubicFromCss(text) {
  const m = /cubic-bezier\(([^)]+)\)/.exec(text || '');
  const n = m ? m[1].split(',').map(Number) : [];
  return n.length === 4 && n.every(Number.isFinite) ? cubic(...n) : cubic(0.65, 0, 0.35, 1);
}
