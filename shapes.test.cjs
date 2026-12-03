// node shapes.test.cjs — 모든 모양·사진 수에서 사진 칸 수, 칸 겹침, 좌우 대칭을 확인한다.
const assert = require('node:assert');
const { SHAPES, layoutOf } = require('./shapes.js');

for (const [key, shape] of Object.entries(SHAPES)) {
  for (let count = 12; count <= 120; count += 12) {
    const { cols, slots, decor } = layoutOf(key, count);
    const at = new Set([...slots, ...decor].map(({ r, c }) => `${r},${c}`));
    assert.strictEqual(slots.length, count, `${key} ${count}: 사진 칸 수`);
    assert.strictEqual(at.size, slots.length + decor.length, `${key} ${count}: 칸이 겹침`);
    if (shape.symmetric === false || ['square', 'wide', 'tall'].includes(key)) continue;
    for (const { r, c } of [...slots, ...decor]) assert(at.has(`${r},${cols - 1 - c}`), `${key} ${count}: 좌우 대칭이 아님`);
  }
}
console.log('shapes ok');
