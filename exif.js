// JPEG EXIF에서 촬영 시각(DateTimeOriginal)만 읽는 최소 파서.
// 읽지 못하면 null을 돌려준다. GPS 등 다른 태그는 읽지도 저장하지도 않는다.
(function () {
  const TAG_DATETIME = 0x0132;
  const TAG_EXIF_IFD = 0x8769;
  const TAG_DATETIME_ORIGINAL = 0x9003;

  function parseTiff(view, start) {
    const little = view.getUint16(start) === 0x4949;
    const u16 = (o) => view.getUint16(o, little);
    const u32 = (o) => view.getUint32(o, little);

    function findTag(ifd, tag) {
      const n = u16(ifd);
      for (let i = 0; i < n; i++) {
        const entry = ifd + 2 + i * 12;
        if (u16(entry) === tag) return entry;
      }
      return null;
    }

    function readAscii(entry) {
      const count = u32(entry + 4);
      const at = count <= 4 ? entry + 8 : start + u32(entry + 8);
      let s = '';
      for (let i = 0; i < count - 1; i++) s += String.fromCharCode(view.getUint8(at + i));
      return s;
    }

    const ifd0 = start + u32(start + 4);
    const exifPtr = findTag(ifd0, TAG_EXIF_IFD);
    if (exifPtr) {
      const original = findTag(start + u32(exifPtr + 8), TAG_DATETIME_ORIGINAL);
      if (original) return readAscii(original);
    }
    const plain = findTag(ifd0, TAG_DATETIME);
    return plain ? readAscii(plain) : null;
  }

  // "2026:03:14 10:22:05" -> "2026-03-14T10:22:05"
  function normalize(raw) {
    const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(raw || '');
    if (!m || m[1] === '0000') return null;
    return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
  }

  async function readTakenAt(file) {
    try {
      const view = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
      if (view.getUint16(0) !== 0xffd8) return null;
      let off = 2;
      while (off + 4 <= view.byteLength) {
        const marker = view.getUint16(off);
        if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return null;
        if (marker === 0xffe1 && view.getUint32(off + 4) === 0x45786966) {
          return normalize(parseTiff(view, off + 10));
        }
        off += 2 + view.getUint16(off + 2);
      }
    } catch (_) {
      // 깨진 EXIF는 날짜 없음으로 처리
    }
    return null;
  }

  window.Exif = { readTakenAt };
})();
