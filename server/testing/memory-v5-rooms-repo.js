// #3000 묶음 E: 러브트리 5 2인 방 저장소의 메모리 대역(server/db/v5-rooms-postgres.js 와 같은 계약).
export function createMemoryV5RoomsRepo({ now = () => new Date() } = {}) {
  const rows = [];
  const keyOf = (productId, roomKey) => productId + '\0' + roomKey;
  const copy = value => JSON.parse(JSON.stringify(value ?? null));
  const publicRoom = row => ({
    productId: row.productId, roomKey: row.roomKey, game: row.game,
    hostSubjectId: row.hostSubjectId, guestSubjectId: row.guestSubjectId || null,
    turn: row.turn, data: copy(row.data), createdAt: row.createdAt, updatedAt: row.updatedAt,
    expiresAt: row.expiresAt, closedAt: row.closedAt
  });
  const find = (productId, roomKey) => rows.find(row => row.productId === productId && row.roomKey === roomKey) || null;
  const active = (row, at) => !row.closedAt && Date.parse(row.expiresAt) > Date.parse(at);
  const defaultAt = () => new Date(now()).toISOString();
  return {
    async create({ productId, roomKey, gameId, hostSubjectId, data, at, expiresAt }) {
      if (find(productId, roomKey)) return { missing: false, room: null };
      const row = {
        productId, roomKey, game: gameId, hostSubjectId, guestSubjectId: null, turn: 0,
        data: { turns: Array.isArray(data?.turns) ? copy(data.turns) : [], done: data?.done === true, bye: Array.isArray(data?.bye) ? copy(data.bye) : [] },
        createdAt: at, updatedAt: at, expiresAt, closedAt: null
      };
      rows.push(row);
      return { missing: false, room: publicRoom(row) };
    },
    async get({ productId, roomKey }) {
      const row = find(productId, roomKey);
      return { missing: false, room: row ? publicRoom(row) : null };
    },
    async joinGuest({ productId, roomKey, guestSubjectId, at }) {
      const row = find(productId, roomKey);
      if (!row || row.guestSubjectId || !active(row, at)) return { missing: false, room: null };
      row.guestSubjectId = guestSubjectId;
      row.updatedAt = at;
      return { missing: false, room: publicRoom(row) };
    },
    async updateTurn({ productId, roomKey, rev, nextTurn, data, at }) {
      const row = find(productId, roomKey);
      if (!row || row.turn !== rev || !active(row, at)) return { missing: false, room: null };
      row.turn = nextTurn;
      row.data = { turns: Array.isArray(data?.turns) ? copy(data.turns) : [], done: data?.done === true, bye: Array.isArray(data?.bye) ? copy(data.bye) : [] };
      row.updatedAt = at;
      return { missing: false, room: publicRoom(row) };
    },
    async updateData({ productId, roomKey, data, at }) {
      const row = find(productId, roomKey);
      if (!row || !active(row, at || defaultAt())) return { missing: false, room: null };
      row.data = { turns: Array.isArray(data?.turns) ? copy(data.turns) : [], done: data?.done === true, bye: Array.isArray(data?.bye) ? copy(data.bye) : [] };
      row.updatedAt = at || defaultAt();
      return { missing: false, room: publicRoom(row) };
    },
    async close({ productId, roomKey, at }) {
      const row = find(productId, roomKey);
      if (!row || row.closedAt) return { missing: false, room: null };
      row.closedAt = at || defaultAt();
      row.updatedAt = row.closedAt;
      return { missing: false, room: publicRoom(row) };
    },
    async countActiveHosted({ productId, hostSubjectId, at }) {
      const count = rows.filter(row => row.productId === productId && row.hostSubjectId === hostSubjectId && active(row, at)).length;
      return { missing: false, count };
    },
    async pruneExpired({ before }) {
      const cutoff = Date.parse(before);
      let removed = 0;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (Date.parse(rows[i].expiresAt) < cutoff) { rows.splice(i, 1); removed += 1; }
      }
      return removed;
    },
    // 시험용: 전체 줄 복사본.
    all: () => rows.map(publicRoom)
  };
}
