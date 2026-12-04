// 所求普查（任务四，2026-12-03）：练习 948 道（12-01 第三版练过的 train 划分）+ 开发集 19 道，题目问的是哪一类量、
// 现在的引擎能不能从一张画对的图里把它算出来、缺什么。不抽样：题库按题族（同族题干只差数字，脚本核对过每族只有一种写法），
// 高考题逐题读题干后手标（Claude 标的，没人复核）。只读文件，不调用模型。
//
//   node train/teacher/census.mjs            → 写 train/teacher/census.md 和 census.jsonl
//
// 每一问（part）写成 “类别:做法[+能力…][=缺的能力]”：
//   cmd  命令：把题目条件画对以后，一条现有命令直接算出（Distance、Intersect、Root、Extremum、Vertex、Tangent、Area、Angle…）
//   fml  公式：课本公式代入，输入是题目给的数或图里量出来的（如 4*pi*Distance(O,P)^2），引擎求值
//   der  推导：模型要先做本题特有的推导（解方程组、分情况、恒等变形）才能画或才能写式子，引擎只代最后的算术
//   inv  反问题：条件是图里的量（如 |AB| = 2√3），要反求参数；现在只能 der，补“反解”命令后变 cmd
//   need 现在的引擎写不出（=后面是缺的能力）
//   chk  答案是式子（原函数、分段函数式、向量分解式），引擎算不出，只能核对模型写的式子
//   none 判不出（命题真假、证明、看图选项）
// “+能力”表示补了这个能力以后这一问变成 cmd（组合数例外：只到 fml，计数的道理仍是模型的）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

// ---------- 类别 ----------
export const CATS = {
  L: '长度、距离', G: '角、三角函数值', S: '面积', V: '体积、表面积', F: '函数值、参数值', M: '最值', EC: '离心率',
  R: '方程的根、零点个数', P: '点的坐标、向量', E: '直线或曲线的方程、解析式', I: '区间、范围、解集', X: '通项、函数式（含分段）',
  Q: '数列的项与和', N: '定积分', PR: '概率、统计（含期望、方差、分布列）', C: '计数、二项式系数', LG: '对数、指数运算',
  Z: '复数', ST: '集合', J: '判断、证明、说明', O: '其他（读图、实际问题、逻辑推理）',
};
// 交给 leader 的大类（约定草稿里用）
export const GROUP = {
  L: '数', G: '数', S: '数', V: '数', F: '数', M: '数', EC: '数', R: '数', Q: '数', N: '数', PR: '数', C: '数', LG: '数',
  P: '点', E: '曲线或方程', I: '区间或范围', X: '式子（通项、分段函数）', Z: '复数', ST: '集合', J: '判断、证明', O: '其他',
};
const HOW_RANK = { cmd: 0, fml: 1, der: 2, inv: 2, need: 3, chk: 4, none: 5 };
const HOW_NAME = { cmd: '命令', fml: '公式', der: '推导', inv: '反问题', need: '缺能力', chk: '只能核对', none: '判不出' };

