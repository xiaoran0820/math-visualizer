// 从一段解题步骤（Markdown 源文）或一条题目条件里，找出它说到的图中对象和参数取值。
// 只看公式（$…$）里的名字、函数和不等式：点名、线段名、∠ABC、△ABC、f(x)、a<0、0≤x≤4 在中文、日文、
// 英文的步骤里写法相同，所以三种语言用同一套规则（标签文字另外按原文比对，见 labelHits）。
// 不依赖页面，可以在 Node 里直接跑（见 check-refs.mjs）。

const ID = "[A-Za-z][A-Za-z0-9_']*";
const TOP_LINE = new RegExp(`^\\s*(?:${ID}\\s*[:=]\\s*)?(Segment|Line|Ray|Vector)\\s*\\(\\s*(${ID})\\s*,\\s*(${ID})\\s*\\)`);
const TOP_POLY = new RegExp(`^\\s*(?:${ID}\\s*[:=]\\s*)?Polygon\\s*\\(([^()]*)\\)`);
const TOP_ANGLE = new RegExp(`^\\s*(?:${ID}\\s*[:=]\\s*)?Angle\\s*\\(\\s*(${ID})\\s*,\\s*(${ID})\\s*,\\s*(${ID})\\s*\\)`);
const NUM = '-?\\d+(?:\\.\\d+)?';

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

// 场景里可以被文字提到的东西：点、由两点定的线、多边形、角、函数、带标签的对象、滑块
export function indexScene(scene) {
  const visible = scene.objects.filter((o) => !o.tags.has('hidden'));
  const points = visible.filter((o) => o.kind === 'point').map((o) => o.name);
  const lines = [];
  const polys = [];
  const angles = [];
  for (const o of visible) {
    const src = String(o.src || '');
    let m;
    if (o.kind === 'line' && (m = TOP_LINE.exec(src))) lines.push({ name: o.name, pts: [m[2], m[3]] });
    else if (o.kind === 'polygon' && (m = TOP_POLY.exec(src))) {
      const pts = m[1].split(',').map((s) => s.trim());
      if (pts.every((p) => points.includes(p))) polys.push({ name: o.name, pts });
    } else if (o.kind === 'angle' && (m = TOP_ANGLE.exec(src))) angles.push({ name: o.name, pts: [m[1], m[2], m[3]] });
    // 有名字的线段（例如 AD = Segment(A, D)）在上面已经按端点收进来
  }
  const functions = visible.filter((o) => o.kind === 'function' && !o.auto).map((o) => o.name);
  const labeled = visible.filter((o) => o.labelText && o.kind !== 'text').map((o) => ({ name: o.name, label: o.labelText }));
  const sliders = scene.objects.filter((o) => o.role === 'slider').map((o) => {
    const syms = [o.name];
    const v = /([A-Za-z])\s*$/.exec(String(o.labelText || '')); // “路程 x”：步骤里写的是 x
    if (v && !syms.includes(v[1])) syms.push(v[1]);
    return { name: o.name, syms, ...o.slider };
  });
  const byLen = [...points].sort((a, b) => b.length - a.length);
  return { points, byLen, lines, polys, angles, functions, labeled, sliders };
}

// 公式统一写法：下标、∠、△、≤ ≥ 等
export function normTex(tex) {
  let s = String(tex);
  s = s.replace(/\\(?:mathrm|text|textbf|textrm|operatorname|mbox)\s*\{[^{}]*\}/g, ' ');
  s = s.replace(/_\{\s*([A-Za-z0-9]+)\s*\}/g, '$1').replace(/_([A-Za-z0-9])/g, '$1');
  s = s.replace(/\\triangle(?![a-zA-Z])|△/g, ' △').replace(/\\angle(?![a-zA-Z])|∠/g, ' ∠');
  s = s.replace(/\\(?:leqslant|leq|le)(?![a-zA-Z])/g, '≤').replace(/\\(?:geqslant|geq|ge)(?![a-zA-Z])/g, '≥');
  s = s.replace(/\\lt(?![a-zA-Z])/g, '<').replace(/\\gt(?![a-zA-Z])/g, '>');
  s = s.replace(/<=/g, '≤').replace(/>=/g, '≥');
  s = s.replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}]/g, ' ');
  return s;
}

