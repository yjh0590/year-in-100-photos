(function () {
  const MONTHS = 12;
  const MAX_SIDE = 900;      // 저장할 사진의 긴 변(px)
  const BACKUP_NUDGE_DAYS = 14;
  const { SHAPES, MAX_SLOTS: MAX_CAPACITY, layoutOf, timeLayout, timeDirectionOf } = window.Shapes;
  const CALENDAR_QUOTA = MAX_CAPACITY / MONTHS;
  const { THEMES, FRAME_COLORS, frameColorOf, frameTheme, applyTheme, monthTone } = window.Themes;
  const FRAME_CAPACITIES = Array.from({ length: MAX_CAPACITY / MONTHS }, (_, i) => (i + 1) * MONTHS);

  const $ = (sel) => document.querySelector(sel);
  const grid = $('#grid');
  const frameView = $('#frame-view');
  const monthView = $('#month-view');
  const monthList = $('#month-list');
  const addBtn = $('#add-btn');
  const fileInput = $('#file-input');
  const notice = $('#notice');
  const detail = $('#detail');
  const albumList = $('#album-list');
  const shapePicker = $('#shape-picker');
  const frameColorSelect = $('#frame-color');
  const timeDirectionSelect = $('#time-direction');
  const themePreview = $('#theme-preview');
  const frameKey = $('#frame-key');
  const previewKey = $('#preview-key');
  const settingsDialog = $('#settings-dialog');
  const settingsForm = $('#settings-form');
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
  let selecting = false;
  const selectedPhotos = new Set();
  let openId = null;
  let readyFile = null;     // 공유가 막혀 다시 눌러야 하는 이미지
  let creating = false;
  let importing = false;
  let exporting = false;
  let saving = false;
  let shared = null;
  let sharingAvailable = false;
  let refreshing = false;

  // ---------- 데이터 ----------

  const byDate = (a, b) => a.takenAt.localeCompare(b.takenAt) || a.addedAt - b.addedAt;
  const activeName = () => shared?.name || album;
  const current = () => (shared ? [...shared.photos] : all.filter((p) => p.album === album)).sort(byDate);
  const monthOf = (photo) => Number(photo.takenAt.slice(5, 7)) - 1;

  function photosByMonth(list) {
    const groups = Array.from({ length: MONTHS }, () => []);
    for (const photo of list) groups[monthOf(photo)]?.push(photo);
    return groups;
  }

  function monthsInOrder(list, direction) {
    const months = photosByMonth(list).map((photos, index) => ({ month: index + 1, photos }));
    return direction === 'up' ? months.reverse() : months;
  }

  // 각 달은 같은 수의 칸을 가진다. 수동 배치도 해당 달 안에서 적용한다.
  function arrange(list) {
    const quota = activeSettings().capacity / MONTHS;
    return photosByMonth(list).flatMap((photos, month) => {
      const first = month * quota;
      const slots = Array(quota).fill(null);
      const placed = new Set();
      for (const photo of photos) {
        const index = photo.pos - first;
        if (Number.isInteger(index) && index >= 0 && index < quota && !slots[index]) {
          slots[index] = photo;
          placed.add(photo.id);
        }
      }
      const remaining = photos.filter((photo) => !placed.has(photo.id));
      let next = 0;
      return slots.map((photo) => photo ?? remaining[next++] ?? null);
    });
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
    return Object.hasOwn(SHAPES, s) ? s : 'square';
  }

  function normalizeCapacity(value) {
    return Number.isInteger(value) && value > 0 && value <= MAX_CAPACITY
      ? Math.ceil(value / MONTHS) * MONTHS : MAX_CAPACITY;
  }

  function capacityOf(name) {
    const saved = Number(localStorage.getItem('capacity:' + name));
    return normalizeCapacity(saved);
  }

  function categoryOf(name) {
    const saved = localStorage.getItem('category:' + name);
    return Object.hasOwn(THEMES, saved) ? saved : 'personal';
  }

  function localSettings(name) {
    return { capacity: capacityOf(name), category: categoryOf(name), shape: shapeOf(name),
      frameColor: frameColorOf(localStorage.getItem('frame-color:' + name)),
      timeDirection: timeDirectionOf(localStorage.getItem('time-direction:' + name)) };
  }

  function activeSettings() {
    return shared ? { ...shared.settings, capacity: normalizeCapacity(shared.settings.capacity),
      timeDirection: timeDirectionOf(shared.settings.timeDirection) } : localSettings(album);
  }

  function albumTheme({ category, frameColor, shape }) {
    return frameTheme(category, frameColor, SHAPES[shape]?.color);
  }

  function storeSettings(name, { capacity, category, shape, frameColor, timeDirection }) {
    localStorage.setItem('capacity:' + name, String(capacity));
    localStorage.setItem('category:' + name, category);
    localStorage.setItem('shape:' + name, shape);
    localStorage.setItem('frame-color:' + name, frameColorOf(frameColor));
    localStorage.setItem('time-direction:' + name, timeDirectionOf(timeDirection));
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

  async function savePhotos({ upsert = [], remove = [], settings } = {}) {
    saving = true;
    updateActions();
    try {
      if (shared) {
        shared = await SharedAlbum.change(shared, { upsert, remove, settings });
      } else {
        if (upsert.length) await Store.putMany(upsert);
        if (remove.length) await Store.removeMany(remove);
        const records = new Map(all.map((photo) => [photo.id, photo]));
        for (const id of remove) records.delete(id);
        for (const photo of upsert) records.set(photo.id, photo);
        all = [...records.values()];
      }
      remove.forEach(dropUrl);
    } finally {
      saving = false;
      updateActions();
    }
  }

  function shareError(err) {
    if (err.status === 409) return '다른 사람이 먼저 수정했습니다. 최신 액자를 확인하고 다시 시도해 주세요.';
    if (err.status === 404 && err.code === 'album_not_found') return '이 링크로 열 수 있는 공유 액자가 없습니다.';
    if (err.status === 404 && !err.code) return '이 주소에서는 공유 액자를 열 수 없습니다.';
    if (err.status === 413) return '공유 액자의 저장 공간이 부족합니다. 사진을 몇 장 줄여 다시 시도해 주세요.';
    if (err.code === 'album_full') return '공유 액자에 빈 자리가 없습니다.';
    if (err.status === 429) return '공유 액자 만들기가 제한되었습니다. 잠시 뒤 다시 시도해 주세요.';
    if (err.status === 503) return '다른 사진을 저장하는 중입니다. 잠시 뒤 다시 시도해 주세요.';
    return '공유 서버에 연결하거나 변경사항을 저장하지 못했습니다.';
  }

  function saveError(err) {
    say(shared ? shareError(err) : '변경사항을 저장하지 못했습니다.');
    if (err.status === 409) refreshShared();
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
    if (importing || saving) return;
    const files = [...fileList].filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    const target = activeName();
    const capacity = MAX_CAPACITY;
    const room = capacity - current().length;
    if (room <= 0) {
      say('이 액자는 꽉 찼습니다. 사진을 빼거나 새 액자를 만들어 넣어 주세요.');
      return;
    }

    const picked = files.slice(0, room);
    const newIds = new Set();
    const pending = [];
    let failed = 0;
    importing = true;
    updateActions();
    say(`사진 ${picked.length}장을 넣는 중…`);

    for (const file of picked) {
      try {
        const photo = {
          id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          blob: await shrink(file),
          album: target,
          takenAt: (await Exif.readTakenAt(file)) || localIso(new Date(file.lastModified)),
          memo: '',
          addedAt: Date.now(),
        };
        pending.push(photo);
      } catch (err) {
        console.error(err);
        failed++;
      }
    }

    try {
      if (pending.length) await savePhotos({ upsert: pending });
      pending.forEach((photo) => newIds.add(photo.id));
    } catch (err) {
      importing = false;
      updateActions();
      saveError(err);
      return;
    }
    importing = false;
    if (!shared && newIds.size) askPersist();
    render({ newIds });

    const months = photosByMonth(pending).flatMap((photos, month) => photos.length ? [`${month + 1}월 ${photos.length}장`] : []);
    const parts = months.length ? [`추가됨 · ${months.join(' · ')}`] : [];
    if (files.length > room) parts.push(`자리가 모자라 ${files.length - room}장은 넣지 않았습니다.`);
    if (failed) parts.push(`${failed}장은 열 수 없는 형식이었습니다.`);
    if (current().length === capacity) parts.push('액자가 다 찼습니다.');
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
    if (Number.isInteger(slot)) btn.dataset.slot = slot;
    const front = photo
      ? `<div class="face front"><img src="${urlOf(photo)}" alt="" loading="lazy"${cropStyle(photo)}><span class="stamp">${shortDate(photo.takenAt)}</span></div>`
      : '<div class="face front"></div>';
    btn.innerHTML = `<div class="card"><div class="face back" aria-hidden="true"></div>${front}</div>`;
    btn.setAttribute('aria-label', photo
      ? `${slot + 1}번 칸, ${photo.takenAt.slice(0, 10)}${photo.memo ? ', ' + photo.memo : ''}`
      : `${slot + 1}번 빈 칸${swapping || selecting ? '' : ', 사진 넣기'}`);
    if (photo) {
      btn.dataset.id = photo.id;
      if (selecting) btn.setAttribute('aria-pressed', String(selectedPhotos.has(photo.id)));
    } else if (selecting) {
      btn.disabled = true;
    }
    if (swapping && slot === swapFrom) btn.classList.add('picked');
    return btn;
  }

  // 도형 윤곽을 채우는 장식 칸. 사진은 들어가지 않는다.
  function decorCell(r, c, shape, index) {
    const cell = document.createElement('span');
    cell.className = 'decor';
    cell.setAttribute('aria-hidden', 'true');
    cell.style.gridArea = `${r + 1} / ${c + 1}`;
    const icon = Pixels.decorIcon(shape, index);
    if (icon) cell.style.setProperty('--icon', Pixels.url(icon));
    return cell;
  }

  function markMonth(cell, { month }) {
    cell.dataset.month = month;
    cell.style.setProperty('--month-tone', monthTone(month));
  }

  function renderMonthKey(key, months) {
    key.replaceChildren(...months.map((month) => {
      const item = document.createElement('li');
      item.style.setProperty('--month-tone', monthTone(month));
      item.textContent = `${month}월`;
      return item;
    }));
  }

  function renderFrame(slots, newIds) {
    const settings = activeSettings();
    const { shape } = settings;
    const layout = timeLayout(layoutOf(shape, slots.length), settings.timeDirection);
    frameKey.classList.toggle('compact', layout.rows <= 4);
    renderMonthKey(frameKey, layout.monthOrder);
    const flip = newIds && newIds.size > 0;
    grid.classList.toggle('no-anim', !flip);
    grid.classList.toggle('swapping', swapping);
    grid.dataset.shape = shape;
    grid.style.setProperty('--frame-motif', FrameImage.motifImage(shape, albumTheme(settings)));
    grid.style.setProperty('--pixel-pattern', Pixels.patternUrl(shape));
    grid.style.setProperty('--cols', layout.cols);
    grid.style.setProperty('--rows', layout.rows);
    grid.innerHTML = '';
    let order = 0;
    layout.slots.forEach((slot, i) => {
      const { r, c, month } = slot;
      const photo = slots[i];
      const cell = makeCell(photo, i);
      if (!photo) {
        cell.title = `${month}월 사진 칸`;
        cell.setAttribute('aria-label', `${month}월 사진 칸 ${i + 1}번`);
      }
      markMonth(cell, slot);
      cell.style.gridArea = `${r + 1} / ${c + 1}`;
      // 새로 들어온 칸은 뒷면으로 시작해 차례로 뒤집힌다.
      if (flip && photo && newIds.has(photo.id)) {
        cell.classList.remove('filled');
        cell.style.setProperty('--delay', `${order++ * 0.05}s`);
      }
      grid.appendChild(cell);
    });
    layout.decor.forEach(({ r, c }, i) => grid.appendChild(decorCell(r, c, shape, i)));
    if (flip) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        grid.querySelectorAll('.cell[data-id]:not(.filled)').forEach((c) => c.classList.add('filled'));
      }));
    }
  }

  function renderMonths(list, slots) {
    monthList.innerHTML = '';
    const slotOf = new Map(slots.map((p, i) => [p && p.id, i]));
    monthsInOrder(list, activeSettings().timeDirection).forEach(({ photos: items, month }) => {
      const section = document.createElement('section');
      section.className = 'month';
      section.dataset.month = month;
      const pattern = ['snowflake', 'arch', 'wide', 'tall'][Math.floor((month % MONTHS) / 3)];
      section.style.setProperty('--pixel-pattern', Pixels.patternUrl(pattern));
      section.innerHTML = `<h2>${month}월 <small>${items.length} / ${CALENDAR_QUOTA}장</small></h2><div class="month-grid"></div>`;
      const box = section.querySelector('.month-grid');
      const addPhoto = (p, container) => {
        const wrap = document.createElement('div');
        const cell = makeCell(p, slotOf.get(p.id));
        cell.setAttribute('aria-label', `${p.takenAt.slice(0, 10)}${p.memo ? ', ' + p.memo : ''}`);
        wrap.appendChild(cell);
        if (p.memo) {
          const memo = document.createElement('p');
          memo.className = 'memo';
          memo.textContent = p.memo;
          wrap.appendChild(memo);
        }
        container.appendChild(wrap);
      };
      items.slice(0, CALENDAR_QUOTA).forEach((photo) => addPhoto(photo, box));
      for (let i = items.length; i < CALENDAR_QUOTA; i++) {
        const blank = document.createElement('span');
        blank.className = 'month-placeholder';
        blank.setAttribute('aria-hidden', 'true');
        box.appendChild(blank);
      }
      if (items.length > CALENDAR_QUOTA) {
        const extra = document.createElement('details');
        extra.className = 'month-extra';
        extra.open = true;
        extra.innerHTML = `<summary>추가 사진 ${items.length - CALENDAR_QUOTA}장</summary><div class="month-grid"></div>`;
        const extraGrid = extra.querySelector('.month-grid');
        items.slice(CALENDAR_QUOTA).forEach((photo) => addPhoto(photo, extraGrid));
        section.appendChild(extra);
      }
      monthList.appendChild(section);
    });
  }

  function renderBars(list) {
    const months = monthsInOrder(list, activeSettings().timeDirection);
    const target = CALENDAR_QUOTA;
    const top = Math.max(target * 1.5, ...months.map(({ photos }) => photos.length));
    $('#month-target').textContent = `월별 달력 ${MAX_CAPACITY}칸 · 매달 ${target}칸`;
    $('#bars').innerHTML = months.map(({ month, photos: { length: n } }) =>
      `<button type="button" class="bar${n ? '' : ' empty'}${n >= target ? ' full' : ''}" data-month="${month}" aria-label="${month}월 ${n}장">` +
      `<span class="bar-track"><span class="bar-fill" style="--h:${Math.min(n, top) / top}"></span></span>` +
      `<span class="bar-n">${n}</span><span class="bar-m">${month}월</span></button>`).join('');
    $('#month-view').style.setProperty('--calendar-pattern', Pixels.patternUrl('calendar'));
    $('#bars').style.setProperty('--target', target / top);
  }

  function albumChip(label, value, icon, extra = '') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `album-chip${extra}`;
    btn.dataset.album = value;
    btn.style.setProperty('--icon', Pixels.url(icon));
    btn.append(Object.assign(document.createElement('span'), { className: 'chip-icon' }),
      Object.assign(document.createElement('span'), { className: 'chip-name', textContent: label }));
    return btn;
  }

  function renderAlbumSelect() {
    const covers = new Map();
    for (const photo of all) {
      const entry = covers.get(photo.album);
      const newest = !entry || byDate(photo, entry.photo) > 0 ? photo : entry.photo;
      covers.set(photo.album, { photo: newest, count: (entry?.count || 0) + 1 });
    }
    const chips = albumNames().map((name, i) => {
      const chip = albumChip(name, name, Pixels.NAMES[i % Pixels.NAMES.length]);
      const cover = covers.get(name);
      if (cover) {
        chip.classList.add('has-cover');
        chip.style.setProperty('--icon', `url(${urlOf(cover.photo)})`);
      }
      chip.append(Object.assign(document.createElement('span'), { className: 'chip-count', textContent: `${cover?.count || 0}장` }));
      chip.setAttribute('aria-pressed', String(name === album));
      return chip;
    });
    for (const { name, token } of recentInvites()) {
      const chip = albumChip(name, `share:${token}`, 'cloud', ' shared');
      chip.title = '공유 액자';
      chip.setAttribute('aria-label', `${name} (공유 액자)`);
      chips.push(chip);
    }
    chips.push(albumChip('새 액자', '', 'sparkle', ' add'));
    albumList.replaceChildren(...chips);
    // 페이지는 그대로 두고 목록 안에서만 지금 액자가 보이게 스크롤한다.
    const active = albumList.querySelector('[aria-pressed="true"]');
    if (active) {
      albumList.scrollTo({ left: active.offsetLeft - (albumList.clientWidth - active.offsetWidth) / 2,
        top: active.offsetTop - (albumList.clientHeight - active.offsetHeight) / 2 });
    }
  }

  function updateActions(list = current()) {
    const busy = importing || saving;
    addBtn.disabled = busy;
    albumList.inert = busy;
    $('#leave-shared').disabled = busy || exporting;
    $('#settings-btn').disabled = busy;
    $('#invite-btn').hidden = !sharingAvailable && !shared;
    $('#invite-btn').disabled = busy || !activeName() || (!sharingAvailable && !shared);
    exportBtn.disabled = exporting || busy || list.length === 0;
    $('#show-btn').disabled = busy || list.length === 0;
    swapBtn.disabled = busy || list.length === 0;
    $('#select-delete-btn').disabled = busy || selecting || list.length === 0;
    $('#backup-btn').disabled = busy || !activeName();
    $('#restore-btn').disabled = busy;
    $('#reorder-btn').disabled = busy || !list.some((p) => Number.isInteger(p.pos));
    $('#clear-btn').disabled = busy || list.length === 0;
    renderSelection();
  }

  function render({ newIds = null } = {}) {
    resetExport();
    const list = current();
    const slots = arrange(list);
    const isCalendar = view === 'month';
    const shown = isCalendar ? list.length : slots.filter(Boolean).length;
    const capacity = isCalendar ? MAX_CAPACITY : slots.length;
    if (selecting) {
      const present = new Set(list.map((photo) => photo.id));
      for (const id of selectedPhotos) if (!present.has(id)) selectedPhotos.delete(id);
      if (!list.length) stopSelection();
    }
    $('#count').textContent = `${shown} / ${capacity}장`;
    $('#progress').max = capacity;
    $('#progress').value = shown;
    $('#frame-quota').textContent = `월 ${slots.length / MONTHS}장씩` +
      (shown < list.length ? ` · 달력에만 표시된 사진 ${list.length - shown}장` : '');
    const theme = albumTheme(activeSettings());
    const name = activeName();
    applyTheme(document.documentElement, theme);
    $('#shared-label').hidden = !shared;
    $('#album-title').textContent = name ? `${name} 액자` : '내 액자';
    document.title = name ? `${name} ${isCalendar ? '달력' : '액자'} | 1Y1P` : '1Y1P';
    $('#invite-btn').textContent = shared ? '초대 링크' : '함께 꾸미기';
    $('#restore-btn').hidden = Boolean(shared);
    $('#restore-input').disabled = Boolean(shared);
    $('#private-note').hidden = Boolean(shared);
    $('#shared-note').hidden = !shared;
    $('#leave-shared').hidden = !shared;
    albumList.hidden = Boolean(shared);
    updateActions(list);
    $('#finish-swap').hidden = !swapping;
    swapBtn.textContent = swapping ? '자리 바꾸기 끝내기' : '자리 바꾸기';
    if (!shared) renderAlbumSelect();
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

  function stopSelection() {
    selecting = false;
    selectedPhotos.clear();
  }

  function positionsForMonth(list, slots, month) {
    const quota = slots.length / MONTHS;
    const first = month * quota;
    const assigned = new Map(slots.slice(first, first + quota).flatMap((photo, index) =>
      photo ? [[photo.id, first + index]] : []));
    return list.filter((photo) => monthOf(photo) === month && photo.pos !== assigned.get(photo.id))
      .map((photo) => ({ ...photo, pos: assigned.get(photo.id) }));
  }

  function renderSelection() {
    const busy = importing || saving;
    $('#selection-bar').hidden = !selecting;
    $('#selection-count').textContent = `${selectedPhotos.size}장 선택`;
    $('#cancel-selection').disabled = busy;
    $('#delete-selected').disabled = busy || !selectedPhotos.size;
  }

  async function pickForSwap(slot) {
    const list = current();
    const slots = arrange(list);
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
    const from = swapFrom;
    const month = monthOf(slots[from]);
    if (Math.floor(slot / (slots.length / MONTHS)) !== month) {
      say('같은 달에 배정된 칸으로 옮겨 주세요.');
      return;
    }
    const occupied = Boolean(slots[slot]);
    [slots[from], slots[slot]] = [slots[slot], slots[from]];
    const upsert = positionsForMonth(list, slots, month);
    try {
      await savePhotos({ upsert });
      say(occupied ? `${from + 1}번과 ${slot + 1}번 칸을 맞바꿨습니다.` : `${slot + 1}번 칸으로 옮겼습니다.`);
    } catch (err) { saveError(err); }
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
    $('#detail-no').textContent = slot < 0 ? '월별 달력 사진' : `도형 액자 ${slot + 1}번 칸`;
    $('#detail-pin').hidden = slot >= 0;
    $('#detail-date').value = p.takenAt.slice(0, 10);
    $('#detail-memo').value = p.memo;
    detail.showModal();
  }

  detail.addEventListener('close', async () => {
    const p = current().find((x) => x.id === openId);
    openId = null;
    if (!p || detail.returnValue !== 'save') return;
    const date = $('#detail-date').value;
    const updated = {
      ...p,
      takenAt: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date + p.takenAt.slice(10) : p.takenAt,
      memo: $('#detail-memo').value.trim(),
      crop: draft.x === 50 && draft.y === 50 ? undefined : { ...draft },
    };
    if (monthOf(updated) !== monthOf(p)) updated.pos = undefined;
    try {
      await savePhotos({ upsert: [updated] });
      render();
    } catch (err) { saveError(err); }
  });

  $('#detail-pin').addEventListener('click', async () => {
    const list = current();
    const photo = list.find((p) => p.id === openId);
    if (!photo || saving || importing) return;
    const slots = arrange(list);
    const month = monthOf(photo);
    const quota = slots.length / MONTHS;
    slots[(month + 1) * quota - 1] = photo;
    try {
      await savePhotos({ upsert: positionsForMonth(list, slots, month) });
      detail.close('cancel');
      render();
      say(`${month + 1}월 사진을 도형에 넣었습니다.`);
    } catch (err) {
      detail.close('cancel');
      saveError(err);
    }
  });

  $('#detail-delete').addEventListener('click', async () => {
    const id = openId;
    if (!id || saving || !confirm('이 사진을 액자에서 뺄까요?')) return;
    try {
      await savePhotos({ remove: [id] });
      detail.close('cancel');
      render();
      say('사진을 뺐습니다.');
    } catch (err) {
      detail.close('cancel');
      saveError(err);
    }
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
  async function deliver(file, firstTry, title, skipped) {
    const warning = skipped ? ` 손상된 사진 ${skipped}장을 제외했습니다.` : '';
    const touch = matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title });
        say(`공유 창에서 이미지를 저장하거나 보낼 수 있어요.${warning}`);
        return;
      } catch (err) {
        if (err.name === 'AbortError') { say('공유를 취소했습니다.'); return; }
        // 이미지를 만드는 사이 버튼을 누른 효력이 끝나면 공유가 막힌다. 한 번 더 누르게 한다.
        if (err.name === 'NotAllowedError' && firstTry) {
          if (title === `${activeName()} ${view === 'month' ? '달력' : '액자'}`) {
            readyFile = { file, title, skipped };
            exportBtn.textContent = '눌러서 공유하기';
            say(`이미지가 준비됐습니다. 버튼을 한 번 더 눌러 주세요.${warning}`);
            return;
          }
        }
        console.error(err);
      }
    }
    download(file);
    say(`이미지를 저장했습니다.${warning}`);
  }

  async function exportImage(size, format) {
    const name = activeName();
    const list = current();
    const calendar = view === 'month';
    const settings = activeSettings();
    const months = calendar ? monthsInOrder(list, settings.timeDirection) : null;
    const slots = months ? months.flatMap(({ photos }) =>
      Array.from({ length: CALENDAR_QUOTA }, (_, i) => photos[i] ?? null)) : arrange(list);
    const layout = months
      ? { ...layoutOf('calendar', MAX_CAPACITY), rowLabels: months.map(({ month }) => `${month}월`) }
      : timeLayout(layoutOf(settings.shape, slots.length), settings.timeDirection);
    const title = `${name} ${calendar ? '달력' : '액자'}`;
    const theme = albumTheme(settings);
    exporting = true;
    updateActions(list);
    say('액자 이미지를 만드는 중…');
    try {
      const { file, skipped } = await FrameImage.build({
        layout,
        shape: calendar ? undefined : settings.shape,
        slots,
        title,
        theme,
        size,
        format,
        fileTag: name.replace(/[^0-9A-Za-z가-힣_-]/g, '_'),
        shortDate,
      });
      await deliver(file, true, title, skipped);
    } finally {
      exporting = false;
      updateActions();
    }
  }

  function updateExportFormats() {
    const isPaper = ['a4', 'b4'].includes($('#export-size').value);
    const webp = $('#export-format option[value=webp]');
    if (webp) webp.disabled = isPaper;
    if (isPaper && $('#export-format').value === 'webp') $('#export-format').value = 'jpeg';
    const instructions = isPaper
      ? '인쇄할 때 배율을 실제 크기(100%)로 선택하세요.'
      : '사진 앱이나 메신저로 공유하거나 파일로 내려받을 수 있어요.';
    $('#export-note').textContent = view === 'month'
      ? `달력 이미지에는 매달 날짜순으로 최대 ${CALENDAR_QUOTA}장씩 들어갑니다. ${instructions}` : instructions;
  }

  $('#export-size').addEventListener('change', updateExportFormats);

  exportBtn.addEventListener('click', () => {
    if (readyFile) {
      const { file, title, skipped } = readyFile;
      resetExport();
      deliver(file, false, title, skipped);
      return;
    }
    const size = $('#export-size');
    const format = $('#export-format');
    size.value = localStorage.getItem('ratio') || 'frame';
    format.value = localStorage.getItem('export-format') || 'jpeg';
    if (!size.value) size.value = 'frame';
    if (!format.value) format.value = 'jpeg';
    updateExportFormats();
    exportDialog.returnValue = '';
    exportDialog.showModal();
  });

  exportDialog.addEventListener('close', () => {
    if (exportDialog.returnValue !== 'make') return;
    const size = $('#export-size').value;
    const format = $('#export-format').value;
    localStorage.setItem('ratio', size);
    localStorage.setItem('export-format', format);
    exportImage(size, format).catch((err) => {
      console.error(err);
      say('이미지를 만들지 못했습니다.');
    });
  });

  // ---------- 백업 ----------

  async function exportBackup() {
    say('백업 파일을 만드는 중…');
    const names = shared ? [shared.name] : albumNames();
    const settings = shared ? { [shared.name]: shared.settings } : Object.fromEntries(names.map((a) => [
      a, localSettings(a),
    ]));
    const photos = shared ? current() : all;
    const file = await Backup.toFile(photos, names, settings);
    download(file);
    if (!shared) localStorage.setItem('lastBackup', String(Date.now()));
    say(`사진 ${photos.length}장을 백업 파일로 저장했습니다. 이 파일로 사진을 되살릴 수 있습니다.`);
  }

  async function restoreBackup(file) {
    const data = await Backup.parse(file);
    if (!data.albums.length && !data.photos.length) {
      throw new Error(data.skipped ? '복원할 수 있는 사진이 없습니다.' : '백업 파일에 액자가 없습니다.');
    }
    if (!confirm(`백업에 있는 액자와 사진 ${data.photos.length}장을 불러올까요? 같은 사진은 백업 내용으로 바뀝니다.`)) return;

    const byId = new Map(all.map((p) => [p.id, p]));
    const counts = new Map();
    all.forEach((p) => counts.set(p.album, (counts.get(p.album) || 0) + 1));
    const imported = new Map();
    for (const name of new Set([...data.albums, ...data.photos.map((p) => p.album)])) {
      const saved = data.settings[name] || {};
      const existing = counts.has(name);
      const capacity = normalizeCapacity(saved.capacity);
      imported.set(name, {
        capacity: existing ? capacityOf(name) : capacity,
        category: existing ? categoryOf(name) : Object.hasOwn(THEMES, saved.category) ? saved.category : 'personal',
        shape: existing ? shapeOf(name) : Object.hasOwn(SHAPES, saved.shape) ? saved.shape : shapeOf(name),
        frameColor: existing ? localSettings(name).frameColor : frameColorOf(saved.frameColor),
        timeDirection: existing ? localSettings(name).timeDirection : timeDirectionOf(saved.timeDirection),
      });
    }
    const accepted = [];
    let full = 0;
    for (const p of data.photos) {
      const old = byId.get(p.id);
      const sameSpot = old && old.album === p.album;
      if (!sameSpot && (counts.get(p.album) || 0) >= MAX_CAPACITY) { full++; continue; }
      if (old) counts.set(old.album, counts.get(old.album) - 1);
      counts.set(p.album, (counts.get(p.album) || 0) + 1);
      byId.set(p.id, p);
      accepted.push(p);
    }
    await Store.putMany(accepted);
    accepted.forEach((p) => dropUrl(p.id));
    all = [...byId.values()];
    rememberAlbums([...albumNames(), ...imported.keys()]);
    for (const [name, settings] of imported) storeSettings(name, settings);
    if (!current().length && accepted.length) selectAlbum(accepted[0].album, false);
    askPersist();
    stopSwap();
    render();
    const parts = [`사진 ${accepted.length}장을 불러왔습니다.`];
    if (full) parts.push(`액자가 꽉 차 ${full}장은 넣지 않았습니다.`);
    if (data.skipped) parts.push(`${data.skipped}장은 손상돼 건너뛰었습니다.`);
    say(parts.join(' '));
  }

  // ---------- 액자(연도) ----------

  function selectAlbum(name, doRender = true) {
    if (album !== name) stopSelection();
    album = name;
    localStorage.setItem('album', album);
    rememberAlbums(albumNames());
    stopSwap();
    if (doRender) render();
  }

  function openSettings(isNew) {
    creating = isNew;
    const settings = activeSettings();
    $('#settings-title').textContent = isNew ? '새 액자 만들기' : '액자 꾸미기';
    $('#name-field').hidden = !isNew;
    $('#album-name').value = isNew ? '' : activeName();
    $('#album-name').required = isNew;
    const selectedShape = isNew ? 'square' : settings.shape;
    for (const option of settingsForm.elements.shape) option.checked = option.value === selectedShape;
    frameColorSelect.value = isNew ? 'auto' : frameColorOf(settings.frameColor);
    timeDirectionSelect.value = isNew ? 'down' : settings.timeDirection;
    const input = $('#capacity');
    input.value = isNew ? MAX_CAPACITY : settings.capacity;
    $('#settings-error').textContent = '';
    renderSettingsPreview();
    settingsDialog.showModal();
  }

  function settingsShape() {
    return settingsForm.elements.shape.value || (creating ? 'square' : activeSettings().shape);
  }

  function renderSettingsPreview() {
    const shape = settingsShape();
    const capacity = normalizeCapacity(Number($('#capacity').value));
    const { cols, rows, slots, decor, monthOrder } = timeLayout(layoutOf(shape, capacity), timeDirectionSelect.value);
    const theme = albumTheme({ shape, category: creating ? 'personal' : activeSettings().category,
      frameColor: frameColorSelect.value });
    applyTheme(themePreview, theme);
    const sample = $('#theme-sample');
    renderMonthKey(previewKey, monthOrder);
    sample.dataset.shape = shape;
    sample.style.setProperty('--frame-motif', FrameImage.motifImage(shape, theme));
    sample.style.setProperty('--pixel-pattern', Pixels.patternUrl(shape));
    sample.style.setProperty('--preview-cols', cols);
    sample.style.setProperty('--preview-rows', rows);
    sample.replaceChildren(...slots.map((slot) => {
      const { r, c } = slot;
      const cell = document.createElement('span');
      cell.style.gridArea = `${r + 1} / ${c + 1}`;
      markMonth(cell, slot);
      return cell;
    }), ...decor.map(({ r, c }, i) => decorCell(r, c, shape, i)));
  }

  settingsForm.addEventListener('submit', async (event) => {
    if (event.submitter?.value === 'cancel') return;
    event.preventDefault();
    if (saving) return;
    const name = creating ? $('#album-name').value.trim() : activeName();
    const error = $('#settings-error');
    if (creating && (!Backup.ALBUM_RE.test(name) || albumNames().includes(name))) {
      error.textContent = albumNames().includes(name) ? '이미 사용하는 액자 이름입니다.' : '이름을 한글·영문·숫자 등 20자 이내로 입력해 주세요.';
      $('#album-name').focus();
      return;
    }
    const capacity = Number($('#capacity').value);
    const list = creating ? [] : current();
    if (!FRAME_CAPACITIES.includes(capacity)) return;
    const settings = { capacity, shape: settingsShape(), category: creating ? 'personal' : activeSettings().category,
      frameColor: frameColorSelect.value, timeDirection: timeDirectionSelect.value };
    const adjusted = capacity === activeSettings().capacity ? [] : list
      .filter((photo) => Number.isInteger(photo.pos)).map((photo) => ({ ...photo, pos: undefined }));
    const save = settingsForm.querySelector('button[value=save]');
    save.disabled = true;
    try {
      if (shared) {
        await savePhotos({ upsert: adjusted, settings });
        stopSwap();
      } else {
        if (adjusted.length) await savePhotos({ upsert: adjusted });
        storeSettings(name, settings);
        selectAlbum(name, false);
      }
      settingsDialog.close();
      setView('frame');
      say(creating ? '새 액자를 만들었습니다.' : '액자 설정을 저장했습니다.');
    } catch (err) {
      console.error(err);
      error.textContent = shared ? shareError(err) : '액자 설정을 저장하지 못했습니다.';
      if (err.status === 409) settingsDialog.close();
      if (err.status === 409) saveError(err);
    } finally {
      save.disabled = false;
    }
  });

  // ---------- 이벤트 ----------

  function onCellClick(e) {
    const cell = e.target.closest('.cell');
    if (!cell || importing || saving) return;
    if (selecting) {
      const id = cell.dataset.id;
      if (!id) return;
      if (selectedPhotos.has(id)) selectedPhotos.delete(id);
      else selectedPhotos.add(id);
      cell.setAttribute('aria-pressed', String(selectedPhotos.has(id)));
      renderSelection();
      return;
    }
    if (swapping) { pickForSwap(Number(cell.dataset.slot)); return; }
    if (cell.dataset.id) openDetail(cell.dataset.id);
    else fileInput.click();
  }
  grid.addEventListener('click', onCellClick);
  monthView.addEventListener('click', onCellClick);

  addBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    await addFiles(fileInput.files);
    fileInput.value = '';
  });

  document.querySelectorAll('.view-btn').forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.view)));

  const shapeGroups = [
    { title: '12월 연말', key: 'december' },
    { title: '1월 신년', key: 'january' },
    { title: '기본 모양', key: 'base', choices: ['square', 'circle', 'heart', 'star'] },
  ];
  for (const { title, key: groupKey, choices } of shapeGroups) {
    const group = document.createElement('div');
    group.className = `shape-group shape-group-${groupKey}`;
    const heading = Object.assign(document.createElement('p'), { className: 'shape-season', textContent: title });
    const tiles = document.createElement('div');
    tiles.className = 'shape-tiles';
    const keys = choices || Object.keys(SHAPES).filter((key) => SHAPES[key].season === title);
    for (const key of keys) {
      const shape = SHAPES[key];
      const tile = document.createElement('label');
      tile.className = 'shape-tile';
      tile.innerHTML = `<input type="radio" name="shape" value="${key}"><span class="shape-thumb" aria-hidden="true"></span>`
        + `<span class="shape-name">${shape.name}</span>`;
      const theme = albumTheme({ shape: key, category: 'personal', frameColor: 'auto' });
      const thumb = tile.querySelector('.shape-thumb');
      thumb.style.setProperty('--frame-motif', FrameImage.motifImage(key, theme, true));
      thumb.style.setProperty('--thumbnail-color', theme.trim);
      tiles.append(tile);
    }
    group.append(heading, tiles);
    shapePicker.append(group);
  }
  $('#capacity').append(...FRAME_CAPACITIES.map((n) => new Option(`${n}장 · 월 ${n / MONTHS}장`, n)));
  frameColorSelect.append(...Object.entries(FRAME_COLORS).map(([key, { label }]) => new Option(label, key)));
  for (const field of [shapePicker, frameColorSelect, timeDirectionSelect, $('#capacity')]) {
    field.addEventListener('input', renderSettingsPreview);
  }
  $('#settings-btn').addEventListener('click', () => openSettings(false));

  albumList.addEventListener('click', (event) => {
    const value = event.target.closest('.album-chip')?.dataset.album;
    if (value === undefined) return;
    if (!value) {
      openSettings(true);
      return;
    }
    if (value.startsWith('share:')) {
      openInvite(value.slice(6));
      return;
    }
    if (value === album) return;
    selectAlbum(value);
    say(`"${album}" 액자입니다.`);
  });

  function finishSwap() {
    stopSwap();
    say('자리 바꾸기를 끝냈습니다.');
    render();
  }

  $('#finish-swap').addEventListener('click', finishSwap);
  swapBtn.addEventListener('click', () => {
    closeMore();
    if (swapping) { finishSwap(); return; }
    stopSelection();
    swapping = true;
    swapFrom = null;
    say('옮길 사진을 누른 다음, 같은 달에 배정된 칸을 누르세요.');
    if (view !== 'frame') setView('frame');
    else render();
  });

  $('#bars').addEventListener('click', (e) => {
    const bar = e.target.closest('.bar');
    if (!bar) return;
    const m = Number(bar.dataset.month);
    setView('month');
    monthView.querySelector(`.month[data-month="${m}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('#show-btn').addEventListener('click', () => {
    closeMore();
    Slideshow.open(current(), urlOf);
  });

  const more = $('#more');
  const closeMore = () => { more.open = false; };

  function recentInvites() {
    return JSON.parse(localStorage.getItem('sharedInvites') || '[]');
  }

  function setShared(next) {
    if (shared?.token !== next.token) {
      stopSelection();
      next.photos.forEach((photo) => dropUrl(photo.id));
    } else {
      const ids = new Set(next.photos.map((photo) => photo.id));
      shared.photos.forEach((photo) => { if (!ids.has(photo.id)) dropUrl(photo.id); });
    }
    shared = next;
    stopSwap();
    render();
  }

  async function openInvite(token) {
    saving = true;
    updateActions();
    say('공유 액자를 불러오는 중…');
    try {
      const next = await SharedAlbum.open(token);
      enterShared(next);
      say('공유 액자를 열었습니다.');
    } catch (err) {
      say(shareError(err));
    } finally {
      saving = false;
      updateActions();
    }
  }

  function enterShared(next) {
    history.replaceState(null, '', SharedAlbum.invite(next.token));
    const links = recentInvites().filter((link) => link.token !== next.token);
    localStorage.setItem('sharedInvites', JSON.stringify([{ token: next.token, name: next.name }, ...links].slice(0, 40)));
    setShared(next);
  }

  async function refreshShared() {
    if (!shared || importing || saving || refreshing || exporting || document.hidden || document.querySelector('dialog[open]')) return;
    const before = shared;
    refreshing = true;
    try {
      const next = await SharedAlbum.open(before.token, before);
      if (next && before === shared && !importing && !saving && !exporting && !document.querySelector('dialog[open]')) {
        setShared(next);
      }
    } catch (err) {
      if (err.status === 404 && err.code === 'album_not_found' && before === shared) say(shareError(err));
    } finally {
      refreshing = false;
    }
  }

  $('#leave-shared').addEventListener('click', () => {
    if (importing || saving || exporting || !shared) return;
    shared.photos.forEach((photo) => dropUrl(photo.id));
    shared = null;
    history.replaceState(null, '', SharedAlbum.invite());
    stopSwap();
    stopSelection();
    render();
    say('');
  });

  const inviteDialog = $('#invite-dialog');
  const inviteLink = $('#invite-link');
  const inviteStatus = $('#invite-status');
  const inviteAction = $('#invite-action');
  let inviteCheck = 0;

  function renderInvite() {
    $('#invite-title').textContent = shared ? '초대 링크' : '함께 꾸미기';
    $('#invite-description').textContent = shared
      ? '링크가 있는 사람은 같은 액자에 사진을 넣고 배치를 바꿀 수 있어요.'
      : '지금 액자의 사진과 설정을 서버에 복사해 공유 액자를 만들어요. 링크를 받은 사람과 함께 편집할 수 있어요.';
    $('#invite-link-field').hidden = !shared;
    inviteLink.value = shared ? SharedAlbum.invite(shared.token) : '';
    inviteAction.textContent = shared ? '링크 복사' : '공유 액자 만들기';
    inviteStatus.textContent = '';
  }

  $('#invite-btn').addEventListener('click', async () => {
    const check = ++inviteCheck;
    closeMore();
    renderInvite();
    inviteAction.disabled = !shared;
    inviteDialog.showModal();
    if (shared) return;

    inviteStatus.textContent = '공유 서버 연결을 확인하는 중…';
    const available = await SharedAlbum.available();
    if (check !== inviteCheck || !inviteDialog.open) return;
    inviteAction.disabled = !available;
    inviteStatus.textContent = available ? '' : '공유 서버에 연결할 수 없습니다. 이미지를 저장해 보낼 수 있어요.';
  });

  inviteAction.addEventListener('click', async () => {
    if (shared) {
      try {
        await navigator.clipboard.writeText(inviteLink.value);
        inviteStatus.textContent = '초대 링크를 복사했습니다.';
      } catch {
        inviteLink.focus();
        inviteLink.select();
        inviteStatus.textContent = '선택된 주소를 복사해 주세요.';
      }
      return;
    }
    saving = true;
    inviteAction.disabled = true;
    inviteStatus.textContent = '공유 액자를 만드는 중…';
    updateActions();
    try {
      enterShared(await SharedAlbum.create(album, activeSettings(), current()));
      renderInvite();
      if (!inviteDialog.open) inviteDialog.showModal();
    } catch (err) {
      inviteStatus.textContent = shareError(err);
      if (!inviteDialog.open) say(shareError(err));
    } finally {
      saving = false;
      inviteAction.disabled = false;
      updateActions();
    }
  });

  setInterval(refreshShared, 3000);
  document.addEventListener('visibilitychange', refreshShared);

  $('#select-delete-btn').addEventListener('click', () => {
    closeMore();
    stopSwap();
    selecting = true;
    say('지울 사진을 선택하세요.');
    render();
    (view === 'frame' ? grid : monthView).querySelector('.cell[data-id]')?.focus({ preventScroll: true });
  });

  function cancelSelection() {
    stopSelection();
    render();
    say('');
    more.querySelector('summary').focus();
  }

  $('#cancel-selection').addEventListener('click', cancelSelection);
  $('#delete-selected').addEventListener('click', async () => {
    if (!selecting || saving || importing || !selectedPhotos.size) return;
    const remove = [...selectedPhotos];
    if (!confirm(`선택한 사진 ${remove.length}장을 액자에서 지울까요?`)) return;
    try {
      await savePhotos({ remove });
      cancelSelection();
      say(`사진 ${remove.length}장을 지웠습니다.`);
    } catch (err) { saveError(err); }
  });

  $('#restore-btn').addEventListener('click', () => $('#restore-input').click());

  if (!FrameImage.supportsWebP()) $('#export-format option[value=webp]').remove();

  $('#backup-btn').addEventListener('click', () => {
    closeMore();
    exportBackup().catch((err) => { console.error(err); say('백업 파일을 만들지 못했습니다.'); });
  });

  $('#restore-input').addEventListener('change', async (e) => {
    closeMore();
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || importing || saving || shared) return;
    importing = true;
    updateActions();
    try {
      await restoreBackup(file);
    } catch (err) {
      console.error(err);
      say(err.message || '백업을 불러오지 못했습니다.');
    } finally {
      importing = false;
      updateActions();
    }
  });

  $('#reorder-btn').addEventListener('click', async () => {
    closeMore();
    if (!confirm('직접 옮긴 자리를 모두 풀고 날짜순으로 다시 놓을까요?')) return;
    try {
      await savePhotos({ upsert: current().map((photo) => ({ ...photo, pos: undefined })) });
      stopSwap();
      render();
      say('날짜순으로 다시 놓았습니다.');
    } catch (err) { saveError(err); }
  });

  $('#clear-btn').addEventListener('click', async () => {
    closeMore();
    const list = current();
    if (!confirm(`"${activeName()}" 액자의 사진 ${list.length}장을 모두 뺄까요? 되돌릴 수 없습니다.`)) return;
    try {
      await savePhotos({ remove: list.map((p) => p.id) });
      stopSwap();
      render();
      say('액자를 비웠습니다.');
    } catch (err) { saveError(err); }
  });

  document.addEventListener('click', (e) => { if (more.open && !more.contains(e.target)) closeMore(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (more.open) closeMore();
    else if (selecting && !saving && !importing && !document.querySelector('dialog[open]')) cancelSelection();
    else if (swapping && !document.querySelector('dialog[open]')) finishSwap();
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
    if (!document.querySelector('dialog[open]') && album) addFiles(e.dataTransfer.files);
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
      const names = albumNames();
      album = names.at(-1) || String(new Date().getFullYear());
      if (!names.length) storeSettings(album, { capacity: MAX_CAPACITY, category: 'personal', shape: 'square' });
    }
    selectAlbum(album, false);
    render();
    SharedAlbum.available().then((available) => {
      sharingAvailable = available;
      updateActions();
    });
    const token = SharedAlbum.token();
    if (token) {
      await openInvite(token);
      return;
    }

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

  // 홈 화면에 추가하면 오프라인에서도 열리게 한다(HTTPS 또는 로컬 서버).
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('service worker', err));
  }
})();
