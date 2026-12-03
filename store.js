// IndexedDB에 사진을 보관한다. 서버로는 아무것도 보내지 않는다.
// 레코드: { id, blob, album, takenAt: "YYYY-MM-DDTHH:MM:SS", memo, addedAt, pos?, crop? }
//   album: 액자 이름(보통 연도) · pos: 직접 옮긴 칸 번호(0~99) · crop: 보일 부분 { x, y } 0~100
(function () {
  const DB_NAME = 'year-in-100-photos'; // 이전 버전에서 저장한 사진을 같은 주소에서 계속 읽는다.
  const STORE = 'photos';
  let dbPromise = null;

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  async function run(mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  window.Store = {
    all: () => run('readonly', (s) => s.getAll()),
    put: (photo) => run('readwrite', (s) => s.put(photo)),
    putMany: (photos) => run('readwrite', (s) => { photos.forEach((p) => s.put(p)); }),
    removeMany: (ids) => run('readwrite', (s) => { ids.forEach((id) => s.delete(id)); }),
  };
})();