// Markdown 源文里的公式片段（$$…$$、$…$、\[…\]、\(…\)）
export function mathSpans(md) {
  const out = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$]+?)\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;
  let m;
  while ((m = re.exec(String(md)))) out.push(m[1] ?? m[2] ?? m[3] ?? m[4]);
  return out;
}

// 把一串大写字母拆成已有的点名（B1C → B1、C）；拆不开时返回 null
function splitNames(run, byLen) {
  const out = [];
  let i = 0;
  while (i < run.length) {
    const hit = byLen.find((n) => run.startsWith(n, i));
    if (!hit) return null;
    out.push(hit);
    i += hit.length;
  }
  return out;
}

// segs / angles：图里没有单独对象、要临时描出来的线段和角；allSegs / allAngles：说到的全部线段和角。
// 聚焦时调淡其余对象，有对象的靠“保持清楚”就看得出，只描没有对象的；不调淡时（逐条核对、标出不满足的条件），
// 说到的都要描出来，否则有对象的那几样看不出被点到了。
function emptyRefs() {
  return { names: new Set(), segs: [], allSegs: [], tris: [], angles: [], allAngles: [], rings: [], params: new Map(), chips: [] };
}

// 几段说到的东西合在一起（核对不过的几条条件一起标出）
export function mergeRefs(list) {
  const r = emptyRefs();
  for (const x of list) {
    for (const n of x.names) r.names.add(n);
    for (const k of ['segs', 'allSegs', 'tris', 'angles', 'allAngles']) for (const s of x[k]) if (!r[k].some((y) => y.join() === s.join())) r[k].push(s);
    for (const p of x.rings) if (!r.rings.includes(p)) r.rings.push(p);
  }
  return r;
}

// 不调淡时有没有东西可描（没有的话只能靠调淡其余对象来聚焦，例如只说到一条函数图像）
export const hasOverlay = (r) => !!r && (r.allSegs.length > 0 || r.allAngles.length > 0 || r.tris.length > 0 || r.rings.length > 0);

// 只聚焦某一个小标签（步骤下面列出的 AD、△ADC 等）
export function subRefs(sub) {
  const r = emptyRefs();
  for (const n of sub.names || []) r.names.add(n);
  r.segs = sub.segs || [];
  r.allSegs = sub.segs || [];
  r.tris = sub.tris || [];
  r.angles = sub.angles || [];
  r.allAngles = sub.angles || [];
  r.rings = sub.rings || [];
  r.params = new Map(sub.params || []);
  return r;
}

function addChip(r, chip) {
  if (!r.chips.some((c) => c.key === chip.key)) r.chips.push(chip);
}

// ---- 把“说到的东西”落到图中对象上：有对应对象就用对象，没有就记成临时描线（叠加层） ----
function refPoint(r, idx, p, ring = false) {
  if (!idx.points.includes(p)) return;
  r.names.add(p);
  if (ring && !r.rings.includes(p)) r.rings.push(p);
}

function refSeg(r, idx, p, q, chip = true) {
  if (!idx.points.includes(p) || !idx.points.includes(q) || p === q) return;
  refPoint(r, idx, p);
  refPoint(r, idx, q);
  const obj = idx.lines.find((l) => sameSet(l.pts, [p, q]));
  if (obj) r.names.add(obj.name);
  else if (!r.segs.some((s) => sameSet(s, [p, q]))) r.segs.push([p, q]);
  if (!r.allSegs.some((s) => sameSet(s, [p, q]))) r.allSegs.push([p, q]);
  if (chip) addChip(r, { key: `seg:${[p, q].sort().join('')}`, text: `${p}${q}`, kind: 'seg', sub: { names: obj ? [obj.name, p, q] : [p, q], segs: obj ? [] : [[p, q]] } });
}

function refTri(r, idx, pts) {
  pts.forEach((p) => refPoint(r, idx, p));
  const obj = idx.polys.find((g) => sameSet(g.pts, pts));
  if (obj) r.names.add(obj.name);
  else if (!r.tris.some((t) => sameSet(t, pts))) r.tris.push(pts);
  // 三角形的三条边也算提到了（有对象的保持清楚，没有对象的靠三角形的叠加层显示）
  for (const [a, b] of [[pts[0], pts[1]], [pts[1], pts[2]], [pts[2], pts[0]]]) {
    const e = idx.lines.find((l) => sameSet(l.pts, [a, b]));
    if (e) r.names.add(e.name);
  }
  addChip(r, { key: `tri:${[...pts].sort().join('')}`, text: `△${pts.join('')}`, kind: 'tri', sub: { names: [...pts, ...(obj ? [obj.name] : [])], tris: obj ? [] : [pts] } });
}

