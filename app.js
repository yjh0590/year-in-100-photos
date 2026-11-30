(function () {
  const MAX = 100;
  const MAX_SIDE = 900;      // 저장할 사진의 긴 변(px)
  const MONTH_TARGET = 8;    // 100장 ÷ 12달 ≈ 8장
  const BACKUP_NUDGE_DAYS = 14;
  const { SHAPES, layoutOf } = window.Shapes;

  const $ = (sel) => document.querySelector(sel);
  const grid = $('#grid');
  const frameView = $('#frame-view');
  const monthView = $('#month-view');
  const fileInput = $('#file-input');
  const notice = $('#notice');
  const detail = $('#detail');
  const albumSelect = $('#album-select');
  const shapeSelect = $('#shape-select');
  const swapBtn = $('#swap-btn');
  const exportBtn = $('#export-btn');
  const exportDialog = $('#export-dialog');
  const EXPORT_LABEL = exportBtn.textContent;

  let all = [];             // 모든 액자의 사진
  const urls = new Map();   // id -> object URL
  let album = localStorage.getItem('album') || '';
  let view = 'frame';
  let swapping = false;
  let swapFrom = null;      // 자리 바꾸기에서 먼저 고른 칸 번호
  let openId = null;
  let readyFile = null;     // 공유가 막혀 다시 눌러야 하는 이미지

  // ---------- 데이터 ----------

  const byDate = (a, b) => a.takenAt.localeCompare(b.takenAt) || a.addedAt - b.addedAt;
  const current = () => all.filter((p) => p.album === album).sort(byDate);

  // 직접 옮긴 사진(pos)은 그 칸에, 나머지는 날짜순으로 빈 칸을 앞에서부터 채운다.
  function arrange(list) {
    const slots = Array(MAX).fill(null);
    const rest = [];
    for (const p of list) {
      if (Number.isInteger(p.pos) && p.pos >= 0 && p.pos < MAX && !slots[p.pos]) slots[p.pos] = p;
      else rest.push(p);
    }
    let i = 0;
    for (const p of rest) {
      while (i < MAX && slots[i]) i++;
      if (i >= MAX) break;
      slots[i] = p;
    }
    return slots;
  }

  function albumNames() {
    const set = new Set(JSON.parse(localStorage.getItem('albums') || '[]'));
    all.forEach((p) => set.add(p.album));
    if (album) set.add(album);
    return [...set].sort();
  }

  function rememberAlbums(names) {
    localStorage.setItem('albums', JSON.stringify([...new Set(names)].sort()));
  }

  function shapeOf(name) {
    const s = localStorage.getItem('shape:' + name) || localStorage.getItem('shape');
    return SHAPES[s] ? s : 'square';
  }

  function mostCommonYear(list) {
    const counts = {};
    list.forEach((p) => { const y = p.takenAt.slice(0, 4); counts[y] = (counts[y] || 0) + 1; });
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : String(new Date().getFullYear());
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

  // 브라우저가 저장 공간을 마음대로 비우지 않게 요청한다(설치한 앱이면 대개 허락된다).
  function askPersist() {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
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
    const room = MAX - current().length;
    if (room <= 0) {
      say('이 액자는 꽉 찼습니다. 사진을 빼거나 새 액자를 만들어 넣어 주세요.');
      return;
    }

    const picked = files.slice(0, room);
    const newIds = new Set();
    let failed = 0;
    say(`사진 ${picked.length}장을 넣는 중…`);

    for (const file of picked) {
      try {
        const photo = {
          id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
          blob: await shrink(file),
          album,
          takenAt: (await Exif.readTakenAt(file)) || localIso(new Date(file.lastModified)),
          memo: '',
          addedAt: Date.now(),
        };
        await Store.put(photo);
        all.push(photo);
        newIds.add(photo.id);
      } catch (err) {
        console.error(err);
        failed++;
      }
    }

    if (newIds.size) askPersist();
    render({ newIds });

    const parts = [`${newIds.size}장을 넣었습니다.`];
    if (files.length > room) parts.push(`자리가 모자라 ${files.length - room}장은 넣지 않았습니다.`);
    if (failed) parts.push(`${failed}장은 열 수 없는 형식이었습니다.`);
    if (current().length === MAX) parts.push('100칸이 다 찼습니다. 저장·공유해 보세요.');
    say(parts.join(' '));
  }

  // ---------- 화면 ----------

  function say(msg) { notice.textContent = msg; }

  function shortDate(iso) {
    return `${Number(iso.slice(5, 7))}.${Number(iso.slice(8, 10))}`;
  }

  const cropStyle = (p) => (p.crop ? ` style="object-position:${p.crop.x}% ${p.crop.y}%"` : '');

  function makeCell(photo, slot) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cell' + (photo ? ' filled' : '');
    btn.dataset.slot = slot;
    const front = photo
      ? `<div class="face front"><img src="${urlOf(photo)}" alt="" loading="lazy"${cropStyle(photo)}><span class="stamp">${shortDate(photo.takenAt)}</span></div>`
      : '<div class="face front"></div>';
    btn.innerHTML = `<div class="card"><div class="face back">${String(slot + 1).padStart(3, '0')}</div>${front}</div>`;
    btn.setAttribute('aria-label', photo
      ? `${slot + 1}번 칸, ${photo.takenAt.slice(0, 10)}${photo.memo ? ', ' + photo.memo : ''}`
      : `${slot + 1}번 빈 칸${swapping ? '' : ', 사진 넣기'}`);
    if (photo) btn.dataset.id = photo.id;
    if (swapping && slot === swapFrom) btn.classList.add('picked');
    return btn;
  }

  function renderFrame(slots, newIds) {
    const shape = shapeOf(album);
    const layout = layoutOf(shape);
    const flip = newIds && newIds.size > 0;
    grid.classList.toggle('no-anim', !flip);
    grid.classList.toggle('swapping', swapping);
    grid.dataset.shape = shape;
    grid.style.setProperty('--cols', layout.cols);
    grid.innerHTML = '';
    let order = 0;
    layout.slots.forEach(({ r, c }, i) => {
      const photo = slots[i];
      const cell = makeCell(photo, i);
      cell.style.gridArea = `${r + 1} / ${c + 1}`;
      // 새로 들어온 칸은 뒷면으로 시작해 차례로 뒤집힌다.
      if (flip && photo && newIds.has(photo.id)) {
        cell.classList.remove('filled');
        cell.style.setProperty('--delay', `${order++ * 0.05}s`);
      }
      grid.appendChild(cell);
    });
    if (flip) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        grid.querySelectorAll('.cell[data-id]:not(.filled)').forEach((c) => c.classList.add('filled'));
      }));
    }
  }

  function renderMonths(list, slots) {
    monthView.innerHTML = '';
    if (!list.length) {
      monthView.innerHTML = '<p class="empty-state">아직 넣은 사진이 없습니다. 위의 “사진 넣기”를 눌러 시작하세요.</p>';
      return;
    }
    const slotOf = new Map(slots.map((p, i) => [p && p.id, i]));
    const years = new Set(list.map((p) => p.takenAt.slice(0, 4)));
    const groups = new Map();
    list.forEach((p) => {
      const key = p.takenAt.slice(0, 7);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    });

    for (const [key, items] of groups) {
      const section = document.createElement('section');
      section.className = 'month';
      section.dataset.month = Number(key.slice(5, 7));
      const name = `${years.size > 1 ? key.slice(0, 4) + '년 ' : ''}${Number(key.slice(5, 7))}월`;
      section.innerHTML = `<h2>${name} <small>${items.length}장</small></h2><div class="month-grid"></div>`;
      const box = section.querySelector('.month-grid');
      for (const p of items) {
        const wrap = document.createElement('div');
        wrap.appendChild(makeCell(p, slotOf.get(p.id)));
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

  // 달마다 몇 장 넣었는지 막대로 보여 준다. 점선은 한 달 목표(8장).
  function renderBars(list) {
    const counts = Array(12).fill(0);
    list.forEach((p) => counts[Number(p.takenAt.slice(5, 7)) - 1]++);
    const top = MONTH_TARGET * 1.5;
    $('#bars').innerHTML = counts.map((n, m) =>
      `<button type="button" class="bar${n ? '' : ' empty'}${n >= MONTH_TARGET ? ' full' : ''}" data-month="${m + 1}" aria-label="${m + 1}월 ${n}장">` +
      `<span class="bar-track"><span class="bar-fill" style="--h:${Math.min(n, top) / top}"></span></span>` +
      `<span class="bar-n">${n}</span><span class="bar-m">${m + 1}월</span></button>`).join('');
    $('#bars').style.setProperty('--target', MONTH_TARGET / top);
  }

  function renderAlbumSelect() {
    albumSelect.innerHTML = albumNames().map((a) => `<option value="${a}">${a}</option>`).join('') +
      '<option value="__new">+ 새 액자</option>';
    albumSelect.value = album;
    shapeSelect.value = shapeOf(album);
  }

  function render({ newIds = null } = {}) {
    resetExport();
    const list = current();
    const slots = arrange(list);
    $('#count').textContent = list.length;
    $('#year-label').textContent = album;
    document.title = `${album} 100장의 연말정산`;
    exportBtn.disabled = list.length === 0;
    $('#show-btn').disabled = list.length === 0;
    swapBtn.disabled = list.length === 0;
    $('#backup-btn').disabled = all.length === 0;
    $('#reorder-btn').disabled = !list.some((p) => Number.isInteger(p.pos));
    $('#clear-btn').disabled = list.length === 0;
    swapBtn.setAttribute('aria-pressed', String(swapping));
    swapBtn.textContent = swapping ? '자리 바꾸기 끝내기' : '자리 바꾸기';
    renderAlbumSelect();
    renderBars(list);
    frameView.hidden = view !== 'frame';
    monthView.hidden = view !== 'month';
    if (view === 'frame') renderFrame(slots, newIds);
    else renderMonths(list, slots);
  }

  function setView(next) {
    view = next;
    document.querySelectorAll('.view-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (view !== 'frame') stopSwap();
    render();
  }

  // ---------- 자리 바꾸기 ----------

  function stopSwap() {
    swapping = false;
    swapFrom = null;
  }

  async function pickForSwap(slot) {
    const slots = arrange(current());
    if (swapFrom === null) {
      if (!slots[slot]) { say('먼저 옮길 사진을 누르세요.'); return; }
      swapFrom = slot;
      say(`${slot + 1}번 칸을 골랐습니다. 이제 옮길 자리를 누르세요.`);
      render();
      return;
    }
    if (swapFrom === slot) {
      swapFrom = null;
      say('선택을 취소했습니다.');
      render();
      return;
    }
    // 지금 자리를 모두 고정한 뒤 두 칸만 맞바꾼다. 그래야 다른 사진이 밀리지 않는다.
    slots.forEach((p, i) => { if (p) p.pos = i; });
    const a = slots[swapFrom];
    const b = slots[slot];
    a.pos = slot;
    if (b) b.pos = swapFrom;
    await Store.putMany(slots.filter(Boolean));
    say(b ? `${swapFrom + 1}번과 ${slot + 1}번 칸을 맞바꿨습니다.` : `${slot + 1}번 칸으로 옮겼습니다.`);
    swapFrom = null;
    render();
  }

  // ---------- 자세히 보기 + 보일 부분 맞추기 ----------

  const crop = $('#crop');
  const cropImg = $('#detail-img');
  let draft = { x: 50, y: 50 };

  function applyDraft() {
    cropImg.style.objectPosition = `${draft.x}% ${draft.y}%`;
  }

  // 정사각 창 밖으로 넘치는 길이(px). 끈 거리를 이 길이로 나누면 % 변화량이 된다.
  function overflow() {
    const box = crop.getBoundingClientRect().width;
    const w = cropImg.naturalWidth, h = cropImg.naturalHeight;
    if (!w || !h) return { x: 0, y: 0 };
    return w >= h ? { x: box * w / h - box, y: 0 } : { x: 0, y: box * h / w - box };
  }

  const clamp = (v) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;

  let dragStart = null;
  crop.addEventListener('pointerdown', (e) => {
    dragStart = { px: e.clientX, py: e.clientY, x: draft.x, y: draft.y, over: overflow() };
    crop.setPointerCapture(e.pointerId);
    crop.classList.add('dragging');
  });
  crop.addEventListener('pointermove', (e) => {
    if (!dragStart) return;
    const { over } = dragStart;
    if (over.x) draft.x = clamp(dragStart.x - (e.clientX - dragStart.px) / over.x * 100);
    if (over.y) draft.y = clamp(dragStart.y - (e.clientY - dragStart.py) / over.y * 100);
    applyDraft();
  });
  const endDrag = () => { dragStart = null; crop.classList.remove('dragging'); };
  crop.addEventListener('pointerup', endDrag);
  crop.addEventListener('pointercancel', endDrag);
  crop.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (!step) return;
    e.preventDefault();
    draft.x = clamp(draft.x + step[0]);
    draft.y = clamp(draft.y + step[1]);
    applyDraft();
  });

  function openDetail(id) {
    const list = current();
    const p = list.find((x) => x.id === id);
    if (!p) return;
    const slot = arrange(list).indexOf(p);
    openId = id;
    draft = p.crop ? { ...p.crop } : { x: 50, y: 50 };
    cropImg.src = urlOf(p);
    applyDraft();
    $('#detail-no').textContent = `${slot + 1}번 칸`;
    $('#detail-date').value = p.takenAt.slice(0, 10);
    $('#detail-memo').value = p.memo;
    detail.showModal();
  }

  detail.addEventListener('close', async () => {
    const p = all.find((x) => x.id === openId);
    openId = null;
    if (!p || detail.returnValue !== 'save') return;
    const date = $('#detail-date').value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) p.takenAt = date + p.takenAt.slice(10);
    p.memo = $('#detail-memo').value.trim();
    p.crop = draft.x === 50 && draft.y === 50 ? undefined : { ...draft };
    await Store.put(p);
    render();
  });

  $('#detail-delete').addEventListener('click', async () => {
    const id = openId;
    if (!id || !confirm('이 사진을 액자에서 뺄까요?')) return;
    await Store.removeMany([id]);
    all = all.filter((p) => p.id !== id);
    dropUrl(id);
    detail.close('cancel');
    render();
    say('사진을 뺐습니다.');
  });

  // ---------- 저장·공유 ----------

  function resetExport() {
    readyFile = null;
    exportBtn.textContent = EXPORT_LABEL;
  }

  function download(file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // 휴대폰에서는 공유 시트(사진 앱 저장, 메신저 보내기), 그 밖에는 내려받기.
  async function deliver(file, firstTry) {
    const touch = matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `${album} 100장의 연말정산` });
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
    say('이미지를 저장했습니다. 위치 정보는 들어 있지 않습니다.');
  }

  async function exportImage(ratio) {
    exportBtn.disabled = true;
    say('액자 이미지를 만드는 중…');
    try {
      const file = await FrameImage.build({
        layout: layoutOf(shapeOf(album)),
        slots: arrange(current()),
        title: `${album} 100장의 연말정산`,
        count: current().length,
        ratio,
        fileTag: album.replace(/[^0-9A-Za-z가-힣_-]/g, '_'),
        shortDate,
      });
      await deliver(file, true);
    } finally {
      exportBtn.disabled = current().length === 0;
    }
  }

  exportBtn.addEventListener('click', () => {
    if (readyFile) {
      const file = readyFile;
      resetExport();
      deliver(file, false);
      return;
    }
    const saved = localStorage.getItem('ratio') || 'frame';
    const radio = exportDialog.querySelector(`input[value="${saved}"]`);
    if (radio) radio.checked = true;
    exportDialog.showModal();
  });

  exportDialog.addEventListener('close', () => {
    if (exportDialog.returnValue !== 'make') return;
    const ratio = exportDialog.querySelector('input[name=ratio]:checked').value;
    localStorage.setItem('ratio', ratio);
    exportImage(ratio).catch((err) => {
      console.error(err);
      say('이미지를 만들지 못했습니다.');
    });
  });

  // ---------- 백업 ----------

  async function exportBackup() {
    say('백업 파일을 만드는 중…');
    const names = albumNames();
    const shapes = Object.fromEntries(names.map((a) => [a, shapeOf(a)]));
    const file = await Backup.toFile(all, names, shapes);
    download(file);
    localStorage.setItem('lastBackup', String(Date.now()));
    say(`사진 ${all.length}장을 백업 파일로 저장했습니다. 브라우저를 지우거나 기기를 바꿔도 이 파일로 되살릴 수 있습니다.`);
  }

  async function restoreBackup(file) {
    const data = await Backup.parse(file);
    if (!data.photos.length) throw new Error('백업 파일에 사진이 없습니다.');
    if (!confirm(`백업에 있는 사진 ${data.photos.length}장을 지금 액자에 합칠까요? 같은 사진은 백업 내용으로 바뀝니다.`)) return;

    const byId = new Map(all.map((p) => [p.id, p]));
    const counts = {};
    all.forEach((p) => { counts[p.album] = (counts[p.album] || 0) + 1; });
    const accepted = [];
    let full = 0;
    for (const p of data.photos) {
      const old = byId.get(p.id);
      const sameSpot = old && old.album === p.album;
      if (!sameSpot && (counts[p.album] || 0) >= MAX) { full++; continue; }
      if (old) counts[old.album]--;
      counts[p.album] = (counts[p.album] || 0) + 1;
      accepted.push(p);
    }
    await Store.putMany(accepted);
    for (const p of accepted) {
      dropUrl(p.id);
      byId.set(p.id, p);
    }
    all = [...byId.values()];
    rememberAlbums([...albumNames(), ...data.albums]);
    for (const [a, s] of Object.entries(data.shapes)) {
      if (SHAPES[s] && !localStorage.getItem('shape:' + a)) localStorage.setItem('shape:' + a, s);
    }
    if (!current().length && accepted.length) selectAlbum(accepted[0].album, false);
    askPersist();
    render();
    const parts = [`사진 ${accepted.length}장을 불러왔습니다.`];
    if (full) parts.push(`액자가 꽉 차 ${full}장은 넣지 않았습니다.`);
    if (data.skipped) parts.push(`${data.skipped}장은 손상돼 건너뛰었습니다.`);
    say(parts.join(' '));
  }

  // ---------- 액자(연도) ----------

  function selectAlbum(name, doRender = true) {
    album = name;
    localStorage.setItem('album', album);
    rememberAlbums(albumNames());
    stopSwap();
    if (doRender) render();
  }

  function createAlbum() {
    const years = albumNames().map(Number).filter(Number.isInteger);
    const suggestion = String(years.length ? Math.max(...years) + 1 : new Date().getFullYear());
    const name = (prompt('새 액자 이름 (보통 연도)', suggestion) || '').trim();
    if (!name) return false;
    if (!Backup.ALBUM_RE.test(name)) {
      alert('이름은 20자 이내의 한글·영문·숫자로 적어 주세요.');
      return false;
    }
    selectAlbum(name);
    say(`"${name}" 액자로 바꿨습니다.`);
    return true;
  }

  // ---------- 이벤트 ----------

  function onCellClick(e) {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    if (swapping) { pickForSwap(Number(cell.dataset.slot)); return; }
    if (cell.dataset.id) openDetail(cell.dataset.id);
    else fileInput.click();
  }
  grid.addEventListener('click', onCellClick);
  monthView.addEventListener('click', onCellClick);

  fileInput.addEventListener('change', async () => {
    await addFiles(fileInput.files);
    fileInput.value = '';
  });

  document.querySelectorAll('.view-btn').forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.view)));

  shapeSelect.innerHTML = Object.entries(SHAPES).map(([key, s]) => `<option value="${key}">${s.name}</option>`).join('');
  shapeSelect.addEventListener('change', () => {
    localStorage.setItem('shape:' + album, shapeSelect.value);
    setView('frame');
  });

  albumSelect.addEventListener('change', () => {
    if (albumSelect.value === '__new') {
      if (!createAlbum()) albumSelect.value = album;
      return;
    }
    selectAlbum(albumSelect.value);
    say(`"${album}" 액자입니다.`);
  });

  swapBtn.addEventListener('click', () => {
    if (swapping) {
      stopSwap();
      say('자리 바꾸기를 끝냈습니다.');
      render();
      return;
    }
    swapping = true;
    swapFrom = null;
    say('옮길 사진을 누른 다음, 갈 자리를 누르세요. 빈 칸으로도 옮길 수 있습니다.');
    if (view !== 'frame') setView('frame');
    else render();
  });

  $('#bars').addEventListener('click', (e) => {
    const bar = e.target.closest('.bar');
    if (!bar) return;
    const m = Number(bar.dataset.month);
    if (!current().some((p) => Number(p.takenAt.slice(5, 7)) === m)) {
      say(`${m}월 사진이 아직 없습니다.`);
      return;
    }
    setView('month');
    monthView.querySelector(`.month[data-month="${m}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('#show-btn').addEventListener('click', () => Slideshow.open(current(), urlOf));

  const more = $('#more');
  const closeMore = () => { more.open = false; };

  $('#backup-btn').addEventListener('click', () => {
    closeMore();
    exportBackup().catch((err) => { console.error(err); say('백업 파일을 만들지 못했습니다.'); });
  });

  $('#restore-input').addEventListener('change', async (e) => {
    closeMore();
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      await restoreBackup(file);
    } catch (err) {
      console.error(err);
      say(err.message || '백업을 불러오지 못했습니다.');
    }
  });

  $('#reorder-btn').addEventListener('click', async () => {
    closeMore();
    if (!confirm('직접 옮긴 자리를 모두 풀고 날짜순으로 다시 놓을까요?')) return;
    const list = current();
    list.forEach((p) => { delete p.pos; });
    await Store.putMany(list);
    stopSwap();
    render();
    say('날짜순으로 다시 놓았습니다.');
  });

  $('#clear-btn').addEventListener('click', async () => {
    closeMore();
    const list = current();
    if (!confirm(`"${album}" 액자의 사진 ${list.length}장을 모두 뺄까요? 되돌릴 수 없습니다.`)) return;
    await Store.removeMany(list.map((p) => p.id));
    list.forEach((p) => dropUrl(p.id));
    all = all.filter((p) => p.album !== album);
    stopSwap();
    render();
    say('액자를 비웠습니다.');
  });

  document.addEventListener('click', (e) => { if (more.open && !more.contains(e.target)) closeMore(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (more.open) closeMore();
    else if (swapping) { stopSwap(); say('자리 바꾸기를 끝냈습니다.'); render(); }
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

  async function start() {
    all = await Store.all();
    // 액자 기능 전에 넣은 사진은 가장 많은 연도의 액자로 옮긴다.
    const orphans = all.filter((p) => !p.album);
    if (orphans.length) {
      const year = mostCommonYear(orphans);
      orphans.forEach((p) => { p.album = year; });
      await Store.putMany(orphans);
      const oldShape = localStorage.getItem('shape');
      if (oldShape && !localStorage.getItem('shape:' + year)) localStorage.setItem('shape:' + year, oldShape);
    }
    if (!album) {
      const withPhotos = [...new Set(all.map((p) => p.album))].sort();
      album = withPhotos.length ? withPhotos[withPhotos.length - 1] : String(new Date().getFullYear());
    }
    selectAlbum(album, false);
    render();

    const last = Number(localStorage.getItem('lastBackup') || 0);
    if (all.length >= 20 && Date.now() - last > BACKUP_NUDGE_DAYS * 86400000) {
      say('사진이 이 브라우저에만 있습니다. 잃어버리지 않게 더보기 → 백업 내보내기로 파일을 받아 두세요.');
    }
  }

  start().catch((err) => {
    console.error(err);
    if (!album) album = String(new Date().getFullYear());
    say('브라우저 저장소를 열 수 없습니다. 사생활 보호 모드에서는 저장되지 않을 수 있습니다.');
    render();
  });

  // 홈 화면에 추가하면 오프라인에서도 열리게 한다(https나 localhost에서만 동작).
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('service worker', err));
  }
})();