// ---------- 题库：按题族（每族题干只差数字） ----------
const BANK = `
T01-01 G:cmd G:fml
T01-02 L:cmd S:cmd L:cmd
T01-03 L:cmd S:cmd
T01-05 L:fml S:fml
T01-07 L:cmd S:cmd
T01-08 S:cmd L:cmd
T01-09 M:cmd P:cmd
T01-10 L:cmd L:cmd L:cmd
T02-01 F:cmd R:cmd
T02-02 E:fml+方程显示
T02-04 E:fml+方程显示
T02-05 P:cmd
T02-06 I:fml+区间
T02-08 X:fml F:cmd
T02-10 M:cmd P:cmd
T03-01 X:fml E:cmd P:cmd
T03-02 R:cmd E:cmd
T03-03 I:fml+区间 P:cmd
T03-04 E:fml+方程显示
T03-05 M:der+最值区间 M:der+最值区间
T03-09 M:cmd P:cmd
T03-10 L:cmd S:cmd
T04-01 F:cmd R:cmd
T04-03 R:cmd
T04-04 I:der+最值区间
T04-06 E:fml+方程显示
T04-08 F:cmd
T05-07 R:cmd
T05-10 R:cmd F:cmd
T06-02 I:fml+区间
T06-05 I:der+区间
T06-07 M:cmd
T06-09 I:der+区间
T06-10 M:cmd P:cmd
T07-01 G:fml G:fml
T07-02 G:fml
T07-03 F:fml I:fml+区间
T07-05 G:fml G:fml
T07-06 M:cmd M:cmd G:fml
T07-08 G:fml L:fml L:fml
T07-09 R:cmd
T07-10 M:cmd G:fml
T08-03 E:fml+方程显示
T08-04 L:cmd
T08-05 L:cmd
T08-06 E:fml+方程显示
T08-09 E:fml+方程显示 L:cmd
T09-01 L:cmd P:cmd
T09-02 E:fml+方程显示
T09-03 L:cmd
T09-05 P:fml F:fml
T09-07 S:cmd
T09-09 E:fml+方程显示
T09-10 M:cmd P:cmd
T10-01 L:fml+圆锥曲线 L:fml+圆锥曲线 P:fml+圆锥曲线 EC:fml+圆锥曲线
T10-02 P:fml+圆锥曲线 P:fml+圆锥曲线 EC:fml+圆锥曲线
T10-04 J:fml L:cmd
T10-05 E:fml+方程显示
T10-07 E:fml+方程显示
T10-08 L:cmd
T10-09 M:cmd P:fml
T10-10 L:cmd S:cmd
T11-01 P:fml+圆锥曲线 EC:fml+圆锥曲线 E:fml+圆锥曲线
T11-02 P:fml+圆锥曲线 P:fml+圆锥曲线 E:fml+圆锥曲线
T11-03 E:fml+方程显示
T11-05 E:fml+方程显示
T11-06 L:cmd
T11-08 L:cmd
T11-10 E:fml+方程显示 J:fml
T12-01 P:fml+圆锥曲线 E:fml+圆锥曲线 J:fml
T12-03 E:fml+方程显示 P:fml+圆锥曲线
T12-04 F:cmd L:cmd
T12-05 L:cmd P:cmd
T12-06 E:fml+方程显示
T12-08 L:cmd P:cmd
T12-09 L:cmd
T12-10 E:fml+方程显示 P:cmd J:fml
T13-01 P:fml L:fml
T13-02 F:fml G:fml
T13-03 F:cmd J:fml
T13-04 F:cmd
T13-06 F:cmd
T13-09 M:cmd F:cmd
T13-10 P:fml J:none
T14-02 G:fml
T14-03 F:cmd
T14-07 G:fml
T14-08 L:fml
T14-09 V:fml+体积 J:fml
T14-10 P:cmd L:cmd
T15-01 V:fml+体积 S:fml+体积 L:cmd
T15-02 V:fml+体积 S:fml+体积 S:fml+体积
T15-04 V:fml+体积 S:fml+体积
T15-05 V:fml+体积 S:fml+体积
T15-06 L:fml S:fml
T15-07 G:fml G:fml
T15-09 L:cmd V:fml+体积 L:fml
T15-10 M:cmd L:cmd L:cmd
T17-01 X:chk
T17-02 N:cmd
T17-03 X:chk
T17-07 S:cmd
T17-08 N:cmd
T17-09 V:fml
T18-01 X:fml+数列 Q:fml+数列
T18-02 Q:fml+数列
T18-03 X:fml+数列 Q:fml+数列
T18-05 Q:fml+数列 Q:fml+数列 X:fml+数列
T18-06 X:der+数列 J:der+数列
T18-07 Q:der+数列
T18-09 Q:der+数列
T18-10 M:der+数列 Q:der+数列
T19-04 LG:fml
T19-06 I:fml+区间
T19-07 I:fml+区间
T20-02 PR:fml+组合数 PR:fml
T20-03 PR:fml+统计 PR:fml+统计 PR:fml+统计 PR:fml+统计
T20-04 M:cmd L:cmd L:cmd
T20-06 M:cmd M:cmd
T20-07 L:fml
T20-08 F:cmd F:cmd F:cmd
T20-10 E:fml+方程显示 S:cmd
`;

