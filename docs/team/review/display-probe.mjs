// leader 的核对（2026-12-03）：同一个数，新旧引擎各显示成什么。
//   node display-probe.mjs <基线那棵树> <新引擎那棵树>
import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [oldTree, newTree] = process.argv.slice(2);
if (!oldTree || !newTree) throw new Error('用法：node display-probe.mjs <基线那棵树> <新引擎那棵树>');
const O = await import(pathToFileURL(path.resolve(oldTree, 'public/lib/scene.js')).href);
const N = await import(pathToFileURL(path.resolve(newTree, 'public/lib/scene.js')).href);
const row = (label, x) => {
  const oldT = (O.isApprox(x) ? '≈' : '') + O.fmtNum(x), oldC = O.fmtCell(x), oldCF = O.fmtCell(x, true);
  const nf = (N.isApprox(x, {}) ? '≈' : '') + N.fmtNum(x, {}), nd = (N.isApprox(x, { decimal: true }) ? '≈' : '') + N.fmtNum(x, { decimal: true });
  console.log(`| ${label} | ${oldT} | ${nf} | ${nd} | ${oldC} | ${N.fmtCell(x)} | ${oldCF} | ${N.fmtCell(x, true)} |`);
};
console.log('| 值 | 旧·文字 | 新·文字（分数优先） | 新·文字（小数优先） | 旧·格子 | 新·格子 | 旧·格子（式子有除号） | 新·格子（式子有除号） |\n|---|---|---|---|---|---|---|---|');
row('3^17 = 129140163', 3 ** 17);
row('C(40,20) = 137846528820', 137846528820);
row('1e8', 1e8); row('112600001', 112600001); row('99999999', 99999999);
row('2^53', 2 ** 53);
row('9.0238', 9.0238); row('4.4999', 4.4999); row('123.456', 123.456); row('12345.67', 12345.67); row('85.5', 85.5); row('0.0238', 0.0238);
row('1/128', 1 / 128); row('21/320', 21 / 320); row('1/8', 1 / 8); row('3/16', 3 / 16); row('1/3', 1 / 3);
row('249/920', 249 / 920);
row('2e-12', 2e-12); row('1.3e-12', 1.3e-12); row('5e-11', 5e-11); row('-0', -0);
row('0.37/3', 0.37 / 3); row('0.37π', 0.37 * Math.PI); row('sqrt(0.37)', Math.sqrt(0.37));
row('0.1+0.2', 0.1 + 0.2); row('2.4', 2.4); row('100/7', 100 / 7); row('π', Math.PI); row('22/7', 22 / 7); row('3.14', 3.14); row('3.14159', 3.14159); row('3.141592653589', 3.141592653589);
row('√2·√2', Math.SQRT2 * Math.SQRT2); row('sin(π)', Math.sin(Math.PI)); row('1e15+0.5', 1e15 + 0.5); row('1179648π', 1179648 * Math.PI);
row('(1+√5)/2', (1 + Math.sqrt(5)) / 2); row('e', Math.E); row('ln2', Math.LN2);
console.log('\n角度：', [30, 22.5, 100 / 3, 180 / 7, 60.00000000001].map((d) => `${d} → 旧 ${(O.isApprox({ T: 'angle', deg: d }) ? '≈' : '') + O.formatValue({ T: 'angle', deg: d })}，新 ${(N.isApprox({ T: 'angle', deg: d }) ? '≈' : '') + N.formatValue({ T: 'angle', deg: d })}`).join('；'));
console.log('点：', [[Math.PI * -56 / 9, 2e-12], [0.5, Math.sqrt(3) / 2], [1 / 3, 2.4]].map((p) => `旧 ${O.formatValue({ T: 'point', x: p[0], y: p[1] })}，新 ${N.formatValue({ T: 'point', x: p[0], y: p[1] })}`).join('；'));
