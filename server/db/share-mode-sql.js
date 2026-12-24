// 방식 칸(mode)이 없는 서버에서도 목록 질의가 그대로 돌게, 칸이 있을 때만 정렬 조각을 붙인다.
// 없는 쪽은 한 번만 확인하고 기억한다. 칸을 더한 뒤에는 프로세스를 다시 띄워야 조각이 켜진다.
let state = 'unknown';
let pending = null;
const PRESENT = "CASE WHEN s.mode = 'video' THEN 1 ELSE 0 END, ";

// #3192: 메모를 담은 링크는 보낸 사람끼리 쓰는 것이다. 다른 링크가 있으면 둘러보기·순위의 대표 주소로 고르지 않는다.
// 대표 주소가 바뀌면 그 주소에 쌓인 마음과 댓글이 목록에서 빠지고, 거두면 목록의 주소도 함께 끊긴다.
let memoState = 'absent';
const MEMO_LAST = `CASE WHEN EXISTS (SELECT 1 FROM lovetree_v5_share_state ss
        WHERE ss.product_id = s.product_id AND ss.share_id = s.share_id AND ss.state->>'memoKey' <> '') THEN 1 ELSE 0 END, `;

export function shareModeOrderSql() {
  return state === 'present' ? PRESENT + (memoState === 'present' ? MEMO_LAST : '') : '';
}

export function shareModeColumnKnown() {
  return state;
}

export function rememberShareModeColumn(present) {
  state = present ? 'present' : 'absent';
}

function canProbeShareMode(db) {
  if (!db || typeof db.query !== 'function') return false;
  if (typeof db.totalCount === 'number') return true;
  const name = db.constructor?.name;
  return name === 'Pool' || name === 'BoundPool' || name === 'Client';
}

export function primeShareModeOrder(db) {
  if (state !== 'unknown') return Promise.resolve(shareModeOrderSql());
  if (!canProbeShareMode(db)) return Promise.resolve('');
  if (!pending) {
    pending = db.query('SELECT mode FROM lovetree_shares WHERE false').then(async () => {
      // 공유 상태 표가 없는 배포 구간에서는 메모를 담은 링크도 없다.
      try { await db.query('SELECT state FROM lovetree_v5_share_state WHERE false'); memoState = 'present'; }
      catch (error) { if (!(error && (error.code === '42703' || error.code === '42P01'))) throw error; }
      state = 'present';
    }, error => {
      if (error && (error.code === '42703' || error.code === '42P01')) {
        state = 'absent';
        return;
      }
      throw error;
    }).finally(() => {
      pending = null;
    });
  }
  return pending.then(() => shareModeOrderSql());
}
