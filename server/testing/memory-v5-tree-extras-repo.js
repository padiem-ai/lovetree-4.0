// #3000 묶음 C: 러브트리 5 트리 전용 값 저장소의 메모리 대역(server/db/v5-tree-extras-postgres.js 와 같은 계약).
import { ApiError } from '../errors.js';
import { closedMemos } from '../memo-heads.js';
import { planMomentValueMoves } from '../moment-extras-move.js';
import { EXTRA_ROOM, orderedLooks, storedBytes } from '../kept-values.js';
// 로컬 시험·화면 시험용. 실제 PostgreSQL 확인은 tests/v5-plays-2884-postgres.test.mjs 가 맡는다.
export function createMemoryV5TreeExtrasRepo({ now = () => new Date() } = {}) {
  const rows = [];
  let turn = 0;
  const touched = row => { row.updatedAt = new Date(now()).toISOString(); row.version = 'v' + (turn += 1); };
  const copy = value => JSON.parse(JSON.stringify(value ?? null));
  const publicRow = row => Object.defineProperty({
    treeId: row.treeId, skin: row.skin, genre: row.genre, memoOpen: row.memoOpen,
    memoTake: row.memoOpen === true && row.memoTake === true,
    anniversaryDate: row.anniversaryDate, stayMomentKey: row.stayMomentKey,
    kind: row.kind, play: copy(row.play), looks: copy(row.looks), loose: copy(row.loose), moments: copy(row.moments),
    updatedAt: row.updatedAt
  }, 'version', { value: row.version });
  const find = ({ productId, subjectId, treeId }) => rows.find(row =>
    row.productId === productId && row.subjectId === subjectId && row.treeId === treeId) || null;
  const store = ({ productId, subjectId, treeId, extras }) => {
    const extra = extras.extra && typeof extras.extra === 'object' && !Array.isArray(extras.extra) ? extras.extra : {};
    return {
      productId, subjectId, treeId,
      skin: extras.skin || '', genre: extras.genre || '',
      memoOpen: extras.memoOpen === true, memoTake: extras.memoOpen === true && extras.memoTake === true,
      anniversaryDate: extras.anniversaryDate ?? null, stayMomentKey: extras.stayMomentKey || '',
      kind: typeof extra.kind === 'string' ? extra.kind : '',
      play: extra.play && typeof extra.play === 'object' && !Array.isArray(extra.play) ? copy(extra.play) : null,
      looks: extra.looks && typeof extra.looks === 'object' && !Array.isArray(extra.looks) ? copy(extra.looks) : {},
      loose: Array.isArray(extra.loose) ? copy(extra.loose) : [],
      moments: extra.moments && typeof extra.moments === 'object' && !Array.isArray(extra.moments) ? copy(extra.moments) : {},
      updatedAt: new Date(now()).toISOString(), version: 'v' + (turn += 1)
    };
  };
  return {
    async get(input) {
      const row = find(input);
      return row ? publicRow(row) : null;
    },
    async save({ seen, ...input }) {
      if (seen !== undefined && (find(input)?.version ?? null) !== seen) return { missing: false, conflict: true, extras: null };
      const row = store(input);
      const at = rows.findIndex(item => item.productId === row.productId && item.subjectId === row.subjectId && item.treeId === row.treeId);
      if (at >= 0) rows[at] = row; else rows.push(row);
      return { missing: false, extras: publicRow(row) };
    },
    async insertIfAbsent(input) {
      if (find(input)) return { missing: false, created: false };
      const row = store(input);
      rows.push(row);
      return { missing: false, created: true };
    },
    // #3192: 사람 → 트리 → 순간 → 나만 보는 글.
    async closedMemos({ productId, subjectIds }) {
      const out = new Map();
      for (const row of rows) {
        if (row.productId !== productId || !subjectIds.includes(row.subjectId)) continue;
        const memos = closedMemos(row);
        if (memos.size) out.set(row.subjectId, (out.get(row.subjectId) || new Map()).set(row.treeId, memos));
      }
      return out;
    },
    async hasAny({ productId, subjectId }) {
      return rows.some(row => row.productId === productId && row.subjectId === subjectId);
    },
    // 작업 기록 저장과 같은 차례에서, 옮긴 순간의 값만 받는 트리로 옮긴다. 메모리 모형은 이 함수가 끝날 때까지 한 번에 적용한다.
    moveMomentValues({ productId, subjectId, moves, liveTreeIds = null }) {
      if (!Array.isArray(moves) || !moves.length) return { updates: 0, inserts: 0 };
      const stored = new Map();
      for (const row of rows) {
        if (row.productId === productId && row.subjectId === subjectId) {
          stored.set(row.treeId, { moments: row.moments || {}, memoOpen: row.memoOpen === true, loose: Array.isArray(row.loose) ? row.loose : [], looks: row.looks || {} });
        }
      }
      const plan = planMomentValueMoves(stored, moves, { liveTreeIds });
      if (plan.refused?.length) {
        throw new ApiError(409, 'memo_park_full', '받는 트리에 떼어 둔 메모가 가득 차 비공개 메모를 남길 곳이 없어요. 저장하지 않았어요.');
      }
      for (const update of plan.updates) {
        const row = find({ productId, subjectId, treeId: update.treeId });
        if (!row) continue;
        row.moments = update.moments;
        if (Object.hasOwn(update, 'loose')) row.loose = update.loose;
        if (Object.hasOwn(update, 'looks')) row.looks = update.looks;
        touched(row);
      }
      for (const insert of plan.inserts) {
        const extra = { moments: insert.moments };
        if (insert.loose) extra.loose = insert.loose;
        if (insert.looks) extra.looks = insert.looks;
        rows.push(store({ productId, subjectId, treeId: insert.treeId, extras: { extra } }));
      }
      return { updates: plan.updates.length, inserts: plan.inserts.length };
    },
    // 작업 기록 저장과 같은 차례에서, 순간이 최근 삭제로 가거나 돌아온 트리의 보는 차례를 적는다.
    keepOrders({ productId, subjectId, jobs }) {
      for (const job of jobs) {
        const row = find({ productId, subjectId, treeId: job.treeId });
        const looks = row ? orderedLooks(row.looks, job) : null;
        const { kind, play, loose, moments } = row || {};
        if (!looks || storedBytes({ kind, play, loose, moments, looks }) > EXTRA_ROOM) continue;
        row.looks = copy(looks); touched(row);
      }
    },
    async valueKeys({ productId, subjectId }) {
      return rows.filter(row => row.productId === productId && row.subjectId === subjectId).map(row => ({
        treeId: row.treeId, momentIds: Object.keys(row.moments || {}), ordered: Object.hasOwn(row.looks || {}, 'keptOrder'),
        plain: !row.skin && !row.genre && !row.memoOpen && !row.anniversaryDate && !row.kind && !row.play && !row.loose.length && !Object.keys(row.looks || {}).length
      }));
    },
    async dropValues({ productId, subjectId, treeId, momentIds = [], bare = false, clearOrder = false }) {
      const row = find({ productId, subjectId, treeId });
      if (!row) return 0;
      if (bare) Object.assign(row, { skin: '', genre: '', memoOpen: false, memoTake: false, anniversaryDate: null, stayMomentKey: '', kind: '', play: null, looks: {}, loose: [] });
      row.moments = Object.fromEntries(Object.entries(row.moments || {}).filter(([id]) => !momentIds.includes(id)));
      if (momentIds.includes(row.stayMomentKey)) row.stayMomentKey = '';
      if (clearOrder && row.looks) delete row.looks.keptOrder;
      touched(row);
      return 1;
    },
    async deleteForMissingTrees({ productId, subjectId, treeIds = [] }) {
      const keep = new Set((Array.isArray(treeIds) ? treeIds : []).filter(id => typeof id === 'string' && id));
      let removed = 0;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        const row = rows[i];
        if (row.productId === productId && row.subjectId === subjectId && !keep.has(row.treeId)) {
          rows.splice(i, 1); removed += 1;
        }
      }
      return removed;
    },
    // 시험용: 전체 줄 복사본과 시각 조정.
    all: () => rows.map(row => ({ ...publicRow(row), productId: row.productId, subjectId: row.subjectId })),
    touch: ({ productId, subjectId, treeId, updatedAt }) => {
      const row = find({ productId, subjectId, treeId });
      if (row) row.updatedAt = updatedAt;
    }
  };
}
