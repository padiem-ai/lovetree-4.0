// #2884 ①단계: 러브트리 5 혼자 놀이 기록 저장소의 메모리 대역(server/db/v5-plays-postgres.js 와 같은 계약).
// 로컬 시험·화면 시험용. 실제 PostgreSQL 확인은 tests/v5-plays-2884-postgres.test.mjs 가 맡는다.
export function createMemoryV5PlaysRepo({ now = () => new Date() } = {}) {
  const rows = [];
  let seq = 0;
  const copy = value => JSON.parse(JSON.stringify(value ?? null));
  const publicPlay = row => {
    const play = {
      playId: row.playId, treeId: row.treeId, game: row.game, version: row.version, mode: row.mode,
      result: row.result, score: row.score, big: row.big, custom: row.custom, turns: copy(row.turns), createdAt: row.createdAt
    };
    // #3000 묶음 E: 새 칸은 값이 있을 때만 싣는다 — 기존 줄·기존 놀이의 응답 모양을 그대로 둔다.
    if (row.made === true) play.made = true;
    if (row.genre) play.genre = row.genre;
    if (row.who) play.who = row.who;
    if (row.say) play.say = row.say;
    if (row.data && typeof row.data === 'object' && Object.keys(row.data).length) play.data = copy(row.data);
    if (row.versus) play.versus = row.versus;
    if (row.sourceShareId) play.sourceShareId = row.sourceShareId;
    if (row.sourceKind) play.sourceKind = row.sourceKind;
    // #3021: 공개 범위는 늘 싣는다(기본 private — 기존 줄도 private).
    play.visibility = row.visibility === 'link' || row.visibility === 'public' ? row.visibility : 'private';
    return play;
  };
  const newestFirst = (a, b) => b.createdAt.localeCompare(a.createdAt) || b.seq - a.seq;
  return {
    async save({ productId, subjectId, play }) {
      const found = rows.find(row => row.productId === productId && row.subjectId === subjectId && row.clientKey === play.clientKey);
      if (found) {
        if (play.treeId && !found.treeId) found.treeId = play.treeId;
        return { created: false, missing: false, play: publicPlay(found) };
      }
      const row = {
        productId, subjectId, seq: ++seq,
        playId: play.playId, clientKey: play.clientKey, treeId: play.treeId ?? null,
        game: play.game, version: play.version, mode: play.mode || '', result: play.result,
        score: play.score ?? null, big: play.big ?? null, custom: play.custom === true,
        turns: copy(Array.isArray(play.turns) ? play.turns : []),
        made: play.made === true, genre: play.genre || '', who: play.who || '', say: play.say || '',
        data: copy(play.data && typeof play.data === 'object' && !Array.isArray(play.data) ? play.data : {}),
        versus: play.versus || '', sourceShareId: play.sourceShareId ?? null, sourceKind: play.sourceKind || '',
        visibility: play.visibility === 'link' || play.visibility === 'public' ? play.visibility : 'private',
        createdAt: new Date(now()).toISOString()
      };
      rows.push(row);
      return { created: true, missing: false, play: publicPlay(row) };
    },
    async list({ productId, subjectId, treeId = null, limit = 20 }) {
      return rows
        .filter(row => row.productId === productId && row.subjectId === subjectId && (treeId === null || row.treeId === treeId))
        .sort(newestFirst)
        .slice(0, limit)
        // #2896: 목록은 본인 것만 주므로, 심지 않은 판을 다른 기기에서 이어 심을 때 같은 줄에 잇는 clientKey 도 함께 준다.
        .map(row => ({ ...publicPlay(row), clientKey: row.clientKey }));
    },
    async echoResults({ productId, shareIds }) {
      const latest = new Map();
      for (const row of rows.filter(row => row.productId === productId && row.sourceKind === 'dare' && shareIds.includes(row.sourceShareId)).sort(newestFirst)) { const key = row.sourceShareId + '\0' + row.subjectId; if (!latest.has(key)) latest.set(key, row); }
      return [...latest.values()].map(row => ({ shareId: row.sourceShareId, subjectId: row.subjectId, game: row.game, big: row.big, score: row.score, createdAt: row.createdAt }));
    },
    async packResults({ productId, pack }) {
      const latest = new Map();
      for (const row of rows.filter(row => row.productId === productId && row.game === pack).sort(newestFirst)) if (!latest.has(row.subjectId)) latest.set(row.subjectId, row);
      return [...latest.values()].map(row => ({ subjectId: row.subjectId, big: row.big, turns: copy(row.turns), rows: Array.isArray(row.data?.rows) ? copy(row.data.rows) : [] }));
    },
    async pruneUnplanted({ days = 30 } = {}) {
      const cutoff = new Date(now()).getTime() - days * 24 * 60 * 60 * 1000;
      let removed = 0;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        const row = rows[i];
        if (row.treeId === null && Date.parse(row.createdAt) < cutoff) { rows.splice(i, 1); removed += 1; }
      }
      return removed;
    },
    async trimUnplanted({ productId, subjectId, keep = 100 }) {
      const unplanted = rows
        .filter(row => row.productId === productId && row.subjectId === subjectId && row.treeId === null)
        .sort(newestFirst);
      const drop = new Set(unplanted.slice(keep));
      let removed = 0;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (drop.has(rows[i])) { rows.splice(i, 1); removed += 1; }
      }
      return removed;
    },
    async hasPlanted({ productId, subjectId }) {
      return rows.some(row => row.productId === productId && row.subjectId === subjectId && row.treeId !== null);
    },
    async deleteForMissingTrees({ productId, subjectId, treeIds = [] }) {
      const keep = new Set((Array.isArray(treeIds) ? treeIds : []).filter(id => typeof id === 'string' && id));
      let removed = 0;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        const row = rows[i];
        if (row.productId === productId && row.subjectId === subjectId && row.treeId !== null && !keep.has(row.treeId)) {
          rows.splice(i, 1); removed += 1;
        }
      }
      return removed;
    },
    // #3021: 공개 범위 바꾸기(올린 사람만 — 서비스가 먼저 확인).
    async setVisibility({ productId, subjectId, playId, visibility }) {
      const row = rows.find(item => item.productId === productId && item.subjectId === subjectId && item.playId === playId);
      if (!row) return { missing: false, play: null };
      row.visibility = visibility === 'link' || visibility === 'public' ? visibility : 'private';
      return { missing: false, play: publicPlay(row) };
    },
    // 공개('public') 판만 최신순 — 서비스가 4.x 공개 규칙으로 올린 사람을 한 번 더 거른다.
    async listPublic({ productId, limit = 30 }) {
      return rows.filter(row => row.productId === productId && row.visibility === 'public').sort(newestFirst).slice(0, limit).map(row => ({ ...publicPlay(row), subjectId: row.subjectId }));
    },
    // 시험용: 전체 줄 복사본과 마지막으로 넣은 행(시각 조정용).
    all: () => rows.map(row => ({ ...row, turns: copy(row.turns) })),
    touch: (playId, patch) => { const row = rows.find(item => item.playId === playId); if (row) Object.assign(row, patch); }
  };
}
