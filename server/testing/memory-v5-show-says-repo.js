// #3376 공연 속마음 저장소의 메모리 대역(server/db/v5-show-says-postgres.js 와 같은 계약).
export function createMemoryV5ShowSaysRepo({ missing = false, now = () => new Date(), hasWorkspace = () => true } = {}) {
  const says = [], hearts = new Set();
  let tick = 0;
  const heartKey = (productId, id, subjectId) => [productId, id, subjectId].join('\0');
  const heartsOf = id => [...hearts].filter(key => key.split('\0')[1] === id).length;
  const view = (row, viewer) => row && ({ ...row, hearts: heartsOf(row.id), hearted: hearts.has(heartKey(row.productId, row.id, viewer)) });
  const own = (productId, subjectId, showKey) => says.find(row => row.productId === productId && row.subjectId === subjectId && row.showKey === showKey);
  const drop = keep => { for (let i = says.length - 1; i >= 0; i -= 1) if (!keep(says[i])) { for (const key of hearts) if (key.split('\0')[1] === says[i].id) hearts.delete(key); says.splice(i, 1); } };
  return {
    async list({ productId, showKey, viewerSubjectId, limit }) {
      if (missing) return { missing, rows: [], mine: null };
      const rows = says.filter(row => row.productId === productId && row.showKey === showKey && !row.hiddenAt && row.subjectId !== viewerSubjectId).sort((a, b) => b.order - a.order).slice(0, limit);
      return { missing, rows: rows.map(row => view(row, viewerSubjectId)), mine: view(own(productId, viewerSubjectId, showKey), viewerSubjectId) || null };
    },
    async find({ productId, id }) { return missing ? null : view(says.find(row => row.productId === productId && row.id === id)) || null; },
    async save({ productId, id, subjectId, showKey, text, feel, most }) {
      if (missing) return { missing };
      if (!hasWorkspace(subjectId)) return { missing, noWorkspace: true };
      const at = new Date(now()).toISOString();
      let row = own(productId, subjectId, showKey);
      if (row?.hiddenAt) return { missing, hidden: true };
      if (row) Object.assign(row, { text, feel, updatedAt: at });
      else {
        if (says.filter(item => item.productId === productId && item.subjectId === subjectId).length >= most) return { missing, full: true };
        says.push(row = { productId, id, subjectId, showKey, text, feel, createdAt: at, updatedAt: at, hiddenAt: null, order: tick += 1 });
      }
      return { missing, row: view(row, subjectId) };
    },
    async remove({ productId, subjectId, showKey }) {
      const row = missing ? null : own(productId, subjectId, showKey);
      if (row) drop(item => item !== row);
      return { missing, removed: !!row };
    },
    async heart({ productId, id, subjectId, on, most }) {
      if (missing) return { missing };
      if (!hasWorkspace(subjectId)) return { missing, noWorkspace: true };
      const key = heartKey(productId, id, subjectId);
      if (on && !hearts.has(key) && [...hearts].filter(item => item.endsWith('\0' + subjectId)).length >= most) return { missing, full: true };
      if (on) hearts.add(key); else hearts.delete(key);
      return { missing, hearts: heartsOf(id) };
    },
    async setHidden({ productId, id, hidden, at, text = null }) {
      const row = missing ? null : says.find(item => item.productId === productId && item.id === id);
      const changed = !!row && !!row.hiddenAt !== (hidden === true) && (text === null || row.text === text);
      if (changed) row.hiddenAt = hidden ? at : null;
      return { missing, changed };
    },
    /** 시험용: 탈퇴 때 외래키가 하는 일. */
    forget(subjectId) { drop(row => row.subjectId !== subjectId); for (const key of hearts) if (key.endsWith('\0' + subjectId)) hearts.delete(key); }
  };
}
