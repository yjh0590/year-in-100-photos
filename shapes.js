// 도형을 매끈한 윤곽(수식) 또는 도안으로 정의하고, 사진 수에 맞는 격자에 옮겨 그린다.
// 사진 수보다 칸이 남으면 남는 칸은 장식 칸(decor)으로 채워 윤곽이 끊기지 않게 한다.
// 칸 번호는 위에서 아래, 왼쪽에서 오른쪽 순서로 매긴다.
(function () {
  const MAX_SLOTS = 120;
  function centeredRow(width, cells) {
    const margin = '.'.repeat((width - cells.length) / 2);
    return margin + cells + margin;
  }
  const centered = (width, n) => centeredRow(width, '#'.repeat(n));
  // 작은 액자는 사진과 장식의 위치를 직접 정해 리본, 꼭짓점과 가지의 여백을 남긴다.
  const SMALL_LAYOUTS = {
    heart: {
      12: ['##.##', '##+##', '.###.', '..#..'],
      24: ['.##.##.', '###.###', '#######', '.#####.', '..+#+..', '...#...'],
      36: ['.###.###.', '####.####', '#########', '.#######.', '..#####..', '....#....'],
    },
    tree: {
      12: ['...+...', '...#...', '..###..', '..+#+..', '..###..', '.+###+.', '...#...'],
      24: ['....+....', '....#....', '...###...', '....#....', '..#####..', '...###...', '.#######.', '..+###+..', '....#....'],
      36: ['.....+.....', '.....#.....', '....###....', '...#####...', '....###....', '..#######..', '...#####...', '.#########.', '....###....'],
    },
    gift: {
      12: ['.#..#.', '..++..', '######', '.#..#.', '.#..#.'],
      24: ['.++.++.', '..#.#..', '...#...', '#######', '.##+##.', '.##+##.', '.##+##.', '..#+#..'],
      36: ['..++.++..', '..##.##..', '....#....', '#########', '.###+###.', '.###+###.', '.###+###.', '..##+##..'],
    },
    ornament: {
      12: ['..+..', '..#..', '.###.', '#####', '.###.', '..+..'],
      24: ['...+...', '..###..', '...#...', '..###..', '.#####.', '#######', '.#####.', '..+++..'],
      36: ['....+....', '...###...', '....#....', '..#####..', '.#######.', '#########', '.#######.', '..+###+..', '....#....'],
    },
    sunrise: {
      12: ['...+...', '..###..', '.#####.', '.......', '.##.##.', '..+++..'],
      24: ['....+....', '...###...', '..#####..', '.#######.', '.........', '.###.###.', '...###...'],
      36: ['.....+.....', '....###....', '...#####...', '..#######..', '.#########.', '...........', '.####.####.', '...##.##...'],
    },
    snowflake: {
      12: ['...#...', '.#.+.#.', '..###..', '...+...', '..###..', '.#.+.#.', '...#...'],
      24: ['....#....', '.#..#..#.', '..#.#.#..', '...###...', '..##+##..', '...###...', '..#.#.#..', '.#..#..#.', '....#....'],
      36: ['.....#.....', '.#.#.#.#.#.', '..##.#.##..', '...#####...', '...##+##...', '...#####...', '..##.#.##..', '.#.#.#.#.#.', '.....#.....'],
    },
    star: {
      12: ['...+...', '...#...', '..+#+..', '##+#+##', '.#####.', '..+.+..'],
      24: ['....+....', '....#....', '...###...', '#########', '.#######.', '..##.##..', '..+...+..'],
      36: ['.....+.....', '.....#.....', '.....#.....', '....###....', '###########', '.#########.', '..#######..', '...##+##...', '...+...+...'],
    },
  };

  // 큰 트리는 가지가 세 번 좁아지고, 해돋이는 수평선 아래에 물결 자리를 둔다.
  const ROW_PROFILES = {
    tree: {
      48: [1, 3, 5, 3, 7, 7, 5, 11, 3, 3],
      60: [1, 3, 5, 7, 3, 7, 9, 5, 11, 3, 3, 3],
      72: [1, 3, 5, 7, 5, 7, 9, 7, 11, 11, 3, 3],
      84: [1, 3, 5, 7, 5, 7, 9, 11, 7, 11, 13, 3, 1, 1],
      96: [1, 3, 5, 7, 9, 5, 7, 9, 11, 7, 11, 15, 3, 3],
      108: [1, 3, 5, 7, 9, 5, 7, 9, 13, 7, 11, 13, 15, 3],
      120: [1, 3, 5, 7, 9, 5, 9, 9, 13, 7, 11, 15, 17, 3, 3, 3],
    },
    sunrise: {
      48: [3, 5, 7, 9, 11, 0, 7, 5, 1],
      60: [3, 5, 7, 9, 11, 13, 0, 7, 5],
      72: [3, 5, 7, 9, 11, 13, 0, 9, 7, 5, 3],
      84: [3, 5, 7, 9, 11, 13, 15, 0, 9, 7, 5],
      96: [3, 5, 7, 9, 11, 13, 15, 0, 13, 11, 9],
      108: [3, 5, 7, 9, 11, 13, 15, 17, 0, 11, 9, 5, 3],
    },
  };
  // 상자는 사진, 중앙 리본은 작은 장식으로 유지한다.
  const GIFT_SIZES = {
    48: [9, 2, 5], 60: [11, 2, 5], 72: [13, 2, 5], 84: [13, 3, 6],
    96: [15, 2, 6], 108: [15, 2, 7], 120: [15, 2, 8],
  };
  const snowflakeTop = ['........#', '......###', '........#', '##......#', '.###....#', '..####.##', '....#####', '....#####'];
  const snowflakeRows = [...snowflakeTop, '.....####', ...[...snowflakeTop].reverse()]
    .map((half) => half + [...half].reverse().join(''));

  const circle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  const inTier = (x, y, top, bottom, half) => y >= top && y <= bottom && Math.abs(x) <= half * (y - top) / (bottom - top);
  const STAR = Array.from({ length: 10 }, (_, i) => {
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const radius = i % 2 ? .48 : 1;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
  function inPolygon(x, y, points) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i], [xj, yj] = points[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  // box: [x0, y0, x1, y1] 영역 안에서 inside(x, y)가 참인 곳이 도형이다.
  const SHAPES = {
    square: { name: '정사각', rows: Array(10).fill('#'.repeat(10)) },
    heart: {
      name: '하트', color: 'berry', minCols: 7, box: [-1.18, -1.28, 1.18, 1.04],
      inside: (x, y) => (x * x + y * y - 1) ** 3 + x * x * y ** 3 <= 0,
    },
    circle: { name: '원', box: [-1, -1, 1, 1], inside: (x, y) => x * x + y * y <= 1 },
    tree: {
      name: '트리', season: '12월 연말', color: 'evergreen', box: [-.86, 0, .86, 1.12],
      inside: (x, y) => inTier(x, y, 0, .36, .44) || inTier(x, y, .2, .64, .66) || inTier(x, y, .42, .94, .86)
        || (Math.abs(x) <= .14 && y >= .9),
    },
    wide: { name: '가로 띠', rows: Array(5).fill('#'.repeat(20)) },
    diamond: { name: '다이아몬드', box: [-.8, -1, .8, 1], inside: (x, y) => Math.abs(x) / .8 + Math.abs(y) <= 1 },
    star: { name: '별', minCols: 7, box: [-.96, -1, .96, .82], inside: (x, y) => inPolygon(x, y, STAR) },
    cloud: {
      name: '구름', box: [-1.02, -.86, 1.1, .5], symmetric: false,
      inside: (x, y) => circle(x, y, -.6, .08, .42) || circle(x, y, .04, -.26, .6) || circle(x, y, .66, .04, .44)
        || (x >= -.6 && x <= .66 && y >= .04 && y <= .5),
    },
    arch: { name: '아치', minCols: 5, box: [-1, -1, 1, 1.3], inside: (x, y) => Math.abs(x) <= 1 && (y >= 0 || circle(x, y, 0, 0, 1)) },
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
      name: '첫 해돋이', season: '1월 신년', color: 'sunrise',
      rows: [3, 5, 7, 9, 11, 11, 0, 15, 15, 0, 13, 11, 11, 9]
        .map((n) => n ? centered(15, n) : '.'.repeat(15)),
    },
    snowflake: {
      name: '눈꽃', season: '1월 신년', color: 'frost',
      rows: snowflakeRows,
    },
  };
  // 도안으로 정의한 도형도 같은 방식으로 다룬다.
  for (const shape of Object.values(SHAPES)) {
    if (!shape.rows) continue;
    const { rows } = shape;
    shape.box = [0, 0, rows[0].length, rows.length];
    shape.inside = (x, y) => rows[Math.floor(y)]?.[Math.floor(x)] === '#';
  }

  function readSlots(rows, marker = '#') {
    const slots = [];
    rows.forEach((line, r) => [...line].forEach((ch, c) => { if (ch === marker) slots.push({ r, c }); }));
    return slots;
  }

  function rectangle(count, cols) {
    const rows = Math.ceil(count / cols);
    const slots = Array.from({ length: count }, (_, i) => {
      const r = Math.floor(i / cols);
      const inRow = Math.min(cols, count - r * cols);
      return { r, c: i % cols + Math.floor((cols - inRow) / 2) };
    });
    return { cols, rows, slots, decor: [] };
  }

  // 칸마다 도형이 덮는 비율(0~1)을 4×4 표본으로 잰다. 좌우 대칭 도형은 왼쪽 절반을 거울에 비춘다.
  const SAMPLES = 4;
  function coverage(shape, cols, rows) {
    const [x0, y0, x1, y1] = shape.box;
    const mirror = shape.symmetric !== false;
    const grid = Array.from({ length: rows }, () => new Float32Array(cols));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < (mirror ? Math.ceil(cols / 2) : cols); c++) {
        let hits = 0;
        for (let i = 0; i < SAMPLES; i++) {
          for (let j = 0; j < SAMPLES; j++) {
            const x = x0 + (c + (j + .5) / SAMPLES) / cols * (x1 - x0);
            const y = y0 + (r + (i + .5) / SAMPLES) / rows * (y1 - y0);
            if (shape.inside(x, y)) hits++;
          }
        }
        grid[r][c] = hits / SAMPLES ** 2;
        if (mirror) grid[r][cols - 1 - c] = grid[r][c];
      }
    }
    return grid;
  }

  // 사진 수 이상 칸이 생기는 격자 가운데, 윤곽이 가장 정확하고 남는 칸이 적은 것을 고른다.
  function fitShape(shape, count) {
    const [x0, y0, x1, y1] = shape.box;
    const aspect = (x1 - x0) / (y1 - y0);
    const mirror = shape.symmetric !== false;
    let best = null;
    for (let cols = shape.minCols || 3; cols <= 40; cols++) {
      const base = cols / aspect;
      for (const rows of new Set([Math.floor(base), Math.round(base), Math.ceil(base)])) {
        if (rows < 2) continue;
        const cover = coverage(shape, cols, rows);
        for (const threshold of [.4, .5, .6]) {
          let cells = 0, error = 0;
          for (const line of cover) {
            for (const value of line) {
              const on = value >= threshold;
              cells += on;
              error += Math.abs(on - value);
            }
          }
          const extra = cells - count;
          if (extra < 0 || extra > Math.max(22, count * .6)) continue;
          if (mirror && extra % 2 && cols % 2 === 0) continue; // 장식 칸을 좌우 대칭으로 놓을 수 없다
          // 가장자리 열이 비면 실제 너비가 줄어 최소 너비 조건을 빠져나간다.
          let width = 0;
          for (let c = 0; c < cols; c++) width += cover.some((line) => line[c] >= threshold);
          if (width < (shape.minCols || 3)) continue;
          const score = error / cells + .3 * extra / count + .04 * Math.abs(rows - base);
          if (!best || score < best.score) best = { score, cols, rows, cover, threshold };
        }
      }
    }
    return best;
  }

  // 남는 칸은 윤곽 가장자리에서 고르게(좌우 대칭이면 짝지어) 장식 칸으로 돌린다.
  function pickDecor(cells, extra, cols, mirror) {
    if (!extra) return new Set();
    const key = (r, c) => r * 1000 + c;
    const filled = new Set(cells.map(({ r, c }) => key(r, c)));
    const cy = cells.reduce((s, p) => s + p.r, 0) / cells.length;
    const cx = (cols - 1) / 2;
    const edge = ({ r, c }) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => !filled.has(key(r + dr, c + dc)));
    const angle = ({ r, c }) => Math.atan2(r - cy, c - cx);
    const far = ({ r, c }) => (r - cy) ** 2 + (c - cx) ** 2;
    const spread = (pool, n) => {
      const outer = pool.filter(edge).sort((a, b) => angle(a) - angle(b));
      const inner = pool.filter((p) => !edge(p)).sort((a, b) => far(b) - far(a));
      if (n >= outer.length) return [...outer, ...inner.slice(0, n - outer.length)];
      return Array.from({ length: n }, (_, i) => outer[Math.floor((i + .5) * outer.length / n)]);
    };
    if (!mirror) return new Set(spread(cells, extra).map(({ r, c }) => key(r, c)));
    const chosen = [];
    if (extra % 2) {
      const axis = cells.filter(({ c }) => c === cx).sort((a, b) => edge(b) - edge(a) || a.r - b.r)[0];
      if (axis) chosen.push(axis);
    }
    const left = spread(cells.filter(({ c }) => c < cx), Math.floor(extra / 2));
    chosen.push(...left, ...left.map(({ r, c }) => ({ r, c: cols - 1 - c })));
    return new Set(chosen.map(({ r, c }) => key(r, c)));
  }

  const cache = new Map();
  function timeDirectionOf(value) {
    return value === 'up' ? 'up' : 'down';
  }

  function timeLayout(layout, direction) {
    const slots = direction === 'up' ? [...layout.slots].sort((a, b) => b.r - a.r || a.c - b.c) : layout.slots;
    const quota = slots.length / 12;
    const monthOrder = Array.from({ length: 12 }, (_, index) => direction === 'up' ? 12 - index : index + 1);
    return { ...layout, monthOrder, slots: slots.map((slot, index) => ({ ...slot,
      month: Math.floor(index / quota) + 1 })) };
  }

  function layoutOf(key, count = MAX_SLOTS) {
    if (key === 'calendar') {
      const layout = rectangle(count, 10);
      return { ...layout, rowLabels: Array.from({ length: layout.rows }, (_, month) => `${month + 1}월`) };
    }
    if (!Object.hasOwn(SHAPES, key)) key = 'square';
    if (key === 'square') {
      const side = Math.sqrt(count);
      const cols = Math.ceil(side);
      return rectangle(count, count % (cols + 1) === 0 && cols + 1 <= side * 1.26 ? cols + 1 : cols);
    }
    if (key === 'wide') return rectangle(count, Math.min(count, Math.round(Math.sqrt(count * 4))));
    if (key === 'tall') return rectangle(count, Math.max(1, Math.round(Math.sqrt(count / 4))));
    const id = `${key}:${count}`;
    if (!cache.has(id)) cache.set(id, templateLayout(key, count) || fitLayout(SHAPES[key], count));
    return cache.get(id);
  }

  function templateLayout(key, count) {
    let pattern = SMALL_LAYOUTS[key]?.[count];
    const profile = ROW_PROFILES[key]?.[count];
    if (profile) {
      const width = Math.max(...profile);
      pattern = profile.map((n) => n ? centered(width, n) : '.'.repeat(width));
    }
    const gift = key === 'gift' && GIFT_SIZES[count];
    if (gift) {
      const [width, lowerBow, height] = gift;
      const pair = (n, gap) => centeredRow(width, '#'.repeat(n) + '.'.repeat(gap) + '#'.repeat(n));
      const halfBody = '#'.repeat((width - 3) / 2);
      pattern = [pair(2, 3), pair(lowerBow, 1), centered(width, 1), '#'.repeat(width),
        ...Array(height).fill(`.${halfBody}+${halfBody}.`)];
    }
    if (!pattern) return null;
    return { cols: pattern[0].length, rows: pattern.length, slots: readSlots(pattern), decor: readSlots(pattern, '+') };
  }

  function fitLayout(shape, count) {
    if (shape.rows) {
      const exact = readSlots(shape.rows);
      if (exact.length === count) return { cols: shape.rows[0].length, rows: shape.rows.length, slots: exact, decor: [] };
    }
    const fit = fitShape(shape, count);
    if (!fit) return rectangle(count, Math.ceil(Math.sqrt(count)));
    const cells = [];
    fit.cover.forEach((line, r) => line.forEach((value, c) => { if (value >= fit.threshold) cells.push({ r, c }); }));
    const minRow = Math.min(...cells.map((p) => p.r));
    const minCol = Math.min(...cells.map((p) => p.c));
    const maxCol = Math.max(...cells.map((p) => p.c));
    const moved = cells.map(({ r, c }) => ({ r: r - minRow, c: c - minCol }));
    const cols = maxCol - minCol + 1;
    const decorKeys = pickDecor(moved, cells.length - count, cols, shape.symmetric !== false);
    const isDecor = ({ r, c }) => decorKeys.has(r * 1000 + c);
    return {
      cols,
      rows: 1 + Math.max(...moved.map((p) => p.r)),
      slots: moved.filter((p) => !isDecor(p)),
      decor: moved.filter(isDecor),
    };
  }

  if (typeof module === 'object') module.exports = { SHAPES, MAX_SLOTS, layoutOf, timeDirectionOf };
  else window.Shapes = { SHAPES, MAX_SLOTS, layoutOf, timeLayout, timeDirectionOf };
})();
