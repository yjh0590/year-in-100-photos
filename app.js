(function () {
  const MAX = 100;
  const MAX_SIDE = 900; // 저장할 사진의 긴 변(px)

  // 액자 배치 모양. '#'이 사진 칸, '.'이 빈 자리이고 모양마다 '#'이 정확히 100개다.
  // 사진은 위에서 아래, 왼쪽에서 오른쪽 순서로 '#' 칸을 채운다.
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

  // 모양 -> { cols, rows, slots: [{ r, c }] } (slots는 사진 순서대로 100개)
  function layoutOf(key) {
    const rows = (SHAPES[key] || SHAPES.square).rows;
    const slots = [];
    rows.forEach((line, r) => [...line].forEach((ch, c) => { if (ch === '#') slots.push({ r, c }); }));
    return { cols: rows[0].length, rows: rows.length, slots };
  }

  let shape = SHAPES[localStorage.getItem('shape')] ? localStorage.getItem('shape') : 'square';

  const $ = (sel) => document.querySelector(sel);
  const grid = $('#grid');
  const frameView = $('#frame-view');
  const monthView = $('#month-view');
  const fileInput = $('#file-input');
  const notice = $('#notice');
  const detail = $('#detail');

  let photos = [];          // 촬영 시각 순으로 정렬된 레코드
  const urls = new Map();   // id -> object URL
  let view = 'frame';
  let openId = null;

  // ---------- 데이터 ----------

  function sortPhotos() {
    photos.sort((a, b) => a.takenAt.localeCompare(b.takenAt) || a.addedAt - b.addedAt);
  }

  function urlOf(photo) {
    if (!urls.has(photo.id)) urls.set(photo.id, URL.createObjectURL(photo.blob));
    return urls.get(photo.id);
  }

  function dropUrl(id) {
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    urls.delete(id);
  }

  function localIso(date) {
    const p = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}` +
      `T${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
  }

  // 캔버스로 다시 그려 JPEG로 저장한다. 이 과정에서 EXIF(GPS 포함)가 모두 빠진다.
  async function shrink(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', 0.86));
  }

  async function addFiles(fileList) {
    const files = [...fileList].filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    const room = MAX - photos.length;
    if (room <= 0) {
      say('액자가 이미 꽉 찼습니다. 사진을 빼고 넣어 주세요.');
      return;
    }

    const before = photos.length;
    const picked = files.slice(0, room);
    let failed = 0;
    say(`사진 ${picked.length}장을 넣는 중…`);

    for (const file of picked) {
      try {
        const takenAt = (await Exif.readTakenAt(file)) || localIso(new Date(file.lastModified));
        const photo = {
          id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
          blob: await shrink(file),
          takenAt,
          memo: '',
          addedAt: Date.now(),
        };
        await Store.put(photo);
        photos.push(photo);
      } catch (err) {
        console.error(err);
        failed++;
      }
    }

    sortPhotos();
    render({ flipNew: true, before });

    const added = photos.length - before;
    const parts = [`${added}장을 넣었습니다.`];
    if (files.length > room) parts.push(`자리가 모자라 ${files.length - room}장은 넣지 않았습니다.`);
    if (failed) parts.push(`${failed}장은 열 수 없는 형식이었습니다.`);
    if (photos.length === MAX) parts.push('100칸이 다 찼습니다. 저장·공유해 보세요.');
    say(parts.join(' '));
  }

  // ---------- 화면 ----------

  function say(msg) { notice.textContent = msg; }

  function shortDate(iso) {
    return `${Number(iso.slice(5, 7))}.${Number(iso.slice(8, 10))}`;
  }

  function cellHtml(photo, index) {
    const no = String(index + 1).padStart(3, '0');
    const front = photo
      ? `<div class="face front"><img src="${urlOf(photo)}" alt="" loading="lazy"><span class="stamp">${shortDate(photo.takenAt)}</span></div>`
      : '<div class="face front"></div>';
    return `<div class="card"><div class="face back">${no}</div>${front}</div>`;
  }

  function makeCell(photo, index) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cell' + (photo ? ' filled' : '');
    btn.innerHTML = cellHtml(photo, index);
    btn.setAttribute('aria-label', photo
      ? `${index + 1}번째 사진, ${photo.takenAt.slice(0, 10)}${photo.memo ? ', ' + photo.memo : ''}`
      : `${index + 1}번 빈 칸, 사진 넣기`);
    if (photo) btn.dataset.id = photo.id;
    return btn;
  }

  function renderFrame(flipNew, before) {
    const layout = layoutOf(shape);
    grid.classList.toggle('no-anim', !flipNew);
    grid.dataset.shape = shape;
    grid.style.setProperty('--cols', layout.cols);
    grid.innerHTML = '';
    layout.slots.forEach(({ r, c }, i) => {
      const photo = photos[i];
      const cell = makeCell(photo, i);
      cell.style.gridArea = `${r + 1} / ${c + 1}`;
      // 새로 들어온 칸은 뒷면으로 시작해 차례로 뒤집힌다.
      if (flipNew && photo && i >= before) {
        cell.classList.remove('filled');
        cell.style.setProperty('--delay', `${(i - before) * 0.05}s`);
      }
      grid.appendChild(cell);
    });
    if (flipNew) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        grid.querySelectorAll('.cell[data-id]:not(.filled)').forEach((c) => c.classList.add('filled'));
      }));
    }
  }

  function renderMonths() {
    monthView.innerHTML = '';
    if (!photos.length) {
      monthView.innerHTML = '<p class="empty-state">아직 넣은 사진이 없습니다. 위의 “사진 넣기”를 눌러 시작하세요.</p>';
      return;
    }
    const years = new Set(photos.map((p) => p.takenAt.slice(0, 4)));
    const groups = new Map();
    photos.forEach((p, i) => {
      const key = p.takenAt.slice(0, 7);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push([p, i]);
    });

    for (const [key, items] of groups) {
      const section = document.createElement('section');
      section.className = 'month';
      const name = `${years.size > 1 ? key.slice(0, 4) + '년 ' : ''}${Number(key.slice(5, 7))}월`;
      section.innerHTML = `<h2>${name} <small>${items.length}장</small></h2><div class="month-grid"></div>`;
      const box = section.querySelector('.month-grid');
      for (const [p, i] of items) {
        const wrap = document.createElement('div');
        wrap.appendChild(makeCell(p, i));
        if (p.memo) {
          const memo = document.createElement('p');
          memo.className = 'memo';
          memo.textContent = p.memo;
          wrap.appendChild(memo);
        }
        box.appendChild(wrap);
      }
      monthView.appendChild(section);
    }
  }

  function render({ flipNew = false, before = photos.length } = {}) {
    resetExport(); // 내용이 바뀌면 준비해 둔 이미지는 버린다
    $('#count').textContent = photos.length;
    $('#year-label').textContent = mainYear();
    $('#export-btn').disabled = photos.length === 0;
    $('#clear-btn').disabled = photos.length === 0;
    frameView.hidden = view !== 'frame';
    monthView.hidden = view !== 'month';
    if (view === 'frame') renderFrame(flipNew, before);
    else renderMonths();
  }

  function mainYear() {
    const counts = {};
    photos.forEach((p) => { const y = p.takenAt.slice(0, 4); counts[y] = (counts[y] || 0) + 1; });
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : String(new Date().getFullYear());
  }

  // ---------- 자세히 보기 ----------

  function openDetail(id) {
    const index = photos.findIndex((p) => p.id === id);
    if (index < 0) return;
    const p = photos[index];
    openId = id;
    $('#detail-img').src = urlOf(p);
    $('#detail-no').textContent = `${index + 1}번째 사진`;
    $('#detail-date').value = p.takenAt.slice(0, 10);
    $('#detail-memo').value = p.memo;
    detail.showModal();
  }

  detail.addEventListener('close', async () => {
    const p = photos.find((x) => x.id === openId);
    openId = null;
    if (!p || detail.returnValue !== 'save') return;
    const date = $('#detail-date').value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) p.takenAt = date + p.takenAt.slice(10);
    p.memo = $('#detail-memo').value.trim();
    await Store.put(p);
    sortPhotos();
    render();
  });

  $('#detail-delete').addEventListener('click', async () => {
    const id = openId;
    if (!id || !confirm('이 사진을 액자에서 뺄까요?')) return;
    await Store.remove(id);
    photos = photos.filter((p) => p.id !== id);
    dropUrl(id);
    detail.close('cancel');
    render();
    say('사진을 뺐습니다.');
  });

  // ---------- 저장·공유 ----------

  const MAX_EXPORT_SIDE = 4000; // 휴대폰 캔버스 메모리 한도를 넘지 않도록
  const exportBtn = $('#export-btn');
  const EXPORT_LABEL = exportBtn.textContent;
  let readyFile = null; // 공유가 막혀 다시 눌러야 하는 이미지

  function resetExport() {
    readyFile = null;
    exportBtn.textContent = EXPORT_LABEL;
  }

  async function buildImage() {
    const layout = layoutOf(shape);
    const CELL_W = 180, CELL_H = 220, GAP = 22, MAT = 110, FRAME = 28, CAPTION = 150;
    const innerW = layout.cols * CELL_W + (layout.cols - 1) * GAP;
    const innerH = layout.rows * CELL_H + (layout.rows - 1) * GAP;
    const W = innerW + (MAT + FRAME) * 2;
    const H = innerH + (MAT + FRAME) * 2 + CAPTION;
    const k = Math.min(1, MAX_EXPORT_SIDE / Math.max(W, H));

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * k);
    canvas.height = Math.round(H * k);
    const ctx = canvas.getContext('2d');
    ctx.scale(k, k);
    ctx.fillStyle = '#1d1a17';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fbfaf7';
    ctx.fillRect(FRAME, FRAME, W - FRAME * 2, H - FRAME * 2);

    const serif = getComputedStyle(document.documentElement).getPropertyValue('--serif');
    const pad = 12;
    for (let i = 0; i < MAX; i++) {
      const { r, c } = layout.slots[i];
      const x = FRAME + MAT + c * (CELL_W + GAP);
      const y = FRAME + MAT + r * (CELL_H + GAP);
      const p = photos[i];
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.18)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = p ? '#ffffff' : '#151413';
      ctx.fillRect(x, y, CELL_W, CELL_H);
      ctx.restore();

      if (!p) continue;
      const bmp = await createImageBitmap(p.blob);
      const side = CELL_W - pad * 2;
      const s = Math.min(bmp.width, bmp.height);
      ctx.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, x + pad, y + pad, side, side);
      bmp.close();
      ctx.fillStyle = '#6f675c';
      ctx.font = `20px ${serif}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shortDate(p.takenAt), x + CELL_W / 2, y + pad + side + (CELL_H - pad - side) / 2);
    }

    ctx.fillStyle = '#2b2722';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `500 56px ${serif}`;
    ctx.fillText(`${mainYear()} 100장의 연말정산`, W / 2, H - FRAME - MAT + 30);
    ctx.fillStyle = '#6f675c';
    ctx.font = `26px ${serif}`;
    ctx.fillText(`${photos.length} / 100`, W / 2, H - FRAME - MAT + 80);

    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
    if (!blob) throw new Error('encode failed');
    return new File([blob], `year-in-100-photos-${mainYear()}.jpg`, { type: 'image/jpeg' });
  }

  function download(file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say('이미지를 저장했습니다. 위치 정보는 들어 있지 않습니다.');
  }

  // 휴대폰에서는 공유 시트(사진 앱 저장, 메신저 보내기), 그 밖에는 내려받기.
  async function deliver(file, firstTry) {
    const touch = matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `${mainYear()} 100장의 연말정산` });
        say('공유 창에서 "이미지 저장"을 누르면 사진 앱에 들어갑니다.');
        return;
      } catch (err) {
        if (err.name === 'AbortError') { say('공유를 취소했습니다.'); return; }
        // 이미지를 만드는 사이 버튼을 누른 효력이 끝나면 공유가 막힌다. 한 번 더 누르게 한다.
        if (err.name === 'NotAllowedError' && firstTry) {
          readyFile = file;
          exportBtn.textContent = '눌러서 공유하기';
          say('이미지가 준비됐습니다. 버튼을 한 번 더 눌러 주세요.');
          return;
        }
        console.error(err);
      }
    }
    download(file);
  }

  async function exportImage() {
    if (readyFile) {
      const file = readyFile;
      resetExport();
      return deliver(file, false);
    }
    exportBtn.disabled = true;
    say('액자 이미지를 만드는 중…');
    try {
      await deliver(await buildImage(), true);
    } finally {
      exportBtn.disabled = photos.length === 0;
    }
  }

  // ---------- 이벤트 ----------

  function onCellClick(e) {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    if (cell.dataset.id) openDetail(cell.dataset.id);
    else fileInput.click();
  }
  grid.addEventListener('click', onCellClick);
  monthView.addEventListener('click', onCellClick);

  fileInput.addEventListener('change', async () => {
    await addFiles(fileInput.files);
    fileInput.value = '';
  });

  document.querySelectorAll('.view-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      view = btn.dataset.view;
      document.querySelectorAll('.view-btn').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      render();
    });
  });

  const shapeSelect = $('#shape-select');
  shapeSelect.innerHTML = Object.entries(SHAPES)
    .map(([key, s]) => `<option value="${key}">${s.name}</option>`).join('');
  shapeSelect.value = shape;
  shapeSelect.addEventListener('change', () => {
    shape = shapeSelect.value;
    localStorage.setItem('shape', shape);
    if (view !== 'frame') document.querySelector('[data-view=frame]').click();
    else render();
  });

  exportBtn.addEventListener('click', () => exportImage().catch((err) => {
    console.error(err);
    say('이미지를 만들지 못했습니다.');
  }));

  $('#clear-btn').addEventListener('click', async () => {
    if (!confirm('넣은 사진 100칸을 모두 비울까요? 되돌릴 수 없습니다.')) return;
    await Store.clear();
    photos.forEach((p) => dropUrl(p.id));
    photos = [];
    render();
    say('액자를 비웠습니다.');
  });

  // 끌어다 놓기
  const hint = $('#drop-hint');
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (![...e.dataTransfer.types].includes('Files')) return;
    dragDepth++;
    hint.hidden = false;
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) hint.hidden = true;
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    hint.hidden = true;
    addFiles(e.dataTransfer.files);
  });

  // ---------- 시작 ----------

  Store.all()
    .then((list) => { photos = list; sortPhotos(); render(); })
    .catch((err) => {
      console.error(err);
      say('브라우저 저장소를 열 수 없습니다. 사생활 보호 모드에서는 저장되지 않을 수 있습니다.');
      render();
    });
})();
