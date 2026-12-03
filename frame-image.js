// 액자를 SNS 또는 인쇄용 이미지 한 장으로 그린다.
(function () {
  const MAX_SIDE = 4000; // 휴대폰 캔버스 메모리 한도를 넘지 않도록
  const RATIOS = { feed: 4 / 5, story: 9 / 16 };
  const OUT_W = 2160; // 피드·스토리 이미지 가로(px)
  const PAPER = { a4: [210, 297], b4: [250, 353] };
  const DPI = 240;
  const TYPES = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

  const CELL_W = 180, CELL_H = 220, GAP = 22, MAT = 110, FRAME = 40, CAPTION = 150, PAD = 12;
  // 사진 배치와 무관하게 미리보기와 저장 이미지에 같은 윤곽을 그린다.
  const MOTIFS = {
    square: ['M19 12H81Q88 12 88 19V81Q88 88 81 88H19Q12 88 12 81V19Q12 12 19 12Z'],
    heart: ['M50 87C43 82 12 61 12 38C12 16 37 11 50 30C63 11 88 16 88 38C88 61 57 82 50 87Z'],
    circle: ['M50 12a38 38 0 1 1 0 76a38 38 0 1 1 0-76Z'],
    tree: ['M50 10L70 37H61L80 58H70L89 80H58V89H42V80H11L30 58H20L39 37H30Z', 'M32 57Q52 64 69 55M22 74Q50 82 77 72'],
    wide: ['M14 27H86Q91 27 91 32V68Q91 73 86 73H14Q9 73 9 68V32Q9 27 14 27Z'],
    diamond: ['M50 9L84 50L50 91L16 50Z', 'M50 9L62 50L50 91L38 50ZM16 50H84'],
    star: ['M50 10L62 37L91 40L69 60L76 89L50 74L24 89L31 60L9 40L38 37Z'],
    cloud: ['M23 75C7 75 8 49 25 48C25 31 38 24 50 31C62 18 81 28 81 44C99 47 97 75 79 75Z'],
    arch: ['M18 87V46a32 32 0 0 1 64 0v41Z', 'M25 87V46a25 25 0 0 1 50 0v41'],
    tall: ['M32 9H68Q74 9 74 15V85Q74 91 68 91H32Q26 91 26 85V15Q26 9 32 9Z'],
    gift: ['M17 46H83V84Q83 88 79 88H21Q17 88 17 84ZM12 35H88V49H12Z', 'M45 35V88M55 35V88M50 33C24 35 22 19 30 16C39 11 47 27 50 33C53 27 61 11 70 16C78 19 76 35 50 33Z'],
    ornament: ['M50 28a30 30 0 1 1 0 60a30 30 0 1 1 0-60ZM43 21H57V29H43Z', 'M50 20C41 13 47 8 50 11C53 8 59 13 50 20ZM23 51Q50 68 77 51M24 66Q50 83 76 66'],
    sunrise: ['M25 56a25 25 0 0 1 50 0Z', 'M12 58H88M21 69Q35 63 50 69Q65 75 79 69M31 80Q43 76 50 80Q58 84 69 80M50 16V21M25 24L29 28M75 24L71 28'],
    snowflake: ['', 'M50 10V90M16 30L84 70M16 70L84 30M41 17L50 26L59 17M41 83L50 74L59 83M16 41L28 37L28 25M72 75L72 63L84 59M16 59L28 63L28 75M72 25L72 37L84 41'],
  };
  const motifCache = new Map();

  function drawMotif(ctx, shape, theme, x, y, width, height, strong = false) {
    const [outline, details] = MOTIFS[shape] || [];
    if (!outline && !details) return;
    const side = Math.min(width, height);
    ctx.save();
    ctx.translate(x + (width - side) / 2, y + (height - side) / 2);
    ctx.scale(side / 100, side / 100);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = theme.edge;
    if (outline) {
      const path = new Path2D(outline);
      ctx.fillStyle = theme.trim;
      ctx.globalAlpha = strong ? .63 : .37;
      ctx.fill(path);
      ctx.globalAlpha = strong ? .95 : .5;
      ctx.lineWidth = strong ? 2.9 : 1.35;
      ctx.stroke(path);
    }
    if (details) {
      ctx.globalAlpha = strong ? .95 : .48;
      ctx.lineWidth = strong ? 2.8 : 1.6;
      ctx.stroke(new Path2D(details));
    }
    ctx.restore();
  }

  function motifImage(shape, theme, strong = false) {
    const key = `${shape}:${theme.edge}:${theme.trim}:${strong}`;
    if (!motifCache.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = strong ? 144 : 640;
      drawMotif(canvas.getContext('2d'), shape, theme, 0, 0, canvas.width, canvas.height, strong);
      motifCache.set(key, `url(${canvas.toDataURL()})`);
    }
    return motifCache.get(key);
  }

  function frameSize(layout) {
    const innerW = layout.cols * CELL_W + (layout.cols - 1) * GAP;
    const innerH = layout.rows * CELL_H + (layout.rows - 1) * GAP;
    const keyCols = layout.monthOrder ? (layout.rows <= 4 ? 2 : 1) : 0;
    const keyWidth = keyCols * 128;
    return { W: innerW + (MAT + FRAME) * 2 + keyWidth, H: innerH + (MAT + FRAME) * 2 + CAPTION,
      innerW, innerH, keyWidth, keyCols };
  }

  // crop: { x, y } 0~100. CSS object-position과 같은 뜻으로 정사각형을 잘라 낸다.
  function cropSquare(bmp, crop) {
    const s = Math.min(bmp.width, bmp.height);
    const x = crop ? crop.x : 50, y = crop ? crop.y : 50;
    return [(bmp.width - s) * x / 100, (bmp.height - s) * y / 100, s, s];
  }

  function fillRounded(ctx, x, y, width, height, radius, color) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawMat(ctx, width, height, theme, shape) {
    fillRounded(ctx, FRAME, FRAME, width - FRAME * 2, height - FRAME * 2, 34, theme.mat);
    ctx.save();
    ctx.clip();
    // 제목이 잘 읽히도록 아래 캡션 자리는 무늬를 비운다.
    Pixels.drawPattern(ctx, shape, FRAME, FRAME, width - FRAME * 2, height - FRAME * 2 - CAPTION, 250, .25);
    ctx.restore();
  }

  function drawMonthKey(ctx, months, { innerW, innerH, keyWidth, keyCols }, theme) {
    const x = FRAME + MAT + innerW + 36;
    const rows = Math.ceil(months.length / keyCols);
    const line = Math.min(48, innerH / rows);
    const top = FRAME + MAT + (innerH - rows * line) / 2;
    const columnWidth = (keyWidth - 30) / keyCols;
    fillRounded(ctx, x - 12, top - 10, keyWidth - 14, rows * line + 20, 16, theme.mat);
    ctx.font = `600 ${Math.min(25, line * .65)}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    months.forEach((month, index) => {
      const left = x + Math.floor(index / rows) * columnWidth;
      const y = top + (index % rows + .5) * line;
      fillRounded(ctx, left, y - 8, 15, 16, 3, Themes.monthTone(month));
      ctx.fillStyle = theme.border;
      ctx.fillText(`${month}월`, left + 24, y);
    });
  }

  async function drawFrame(ctx, { layout, slots, title, shortDate, theme, shape }) {
    const size = frameSize(layout);
    const { W, H, keyWidth } = size;
    const serif = getComputedStyle(document.documentElement).getPropertyValue('--serif');
    fillRounded(ctx, 0, 0, W, H, 60, theme.edge);
    fillRounded(ctx, FRAME - 6, FRAME - 6, W - 2 * (FRAME - 6), H - 2 * (FRAME - 6), 40, theme.trim);
    drawMat(ctx, W, H, theme, shape || (layout.rowLabels ? 'calendar' : 'square'));
    if (shape) drawMotif(ctx, shape, theme, FRAME, FRAME, W - 2 * FRAME - keyWidth, H - 2 * FRAME - CAPTION);

    if (layout.rowLabels) {
      ctx.fillStyle = theme.border;
      ctx.font = `600 30px ${serif}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      layout.rowLabels.forEach((label, row) => {
        ctx.fillText(label, FRAME + MAT / 2, FRAME + MAT + row * (CELL_H + GAP) + CELL_H / 2);
      });
    }

    let skipped = 0;
    for (let i = 0; i < layout.slots.length; i++) {
      const { r, c, month } = layout.slots[i];
      const x = FRAME + MAT + c * (CELL_W + GAP);
      const y = FRAME + MAT + r * (CELL_H + GAP);
      const p = slots[i];
      const bmp = p ? await createImageBitmap(p.blob).catch(() => null) : null;
      if (p && !bmp) skipped++;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.18)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      fillRounded(ctx, x, y, CELL_W, CELL_H, 12, bmp ? '#ffffff' : 'rgba(255,255,255,.62)');
      ctx.restore();
      const tone = month ? Themes.monthTone(month) : null;
      if (tone) fillRounded(ctx, x, y, CELL_W, CELL_H, 12, `${tone}${bmp ? '2e' : '4a'}`);
      if (bmp) {
        const side = CELL_W - PAD * 2;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x + PAD, y + PAD, side, side, 8);
        ctx.clip();
        ctx.drawImage(bmp, ...cropSquare(bmp, p.crop), x + PAD, y + PAD, side, side);
        ctx.restore();
        bmp.close();
        ctx.fillStyle = '#6f675c';
        ctx.font = `20px ${serif}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(shortDate(p.takenAt), x + CELL_W / 2, y + PAD + side + (CELL_H - PAD - side) / 2);
      }
      if (tone) {
        ctx.beginPath();
        ctx.roundRect(x + 1, y + 1, CELL_W - 2, CELL_H - 2, 11);
        ctx.strokeStyle = `${tone}90`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    layout.decor.forEach(({ r, c }, i) => {
      const x = FRAME + MAT + c * (CELL_W + GAP);
      const y = FRAME + MAT + r * (CELL_H + GAP);
      const inset = shape === 'gift' ? .34 : .12;
      fillRounded(ctx, x + CELL_W * inset, y + CELL_H * .1, CELL_W * (1 - 2 * inset), CELL_H * .8, 12, `${theme.trim}88`);
      const icon = Pixels.decorIcon(shape, i);
      if (icon) Pixels.draw(ctx, icon, x + CELL_W * .31, y + (CELL_H - CELL_W * .38) / 2, CELL_W * .38);
    });

    if (layout.monthOrder) drawMonthKey(ctx, layout.monthOrder, size, theme);

    ctx.fillStyle = theme.border;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `500 56px ${serif}`;
    ctx.fillText(title, W / 2, H - FRAME - MAT + 30, W - 2 * FRAME - MAT);
    ctx.fillStyle = '#6f675c';
    ctx.font = `26px ${serif}`;
    ctx.fillText(`${slots.filter(Boolean).length - skipped} / ${slots.length}장`, W / 2, H - FRAME - MAT + 80);
    return skipped;
  }

  // 브라우저가 기본으로 붙이는 해상도 대신 인쇄용 JPEG/PNG에 240 ppi를 기록한다.
  async function setPrintDensity(blob, format) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (format === 'jpeg') {
      const isJfif = bytes[2] === 0xff && bytes[3] === 0xe0 &&
        String.fromCharCode(...bytes.subarray(6, 11)) === 'JFIF\0';
      if (isJfif) {
        bytes.set([1, 0, DPI, 0, DPI], 13);
        return new Blob([bytes], { type: blob.type });
      }
      const jfif = Uint8Array.of(0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, 0, DPI, 0, DPI, 0, 0);
      return new Blob([bytes.subarray(0, 2), jfif, bytes.subarray(2)], { type: blob.type });
    }

    const density = new Uint8Array(21);
    const view = new DataView(density.buffer);
    view.setUint32(0, 9);
    density.set([112, 72, 89, 115], 4); // pHYs
    const perMeter = Math.round(DPI / .0254);
    view.setUint32(8, perMeter);
    view.setUint32(12, perMeter);
    density[16] = 1;
    let crc = 0xffffffff;
    for (const byte of density.subarray(4, 17)) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    view.setUint32(17, crc ^ 0xffffffff);

    // IHDR 뒤에 새 pHYs를 넣고, 기존 pHYs가 있으면 제거한다.
    const chunks = [bytes.subarray(0, 33), density];
    const source = new DataView(bytes.buffer);
    for (let start = 33; start + 12 <= bytes.length;) {
      const end = start + 12 + source.getUint32(start);
      if (source.getUint32(start + 4) !== 0x70485973) chunks.push(bytes.subarray(start, end));
      start = end;
    }
    return new Blob(chunks, { type: blob.type });
  }

  async function build(opts) {
    const { W, H } = frameSize(opts.layout);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const ratio = RATIOS[opts.size];
    const paper = PAPER[opts.size];

    if (!ratio && !paper) {
      const k = Math.min(1, MAX_SIDE / Math.max(W, H));
      canvas.width = Math.round(W * k);
      canvas.height = Math.round(H * k);
      ctx.fillStyle = opts.theme.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(k, k);
    } else {
      const toPixels = (mm) => Math.round(mm * DPI / 25.4);
      canvas.width = paper ? toPixels(paper[0]) : OUT_W;
      canvas.height = paper ? toPixels(paper[1]) : Math.round(OUT_W / ratio);
      ctx.fillStyle = paper ? '#fff' : opts.theme.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const k = Math.min(canvas.width * 0.88 / W, canvas.height * 0.88 / H);
      ctx.translate((canvas.width - W * k) / 2, (canvas.height - H * k) / 2);
      ctx.scale(k, k);
    }
    const skipped = await drawFrame(ctx, opts);

    const type = TYPES[opts.format];
    let blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));
    if (!blob || blob.type !== type) throw new Error('encode failed');
    if (paper && opts.format !== 'webp') blob = await setPrintDensity(blob, opts.format);
    const suffix = opts.size === 'frame' ? '' : `-${opts.size}`;
    const extension = opts.format === 'jpeg' ? 'jpg' : opts.format;
    const file = new File([blob], `year-in-a-frame-${opts.fileTag}${suffix}.${extension}`, { type });
    return { file, skipped };
  }

  function supportsWebP() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    return canvas.toDataURL('image/webp').startsWith('data:image/webp;');
  }

  window.FrameImage = { build, supportsWebP, motifImage };
})();
