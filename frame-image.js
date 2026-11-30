// 액자를 한 장의 JPEG로 그린다. 비율: frame(액자 그대로) · feed(4:5) · story(9:16)
(function () {
  const MAX_SIDE = 4000; // 휴대폰 캔버스 메모리 한도를 넘지 않도록
  const RATIOS = { feed: 4 / 5, story: 9 / 16 };
  const OUT_W = 2160; // 피드·스토리 이미지 가로(px)
  const WALL = '#e9e4da';

  const CELL_W = 180, CELL_H = 220, GAP = 22, MAT = 110, FRAME = 28, CAPTION = 150, PAD = 12;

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

  async function drawFrame(ctx, { layout, slots, title, count, shortDate }) {
    const { W, H } = frameSize(layout);
    const serif = getComputedStyle(document.documentElement).getPropertyValue('--serif');
    ctx.fillStyle = '#1d1a17';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fbfaf7';
    ctx.fillRect(FRAME, FRAME, W - FRAME * 2, H - FRAME * 2);

    for (let i = 0; i < layout.slots.length; i++) {
      const { r, c } = layout.slots[i];
      const x = FRAME + MAT + c * (CELL_W + GAP);
      const y = FRAME + MAT + r * (CELL_H + GAP);
      const p = slots[i];
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.18)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = p ? '#ffffff' : '#151413';
      ctx.fillRect(x, y, CELL_W, CELL_H);
      ctx.restore();
      if (!p) continue;

      const bmp = await createImageBitmap(p.blob);
      const side = CELL_W - PAD * 2;
      ctx.drawImage(bmp, ...cropSquare(bmp, p.crop), x + PAD, y + PAD, side, side);
      bmp.close();
      ctx.fillStyle = '#6f675c';
      ctx.font = `20px ${serif}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shortDate(p.takenAt), x + CELL_W / 2, y + PAD + side + (CELL_H - PAD - side) / 2);
    }

    ctx.fillStyle = '#2b2722';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `500 56px ${serif}`;
    ctx.fillText(title, W / 2, H - FRAME - MAT + 30);
    ctx.fillStyle = '#6f675c';
    ctx.font = `26px ${serif}`;
    ctx.fillText(`${count} / 100`, W / 2, H - FRAME - MAT + 80);
  }

  async function build(opts) {
    const { W, H } = frameSize(opts.layout);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const ratio = RATIOS[opts.ratio];

    if (!ratio) {
      const k = Math.min(1, MAX_SIDE / Math.max(W, H));
      canvas.width = Math.round(W * k);
      canvas.height = Math.round(H * k);
      ctx.scale(k, k);
    } else {
      // 벽 색 바탕 가운데에 액자를 둔다.
      canvas.width = OUT_W;
      canvas.height = Math.round(OUT_W / ratio);
      ctx.fillStyle = WALL;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const k = Math.min(canvas.width * 0.88 / W, canvas.height * 0.88 / H);
      ctx.translate((canvas.width - W * k) / 2, (canvas.height - H * k) / 2);
      ctx.scale(k, k);
    }
    await drawFrame(ctx, opts);

    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
    if (!blob) throw new Error('encode failed');
    const suffix = ratio ? `-${opts.ratio}` : '';
    return new File([blob], `year-in-100-photos-${opts.fileTag}${suffix}.jpg`, { type: 'image/jpeg' });
  }

  window.FrameImage = { build };
})();