// ---------- 高考题：逐题读题干后手标（练过的 362 道） ----------
const GAOKAO = `
I-fill-2 E:inv
I-fill-3 E:fml+方程显示
I-fill-4 V:fml
I-fill-5 M:der
I-fill-6 L:inv
I-fill-7 Q:der+数列
I-fill-10 G:cmd
I-fill-11 M:der
I-fill-13 F:need=枚举
I-fill-14 G:fml
I-fill-15 M:der+数列
I-fill-16 C:der+展开
I-fill-19 M:der
I-fill-20 C:der+展开
I-fill-24 F:der
I-fill-25 C:der+展开
I-fill-28 C:der+展开
I-fill-29 M:der+数列
I-fill-30 L:fml
I-fill-31 J:none
I-fill-32 O:none
I-fill-34 F:der
I-fill-35 E:der
I-fill-36 L:inv
I-fill-37 EC:inv
I-fill-38 PR:fml
I-fill-41 L:der
I-fill-42 Q:der+数列
I-fill-44 Q:der+数列
I-fill-45 C:der+组合数
I-fill-46 M:cmd+最值区间
I-fill-47 E:fml+方程显示
I-fill-48 G:der
I-fill-49 S:der
I-fill-50 F:cmd
I-fill-51 F:inv
I-fill-52 R:cmd
I-fill-54 E:fml+方程显示
I-fill-55 Q:der+数列
I-fill-56 PR:der+组合数
I-fill-57 PR:fml+统计
I-fill-58 F:der
I-fill-59 S:inv
I-fill-60 G:der
I-fill-61 Q:der+数列
I-fill-63 C:der+展开
I-fill-64 J:none
I-fill-65 L:der
I-fill-67 F:der
I-fill-68 C:der+组合数
I-fill-69 Z:need=复数
I-fill-70 E:fml+方程显示
I-fill-71 F:cmd
I-fill-72 S:der
I-fill-73 L:der
I-fill-74 F:cmd
I-fill-75 L:der
I-fill-76 PR:der+组合数
I-fill-77 F:der
I-fill-78 F:fml
I-fill-79 F:inv
I-fill-80 PR:need=枚举
II-fill-0 E:fml+方程显示
II-fill-2 J:none
II-fill-3 L:inv
II-fill-5 S:der
II-fill-6 L:der
II-fill-7 E:fml+方程显示
II-fill-12 V:fml
II-fill-14 PR:need=枚举
II-fill-16 F:der
II-fill-17 PR:need=枚举
II-fill-20 PR:der+组合数
II-fill-22 F:der
II-fill-23 Q:der+数列
II-fill-24 Q:der+数列
II-fill-26 S:der
II-fill-28 E:fml+方程显示
II-fill-29 F:inv
II-fill-30 F:cmd
II-fill-31 G:fml
II-fill-32 S:inv
II-fill-33 F:cmd
II-fill-35 O:none
II-fill-36 F:der
II-fill-37 L:cmd
II-fill-38 E:der
II-fill-39 F:cmd
II-fill-40 E:fml+方程显示
II-fill-41 G:fml
II-fill-42 M:cmd
II-fill-43 F:der
II-fill-44 V:fml
II-fill-45 G:der
II-fill-47 F:fml
II-fill-50 F:cmd
II-fill-51 L:cmd
II-fill-52 S:der
II-fill-53 E:fml+方程显示
II-fill-54 G:fml
II-fill-55 V:der
II-fill-60 Q:der+数列
II-fill-61 M:cmd
II-fill-63 G:der
II-fill-64 G:fml
II-fill-65 Q:fml+数列
II-fill-67 EC:fml
II-fill-69 F:cmd
II-fill-70 E:fml+方程显示
II-fill-71 Q:der+数列
II-fill-72 G:fml
II-fill-73 Q:der+数列
II-fill-74 L:der
II-fill-76 F:cmd
II-fill-77 L:cmd
II-fill-78 L:der
II-fill-80 PR:der+组合数
II-fill-82 F:der
II-fill-83 F:cmd
II-fill-84 E:fml+方程显示
I-choice-1 Z:need=复数
I-choice-2 E:fml+方程显示
I-choice-3 J:none
I-choice-4 PR:fml
I-choice-6 G:fml
I-choice-7 V:fml
I-choice-8 E:der
I-choice-11 PR:der+枚举
I-choice-12 G:fml
I-choice-13 EC:inv
I-choice-14 C:der+展开
I-choice-15 J:none
I-choice-17 ST:need=枚举
I-choice-18 C:der+组合数
I-choice-19 Z:need=复数
I-choice-20 Q:der+数列
I-choice-21 L:inv
I-choice-22 M:der
I-choice-24 Z:need=复数
I-choice-27 Q:der+数列
I-choice-28 C:der+组合数
I-choice-29 E:der
I-choice-33 Q:der+数列
I-choice-40 L:fml
I-choice-41 PR:der+枚举
I-choice-42 J:chk
I-choice-43 L:der
I-choice-46 Z:need=复数
I-choice-48 L:der
I-choice-49 PR:fml
I-choice-50 F:inv
I-choice-51 S:cmd
I-choice-54 G:fml
I-choice-56 PR:fml+组合数
I-choice-57 I:der
I-choice-58 C:der+展开
I-choice-61 Q:der+数列
I-choice-62 F:cmd
I-choice-63 L:cmd
I-choice-64 O:none
I-choice-66 Z:need=复数
I-choice-67 Q:der+数列
I-choice-68 PR:fml
I-choice-72 ST:need=集合
I-choice-73 F:cmd
I-choice-74 F:inv
I-choice-75 G:fml
I-choice-78 G:fml
I-choice-80 V:der
I-choice-81 EC:inv
I-choice-82 C:need=枚举
I-choice-84 Z:need=复数
I-choice-85 Q:der+数列
I-choice-86 I:der
I-choice-87 C:der+展开
I-choice-88 J:none
I-choice-90 Q:need=枚举
I-choice-92 ST:need=集合
I-choice-93 Q:fml+数列
I-choice-94 C:der+组合数
I-choice-99 Z:need=复数
I-choice-100 C:der+展开
I-choice-101 E:der
I-choice-103 Q:der+数列
I-choice-104 EC:inv
I-choice-105 F:der
I-choice-108 Q:der+数列
I-choice-109 E:der
I-choice-110 P:chk
I-choice-111 F:cmd
I-choice-112 L:der
I-choice-113 Z:need=复数
I-choice-114 ST:need=枚举
I-choice-115 F:fml
I-choice-117 L:fml
I-choice-118 PR:need=枚举
I-choice-119 F:der
I-choice-122 Z:need=复数
I-choice-123 G:fml
I-choice-124 C:der+展开
I-choice-125 I:fml+区间
I-choice-126 PR:der
I-choice-127 G:der
I-choice-128 EC:inv
I-choice-131 E:der
I-choice-133 G:der
I-choice-134 X:der+数列
I-choice-135 J:none
I-choice-139 O:none
I-choice-143 F:der
I-choice-144 G:cmd
I-choice-147 PR:der
I-choice-148 C:der+展开
I-choice-149 Q:der+数列
I-choice-151 S:cmd
I-choice-153 J:none
I-choice-154 ST:need=枚举
I-choice-155 Z:need=复数
I-choice-156 PR:fml+统计
I-choice-157 F:cmd
I-choice-159 G:der
I-choice-160 G:cmd
I-choice-162 E:inv
I-choice-167 F:der
I-choice-168 E:fml+方程显示
I-choice-169 C:der+展开
I-choice-170 G:cmd
I-choice-171 E:der
I-choice-173 ST:need=集合
I-choice-175 O:der
I-choice-176 L:der
I-choice-177 Q:der+数列
I-choice-178 M:der
I-choice-182 J:none
I-choice-184 Z:need=复数
I-choice-185 LG:fml
I-choice-186 EC:inv
I-choice-188 G:cmd
I-choice-189 PR:need=枚举
I-choice-190 V:der
I-choice-191 F:der
I-choice-196 C:der+组合数
I-choice-198 I:der
I-choice-204 L:cmd
I-choice-205 Q:der+数列
I-choice-206 M:der
I-choice-208 Q:der
I-choice-209 Z:need=复数
I-choice-211 F:der
I-choice-212 EC:inv
II-choice-1 G:fml
II-choice-2 Z:need=复数
II-choice-3 E:fml+方程显示
II-choice-4 EC:fml
II-choice-5 V:fml
II-choice-7 G:fml
II-choice-8 ST:need=集合
II-choice-11 EC:fml+圆锥曲线
II-choice-17 V:fml
II-choice-19 Q:der+数列
II-choice-20 ST:need=集合
II-choice-21 Z:need=复数
II-choice-22 PR:need=枚举
II-choice-26 L:der
II-choice-28 Z:need=复数
II-choice-29 S:fml
II-choice-30 EC:inv
II-choice-31 G:fml
II-choice-36 Z:need=复数
II-choice-47 L:cmd
II-choice-52 PR:need=枚举
II-choice-53 L:fml
II-choice-54 Q:der+数列
II-choice-55 F:cmd
II-choice-57 Z:need=复数
II-choice-59 Q:der+数列
II-choice-60 L:cmd
II-choice-61 Q:der+数列
II-choice-63 ST:need=集合
II-choice-64 Z:need=复数
II-choice-65 PR:need=枚举
II-choice-66 G:der
II-choice-67 EC:inv
II-choice-69 I:der
II-choice-71 Z:need=复数
II-choice-72 V:fml
II-choice-75 PR:fml
II-choice-76 J:chk
II-choice-77 M:cmd
II-choice-78 ST:need=集合
II-choice-79 Z:need=复数
II-choice-81 PR:der
II-choice-82 G:fml
II-choice-84 G:cmd
II-choice-85 V:der
II-choice-90 G:der
II-choice-91 ST:need=集合
II-choice-92 Z:need=复数
II-choice-93 F:fml
II-choice-98 PR:need=枚举
II-choice-99 L:cmd
II-choice-102 G:fml
II-choice-103 M:cmd
II-choice-104 EC:inv
II-choice-105 F:der
II-choice-108 EC:inv
II-choice-109 V:fml
II-choice-110 E:der
II-choice-112 M:fml
II-choice-113 F:der
II-choice-115 ST:need=集合
II-choice-116 F:fml
II-choice-117 PR:der+组合数
II-choice-125 PR:fml
II-choice-126 F:der
II-choice-128 I:fml+区间
II-choice-129 L:fml
II-choice-130 G:der
II-choice-131 Z:need=复数
II-choice-132 ST:need=集合
II-choice-134 O:der
II-choice-135 G:fml
II-choice-138 F:der
II-choice-140 Z:need=复数
II-choice-141 L:fml
II-choice-142 PR:der+组合数
II-choice-148 E:fml+方程显示
II-choice-152 PR:need=枚举
II-choice-153 PR:der
II-choice-154 R:cmd
II-choice-157 S:cmd
II-choice-159 ST:need=集合
II-choice-163 G:cmd
II-choice-165 M:cmd
II-choice-167 G:cmd
II-choice-169 ST:need=集合
II-choice-170 Z:need=复数
II-choice-172 LG:fml
II-choice-173 Q:der+数列
II-choice-174 S:cmd
II-choice-176 Z:need=复数
II-choice-177 O:der
II-choice-180 L:der
II-choice-185 ST:need=集合
II-choice-188 L:cmd
II-choice-190 L:der
II-choice-191 Q:der+数列
II-choice-192 PR:need=枚举
II-choice-194 F:der
II-choice-196 M:fml
II-choice-197 G:fml
II-choice-198 PR:fml
II-choice-199 J:chk
II-choice-201 M:cmd
II-choice-203 ST:need=集合
II-choice-205 L:fml
II-choice-206 J:none
II-choice-209 M:cmd+最值区间
II-choice-212 Z:need=复数
II-choice-213 F:der
II-choice-214 PR:need=枚举
II-choice-216 E:der
`;

