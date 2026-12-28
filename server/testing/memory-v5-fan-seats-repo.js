// #3376 직캠 추천 저장소의 메모리 대역(server/db/v5-fan-seats-postgres.js 와 같은 계약).
import { seatText } from '../db/v5-fan-seats-postgres.js';

export function createMemoryV5FanSeatsRepo({ missing = false, now = () => new Date(), hasWorkspace = () => true } = {}) {
  let rows = [];
  const view = row => row ? { ...row, text: seatText(row) } : null, newest = list => list.reverse().map(view);
  const find = (productId, id) => rows.find(row => row.productId === productId && row.id === id);
  return {
    async list({ productId, stage = null, viewerSubjectId = null, limit }) {
      if (missing) return { missing };
      const here = rows.filter(row => row.productId === productId && (stage === null || row.stage === stage));
      return { missing, rows: newest(here.filter(row => row.state === 'ok' && !row.hiddenAt && row.subjectId !== viewerSubjectId)).slice(0, limit), mine: viewerSubjectId ? newest(here.filter(row => row.subjectId === viewerSubjectId)).slice(0, limit) : [] };
    },
    async find({ productId, id }) { return missing ? null : view(find(productId, id)); },
    async add({ productId, id, subjectId, stage, video, title, song, gap, own, waiting, most }) {
      if (missing) return { missing };
      if (!hasWorkspace(subjectId)) return { missing, noWorkspace: true };
      const had = rows.find(row => row.productId === productId && row.stage === stage && row.video === video);
      if (had) return { missing, had: had.state };
      const mine = rows.filter(row => row.productId === productId && row.subjectId === subjectId);
      if (mine.length >= most || mine.filter(row => row.state === 'wait').length >= waiting) return { missing, full: true };
      const at = new Date(now()).toISOString();
      rows.push({ productId, id, subjectId, stage, video, title, song, gap, own, state: 'wait', createdAt: at, updatedAt: at, hiddenAt: null });
      return { missing, row: view(rows.at(-1)) };
    },
    async remove({ productId, subjectId, id }) { const n = rows.length; rows = rows.filter(row => !(row.productId === productId && row.subjectId === subjectId && row.id === id)); return { missing, removed: rows.length < n }; },
    async all({ productId, state, limit }) { return missing ? { missing } : { missing, rows: newest(rows.filter(row => row.productId === productId && row.state === state)).slice(0, limit) }; },
    async judge({ productId, id, state }) { const row = find(productId, id); if (row) row.state = state; return { missing, found: !!row }; },
    async setHidden({ productId, id, hidden, at, text = null }) {
      const row = find(productId, id), changed = !!row && !!row.hiddenAt !== (hidden === true) && (text === null || seatText(row) === text);
      if (changed) row.hiddenAt = hidden ? at : null;
      return { missing, changed };
    }
  };
}
