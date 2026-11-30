// IndexedDB에 사진을 보관한다. 서버로는 아무것도 보내지 않는다.
// 레코드: { id, blob, takenAt: "YYYY-MM-DDTHH:MM:SS", memo, addedAt }
(function () {
  const DB_NAME = 'year-in-100-photos';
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
    remove: (id) => run('readwrite', (s) => s.delete(id)),
    clear: () => run('readwrite', (s) => s.clear()),
  };
})();
