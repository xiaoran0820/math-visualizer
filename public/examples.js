// 内置示例：不需要模型也能体验可视化效果，同时也是作图引擎的测试用例。

export const EXAMPLES = [
  {
    id: 'quadratic',
    label: '含参二次函数',
    problem: '已知函数 $f(x)=x^2-2ax+3$，求 $f(x)$ 在区间 $[0,2]$ 上的最小值 $g(a)$。',
    analysis: {
      title: '含参二次函数在区间上的最值',
      category: '函数',
      knowns: ['$f(x)=x^2-2ax+3$，图像开口向上，对称轴为 $x=a$', '只考虑区间 $[0,2]$ 上的部分'],
      goal: '求 $f(x)$ 在 $[0,2]$ 上的最小值 $g(a)$（用 $a$ 表示）',
      layout: '对称轴 $x=a$ 随参数移动，用滑块 a 控制；区间 $[0,2]$ 上的图像单独加粗。最小值点横坐标 $m$：$a<0$ 时 $m=0$，$0\\le a\\le 2$ 时 $m=a$，$a>2$ 时 $m=2$。',
      commands: [
        'a = Slider(-1, 3, 1) "参数 a"',
        'f(x) = x^2 - 2a x + 3 "y = f(x)"',
        'g(x) = Function(x^2 - 2a x + 3, 0, 2) #hl',
        'Segment((0, 0), (2, 0)) #hl',
        'l: x = a "x = a" #aux',
        'm = If(a < 0, 0, If(a > 2, 2, a))',
        'P = (m, f(m)) "最小值点" #result',
        'Text("a = {a} 时，最小值 g(a) = {f(m)}", (-1.8, 9.2))',
        'ZoomIn(-2, -7, 5, 10)',
      ],
      insight: '拖动滑块 a，观察对称轴 $x=a$ 与区间 $[0,2]$ 的位置关系：轴在区间左侧、区间内、区间右侧时，最小值分别在 $x=0$、顶点、$x=2$ 处取得。',
    },
    solution: `**思路**：二次函数开口向上，最小值取决于对称轴 $x=a$ 与区间 $[0,2]$ 的位置，分三种情况讨论。

1. 当 $a<0$ 时，$f(x)$ 在 $[0,2]$ 上单调递增，$g(a)=f(0)=3$；
2. 当 $0\\le a\\le 2$ 时，最小值在顶点处取得，$g(a)=f(a)=3-a^2$；
3. 当 $a>2$ 时，$f(x)$ 在 $[0,2]$ 上单调递减，$g(a)=f(2)=7-4a$。

**答案**：$$g(a)=\\begin{cases}3, & a<0\\\\ 3-a^2, & 0\\le a\\le 2\\\\ 7-4a, & a>2\\end{cases}$$`,
  },
  {
    id: 'isosceles',
    label: '等腰三角形',
    problem: '如图，在 $\\triangle ABC$ 中，$AB=AC=5$，$BC=6$，$D$ 为 $BC$ 的中点，$DE\\perp AC$ 于点 $E$。求 $DE$ 的长。',
    analysis: {
      title: '等腰三角形中的垂线段',
      category: '平面几何',
      knowns: ['$AB=AC=5$，$BC=6$', '$D$ 为 $BC$ 中点', '$DE\\perp AC$，垂足为 $E$'],
      goal: '求 $DE$ 的长',
      layout: '取 BC 中点 D 为原点，B(-3,0)、C(3,0)；由 AB=5、BD=3 得 AD=4，所以 A(0,4)。A 放在 BC 的垂直平分线上，拖动时始终保持等腰。',
      commands: [
        'ShowAxes(false)',
        'B = (-3, 0) #fixed',
        'C = (3, 0) #fixed',
        'A = Point(PerpendicularBisector(B, C), (0, 4))',
        'Polygon(A, B, C)',
        'Segment(A, B) #eq1',
        'Segment(A, C) #eq1',
        'D = Midpoint(B, C)',
        'Segment(B, D) #eq2',
        'Segment(D, C) #eq2',
        'Segment(A, D) #aux',
        'E = Foot(D, Line(A, C))',
        'Segment(D, E) #hl',
        'Angle(D, E, C)',
        'Angle(A, D, C) #aux',
        'Text("DE = {Distance(D, E)}", (1.6, 4.3))',
      ],
      insight: '等腰三角形“三线合一”：$AD\\perp BC$。在 $\\triangle ADC$ 中用面积法：$AD\\cdot DC = AC\\cdot DE$。上下拖动顶点 $A$，观察 $DE$ 如何变化。',
    },
    solution: `**思路**：连接 $AD$，利用“三线合一”得 $AD\\perp BC$，再用等面积法求 $DE$。

1. 因为 $AB=AC$，$D$ 是 $BC$ 中点，所以 $AD\\perp BC$，$DC=3$；
2. 在 $\\mathrm{Rt}\\triangle ADC$ 中，$AD=\\sqrt{AC^2-DC^2}=\\sqrt{25-9}=4$；
3. 由 $S_{\\triangle ADC}=\\dfrac12 AD\\cdot DC=\\dfrac12 AC\\cdot DE$，得 $DE=\\dfrac{4\\times 3}{5}$。

**答案**：$DE=\\dfrac{12}{5}$。`,
  },
  {
    id: 'cube',
    label: '正方体异面直线',
    problem: '在正方体 $ABCD-A_1B_1C_1D_1$ 中，$E$ 为棱 $BB_1$ 的中点，求异面直线 $AE$ 与 $B_1C$ 所成角的余弦值。',
    analysis: {
      title: '正方体中异面直线所成的角',
      category: '立体几何',
      knowns: ['正方体 $ABCD-A_1B_1C_1D_1$', '$E$ 为棱 $BB_1$ 的中点'],
      goal: '求异面直线 $AE$ 与 $B_1C$ 所成角的余弦值',
      layout: '设棱长为 2，以 D 为原点，DA、DC、DD₁ 分别为 x、y、z 轴：A(2,0,0)、B(2,2,0)、C(0,2,0)、B₁(2,2,2)，E(2,2,1)。取 BC 中点 F(1,2,0)，则 EF∥B₁C。',
      commands: [
        'D = (0, 0, 0)', 'A = (2, 0, 0)', 'B = (2, 2, 0)', 'C = (0, 2, 0)',
        'D1 = (0, 0, 2)', 'A1 = (2, 0, 2)', 'B1 = (2, 2, 2)', 'C1 = (0, 2, 2)',
        'Segment(A, B)', 'Segment(B, C)', 'Segment(C, D)', 'Segment(D, A)',
        'Segment(A1, B1)', 'Segment(B1, C1)', 'Segment(C1, D1)', 'Segment(D1, A1)',
        'Segment(A, A1)', 'Segment(B, B1)', 'Segment(C, C1)', 'Segment(D, D1)',
        'E = Midpoint(B, B1)',
        'Segment(A, E) #hl',
        'Segment(B1, C) #hl',
        'F = Midpoint(B, C) #aux',
        'Segment(E, F) #aux',
        'Segment(A, F) #aux',
        'Angle(A, E, F) "θ"',
      ],
      insight: '取 $BC$ 中点 $F$，由中位线得 $EF\\parallel B_1C$，所以 $\\angle AEF$（或其补角）就是所求角。拖动图形旋转观察，被遮挡的棱自动显示为虚线。',
    },
    solution: `**思路**：平移 $B_1C$，把异面直线所成的角转化为相交直线的夹角。

1. 取 $BC$ 中点 $F$，在 $\\triangle BB_1C$ 中，$EF$ 是中位线，所以 $EF\\parallel B_1C$，$\\angle AEF$ 即为所求角（或其补角）；
2. 设棱长为 2：$AE=\\sqrt{2^2+1^2}=\\sqrt5$，$EF=\\dfrac12 B_1C=\\sqrt2$，$AF=\\sqrt{2^2+1^2}=\\sqrt5$；
3. 由余弦定理：$\\cos\\angle AEF=\\dfrac{AE^2+EF^2-AF^2}{2\\cdot AE\\cdot EF}=\\dfrac{5+2-5}{2\\sqrt{10}}=\\dfrac{\\sqrt{10}}{10}$。

**答案**：$\\dfrac{\\sqrt{10}}{10}$。`,
  },
  {
    id: 'moving-point',
    label: '动点问题',
    problem: '如图，正方形 $ABCD$ 的边长为 4，点 $P$ 从点 $A$ 出发，沿 $A\\to B\\to C$ 运动。设点 $P$ 运动的路程为 $x$，$\\triangle APD$ 的面积为 $y$，求 $y$ 关于 $x$ 的函数关系式。',
    analysis: {
      title: '正方形边上的动点与面积',
      category: '函数',
      knowns: ['正方形 $ABCD$ 边长为 4', '点 $P$ 沿 $A\\to B\\to C$ 运动，路程为 $x$', '$y=S_{\\triangle APD}$'],
      goal: '求 $y$ 关于 $x$ 的函数关系式',
      layout: 'A(0,4)、B(0,0)、C(4,0)、D(4,4)。路程 x 用滑块 s 表示：s≤4 时 P 在 AB 上，P=(0,4−s)；s>4 时 P 在 BC 上，P=(s−4,0)。',
      commands: [
        'ShowAxes(false)',
        'A = (0, 4) #fixed', 'B = (0, 0) #fixed', 'C = (4, 0) #fixed', 'D = (4, 4) #fixed',
        'Polygon(A, B, C, D)',
        's = Slider(0, 8, 2) "路程 x"',
        'P = (If(s <= 4, 0, s - 4), If(s <= 4, 4 - s, 0)) #hl',
        'Polygon(A, P, D) #hl',
        'Text("x = {s}，y = S△APD = {Area(Polygon(A, P, D))}", (0, 5))',
      ],
      insight: '点击滑块旁的播放按钮让点 $P$ 运动：在 $AB$ 上时面积随 $x$ 均匀增大，到 $BC$ 上后高始终等于 4，面积保持不变。',
    },
    solution: `**思路**：按点 $P$ 所在的边分段讨论，以 $AD$ 为底求高。

1. 当 $0\\le x\\le 4$ 时，$P$ 在 $AB$ 上，$AP=x$，$y=\\dfrac12\\cdot AD\\cdot AP=2x$；
2. 当 $4<x\\le 8$ 时，$P$ 在 $BC$ 上，$P$ 到 $AD$ 的距离恒为 4，$y=\\dfrac12\\times4\\times4=8$。

**答案**：$$y=\\begin{cases}2x, & 0\\le x\\le 4\\\\ 8, & 4<x\\le 8\\end{cases}$$`,
  },
  {
    id: 'ellipse',
    label: '椭圆与直线',
    problem: '已知椭圆 $C:\\dfrac{x^2}{4}+\\dfrac{y^2}{3}=1$，直线 $l:y=x+m$ 与椭圆 $C$ 交于 $A$、$B$ 两点。当 $m=1$ 时，求弦长 $|AB|$。',
    analysis: {
      title: '直线与椭圆相交的弦长',
      category: '解析几何',
      knowns: ['椭圆 $C:\\dfrac{x^2}{4}+\\dfrac{y^2}{3}=1$', '直线 $l:y=x+m$ 与 $C$ 交于 $A$、$B$'],
      goal: '当 $m=1$ 时，求弦长 $|AB|$',
      layout: '椭圆 a=2、b=√3、c=1，焦点 F₁(-1,0)、F₂(1,0)。直线斜率为 1，截距 m 用滑块控制，交点由程序自动求出。',
      commands: [
        'm = Slider(-3, 3, 1) "截距 m"',
        'E: x^2/4 + y^2/3 = 1 "C"',
        'l: y = x + m "l"',
        'A = Intersect(E, l, 1)',
        'B = Intersect(E, l, 2)',
        'Segment(A, B) #hl',
        'F1 = (-1, 0) #fixed #aux',
        'F2 = (1, 0) #fixed #aux',
        'Text("|AB| = {Distance(A, B)}", (-3.7, 2.6))',
        'ZoomIn(-4, -3, 4, 3)',
      ],
      insight: '拖动滑块 $m$：直线平移时弦长随之变化，当 $|m|>\\sqrt7$ 时直线与椭圆没有交点。',
    },
    solution: `**思路**：联立直线与椭圆方程，用韦达定理和弦长公式。

1. 当 $m=1$ 时，把 $y=x+1$ 代入椭圆方程：$\\dfrac{x^2}{4}+\\dfrac{(x+1)^2}{3}=1$，整理得 $7x^2+8x-8=0$；
2. $x_1+x_2=-\\dfrac87$，$x_1x_2=-\\dfrac87$，所以 $|x_1-x_2|=\\sqrt{\\dfrac{64}{49}+\\dfrac{32}{7}}=\\dfrac{12\\sqrt2}{7}$；
3. 弦长 $|AB|=\\sqrt{1+k^2}\\,|x_1-x_2|=\\sqrt2\\cdot\\dfrac{12\\sqrt2}{7}$。

**答案**：$|AB|=\\dfrac{24}{7}$。`,
  },
  {
    id: 'meeting',
    label: '相遇问题（线段图）',
    problem: '甲、乙两车同时从相距 360 千米的两地相向而行，甲车每小时行 70 千米，乙车每小时行 50 千米。经过几小时两车相遇？相遇时甲车行了多少千米？',
    analysis: {
      title: '相向而行的相遇问题',
      category: '应用题',
      knowns: ['两地相距 360 千米', '甲车速度 70 千米/时，乙车速度 50 千米/时', '两车同时出发、相向而行'],
      goal: '求相遇时间，以及相遇时甲车行驶的路程',
      layout: '线段图：1 个单位长度表示 30 千米，全程 12 个单位。时间 t 用滑块控制：甲车位置 70t÷30，乙车位置 12−50t÷30。',
      commands: [
        'ShowAxes(false)',
        'A = (0, 0) "甲地" #fixed',
        'B = (12, 0) "乙地" #fixed',
        'Segment(A, B)',
        'Brace(A, B, "全程 360 千米")',
        't = Slider(0, 3, 1.5) "时间 t（小时）"',
        'P = (70t/30, 0) #hl #nolabel',
        'Q = (12 - 50t/30, 0) #result #nolabel',
        'Segment(A, P) #hl',
        'Segment(Q, B) #result',
        'Brace(P, A, "甲车行 {70t} 千米")',
        'Brace(B, Q, "乙车行 {50t} 千米")',
        'Text("经过 {t} 小时，两车相距 {360 - 120t} 千米", (2.2, 2.8))',
      ],
      insight: '播放时间滑块：两车每小时一共靠近 $70+50=120$ 千米，相距的路程逐渐缩短，$t=3$ 时恰好相遇。',
    },
    solution: `**思路**：相向而行时，相遇时间 = 总路程 ÷ 速度和。

1. 速度和：$70+50=120$（千米/时）；
2. 相遇时间：$360\\div120=3$（小时）；
3. 相遇时甲车行驶：$70\\times3=210$（千米）。

**答案**：经过 3 小时相遇，相遇时甲车行了 210 千米。`,
  },
  {
    id: 'sphere',
    label: '三棱锥外接球',
    problem: '在三棱锥 $P-ABC$ 中，$PA\\perp$ 平面 $ABC$，$AB\\perp BC$，$PA=AB=BC=2$。求三棱锥 $P-ABC$ 外接球的表面积。',
    analysis: {
      title: '三棱锥的外接球',
      category: '立体几何',
      knowns: ['$PA\\perp$ 平面 $ABC$', '$AB\\perp BC$', '$PA=AB=BC=2$'],
      goal: '求外接球的表面积',
      layout: '以 B 为原点：A(2,0,0)、C(0,2,0)，PA 垂直底面，P(2,0,2)。∠PAC 与 ∠PBC 都是直角，所以球心 O 是 PC 的中点 (1,1,1)。',
      commands: [
        'B = (0, 0, 0)', 'A = (2, 0, 0)', 'C = (0, 2, 0)', 'P = (2, 0, 2)',
        'Segment(P, A)', 'Segment(P, B)', 'Segment(A, B)', 'Segment(B, C)', 'Segment(C, A)',
        'Segment(P, C) #hl',
        'Angle(A, B, C)',
        'Angle(P, A, B)',
        'O = Midpoint(P, C) #result',
        'Sphere(O, Distance(O, P)) #aux',
      ],
      insight: '$\\angle PAC$ 和 $\\angle PBC$ 都是直角，斜边 $PC$ 的中点到四个顶点距离相等，就是球心。旋转图形可以看到球面与四个顶点的位置关系。',
    },
    solution: `**思路**：找到同时以 $PC$ 为斜边的两个直角三角形，球心是 $PC$ 的中点。

1. $PA\\perp$ 平面 $ABC$，所以 $PA\\perp AC$，$\\angle PAC=90^\\circ$；
2. $BC\\perp AB$，$BC\\perp PA$，所以 $BC\\perp$ 平面 $PAB$，$BC\\perp PB$，$\\angle PBC=90^\\circ$；
3. 所以 $PC$ 的中点 $O$ 到 $P$、$A$、$B$、$C$ 的距离都等于 $\\dfrac12 PC$；$PC=\\sqrt{PA^2+AB^2+BC^2}=2\\sqrt3$，$R=\\sqrt3$；
4. 表面积 $S=4\\pi R^2=12\\pi$。

**答案**：$12\\pi$。`,
  },
];

