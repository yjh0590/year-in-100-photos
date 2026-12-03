// '#'은 사진 칸, '.'은 빈 자리다. 이 도안을 지정된 사진 수에 맞춘다.
// 칸 번호는 위에서 아래, 왼쪽에서 오른쪽 순서로 매긴다.
(function () {
  const MAX_SLOTS = 120;
  const centered = (width, n) => '.'.repeat((width - n) / 2) + '#'.repeat(n) + '.'.repeat((width - n) / 2);
  const snowflakeTop = ['........#', '......###', '........#', '##......#', '.###....#', '..####.##', '....#####', '....#####'];
  const snowflakeRows = [...snowflakeTop, '.....####', ...[...snowflakeTop].reverse()]
    .map((half) => half + [...half].reverse().join(''));
  const COMPACT = {
    heart: ['##.##', '#####', '.#.#.', '..#..'],
    tree: ['...#...', '..###..', '...#...', '.#####.', '...#...', '...#...'],
    gift: ['.#.#.', '..#..', '#####', '#...#', '.#.#.'],
    ornament: ['..#..', '.###.', '#####', '.###.'],
    sunrise: ['..#..', '.###.', '#####', '.....', '.###.'],
    snowflake: ['#.#.#', '.#.#.', '.###.', '.#.#.', '#...#'],
  };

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
    diamond: {
      name: '다이아몬드',
      rows: [1, 3, 5, 7, 9, 11, 13, 11, 9, 7, 5, 3, 1].map((n) => centered(13, n)),
    },
    star: {
      name: '별',
      rows: ['......#......', '.....###.....', '.....###.....', '#############',
        '.###########.', '..#########..', '...#######...', '...#######...',
        '..####.####..', '..###...###..', '..#.......#..'],
    },
    cloud: {
      name: '구름',
      rows: ['.....####....', '....######...', '.##########..', '############.',
        '#############', '#############', '.###########.', '..#########..'],
    },
    arch: {
      name: '아치',
      rows: [3, 7, 9, 11, 11, 11, 11, 11, 11, 11, 11].map((n) => centered(11, n)),
    },
    tall: { name: '세로 띠', rows: Array(20).fill('#####') },
    gift: {
      name: '리본 선물', season: '12월 연말', color: 'berry',
      rows: ['..####...####..', '.###.##.##.###.', '..#####.#####..', '.......#.......',
        '###############', '###############', ...Array(4).fill('.######.######.'), '.#############.'],
    },
    ornament: {
      name: '트리 장식볼', season: '12월 연말', color: 'evergreen',
      rows: ['.....###.....', '.....#.#.....', '.....###.....', '....#####....',
        ...[7, 9, 11, 13, 13, 13, 11, 11, 9, 7, 3].map((n) => centered(13, n))],
    },
    sunrise: {
      name: '새해 첫 해돋이', season: '1월 신년', color: 'sunrise',
      rows: [3, 5, 7, 9, 11, 11, 0, 15, 15, 0, 13, 11, 11, 9]
        .map((n) => n ? centered(15, n) : '.'.repeat(15)),
    },
    snowflake: {
      name: '새해 눈꽃', season: '1월 신년', color: 'frost',
      rows: snowflakeRows,
    },
  };

  function readSlots(rows) {
    const slots = [];
    rows.forEach((line, r) => [...line].forEach((ch, c) => { if (ch === '#') slots.push({ r, c }); }));
    return slots;
  }

  function rectangle(count, cols) {
    const rows = Math.ceil(count / cols);
    const slots = Array.from({ length: count }, (_, i) => {
      const r = Math.floor(i / cols);
      const inRow = Math.min(cols, count - r * cols);
      return { r, c: i % cols + Math.floor((cols - inRow) / 2) };
    });
    return { cols, rows, slots };
  }

  function layoutOf(key, count = MAX_SLOTS) {
    if (key === 'calendar') {
      const layout = rectangle(count, 10);
      return { ...layout, rowLabels: Array.from({ length: layout.rows }, (_, month) => `${month + 1}월`) };
    }
    if (count === 12 && Object.hasOwn(COMPACT, key)) {
      const pattern = COMPACT[key];
      return { cols: pattern[0].length, rows: pattern.length, slots: readSlots(pattern) };
    }
    const pattern = (Object.hasOwn(SHAPES, key) ? SHAPES[key] : SHAPES.square).rows;
    const width = pattern[0].length;
    const height = pattern.length;
    const original = readSlots(pattern);
    if (original.length === count) return { cols: width, rows: height, slots: original };
    if (key === 'square' || !Object.hasOwn(SHAPES, key)) {
      const side = Math.sqrt(count);
      const cols = Math.ceil(side);
      return rectangle(count, count % (cols + 1) === 0 && cols + 1 <= side * 1.26 ? cols + 1 : cols);
    }
    if (key === 'wide') return rectangle(count, Math.min(count, Math.round(Math.sqrt(count * 4))));
    if (key === 'tall') return rectangle(count, Math.max(1, Math.round(Math.sqrt(count / 4))));

    // 작은 도안은 채워진 모양에 가까운 칸부터 고르고, 큰 도안은 윤곽 바깥까지 검사한다.
    const scale = Math.sqrt(count / original.length);
    let cols = Math.min(count, Math.ceil(width * scale));
    if ((Object.hasOwn(COMPACT, key) || key === 'diamond' || key === 'arch') && cols % 2 === 0 && cols < count) cols++;
    const rows = Math.min(count, Math.ceil(height * scale));
    const empty = [];
    for (let r = -1; r <= height; r++) {
      for (let c = -1; c <= width; c++) {
        if (pattern[r]?.[c] !== '#' && !(key === 'arch' && r === height)) empty.push({ r, c });
      }
    }
    const nearest = (r, c, points) => {
      let distance = Infinity;
      for (const p of points) distance = Math.min(distance, (r - p.r) ** 2 + (c - p.c) ** 2);
      return distance;
    };
    const ranked = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const y = (r + .5) * height / rows - .5;
        const x = (c + .5) * width / cols - .5;
        const score = nearest(y, x, original) - nearest(y, x, empty);
        ranked.push({ r, c, score });
      }
    }
    const centerDist = ({ c }) => Math.abs(c - (cols - 1) / 2);
    ranked.sort((a, b) => a.score - b.score || centerDist(a) - centerDist(b));
    const chosen = Object.hasOwn(COMPACT, key) && cols % 2 === 1
      ? symmetricSlots(ranked, cols, count) : ranked.slice(0, count);
    const minRow = Math.min(...chosen.map((p) => p.r));
    const minCol = Math.min(...chosen.map((p) => p.c));
    const slots = chosen.sort((a, b) => a.r - b.r || a.c - b.c)
      .map(({ r, c }) => ({ r: r - minRow, c: c - minCol }));
    return { cols: 1 + Math.max(...slots.map((p) => p.c)), rows: 1 + Math.max(...slots.map((p) => p.r)), slots };
  }

  function symmetricSlots(ranked, cols, count) {
    const center = (cols - 1) / 2;
    const singles = ranked.filter(({ c }) => c === center);
    const pairs = ranked.filter(({ c }) => c < center);
    let bestScore = Infinity;
    let best = [];
    for (let middle = count % 2; middle <= Math.min(singles.length, count); middle += 2) {
      const pairCount = (count - middle) / 2;
      if (pairCount > pairs.length) continue;
      const axis = singles.slice(0, middle);
      const left = pairs.slice(0, pairCount);
      const score = axis.reduce((sum, slot) => sum + slot.score, 0) + left.reduce((sum, slot) => sum + 2 * slot.score, 0);
      if (score < bestScore) {
        bestScore = score;
        best = [...axis, ...left, ...left.map(({ r, c }) => ({ r, c: cols - 1 - c }))];
      }
    }
    return best.length ? best : ranked.slice(0, count);
  }

  if (typeof module === 'object') module.exports = { SHAPES, MAX_SLOTS, layoutOf };
  else window.Shapes = { SHAPES, MAX_SLOTS, layoutOf };
})();
