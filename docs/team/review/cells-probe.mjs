// leader 的核对（2026-12-03）：表格里的 π/6、√3/2，App 的“表格里有这些数”这条核对读不读得出。
//   node cells-probe.mjs <基线那棵树> <新引擎那棵树>
import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [oldTree, newTree] = process.argv.slice(2); if (!oldTree || !newTree) throw new Error('用法：node cells-probe.mjs <基线那棵树> <新引擎那棵树>');
const load = async (t) => ({ S: await import(pathToFileURL(path.resolve(t, 'public/lib/scene.js')).href), C: await import(pathToFileURL(path.resolve(t, 'public/lib/checks.js')).href) });
const trees = { 旧: await load(oldTree), 新: await load(newTree) };
const cases = [
  ['表格里有 π/6（条件写 0.5236）', ['t = Table("取值")', 'r1 = Row(t, "x", pi/6)'], [0.5236]],
  ['表格里有 √3/2（条件写 0.866）', ['t = Table("取值")', 'r1 = Row(t, "sin", sqrt(3)/2)'], [0.866]],
  ['表格里有 1/3（条件写 0.3333）', ['t = Table("取值")', 'r1 = Row(t, "p", 1/3)'], [0.3333]],
  ['表格里有 0.25（条件写 0.25）', ['t = Table("取值")', 'r1 = Row(t, "p", 1/4)'], [0.25]],
  ['表格里有 3^17（条件写 129140163）', ['t = Table("取值")', 'r1 = Row(t, "a17", 3^17)'], [129140163]],
];
for (const [name, cmds, values] of cases) {
  const out = [];
  for (const [k, { S, C }] of Object.entries(trees)) {
    const scene = S.buildScene(cmds, {});
    const cells = scene.objects.filter((o) => o.value?.T === 'row').flatMap((o) => o.value.cells);
    const r = C.runCheck(scene, { type: 'cells', values });
    out.push(`${k}：格子 [${cells.join(' | ')}]${scene.errors.length ? `（命令出错 ${scene.errors.length} 条：${JSON.stringify(scene.errors).slice(0, 120)}）` : ''} → ${r.ok ? '过' : '没过'}（${r.detail}）`);
  }
  console.log(`${name}\n  ${out.join('\n  ')}`);
}