// ---------------- 日文、英文版 ----------------
// 题目、题意分析、解题思路按语言重写；作图命令里的文字标签也换成对应语言，坐标和命令本身不变。
// 只写和中文版不同的部分（没有写 commands 的题，命令里本来就没有中文）。有测试检查：每种语言的命令都能执行，
// 从这一版题目里提取的条件都满足，英文版里没有汉字。
const TEXT = {
  ja: {
    quadratic: {
      label: '文字を含む 2 次関数',
      problem: '関数 $f(x)=x^2-2ax+3$ の区間 $[0,2]$ における最小値 $g(a)$ を求めよ。',
      analysis: {
        title: '区間における 2 次関数の最小値',
        knowns: ['$f(x)=x^2-2ax+3$ のグラフは下に凸で、軸は $x=a$', '区間 $[0,2]$ の部分だけを考える'],
        goal: '$f(x)$ の $[0,2]$ における最小値 $g(a)$ を $a$ で表す',
        layout: '軸 $x=a$ はパラメータとともに動くので、スライダー a で動かす。区間 $[0,2]$ の部分は太線で表示。最小値をとる点の $x$ 座標 $m$ は、$a<0$ のとき $m=0$、$0\\le a\\le 2$ のとき $m=a$、$a>2$ のとき $m=2$。',
        commands: [
          'a = Slider(-1, 3, 1) "パラメータ a"',
          'f(x) = x^2 - 2a x + 3 "y = f(x)"',
          'g(x) = Function(x^2 - 2a x + 3, 0, 2) #hl',
          'Segment((0, 0), (2, 0)) #hl',
          'l: x = a "x = a" #aux',
          'm = If(a < 0, 0, If(a > 2, 2, a))',
          'P = (m, f(m)) "最小値をとる点" #result',
          'Text("a = {a} のとき、最小値 g(a) = {f(m)}", (-1.8, 9.2))',
          'ZoomIn(-2, -7, 5, 10)',
        ],
        insight: 'スライダー a を動かして、軸 $x=a$ と区間 $[0,2]$ の位置関係を観察しよう。軸が区間の左・中・右にあるとき、最小値はそれぞれ $x=0$・頂点・$x=2$ でとる。',
      },
      solution: `**方針**：下に凸な 2 次関数の最小値は、軸 $x=a$ と区間 $[0,2]$ の位置関係で決まるので、3 つの場合に分ける。

1. $a<0$ のとき、$f(x)$ は $[0,2]$ で増加するので、$g(a)=f(0)=3$。
2. $0\\le a\\le 2$ のとき、頂点で最小となり、$g(a)=f(a)=3-a^2$。
3. $a>2$ のとき、$f(x)$ は $[0,2]$ で減少するので、$g(a)=f(2)=7-4a$。

**答え**：$$g(a)=\\begin{cases}3, & a<0\\\\ 3-a^2, & 0\\le a\\le 2\\\\ 7-4a, & a>2\\end{cases}$$`,
    },
    isosceles: {
      label: '二等辺三角形',
      problem: '図のように、$\\triangle ABC$ において $AB=AC=5$、$BC=6$ である。辺 $BC$ の中点を $D$ とし、$D$ から辺 $AC$ に垂線 $DE$ を下ろす（$DE\\perp AC$）。$DE$ の長さを求めよ。',
      analysis: {
        title: '二等辺三角形の中の垂線',
        knowns: ['$AB=AC=5$、$BC=6$', '$D$ は $BC$ の中点', '$DE\\perp AC$、垂線の足は $E$'],
        goal: '$DE$ の長さを求める',
        layout: 'BC の中点 D を原点にとり、B(-3,0)、C(3,0)。AB=5、BD=3 より AD=4 なので A(0,4)。A は BC の垂直二等分線上に置くので、ドラッグしても二等辺三角形のまま。',
        insight: '二等辺三角形では、頂点と底辺の中点を結ぶ線分は底辺に垂直：$AD\\perp BC$。$\\triangle ADC$ の面積を 2 通りに表すと $AD\\cdot DC = AC\\cdot DE$。頂点 $A$ を上下にドラッグして、$DE$ の変化を観察しよう。',
      },
      solution: `**方針**：$AD$ を結ぶと、二等辺三角形の性質から $AD\\perp BC$。面積を 2 通りに表して $DE$ を求める。

1. $AB=AC$ で $D$ は $BC$ の中点なので、$AD\\perp BC$、$DC=3$。
2. 直角三角形 $ADC$ で、$AD=\\sqrt{AC^2-DC^2}=\\sqrt{25-9}=4$。
3. $S_{\\triangle ADC}=\\dfrac12 AD\\cdot DC=\\dfrac12 AC\\cdot DE$ より、$DE=\\dfrac{4\\times 3}{5}$。

**答え**：$DE=\\dfrac{12}{5}$`,
    },
    cube: {
      label: '立方体とねじれの位置',
      problem: '立方体 $ABCD-A_1B_1C_1D_1$ において、辺 $BB_1$ の中点を $E$ とする。ねじれの位置にある 2 直線 $AE$ と $B_1C$ のなす角を $\\theta$ とするとき、$\\cos\\theta$ を求めよ。',
      analysis: {
        title: 'ねじれの位置にある 2 直線のなす角',
        knowns: ['立方体 $ABCD-A_1B_1C_1D_1$', '$E$ は辺 $BB_1$ の中点'],
        goal: 'ねじれの位置にある直線 $AE$ と $B_1C$ のなす角の余弦を求める',
        layout: '1 辺を 2 とし、D を原点、DA・DC・DD₁ をそれぞれ x・y・z 軸にとる：A(2,0,0)、B(2,2,0)、C(0,2,0)、B₁(2,2,2)、E(2,2,1)。BC の中点 F(1,2,0) をとると EF∥B₁C。',
        insight: '$BC$ の中点を $F$ とすると、中点連結定理より $EF\\parallel B_1C$ なので、$\\angle AEF$（またはその補角）が求める角。図をドラッグして回転させよう。隠れた辺は自動で点線になる。',
      },
      solution: `**方針**：$B_1C$ を平行移動して、ねじれの位置にある 2 直線のなす角を、交わる 2 直線のなす角に直す。

1. $BC$ の中点を $F$ とすると、$\\triangle BB_1C$ で中点連結定理より $EF\\parallel B_1C$。よって $\\angle AEF$（またはその補角）が求める角。
2. 1 辺を 2 とすると、$AE=\\sqrt{2^2+1^2}=\\sqrt5$、$EF=\\dfrac12 B_1C=\\sqrt2$、$AF=\\sqrt{2^2+1^2}=\\sqrt5$。
3. 余弦定理より $\\cos\\angle AEF=\\dfrac{AE^2+EF^2-AF^2}{2\\cdot AE\\cdot EF}=\\dfrac{5+2-5}{2\\sqrt{10}}=\\dfrac{\\sqrt{10}}{10}$。

**答え**：$\\dfrac{\\sqrt{10}}{10}$`,
    },
    'moving-point': {
      label: '動点の問題',
      problem: '1 辺の長さが 4 の正方形 $ABCD$ がある。点 $P$ は点 $A$ を出発し、$A\\to B\\to C$ の順に辺上を動く。$P$ が動いた道のりを $x$、$\\triangle APD$ の面積を $y$ とするとき、$y$ を $x$ の式で表せ。',
      analysis: {
        title: '正方形の辺上を動く点と面積',
        knowns: ['正方形 $ABCD$ の 1 辺は 4', '点 $P$ は $A\\to B\\to C$ と動き、道のりは $x$', '$y=S_{\\triangle APD}$'],
        goal: '$y$ を $x$ の式で表す',
        layout: 'A(0,4)、B(0,0)、C(4,0)、D(4,4)。道のり x をスライダー s で表す：s≤4 のとき P は AB 上で P=(0,4−s)、s>4 のとき P は BC 上で P=(s−4,0)。',
        commands: [
          'ShowAxes(false)',
          'A = (0, 4) #fixed', 'B = (0, 0) #fixed', 'C = (4, 0) #fixed', 'D = (4, 4) #fixed',
          'Polygon(A, B, C, D)',
          's = Slider(0, 8, 2) "道のり x"',
          'P = (If(s <= 4, 0, s - 4), If(s <= 4, 4 - s, 0)) #hl',
          'Polygon(A, P, D) #hl',
          'Text("x = {s}、y = S△APD = {Area(Polygon(A, P, D))}", (0, 5))',
        ],
        insight: 'スライダー横の再生ボタンで点 $P$ を動かそう。$AB$ 上では面積は $x$ に比例して増え、$BC$ 上では高さが常に 4 なので面積は一定になる。',
      },
      solution: `**方針**：点 $P$ がどの辺上にあるかで場合を分け、$AD$ を底辺として高さを考える。

1. $0\\le x\\le 4$ のとき、$P$ は $AB$ 上にあり $AP=x$ なので、$y=\\dfrac12\\cdot AD\\cdot AP=2x$。
2. $4<x\\le 8$ のとき、$P$ は $BC$ 上にあり、$P$ と $AD$ の距離は常に 4 なので、$y=\\dfrac12\\times4\\times4=8$。

**答え**：$$y=\\begin{cases}2x, & 0\\le x\\le 4\\\\ 8, & 4<x\\le 8\\end{cases}$$`,
    },
    ellipse: {
      label: '楕円と直線',
      problem: '楕円 $C:\\dfrac{x^2}{4}+\\dfrac{y^2}{3}=1$ と直線 $l:y=x+m$ が 2 点 $A$、$B$ で交わる。$m=1$ のとき、弦の長さ $|AB|$ を求めよ。',
      analysis: {
        title: '直線が楕円から切り取る弦の長さ',
        knowns: ['楕円 $C:\\dfrac{x^2}{4}+\\dfrac{y^2}{3}=1$', '直線 $l:y=x+m$ と $C$ の交点が $A$、$B$'],
        goal: '$m=1$ のときの弦の長さ $|AB|$ を求める',
        layout: '楕円は a=2、b=√3、c=1 で、焦点は F₁(-1,0)、F₂(1,0)。直線の傾きは 1、切片 m をスライダーで動かす。交点はプログラムが自動で求める。',
        commands: [
          'm = Slider(-3, 3, 1) "切片 m"',
          'E: x^2/4 + y^2/3 = 1 "C"',
          'l: y = x + m "l"',
          'A = Intersect(E, l, 1)',
          'B = Intersect(E, l, 2)',
          'Segment(A, B) #hl',
          'F1 = (-1, 0) #fixed #aux',
          'F2 = (1, 0) #fixed #aux',
          'Text("|AB| = {Distance(A, B)}", (-3.7, 2.6))',
          'ZoomIn(-4, -3, 4, 3)',
        ],
        insight: 'スライダー $m$ を動かすと直線が平行移動し、弦の長さも変わる。$|m|>\\sqrt7$ になると直線と楕円は交わらない。',
      },
      solution: `**方針**：直線と楕円の式を連立し、解と係数の関係と弦の長さの公式を使う。

1. $m=1$ のとき、$y=x+1$ を楕円の式に代入すると $\\dfrac{x^2}{4}+\\dfrac{(x+1)^2}{3}=1$、整理して $7x^2+8x-8=0$。
2. $x_1+x_2=-\\dfrac87$、$x_1x_2=-\\dfrac87$ より、$|x_1-x_2|=\\sqrt{\\dfrac{64}{49}+\\dfrac{32}{7}}=\\dfrac{12\\sqrt2}{7}$。
3. 弦の長さは $|AB|=\\sqrt{1+k^2}\\,|x_1-x_2|=\\sqrt2\\cdot\\dfrac{12\\sqrt2}{7}$。

**答え**：$|AB|=\\dfrac{24}{7}$`,
    },
    meeting: {
      label: '出会いの問題（線分図）',
      problem: '360 km 離れた A 地点と B 地点から、車 P と車 Q が同時に向かい合って出発した。車 P は時速 70 km、車 Q は時速 50 km で走る。2 台が出会うのは出発してから何時間後か。また、出会うまでに車 P は何 km 走ったか。',
      analysis: {
        title: '向かい合って進むときの出会い',
        knowns: ['2 地点の距離は 360 km', '車 P は時速 70 km、車 Q は時速 50 km', '2 台は同時に出発し、向かい合って進む'],
        goal: '出会うまでの時間と、そのとき車 P が走った道のりを求める',
        layout: '線分図：1 目盛りを 30 km とし、全体を 12 目盛りにする。時間 t をスライダーで動かす：車 P の位置は 70t÷30、車 Q の位置は 12−50t÷30。',
        commands: [
          'ShowAxes(false)',
          'A = (0, 0) #fixed',
          'B = (12, 0) #fixed',
          'Segment(A, B)',
          'Brace(A, B, "全体 360 km")',
          't = Slider(0, 3, 1.5) "時間 t（時間）"',
          'P = (70t/30, 0) #hl #nolabel',
          'Q = (12 - 50t/30, 0) #result #nolabel',
          'Segment(A, P) #hl',
          'Segment(Q, B) #result',
          'Brace(P, A, "車 P が {70t} km")',
          'Brace(B, Q, "車 Q が {50t} km")',
          'Text("{t} 時間後、2 台の距離は {360 - 120t} km", (2.2, 2.8))',
        ],
        insight: '時間のスライダーを再生しよう。2 台は 1 時間に合わせて $70+50=120$ km ずつ近づくので、距離はだんだん縮まり、$t=3$ でちょうど出会う。',
      },
      solution: `**方針**：向かい合って進むとき、出会うまでの時間 = 全体の道のり ÷ 速さの和。

1. 速さの和：$70+50=120$（km/時）。
2. 出会うまでの時間：$360\\div120=3$（時間）。
3. 出会うまでに車 P が走った道のり：$70\\times3=210$（km）。

**答え**：3 時間後に出会い、そのとき車 P は 210 km 走っている。`,
    },
    sphere: {
      label: '三角錐の外接球',
      problem: '三角錐 $P-ABC$ において、$PA\\perp$ 平面 $ABC$、$AB\\perp BC$、$PA=AB=BC=2$ である。三角錐 $P-ABC$ の外接球の表面積を求めよ。',
      analysis: {
        title: '三角錐の外接球',
        knowns: ['$PA\\perp$ 平面 $ABC$', '$AB\\perp BC$', '$PA=AB=BC=2$'],
        goal: '外接球の表面積を求める',
        layout: 'B を原点にとる：A(2,0,0)、C(0,2,0)。PA は底面に垂直なので P(2,0,2)。∠PAC と ∠PBC はどちらも直角なので、球の中心 O は PC の中点 (1,1,1)。',
        insight: '$\\angle PAC$ と $\\angle PBC$ はどちらも直角なので、共通の斜辺 $PC$ の中点は 4 つの頂点から等距離にあり、これが球の中心。図を回転させて、球面と 4 つの頂点の位置関係を見てみよう。',
      },
      solution: `**方針**：$PC$ を共通の斜辺とする直角三角形を 2 つ見つければ、球の中心は $PC$ の中点。

1. $PA\\perp$ 平面 $ABC$ なので $PA\\perp AC$、すなわち $\\angle PAC=90^\\circ$。
2. $BC\\perp AB$、$BC\\perp PA$ より $BC\\perp$ 平面 $PAB$ なので $BC\\perp PB$、すなわち $\\angle PBC=90^\\circ$。
3. よって $PC$ の中点 $O$ から $P$、$A$、$B$、$C$ までの距離はすべて $\\dfrac12 PC$。$PC=\\sqrt{PA^2+AB^2+BC^2}=2\\sqrt3$ なので $R=\\sqrt3$。
4. 表面積は $S=4\\pi R^2=12\\pi$。

**答え**：$12\\pi$`,
    },
  },

  en: {
    quadratic: {
      label: 'Quadratic with a parameter',
      problem: 'Let $f(x)=x^2-2ax+3$. Find the minimum value $g(a)$ of $f(x)$ on the interval $[0,2]$.',
      analysis: {
        title: 'Minimum of a quadratic on an interval',
        knowns: ['$f(x)=x^2-2ax+3$ opens upward, with axis of symmetry $x=a$', 'Only the part on $[0,2]$ matters'],
        goal: 'Find the minimum $g(a)$ of $f(x)$ on $[0,2]$ in terms of $a$',
        layout: 'The axis $x=a$ moves with the parameter, so slider a controls it; the graph over $[0,2]$ is drawn bold. The $x$-coordinate $m$ of the minimum point is $0$ when $a<0$, $a$ when $0\\le a\\le 2$, and $2$ when $a>2$.',
        commands: [
          'a = Slider(-1, 3, 1) "parameter a"',
          'f(x) = x^2 - 2a x + 3 "y = f(x)"',
          'g(x) = Function(x^2 - 2a x + 3, 0, 2) #hl',
          'Segment((0, 0), (2, 0)) #hl',
          'l: x = a "x = a" #aux',
          'm = If(a < 0, 0, If(a > 2, 2, a))',
          'P = (m, f(m)) "minimum point" #result',
          'Text("a = {a}: minimum g(a) = {f(m)}", (-1.8, 9.2))',
          'ZoomIn(-2, -7, 5, 10)',
        ],
        insight: 'Drag slider $a$ and watch where the axis $x=a$ sits relative to $[0,2]$: when it is left of, inside or right of the interval, the minimum is at $x=0$, at the vertex, or at $x=2$.',
      },
      solution: `**Idea**: the parabola opens upward, so the minimum depends on where the axis $x=a$ lies relative to $[0,2]$. There are three cases.

1. If $a<0$, $f(x)$ is increasing on $[0,2]$, so $g(a)=f(0)=3$.
2. If $0\\le a\\le 2$, the minimum is at the vertex: $g(a)=f(a)=3-a^2$.
3. If $a>2$, $f(x)$ is decreasing on $[0,2]$, so $g(a)=f(2)=7-4a$.

**Answer**: $$g(a)=\\begin{cases}3, & a<0\\\\ 3-a^2, & 0\\le a\\le 2\\\\ 7-4a, & a>2\\end{cases}$$`,
    },
    isosceles: {
      label: 'Isosceles triangle',
      problem: 'In $\\triangle ABC$, $AB=AC=5$, $BC=6$. Point $D$ is the midpoint of $BC$, and $E$ is the foot of the perpendicular from $D$ to $AC$ ($DE\\perp AC$). Find the length of $DE$.',
      analysis: {
        title: 'A perpendicular in an isosceles triangle',
        knowns: ['$AB=AC=5$, $BC=6$', '$D$ is the midpoint of $BC$', '$DE\\perp AC$, with foot $E$'],
        goal: 'Find the length of $DE$',
        layout: 'Put the midpoint D of BC at the origin: B(-3,0), C(3,0). From AB=5 and BD=3, AD=4, so A(0,4). A lies on the perpendicular bisector of BC, so the triangle stays isosceles while you drag it.',
        insight: 'In an isosceles triangle the median to the base is also an altitude: $AD\\perp BC$. Write the area of $\\triangle ADC$ two ways: $AD\\cdot DC = AC\\cdot DE$. Drag vertex $A$ up and down and watch $DE$ change.',
      },
      solution: `**Idea**: join $AD$. In an isosceles triangle $AD\\perp BC$; then write the area two ways to find $DE$.

1. Since $AB=AC$ and $D$ is the midpoint of $BC$, $AD\\perp BC$ and $DC=3$.
2. In right triangle $ADC$, $AD=\\sqrt{AC^2-DC^2}=\\sqrt{25-9}=4$.
3. From $S_{\\triangle ADC}=\\dfrac12 AD\\cdot DC=\\dfrac12 AC\\cdot DE$, $DE=\\dfrac{4\\times 3}{5}$.

**Answer**: $DE=\\dfrac{12}{5}$`,
    },
    cube: {
      label: 'Skew lines in a cube',
      problem: 'In the cube $ABCD-A_1B_1C_1D_1$, $E$ is the midpoint of edge $BB_1$. Find the cosine of the angle between the skew lines $AE$ and $B_1C$.',
      analysis: {
        title: 'Angle between skew lines in a cube',
        knowns: ['Cube $ABCD-A_1B_1C_1D_1$', '$E$ is the midpoint of edge $BB_1$'],
        goal: 'Find the cosine of the angle between the skew lines $AE$ and $B_1C$',
        layout: 'Take the edge length as 2, D as the origin and DA, DC, DD₁ as the x-, y- and z-axes: A(2,0,0), B(2,2,0), C(0,2,0), B₁(2,2,2), E(2,2,1). With F(1,2,0) the midpoint of BC, EF∥B₁C.',
        insight: 'With $F$ the midpoint of $BC$, the midline gives $EF\\parallel B_1C$, so $\\angle AEF$ (or its supplement) is the angle we want. Drag to rotate the figure; hidden edges are dashed automatically.',
      },
      solution: `**Idea**: translate $B_1C$ so that the angle between the skew lines becomes an angle between two intersecting lines.

1. Let $F$ be the midpoint of $BC$. In $\\triangle BB_1C$, $EF$ is a midline, so $EF\\parallel B_1C$ and $\\angle AEF$ (or its supplement) is the required angle.
2. With edge length 2: $AE=\\sqrt{2^2+1^2}=\\sqrt5$, $EF=\\dfrac12 B_1C=\\sqrt2$, $AF=\\sqrt{2^2+1^2}=\\sqrt5$.
3. By the law of cosines, $\\cos\\angle AEF=\\dfrac{AE^2+EF^2-AF^2}{2\\cdot AE\\cdot EF}=\\dfrac{5+2-5}{2\\sqrt{10}}=\\dfrac{\\sqrt{10}}{10}$.

**Answer**: $\\dfrac{\\sqrt{10}}{10}$`,
    },
    'moving-point': {
      label: 'Moving point',
      problem: 'Square $ABCD$ has side length 4. Point $P$ starts at $A$ and moves along $A\\to B\\to C$. Let $x$ be the distance $P$ has traveled and $y$ the area of $\\triangle APD$. Express $y$ as a function of $x$.',
      analysis: {
        title: 'A point moving around a square',
        knowns: ['Square $ABCD$ with side 4', 'Point $P$ moves along $A\\to B\\to C$; distance traveled $x$', '$y=S_{\\triangle APD}$'],
        goal: 'Express $y$ as a function of $x$',
        layout: 'A(0,4), B(0,0), C(4,0), D(4,4). Slider s stands for the distance x: for s≤4, P is on AB at (0,4−s); for s>4, P is on BC at (s−4,0).',
        commands: [
          'ShowAxes(false)',
          'A = (0, 4) #fixed', 'B = (0, 0) #fixed', 'C = (4, 0) #fixed', 'D = (4, 4) #fixed',
          'Polygon(A, B, C, D)',
          's = Slider(0, 8, 2) "distance x"',
          'P = (If(s <= 4, 0, s - 4), If(s <= 4, 4 - s, 0)) #hl',
          'Polygon(A, P, D) #hl',
          'Text("x = {s}, y = S△APD = {Area(Polygon(A, P, D))}", (0, 5))',
        ],
        insight: 'Press the play button next to the slider to move $P$: on $AB$ the area grows in proportion to $x$; on $BC$ the height is always 4, so the area stays the same.',
      },
      solution: `**Idea**: split into cases by the side $P$ is on, and use $AD$ as the base.

1. For $0\\le x\\le 4$, $P$ is on $AB$ and $AP=x$, so $y=\\dfrac12\\cdot AD\\cdot AP=2x$.
2. For $4<x\\le 8$, $P$ is on $BC$, which is always 4 away from $AD$, so $y=\\dfrac12\\times4\\times4=8$.

**Answer**: $$y=\\begin{cases}2x, & 0\\le x\\le 4\\\\ 8, & 4<x\\le 8\\end{cases}$$`,
    },
    ellipse: {
      label: 'Ellipse and line',
      problem: 'The ellipse $C:\\dfrac{x^2}{4}+\\dfrac{y^2}{3}=1$ and the line $l:y=x+m$ meet at two points $A$ and $B$. For $m=1$, find the chord length $|AB|$.',
      analysis: {
        title: 'Chord cut from an ellipse by a line',
        knowns: ['Ellipse $C:\\dfrac{x^2}{4}+\\dfrac{y^2}{3}=1$', 'Line $l:y=x+m$ meets $C$ at $A$ and $B$'],
        goal: 'For $m=1$, find the chord length $|AB|$',
        layout: 'The ellipse has a=2, b=√3, c=1, with foci F₁(-1,0) and F₂(1,0). The line has slope 1; slider m controls its intercept, and the program finds the intersections.',
        commands: [
          'm = Slider(-3, 3, 1) "intercept m"',
          'E: x^2/4 + y^2/3 = 1 "C"',
          'l: y = x + m "l"',
          'A = Intersect(E, l, 1)',
          'B = Intersect(E, l, 2)',
          'Segment(A, B) #hl',
          'F1 = (-1, 0) #fixed #aux',
          'F2 = (1, 0) #fixed #aux',
          'Text("|AB| = {Distance(A, B)}", (-3.7, 2.6))',
          'ZoomIn(-4, -3, 4, 3)',
        ],
        insight: 'Drag slider $m$: the line shifts and the chord length changes. For $|m|>\\sqrt7$ the line misses the ellipse.',
      },
      solution: `**Idea**: solve the equations of the line and the ellipse together, then use Vieta's formulas and the chord-length formula.

1. For $m=1$, substituting $y=x+1$ into the ellipse gives $\\dfrac{x^2}{4}+\\dfrac{(x+1)^2}{3}=1$, i.e. $7x^2+8x-8=0$.
2. $x_1+x_2=-\\dfrac87$ and $x_1x_2=-\\dfrac87$, so $|x_1-x_2|=\\sqrt{\\dfrac{64}{49}+\\dfrac{32}{7}}=\\dfrac{12\\sqrt2}{7}$.
3. The chord length is $|AB|=\\sqrt{1+k^2}\\,|x_1-x_2|=\\sqrt2\\cdot\\dfrac{12\\sqrt2}{7}$.

**Answer**: $|AB|=\\dfrac{24}{7}$`,
    },
    meeting: {
      label: 'Meeting problem (segment diagram)',
      problem: 'Towns A and B are 360 km apart. Car P leaves town A and car Q leaves town B at the same time, driving toward each other. Car P travels at 70 km/h and car Q at 50 km/h. After how many hours do they meet, and how far has car P traveled by then?',
      analysis: {
        title: 'Two cars driving toward each other',
        knowns: ['The towns are 360 km apart', 'Car P: 70 km/h; car Q: 50 km/h', 'They leave at the same time and drive toward each other'],
        goal: 'Find when they meet and how far car P has traveled by then',
        layout: 'Segment diagram: one unit stands for 30 km, so the whole trip is 12 units. Slider t is the time: car P is at 70t÷30, car Q at 12−50t÷30.',
        commands: [
          'ShowAxes(false)',
          'A = (0, 0) #fixed',
          'B = (12, 0) #fixed',
          'Segment(A, B)',
          'Brace(A, B, "total 360 km")',
          't = Slider(0, 3, 1.5) "time t (hours)"',
          'P = (70t/30, 0) #hl #nolabel',
          'Q = (12 - 50t/30, 0) #result #nolabel',
          'Segment(A, P) #hl',
          'Segment(Q, B) #result',
          'Brace(P, A, "car P: {70t} km")',
          'Brace(B, Q, "car Q: {50t} km")',
          'Text("After {t} h the cars are {360 - 120t} km apart", (2.2, 2.8))',
        ],
        insight: 'Play the time slider: together the cars close $70+50=120$ km every hour, so the gap shrinks until they meet at $t=3$.',
      },
      solution: `**Idea**: when two objects move toward each other, meeting time = total distance ÷ sum of the speeds.

1. Sum of the speeds: $70+50=120$ (km/h).
2. Meeting time: $360\\div120=3$ (hours).
3. Distance car P travels: $70\\times3=210$ (km).

**Answer**: they meet after 3 hours, when car P has traveled 210 km.`,
    },
    sphere: {
      label: 'Circumscribed sphere',
      problem: 'In the triangular pyramid $P-ABC$, $PA\\perp$ plane $ABC$, $AB\\perp BC$, $PA=AB=BC=2$. Find the surface area of the sphere circumscribed about $P-ABC$.',
      analysis: {
        title: 'Circumscribed sphere of a pyramid',
        knowns: ['$PA\\perp$ plane $ABC$', '$AB\\perp BC$', '$PA=AB=BC=2$'],
        goal: 'Find the surface area of the circumscribed sphere',
        layout: 'Put B at the origin: A(2,0,0), C(0,2,0). PA is perpendicular to the base, so P(2,0,2). ∠PAC and ∠PBC are both right angles, so the center O of the sphere is the midpoint of PC, (1,1,1).',
        insight: '$\\angle PAC$ and $\\angle PBC$ are both right angles, so the midpoint of their common hypotenuse $PC$ is equally far from all four vertices: it is the center of the sphere. Rotate the figure to see how the sphere passes through the four vertices.',
      },
      solution: `**Idea**: find two right triangles with the common hypotenuse $PC$; the center of the sphere is the midpoint of $PC$.

1. $PA\\perp$ plane $ABC$, so $PA\\perp AC$ and $\\angle PAC=90^\\circ$.
2. $BC\\perp AB$ and $BC\\perp PA$, so $BC\\perp$ plane $PAB$; hence $BC\\perp PB$ and $\\angle PBC=90^\\circ$.
3. So the midpoint $O$ of $PC$ is at distance $\\dfrac12 PC$ from $P$, $A$, $B$ and $C$. $PC=\\sqrt{PA^2+AB^2+BC^2}=2\\sqrt3$, so $R=\\sqrt3$.
4. The surface area is $S=4\\pi R^2=12\\pi$.

**Answer**: $12\\pi$`,
    },
  },
};

// 按界面语言取示例题（中文或没有翻译时返回中文版）
export function examplesFor(lang) {
  const tr = TEXT[lang];
  if (!tr) return EXAMPLES;
  return EXAMPLES.map((ex) => {
    const x = tr[ex.id];
    if (!x) return ex;
    return { ...ex, label: x.label, problem: x.problem, solution: x.solution, analysis: { ...ex.analysis, ...x.analysis } };
  });
}
