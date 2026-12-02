// #1443 개인 페이지 주소 한 벌 — 앱 안 #u/<공개 아이디>, 복사·공유 /u/<공개 아이디>(/t/<공유 id>와 같은 방식).
// 아이디 형식은 서버 공개 아이디 규칙(server/handles.js)과 랜덤 아이디(gardener-1234)를 함께 받는다.
const HANDLE = /^(?:[a-z0-9][a-z0-9_]{2,19}|gardener-[0-9]{4})$/;

export function personHandle(value) {
  const handle = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return HANDLE.test(handle) ? handle : '';
}

export function personHash(handle) {
  const value = personHandle(handle);
  return value ? '#u/' + value : '';
}

const VISIT_VIEWS = new Set(['shelf', 'tree', 'book', 'board', 'network']);

export function personVisitHash(handle, view = 'shelf') {
  const owner = personHandle(handle);
  return owner ? '#u/' + owner + '/' + (VISIT_VIEWS.has(view) ? view : 'shelf') : '';
}

// 주소를 읽는다. #u/<아이디> = 1단계, #u/<아이디>/<보기> = 2단계 방문 모드.
// 형식이 틀린 아이디는 빈 값으로 보고 화면이 '없는 페이지'로 그린다. 다른 주소는 null.
export function parsePersonHash(hash = '') {
  const match = /^#u\/([^?#]*)(?:\?.*)?$/.exec(String(hash));
  if (!match) return null;
  let raw = match[1];
  try { raw = decodeURIComponent(match[1]); } catch { raw = ''; }
  const parts = raw.split('/');
  const view = VISIT_VIEWS.has(parts[1]) ? parts[1] : '';
  return { handle: personHandle(parts[0]), view, visit: view !== '' };
}
export const isPersonVisitHash = hash => parsePersonHash(hash)?.visit === true;

export const isPersonHash = hash => parsePersonHash(hash) !== null;

export function personShareUrl(handle, origin = globalThis.location?.origin || '') {
  const value = personHandle(handle);
  return value ? origin + '/u/' + value : '';
}