// ---------- 开发集 19 题（eval/problems.js 的 dev 部分，按题手标） ----------
const DEV = `
quad-roots P:cmd P:cmd
quad-param X:chk+最值区间
line-parabola P:cmd
trig F:fml M:cmd
isosceles L:cmd
right-median L:cmd
rectangle L:cmd
tangent L:cmd
parallelogram L:cmd
ellipse L:cmd
circle-line L:cmd J:fml
lp M:fml+线性规划
cube G:fml+空间角
pyramid-sphere V:fml+体积
cylinder S:fml+体积 V:fml+体积
moving-point X:chk
prob-cond PR:der+枚举
prob-dist PR:fml+组合数
meeting F:cmd
`;

function parsePart(s) {
  const m = s.match(/^([A-Z]+):([a-z]+)((?:\+[^+=\s]+)*)(?:=(\S+))?$/);
  if (!m || !CATS[m[1]] || !(m[2] in HOW_RANK)) throw new Error('标注写错：' + s);
  const better = m[3] ? m[3].slice(1).split('+') : [];
  if (m[2] === 'inv') better.push('反解');
  return { cat: m[1], how: m[2], better, need: m[4] || null };
}
function parseTable(text) {
  const out = new Map();
  for (const line of text.trim().split('\n')) {
    const [key, ...parts] = line.trim().split(/\s+/);
    if (out.has(key)) throw new Error('重复：' + key);
    out.set(key, parts.map(parsePart));
  }
  return out;
}
export const bankTable = parseTable(BANK);
export const gaokaoTable = parseTable(GAOKAO);
export const devTable = parseTable(DEV);