function refAngle(r, idx, pts) {
  pts.forEach((p) => refPoint(r, idx, p));
  const obj = idx.angles.find((g) => g.pts[1] === pts[1] && sameSet([g.pts[0], g.pts[2]], [pts[0], pts[2]]));
  if (obj) r.names.add(obj.name);
  else if (!r.angles.some((a) => a.join() === pts.join())) r.angles.push(pts);
  if (!r.allAngles.some((a) => a.join() === pts.join())) r.allAngles.push(pts);
  for (const [a, b] of [[pts[0], pts[1]], [pts[1], pts[2]]]) {
    const e = idx.lines.find((l) => sameSet(l.pts, [a, b]));
    if (e) r.names.add(e.name);
  }
  addChip(r, { key: `ang:${pts.join('')}`, text: `∠${pts.join('')}`, kind: 'angle', sub: { names: [...pts, ...(obj ? [obj.name] : [])], angles: obj ? [] : [pts] } });
}

function refPoly(r, idx, pts) {
  const obj = idx.polys.find((g) => sameSet(g.pts, pts));
  pts.forEach((p) => refPoint(r, idx, p));
  if (obj) r.names.add(obj.name);
  addChip(r, { key: `poly:${[...pts].sort().join('')}`, text: pts.join(''), kind: 'poly', sub: { names: [...pts, ...(obj ? [obj.name] : [])] } });
}

