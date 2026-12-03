// 흔히 쓰는 이모지(하트·별·반짝이·꽃·리본·구름·체리)를 픽셀 도안으로 그린다.
// 같은 도안을 화면(SVG)과 이미지 저장(캔버스)에 함께 쓴다. 글자 하나가 픽셀 하나다.
(function () {
  const PALETTE = {
    o: '#5a4148', w: '#ffffff', p: '#ffa3bd', P: '#f0708f', y: '#ffd76a', Y: '#f3b23c',
    b: '#9ac6e6', l: '#cdb6f5', L: '#a98be6', r: '#ff6b81', g: '#8fd19e',
    G: '#56856c', n: '#bd8d63', s: '#87a6ab',
  };
  const ICONS = {
    heart: ['.oo...oo.', 'oppo.oppo', 'opwpoppPo', 'oppppppPo', '.oppppPo.', '..oppPo..', '...oPo...', '....o....'],
    star: ['....o....', '...owo...', '...oyo...', 'oooyyyooo', 'oyyyyyyYo', '.oyyyyYo.', '..oyyYo..', '.oyyoyYo.', '.oo...oo.'],
    sparkle: ['...y...', '...y...', '..yyy..', 'yyywyyy', '..yyy..', '...y...', '...y...'],
    flower: ['..oo.oo..', '.oppoppo.', 'opppppppo', 'oppyyyPPo', '.opyYyPo.', 'oppyyyPPo', 'opppppppo', '.oppoPPo.', '..oo.oo..'],
    ribbon: ['oo.....oo', 'oloo.ooLo', 'olloooLLo', 'olloLoLLo', 'olloooLLo', 'oloo.ooLo', 'oo.....oo'],
    cloud: ['...ooo...', '..owwwoo.', '.oowwwwwo', 'owwwwwwbo', 'obwwwwbbo', '.ooooooo.'],
    cherry: ['.....oo..', '....oggo.', '...o.o...', '..o...o..', '.oo...oo.', 'orwo.orwo', 'orro.orro', '.oo...oo.'],
    pinkSparkle: ['...p...', '...p...', '..ppp..', 'pppwppp', '..ppp..', '...p...', '...p...'],
    pine: ['...G...', '..gGg..', '...G...', '..gGg..', '.ggGgg.', 'gggGggg', '...n...'],
    snow: ['b..b..b', '.b.b.b.', '..bbb..', 'bbbbbbb', '..bbb..', '.b.b.b.', 'b..b..b'],
    sun: ['...y...', '.y.Y.y.', '..YYY..', 'yYYYYYy', '..YYY..', '.y.Y.y.', '...y...'],
    wave: ['.bb...bb.', 'b..bbb..b', '.........', '.ss...ss.', 's..sss..s'],
    leaf: ['.....g.', '...ggG.', '..ggG..', '.ggG...', '.gG....', '.G.....', 'G......'],
    ornament: ['...n...', '..nnn..', '.ppPpp.', 'pppppPP', 'YYYYYYY', '.pPPPp.', '..PPP..'],
    confetti: ['y.....p', '.Y...P.', '.......', '..l.b..', '..L.b..'],
    ring: ['.sss.', 's...s', 's...s', 's...s', '.sss.'],
    drop: ['..b..', '..b..', '.bbb.', 'bbbsb', '.bbs.'],
    gem: ['..l..', '.lll.', 'llLll', '.lLl.', '..l..'],
    arch: ['..nnn..', '.n...n.', 'n.....n', 'n.....n', 'n.....n'],
    line: ['.nn..', '...nn'],
  };
  const NAMES = Object.keys(ICONS);

  // 도안을 [x, y, 색] 목록으로 바꿔 둔다. 폭이 다른 줄은 가운데 맞춤한다.
  const PIXELS = {};
  for (const [name, rows] of Object.entries(ICONS)) {
    const width = Math.max(...rows.map((row) => row.length));
    const list = [];
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      if (PALETTE[ch]) list.push([x + Math.floor((width - row.length) / 2), y, PALETTE[ch]]);
    }));
    PIXELS[name] = { width, height: rows.length, list };
  }

  function rects({ list }, dx = 0, dy = 0) {
    return list.map(([x, y, color]) => `<rect x="${x + dx}" y="${y + dy}" width="1.04" height="1.04" fill="${color}"/>`).join('');
  }

  const urls = {};
  function url(name) {
    const icon = PIXELS[name] || PIXELS.heart;
    urls[name] ||= svgUrl(icon.width, icon.height, rects(icon));
    return urls[name];
  }
  const svgUrl = (width, height, body) => `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">${body}</svg>`)}")`;

  function draw(ctx, name, x, y, size, alpha = 1) {
    const icon = PIXELS[name] || PIXELS.heart;
    const unit = size / Math.max(icon.width, icon.height);
    const left = x + (size - icon.width * unit) / 2;
    const top = y + (size - icon.height * unit) / 2;
    ctx.save();
    ctx.globalAlpha *= alpha;
    for (const [px, py, color] of icon.list) {
      ctx.fillStyle = color;
      ctx.fillRect(left + px * unit, top + py * unit, Math.ceil(unit), Math.ceil(unit));
    }
    ctx.restore();
  }

  // 한 타일의 도안을 배경 CSS와 이미지 내보내기에 함께 사용한다.
  const TILE = 48;
  const PATTERNS = {
    square: ['line', 'confetti', 'line'], heart: ['heart', 'pinkSparkle', 'ribbon'],
    circle: ['ring', 'sparkle', 'ring'], tree: ['pine', 'snow', 'star'],
    wide: ['wave', 'sun', 'wave'], diamond: ['gem', 'pinkSparkle', 'gem'],
    star: ['star', 'sparkle', 'gem'], cloud: ['cloud', 'drop', 'cloud'],
    arch: ['arch', 'leaf', 'line'], tall: ['leaf', 'drop', 'leaf'],
    gift: ['ribbon', 'confetti', 'sparkle'], ornament: ['ornament', 'snow', 'pine'],
    sunrise: ['sun', 'wave', 'sun'], snowflake: ['snow', 'gem', 'snow'],
    calendar: ['leaf', 'sun', 'snow'],
  };
  const OFFSETS = [[5, 7], [30, 5], [20, 30]];
  const patternUrls = {};
  const patternOf = (shape) => Object.hasOwn(PATTERNS, shape) ? PATTERNS[shape] : PATTERNS.square;
  function patternUrl(shape) {
    return patternUrls[shape] ||= svgUrl(TILE, TILE, patternOf(shape)
      .map((name, i) => rects(PIXELS[name], ...OFFSETS[i])).join(''));
  }

  function drawPattern(ctx, shape, x, y, width, height, tile, alpha) {
    const unit = tile / TILE;
    const icons = patternOf(shape);
    for (let ty = y; ty < y + height; ty += tile) {
      for (let tx = x; tx < x + width; tx += tile) {
        icons.forEach((name, i) => {
          const [px, py] = OFFSETS[i];
          const icon = PIXELS[name];
          draw(ctx, name, tx + px * unit, ty + py * unit, Math.max(icon.width, icon.height) * unit, alpha);
        });
      }
    }
  }

  const ACCENTS = { heart: 'heart', tree: 'star', ornament: 'sparkle', sunrise: 'sun', snowflake: 'snow', star: 'star' };
  const decorIcon = (shape, index) => index === 0 ? ACCENTS[shape] : undefined;

  window.Pixels = { NAMES, url, draw, drawPattern, patternUrl, decorIcon };
})();