// 一问在给定能力下的做法
function partHow(p, caps) {
  if (p.how === 'need' && caps.has(p.need)) return 'cmd';
  for (const c of p.better) if (caps.has(c)) return c === '组合数' ? (HOW_RANK[p.how] > 1 ? 'fml' : p.how) : 'cmd';
  return p.how;
}
// 一道题的做法：取最差的一问；证明、说明（J:none）不算“所求的量”，另记
export function problemHow(parts, caps = new Set()) {
  const qs = parts.filter((p) => !(p.cat === 'J' && p.how === 'none')) ;
  const use = qs.length ? qs : parts;
  let worst = 'cmd';
  for (const p of use) { const h = partHow(p, caps); if (HOW_RANK[h] > HOW_RANK[worst]) worst = h; }
  return worst;
}
const strict = (h) => HOW_RANK[h] <= 1; // 命令或公式：图里算得出
const literal = (h) => HOW_RANK[h] <= 2; // 含推导、反问题（按约定第 0 节的字面）

const LAYER_GROUP = {
  unusable: '图没画成', 'cmd-model': '图没画成', 'cmd-engine': '图没画成', unresolved: '图没画成',
  'facts-missing': '条件没画对', 'facts-value': '条件没画对', 'answer-geo': '答案的方程或点没画对',
  'flaws-fig': '图或说明有查得出的毛病', 'flaws-text': '图或说明有查得出的毛病',
  'nums-none': '所求没算对', 'nums-wrong': '所求没算对', 'nums-textonly': '所求没算对', 'nums-wrongobj': '所求没算对', 'nums-partial': '所求没算对',
  'human-other': '自动判对、人工判错', 'human-fig': '自动判对、人工判错', 'human-text': '自动判对、人工判错', 'human-textonly': '自动判对、人工判错', 'human-word': '自动判对、人工判错',
  unreviewed: '自动判对、没核对', ok: '全对',
};
const GROUP_ORDER = ['图没画成', '条件没画对', '答案的方程或点没画对', '图或说明有查得出的毛病', '所求没算对', '自动判对、人工判错', '自动判对、没核对', '全对'];

