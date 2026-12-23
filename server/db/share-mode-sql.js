// 방식 칸(mode)이 없는 서버에서도 목록 질의가 그대로 돌게, 칸이 있을 때만 정렬 조각을 붙인다.
// 없는 쪽은 한 번만 확인하고 기억한다. 칸을 더한 뒤에는 프로세스를 다시 띄워야 조각이 켜진다.
let state = 'unknown';
let pending = null;
const PRESENT = "CASE WHEN s.mode = 'video' THEN 1 ELSE 0 END, ";

export function shareModeOrderSql() {
  return state === 'present' ? PRESENT : '';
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
    pending = db.query('SELECT mode FROM lovetree_shares WHERE false').then(() => {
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
