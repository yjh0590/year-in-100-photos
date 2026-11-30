// 액자 배치 모양. '#'이 사진 칸, '.'이 빈 자리이고 모양마다 '#'이 정확히 100개다.
// 칸 번호는 위에서 아래, 왼쪽에서 오른쪽 순서로 매긴다.
(function () {
  const centered = (width, n) => '.'.repeat((width - n) / 2) + '#'.repeat(n) + '.'.repeat((width - n) / 2);

  const SHAPES = {
    square: { name: '정사각', rows: Array(10).fill('#'.repeat(10)) },
    heart: {
      name: '하트',
      rows: ['.####....####.', '######..######', ...Array(3).fill('#'.repeat(14)),
        ...[12, 10, 8, 6, 2].map((n) => centered(14, n))],
    },
    circle: { name: '원', rows: [6, 10, 10, 12, 12, 12, 12, 10, 10, 6].map((n) => centered(12, n)) },
    tree: { name: '트리', rows: [1, 3, 5, 7, 3, 5, 7, 9, 11, 7, 9, 11, 13, 3, 3, 3].map((n) => centered(13, n)) },
    wide: { name: '가로 띠', rows: Array(5).fill('#'.repeat(20)) },
  };

  // 모양 -> { cols, rows, slots: [{ r, c }] } (slots는 칸 번호 순서로 100개)
  function layoutOf(key) {
    const rows = (SHAPES[key] || SHAPES.square).rows;
    const slots = [];
    rows.forEach((line, r) => [...line].forEach((ch, c) => { if (ch === '#') slots.push({ r, c }); }));
    return { cols: rows[0].length, rows: rows.length, slots };
  }

  window.Shapes = { SHAPES, layoutOf };
})();