function main() {
  const RUN = 'train/real/practice/attempts/shuxing-2b-v3-2026-12-01T08-03-37.jsonl';
  const LAYERS_FILE = 'train/teacher/runs/shuxing-2b-v3-2026-12-01T08-03-37/problem-layers.jsonl';
  const practiced = new Set(read(RUN).filter((r) => r.kind === 'summary').map((r) => r.id));
  const reserved = new Set(fs.readFileSync(path.join(ROOT, 'docs/team/reserved-ids.txt'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));
  const probs = read('train/real/practice/problems.jsonl').filter((p) => practiced.has(p.id));
  for (const p of probs) {
    if (p.split !== 'train') throw new Error('练过的题里有非 train 划分的：' + p.id);
    if (reserved.has(p.id)) throw new Error('练过的题里有预留题：' + p.id);
  }
  const layerOf = new Map(read(LAYERS_FILE).map((r) => [r.id, r.layer]));

  const rows = [];
  const usedFam = new Set(), usedGk = new Set();
  for (const p of probs) {
    let parts;
    if (p.source === 'bank') { parts = bankTable.get(p.family); usedFam.add(p.family); }
    else { const k = p.id.replace(/^gk-/, ''); parts = gaokaoTable.get(k); usedGk.add(k); }
    if (!parts) throw new Error('没有标注：' + p.id + ' ' + (p.family || ''));
    const layer = layerOf.get(p.id);
    if (!layer) throw new Error('分层里没有：' + p.id);
    rows.push({ id: p.id, source: p.source, type: p.source === 'bank' ? p.family : p.type, cat: parts[0].cat, parts, layer, group: LAYER_GROUP[layer], how: problemHow(parts), hasProof: parts.some((x) => x.cat === 'J' && x.how === 'none') });
  }
  for (const k of bankTable.keys()) if (!usedFam.has(k)) throw new Error('多余的题族标注：' + k);
  for (const k of gaokaoTable.keys()) if (!usedGk.has(k)) throw new Error('多余的高考题标注：' + k);
  if (rows.length !== 948) throw new Error('题数不是 948：' + rows.length);
  const failed = rows.filter((r) => r.group === '所求没算对');
  if (failed.length !== 467) throw new Error('所求没算对不是 467：' + failed.length);

  // 一道题算在哪个类别：题库按第一问（同族共用），高考题只有一问
  const md = [];
  const pct = (a, b) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '—');
  md.push('# 所求普查（任务四，2026-12-03）', '');
  md.push('由 `node train/teacher/census.mjs` 生成，别手改。标注规则见脚本开头；逐题结果在 `train/teacher/census.jsonl`。', '');
  md.push('- **量的**：每类多少道题（练习 948 道全部，题库按题族——脚本核对过 122 个题族每族只有一种问法；高考 362 道逐题读题干手标）、每类卡在哪一层（12-01 第三版练习、每题走得最远的那一遍，`layers.mjs`）。');
  md.push('- **估的**：引擎现状（命令 / 公式 / 推导 / 反问题 / 缺能力 / 只能核对 / 判不出）是 Claude 按命令清单（`public/lib/scene.js`）和题干判断的，没有逐题写命令跑；开发集没做对的 9 题手写命令跑过（`train/teacher/ideal/`），是这一列唯一量过的部分。能力“解锁几道”按这一列算，也是估。');
  md.push('- 标注只有 Claude 一个人做，没人复核；高考题只读了题干（有的条件看不全），个别题的做法可能标偏一级。', '');

  // 表一：类别 × 题数 × 卡在哪一层 × 引擎现状
  md.push('## 表一 类别 × 题数 × 卡在哪一层 × 引擎现状', '');
  md.push('一道题算进它（第一问）的类别。“所求没算对”= 6 遍里没有一遍把所求算对的 467 道。引擎现状按整道题最差的一问（证明、说明不算所求，另数）。', '');
  md.push(`| 类别 | 大类 | 题数（题库/高考） | 所求没算对 | ${GROUP_ORDER.filter((g) => g !== '所求没算对').join(' | ')} | 命令 | 公式 | 推导 | 反问题 | 缺能力 | 只能核对 | 判不出 |`);
  md.push(`|---|---|---|---|${GROUP_ORDER.filter((g) => g !== '所求没算对').map(() => '---').join('|')}|---|---|---|---|---|---|---|`);
  const cats = Object.keys(CATS).filter((c) => rows.some((r) => r.cat === c)).sort((a, b) => rows.filter((r) => r.cat === b).length - rows.filter((r) => r.cat === a).length);
  for (const c of cats) {
    const rs = rows.filter((r) => r.cat === c);
    const nb = rs.filter((r) => r.source === 'bank').length;
    const g = (name) => rs.filter((r) => r.group === name).length || '';
    const h = (name) => rs.filter((r) => r.how === name).length || '';
    md.push(`| ${CATS[c]} | ${GROUP[c]} | ${rs.length}（${nb}/${rs.length - nb}） | ${g('所求没算对')} | ${GROUP_ORDER.filter((x) => x !== '所求没算对').map(g).join(' | ')} | ${['cmd', 'fml', 'der', 'inv', 'need', 'chk', 'none'].map(h).join(' | ')} |`);
  }
  const all = (f) => rows.filter(f).length;
  md.push(`| **合计** | | ${rows.length}（${all((r) => r.source === 'bank')}/${all((r) => r.source !== 'bank')}） | ${failed.length} | ${GROUP_ORDER.filter((x) => x !== '所求没算对').map((g) => all((r) => r.group === g)).join(' | ')} | ${['cmd', 'fml', 'der', 'inv', 'need', 'chk', 'none'].map((h) => all((r) => r.how === h)).join(' | ')} |`);
  md.push('');
  md.push(`另有 ${all((r) => r.hasProof)} 道题带“证明”一问（不算所求的量，靠说明）。高考选择题 ${all((r) => r.type === 'choice')} 道最后都还要“算出的值对上选项”，这是程序的事（核对时比选项的值），不算引擎能力。`, '');

  // 按来源、所求没算对的引擎现状
  md.push('## 表二 引擎现状：全部 948 道和所求没算对的 467 道', '');
  md.push('| 引擎现状 | 题库（586） | 高考（362） | 合计 948 | 其中所求没算对（467） |');
  md.push('|---|---|---|---|---|');
  for (const h of ['cmd', 'fml', 'der', 'inv', 'need', 'chk', 'none']) {
    md.push(`| ${HOW_NAME[h]} | ${all((r) => r.source === 'bank' && r.how === h)} | ${all((r) => r.source !== 'bank' && r.how === h)} | ${all((r) => r.how === h)} | ${failed.filter((r) => r.how === h).length} |`);
  }
  md.push('');

  // 能力：贪心按“在 467 道里让多少道变成图里算得出（命令或公式）”排序
  const capsAll = [...new Set([...bankTable.values(), ...gaokaoTable.values()].flat().flatMap((p) => [...p.better, ...(p.need ? [p.need] : [])]))];
  const countStrict = (set, caps) => set.filter((r) => strict(problemHow(r.parts, caps))).length;
  const chosen = [];
  const capRows = [];
  let caps = new Set();
  let remaining = [...capsAll];
  while (remaining.length) {
    let best = null;
    for (const c of remaining) {
      const next = new Set([...caps, c]);
      const gain = countStrict(failed, next) - countStrict(failed, caps);
      const gainAll = countStrict(rows, next) - countStrict(rows, caps);
      const solo = countStrict(failed, new Set([c])) - countStrict(failed, new Set());
      if (!best || gain > best.gain || (gain === best.gain && gainAll > best.gainAll)) best = { c, gain, gainAll, solo };
    }
    chosen.push(best.c);
    caps = new Set([...caps, best.c]);
    remaining = remaining.filter((c) => c !== best.c);
    // 补了这条以后从“公式”变“命令”的（不解锁，但少一个模型写公式的地方）
    const upgraded = rows.filter((r) => r.parts.some((p) => partHow(p, new Set([best.c])) === 'cmd' && p.how === 'fml')).length;
    capRows.push({ ...best, total467: countStrict(failed, caps), total948: countStrict(rows, caps), upgraded });
  }
  const CAP_NOTE = {
    反解: '`a = Slider(...)` 加一句“让某个图里的量等于给定值”，引擎反求 a（重算依赖它的对象再求根）；改 `public/lib/scene.js`',
    数列: '数列对象：通项或递推、第 n 项、前 n 项和、按条件反求首项公差；`scene.js` 加命令',
    复数: '复数 i 的四则运算、共轭、模、实部虚部，结果显示成 a+bi；`scene.js` 的表达式求值',
    集合: '有限集合、区间的交并补、元素个数、整数解；`scene.js` 加对象类型',
    展开: '多项式展开取某项系数（含两个变量）；`scene.js` 加命令（要一个小的多项式运算）',
    枚举: '在小的样本空间里逐个数（取数、排列、骰子），算个数或概率；`scene.js` 加命令',
    区间: '解不等式、把区间（含无穷、开闭）显示出来；`scene.js` 加命令和显示',
    最值区间: '函数在闭区间上的最大值、最小值（连端点一起比）；`scene.js` 加 Maximum/Minimum',
    方程显示: '把引擎算出的直线、圆、圆锥曲线的方程直接显示（现在只能用 Text 模板拼系数）；`scene.js` 的 formatValue',
    体积: '立体对象的体积、表面积、侧面积（现在只能写公式）；`scene.js` 加 Volume/SurfaceArea',
    圆锥曲线: '圆锥曲线的焦点、顶点、准线、渐近线、离心率命令；`scene.js`',
    组合数: '组合数、排列数、阶乘函数（计数的道理仍是模型的，只到“公式”）；`scene.js` 的函数表',
    统计: '平均数、方差、标准差函数；`scene.js` 的函数表',
    线性规划: '在可行域上求目标函数最值（现在要自己求顶点再比）；`scene.js`',
    空间角: '空间两直线、线面、二面角；`scene.js`',
  };
  md.push('## 表三 引擎要补的能力，按“解锁多少道”排', '');
  md.push('“解锁”= 补了以后这道题从“推导 / 反问题 / 缺能力”变成“图里算得出”（命令或公式）。按 467 道里的增量贪心排序（前面的已经补上再算下一条）。“单独补”= 只补这一条时 467 道里解锁几道。“公式变命令”= 不解锁、但模型少写一个公式的题数（948 道里）。全是估（见开头）。', '');
  md.push('| 顺序 | 能力 | 467 道里多解锁 | 单独补 | 累计（467） | 948 道里多解锁 | 累计（948） | 公式变命令 | 要做什么 |');
  md.push('|---|---|---|---|---|---|---|---|---|');
  capRows.forEach((r, i) => md.push(`| ${i + 1} | ${r.c} | ${r.gain} | ${r.solo} | ${r.total467} | ${r.gainAll} | ${r.total948} | ${r.upgraded} | ${CAP_NOTE[r.c] || ''} |`));
  md.push('');

  // 第 0 节的线
  const now = countStrict(failed, new Set());
  const top5 = new Set(chosen.slice(0, 5));
  const with5 = countStrict(failed, top5);
  const lit = failed.filter((r) => literal(r.how)).length;
  const lit5 = failed.filter((r) => literal(problemHow(r.parts, top5))).length;
  md.push('## 对照约定第 0 节的线（467 道所求没算对）', '');
  md.push('| 算法 | 道数 | 占 467 |');
  md.push('|---|---|---|');
  md.push(`| 现在的引擎，图里算得出（命令或公式） | ${now} | ${pct(now, 467)} |`);
  md.push(`| 补前 5 条能力（${[...top5].join('、')}）后，图里算得出 | ${with5} | ${pct(with5, 467)} |`);
  md.push(`| 按第 0 节字面（式子含模型推导、反问题）：现在 | ${lit} | ${pct(lit, 467)} |`);
  md.push(`| 按字面，补前 5 条后 | ${lit5} | ${pct(lit5, 467)} |`);
  md.push('');

  // 开发集
  md.push('## 开发集 19 题', '');
  md.push('| 题 | 问什么 | 引擎现状 |');
  md.push('|---|---|---|');
  for (const [id, parts] of devTable) md.push(`| ${id} | ${parts.map((p) => CATS[p.cat]).join('；')} | ${HOW_NAME[problemHow(parts)]}${parts.some((p) => p.better.length || p.need) ? '（' + [...new Set(parts.flatMap((p) => [...p.better, ...(p.need ? [p.need] : [])]))].join('、') + '）' : ''} |`);
  md.push('');

  fs.writeFileSync(path.join(HERE, 'census.md'), md.join('\n') + '\n');
  fs.writeFileSync(path.join(HERE, 'census.jsonl'), rows.map((r) => JSON.stringify({ id: r.id, source: r.source, type: r.type, cat: r.cat, how: r.how, layer: r.layer, parts: r.parts.map((p) => `${p.cat}:${p.how}${p.better.map((b) => '+' + b).join('')}${p.need ? '=' + p.need : ''}`) })).join('\n') + '\n');
  console.log(md.join('\n'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
