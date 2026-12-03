// 액자를 SNS 또는 인쇄용 이미지 한 장으로 그린다.
(function () {
  const MAX_SIDE = 4000; // 휴대폰 캔버스 메모리 한도를 넘지 않도록
  const RATIOS = { feed: 4 / 5, story: 9 / 16 };
  const OUT_W = 2160; // 피드·스토리 이미지 가로(px)
  const PAPER = { a4: [210, 297], b4: [250, 353] };
  const DPI = 240;
  const TYPES = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

  const CELL_W = 180, CELL_H = 220, GAP = 22, MAT = 110, FRAME = 40, CAPTION = 150, PAD = 12;

  function frameSize(layout) {
    const innerW = layout.cols * CELL_W + (layout.cols - 1) * GAP;
    const innerH = layout.rows * CELL_H + (layout.rows - 1) * GAP;
    return { W: innerW + (MAT + FRAME) * 2, H: innerH + (MAT + FRAME) * 2 + CAPTION };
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

  function drawMat(ctx, width, height, theme) {
    fillRounded(ctx, FRAME, FRAME, width - FRAME * 2, height - FRAME * 2, 34, theme.mat);
    ctx.save();
    ctx.clip();
    // 제목이 잘 읽히도록 아래 캡션 자리는 무늬를 비운다.
    Pixels.drawPattern(ctx, FRAME, FRAME, width - FRAME * 2, height - FRAME * 2 - CAPTION, 240, .3);
    ctx.restore();
  }

  async function drawFrame(ctx, { layout, slots, title, shortDate, theme }) {
    const { W, H } = frameSize(layout);
    const serif = getComputedStyle(document.documentElement).getPropertyValue('--serif');
    fillRounded(ctx, 0, 0, W, H, 60, theme.edge);
    fillRounded(ctx, FRAME - 6, FRAME - 6, W - 2 * (FRAME - 6), H - 2 * (FRAME - 6), 40, theme.trim);
    drawMat(ctx, W, H, theme);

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
      const { r, c } = layout.slots[i];
      const x = FRAME + MAT + c * (CELL_W + GAP);
      const y = FRAME + MAT + r * (CELL_H + GAP);
      const p = slots[i];
      const bmp = p ? await createImageBitmap(p.blob).catch(() => null) : null;
      if (p && !bmp) skipped++;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.18)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      fillRounded(ctx, x, y, CELL_W, CELL_H, 12, bmp ? '#ffffff' : theme.card);
      ctx.restore();
      if (!bmp) continue;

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

    layout.decor.forEach(({ r, c }, i) => {
      const x = FRAME + MAT + c * (CELL_W + GAP);
      const y = FRAME + MAT + r * (CELL_H + GAP);
      fillRounded(ctx, x, y, CELL_W, CELL_H, 12, theme.trim);
      fillRounded(ctx, x, y, CELL_W, CELL_H, 12, 'rgba(255,255,255,.45)'); // 화면의 장식 칸 색과 맞춘다
      Pixels.draw(ctx, Pixels.decorIcon(i), x + CELL_W * .2, y + (CELL_H - CELL_W * .6) / 2, CELL_W * .6);
    });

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

  window.FrameImage = { build, supportsWebP };
})();