// 公式里的点名、线段、三角形、角、函数
function scanTex(r, idx, tex) {
  const s = normTex(tex);
  const re = /([△∠])?\s*((?:[A-Z][0-9]*'*)+)/g;
  let m;
  while ((m = re.exec(s))) {
    const before = s[m.index - 1] || '';
    const after = s[m.index + m[0].length] || '';
    if (/[a-z]/.test(before) && !m[1]) continue; // 例如 ab 后面紧跟大写：不是点名
    if (/[a-z(]/.test(after)) continue; // 例如 If(…)、Area(…)
    const names = splitNames(m[2], idx.byLen);
    if (!names) continue;
    // 三个点名连写：写了 △ 的、或者没写符号的（日文“直角三角形 ADC”、英文“right triangle ADC”、“平面 ABC”）都按三角形
    if (m[1] !== '∠' && names.length === 3) refTri(r, idx, names);
    else if (m[1] === '∠' && names.length === 3) refAngle(r, idx, names);
    else if (names.length === 1) {
      refPoint(r, idx, names[0], true);
      addChip(r, { key: `pt:${names[0]}`, text: names[0], kind: 'point', sub: { names: [names[0]], rings: [names[0]] } });
    } else if (names.length === 2) refSeg(r, idx, names[0], names[1]);
    else refPoly(r, idx, names);
  }
  const fn = /(?<![A-Za-z])([a-z])\s*\(/g;
  while ((m = fn.exec(s))) {
    if (!idx.functions.includes(m[1])) continue;
    r.names.add(m[1]);
    addChip(r, { key: `fn:${m[1]}`, text: `${m[1]}(x)`, kind: 'fn', sub: { names: [m[1]] } });
  }
}

// 标签：图上写着的文字（如 “x = a”）在步骤里原样出现时，也算提到了这个对象
function labelHits(r, idx, md) {
  const flat = String(md).replace(/[\s$]/g, '');
  for (const { name, label } of idx.labeled) {
    const l = String(label).replace(/[\s$]/g, '');
    if (l.length < 2 || !flat.includes(l)) continue;
    r.names.add(name);
    addChip(r, { key: `lb:${name}`, text: label, kind: 'label', sub: { names: [name] } });
  }
}

// 参数：步骤里写了 a<0、0≤x≤4 这类条件时，取这一段在滑块范围里的中点
export function paramTargets(texList, sliders) {
  const out = new Map();
  for (const s of sliders) {
    let lo = s.min, hi = s.max, eq = null, n = 0, bad = false;
    for (const tex of texList) {
      let t = normTex(tex);
      for (const sym of s.syms) {
        const S = `(?<![A-Za-z0-9_.])${sym}(?![A-Za-z0-9_(])`;
        const chain = new RegExp(`(${NUM})\\s*([<≤])\\s*${S}\\s*([<≤])\\s*(${NUM})`, 'g');
        t = t.replace(chain, (_, a, _o1, _o2, b) => { lo = Math.max(lo, Number(a)); hi = Math.min(hi, Number(b)); n++; return ' '; });
        const left = new RegExp(`${S}\\s*([<≤>≥=])\\s*(${NUM})(?![0-9.])`, 'g');
        t = t.replace(left, (_, op, v) => {
          const x = Number(v); n++;
          if (op === '=') { if (eq !== null && eq !== x) bad = true; eq = x; } else if (op === '<' || op === '≤') hi = Math.min(hi, x); else lo = Math.max(lo, x);
          return ' ';
        });
        const right = new RegExp(`(?<![0-9.])(${NUM})\\s*([<≤>≥])\\s*${S}`, 'g');
        t = t.replace(right, (_, v, op) => {
          const x = Number(v); n++;
          if (op === '<' || op === '≤') lo = Math.max(lo, x); else hi = Math.min(hi, x);
          return ' ';
        });
      }
    }
    if (!n || bad) continue;
    let v = eq !== null ? eq : (lo + hi) / 2;
    if (eq === null && !(hi > lo)) continue; // 几种情况写在一起（如分段函数的答案）：不调参数
    if (v < s.min || v > s.max) continue;
    if (s.step > 0) v = Number((Math.round((v - s.min) / s.step) * s.step + s.min).toFixed(6));
    out.set(s.name, v);
  }
  return out;
}

// 一段解题步骤 → 它说到的东西
export function refsOfStep(md, idx) {
  const r = emptyRefs();
  const spans = mathSpans(md);
  for (const tex of spans) scanTex(r, idx, tex);
  labelHits(r, idx, md);
  r.params = paramTargets(spans, idx.sliders);
  for (const [name, v] of r.params) {
    const s = idx.sliders.find((x) => x.name === name);
    addChip(r, { key: `par:${name}`, text: `${s.syms[s.syms.length - 1]} = ${v}`, kind: 'param', sub: { names: [], params: [[name, v]] } });
  }
  return r;
}

// 一条题目条件（constraints.js 的 check）→ 它说到的东西
export function refsOfFact(check, idx) {
  const r = emptyRefs();
  const c = check || {};
  switch (c.type) {
    case 'dist': refSeg(r, idx, c.a, c.b); break;
    case 'equal': for (const [p, q] of c.segs || []) refSeg(r, idx, p, q); break;
    case 'angle': if ((c.pts || []).length === 3) refAngle(r, idx, c.pts); break;
    case 'perp': case 'parallel': refSeg(r, idx, ...c.l1); refSeg(r, idx, ...c.l2); break;
    case 'collinear': (c.pts || []).forEach((p) => refPoint(r, idx, p, true)); if ((c.pts || []).length >= 2) refSeg(r, idx, c.pts[0], c.pts[c.pts.length - 1]); break;
    case 'midpoint': refPoint(r, idx, c.m, true); refSeg(r, idx, ...(c.of || [])); break;
    case 'onCircle': refPoint(r, idx, c.p, true); refPoint(r, idx, c.center, true); break;
    case 'circle': case 'at': case 'moving': refPoint(r, idx, c.center || c.p, true); break;
    case 'curve': if (c.name && idx.functions.includes(c.name)) r.names.add(c.name); break;
    default: break; // mode、kind、solid、region：说的是整张图，不单独高亮
  }
  return r;
}

export function isEmptyRefs(r) {
  return !r || (!r.names.size && !r.segs.length && !r.tris.length && !r.angles.length && !r.rings.length);
}

// 解题思路的 Markdown → 一段一段（段落、列表的每一项、小标题），顺序和 renderMarkdown 输出的元素一致
export function splitBlocks(md) {
  const blocks = [];
  let para = null;
  let inList = false;
  const flush = () => { if (para) blocks.push(para.join('\n')); para = null; };
  for (const raw of String(md ?? '').replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { flush(); inList = false; continue; }
    if (/^\s*#{1,4}\s+/.test(line)) { flush(); inList = false; blocks.push(line); continue; }
    if (/^\s*(\d+)[.、)]\s+/.test(line) || /^\s*[-*•]\s+/.test(line)) { flush(); inList = true; blocks.push(line); continue; }
    if (inList) { blocks[blocks.length - 1] += `\n${line.trim()}`; continue; }
    (para ||= []).push(line);
  }
  flush();
  return blocks;
}
