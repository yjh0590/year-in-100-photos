// 백업 파일(JSON) 만들기와 읽기. 사진은 이미 EXIF가 빠진 JPEG를 data URL로 담는다.
(function () {
  const FORMAT = 'year-in-a-frame';
  const LEGACY_FORMAT = 'year-in-100-photos';
  const ALBUM_RE = /^[0-9A-Za-z가-힣 ._-]{1,20}$/;
  const TAKEN_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
  const IMAGE_PREFIX = 'data:image/jpeg;base64,';

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  function dataUrlToBlob(url) {
    const bin = atob(url.slice(IMAGE_PREFIX.length));
    if (!bin.startsWith('\xff\xd8') || !bin.endsWith('\xff\xd9')) throw new Error('Invalid JPEG');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: 'image/jpeg' });
  }

  async function toFile(photos, albums, settings) {
    const list = [];
    for (const p of photos) {
      list.push({
        id: p.id, album: p.album, takenAt: p.takenAt, memo: p.memo, addedAt: p.addedAt,
        pos: p.pos, crop: p.crop, image: await blobToDataUrl(p.blob),
      });
    }
    const data = { format: FORMAT, version: 2, exportedAt: new Date().toISOString(), albums, settings, photos: list };
    const day = new Date().toISOString().slice(0, 10);
    return new File([JSON.stringify(data)], `${FORMAT}-backup-${day}.json`, { type: 'application/json' });
  }

  const clampPct = (v) => Math.min(100, Math.max(0, Number(v)));

  function validDate(value) {
    if (typeof value !== 'string' || !TAKEN_RE.test(value)) return false;
    const date = new Date(`${value}Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 19) === value;
  }

  // 잘못된 파일이면 사용자에게 보여 줄 한국어 메시지로 Error를 던진다.
  async function parse(file) {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch (_) {
      throw new Error('백업 파일을 읽을 수 없습니다.');
    }
    if (!data || ![FORMAT, LEGACY_FORMAT].includes(data.format) || !Array.isArray(data.photos)) {
      throw new Error('이 페이지에서 만든 백업 파일이 아닙니다.');
    }

    const photos = [];
    let skipped = 0;
    for (const p of data.photos) {
      const ok = p && typeof p.id === 'string' && p.id.length <= 64 &&
        typeof p.album === 'string' && ALBUM_RE.test(p.album) &&
        validDate(p.takenAt) &&
        typeof p.image === 'string' && p.image.startsWith(IMAGE_PREFIX);
      if (!ok) { skipped++; continue; }
      try {
        const blob = dataUrlToBlob(p.image);
        const bitmap = await createImageBitmap(blob);
        bitmap.close();
        photos.push({
          id: p.id,
          album: p.album,
          takenAt: p.takenAt,
          memo: typeof p.memo === 'string' ? p.memo.slice(0, 40) : '',
          addedAt: Number.isFinite(p.addedAt) ? p.addedAt : Date.now(),
          pos: Number.isInteger(p.pos) && p.pos >= 0 && p.pos < Shapes.MAX_SLOTS ? p.pos : undefined,
          crop: p.crop && Number.isFinite(p.crop.x) && Number.isFinite(p.crop.y)
            ? { x: clampPct(p.crop.x), y: clampPct(p.crop.y) } : undefined,
          blob,
        });
      } catch (_) {
        skipped++;
      }
    }

    const albums = Array.isArray(data.albums) ? data.albums.filter((a) => typeof a === 'string' && ALBUM_RE.test(a)) : [];
    const settings = Object.create(null);
    if (data.settings && typeof data.settings === 'object') {
      for (const [name, value] of Object.entries(data.settings)) {
        if (ALBUM_RE.test(name) && value && typeof value === 'object') settings[name] = value;
      }
    } else if (data.shapes && typeof data.shapes === 'object') {
      for (const [name, shape] of Object.entries(data.shapes)) {
        if (ALBUM_RE.test(name) && typeof shape === 'string') settings[name] = { shape };
      }
    }
    return { photos, albums, settings, skipped };
  }

  window.Backup = { toFile, parse, ALBUM_RE };
})();
