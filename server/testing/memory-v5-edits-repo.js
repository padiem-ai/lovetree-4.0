// #3376 내 편집 저장소의 메모리 대역(server/db/v5-edits-postgres.js 와 같은 계약).
import { editText } from '../db/v5-edits-postgres.js';

export function createMemoryV5EditsRepo({ missing = false, now = () => new Date(), hasWorkspace = () => true } = {}) {
  let rows = [], hearts = [];
  const at = () => new Date(now()).toISOString(), here = (row, q) => row.productId === q.productId && row.id === q.id;
  const view = (row, viewer = null) => row ? { ...row, text: editText(row), hearts: hearts.filter(h => here(h, row)).length, hearted: hearts.some(h => here(h, row) && h.subjectId === viewer) } : null;
  const newest = (list, limit) => list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || rows.indexOf(b) - rows.indexOf(a)).slice(0, limit);
  return {
    async mine({ productId, subjectId, stage = null, limit }) { return missing ? { missing } : { missing, rows: newest(rows.filter(row => row.productId === productId && row.subjectId === subjectId && (stage === null || row.stage === stage)), limit).map(row => view(row)) }; },
    async casts({ productId, viewerSubjectId, stage = null, limit }) { return missing ? { missing } : { missing, rows: newest(rows.filter(row => row.productId === productId && row.open && !row.hiddenAt && (stage === null || row.stage === stage)), limit).map(row => view(row, viewerSubjectId)) }; },
    async find(q) { return missing ? null : view(rows.find(row => here(row, q))); },
    async add({ most, ...row }) {
      if (missing) return { missing };
      if (!hasWorkspace(row.subjectId)) return { missing, noWorkspace: true };
      if (rows.filter(item => item.productId === row.productId && item.subjectId === row.subjectId).length >= most) return { missing, full: true };
      rows.push({ ...row, createdAt: at(), updatedAt: at(), hiddenAt: null });
      return { missing, row: view(rows.at(-1)) };
    },
    async change({ subjectId, title, cut, open, ...q }) {
      if (missing) return { missing };
      const row = rows.find(item => here(item, q) && item.subjectId === subjectId);
      if (!row) return { missing, gone: true };
      if (row.hiddenAt) return { missing, hidden: true };
      Object.assign(row, { title, cut, open, updatedAt: at() });
      return { missing, row: view(row) };
    },
    async remove({ subjectId, ...q }) {
      const n = rows.length;
      rows = rows.filter(row => !(here(row, q) && row.subjectId === subjectId));
      if (rows.length < n) hearts = hearts.filter(h => !here(h, q));
      return { missing, removed: rows.length < n };
    },
    async heart({ productId, id, subjectId, on, most }) {
      if (missing) return { missing };
      if (!hasWorkspace(subjectId)) return { missing, noWorkspace: true };
      const q = { productId, id }, had = hearts.some(h => here(h, q) && h.subjectId === subjectId);
      if (on && !had) {
        if (!rows.some(row => here(row, q))) return { missing, gone: true };
        if (hearts.filter(h => h.productId === productId && h.subjectId === subjectId).length >= most) return { missing, full: true };
        hearts.push({ ...q, subjectId });
      } else if (!on) hearts = hearts.filter(h => !(here(h, q) && h.subjectId === subjectId));
      return { missing, hearts: hearts.filter(h => here(h, q)).length };
    },
    async setHidden({ hidden, at: when, text = null, ...q }) {
      const row = rows.find(item => here(item, q)), changed = !!row && !!row.hiddenAt !== (hidden === true) && (text === null || (row.open && editText(row) === text));
      if (changed) row.hiddenAt = hidden ? when : null;
      return { missing, changed };
    }
  };
}
