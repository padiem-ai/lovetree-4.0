// 시험 보기 스위치(#2017): 주소에 ?try=이름(쉼표로 여러 개)을 붙여 연 브라우저에서만 시제품을 켠다.
// 켠 이름은 이 브라우저의 localStorage(lt41.try)에 기억하고, ?try=off 는 모두 끈다. 읽은 뒤 주소에서 try 인자만 뺀다.
// 같은 출처의 화면(iframe)도 같은 저장소를 읽으므로 tryOn(name, window)로 같은 값을 본다.
// 저장소를 못 쓰는 브라우저에서는 조용히 모두 꺼진 것으로 본다.
export const TRY_KEY = 'lt41.try';
export const TRY_MAX = 8;
const NAME = /^[a-z0-9-]{1,32}$/;

function storageOf(win) {
  try { return win?.localStorage || null; } catch { return null; }
}

/** 이름 목록을 규칙에 맞는 것만 남긴다(소문자·숫자·붙임표 1~32자, 겹침 없이 최대 8개). */
export function cleanTryNames(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (!NAME.test(name) || name === 'off' || out.includes(name)) continue;
    out.push(name);
    if (out.length >= TRY_MAX) break;
  }
  return out;
}

/** 지금 켜진 이름들. 저장소를 못 읽거나 값이 깨졌으면 빈 목록. */
export function readTry(win = globalThis) {
  try {
    const raw = storageOf(win)?.getItem(TRY_KEY);
    if (!raw) return [];
    return cleanTryNames(JSON.parse(raw));
  } catch { return []; }
}

function writeTry(win, names) {
  const storage = storageOf(win);
  if (!storage) return [];
  try {
    if (names.length) storage.setItem(TRY_KEY, JSON.stringify(names));
    else storage.removeItem(TRY_KEY);
    return names;
  } catch { return []; }
}

/** 모두 끈다. 끄기 전에 켜져 있던 이름들은 따로 기억해 둔다(다시 켤 때 쓴다). */
export function clearTry(win = globalThis) {
  const last = readTry(win);
  const storage = storageOf(win);
  if (storage && last.length) {
    try { storage.setItem(TRY_KEY + '.last', JSON.stringify(last)); } catch {}
  }
  writeTry(win, []);
}

/** 끄기 전에 켜져 있던 이름들. 기억이 없으면 빈 목록. */
export function lastTryNames(win = globalThis) {
  try {
    const raw = storageOf(win)?.getItem(TRY_KEY + '.last');
    if (!raw) return [];
    return cleanTryNames(JSON.parse(raw));
  } catch { return []; }
}

// 시험 보기를 켤 때 기억이 없으면 켜는 기본 시제품. 지금 켤 수 있는 것은 표지 시험 하나다.
// 새로 켤 시제품이 생기면 여기에 이름을 더한다.
export const DEFAULT_TRY_NAMES = ['cover-thumb'];

/** 마지막에 켜져 있던 이름들을 다시 켠다. 기억이 없으면(새 브라우저) 기본 시제품을 켠다. */
export function retryLastTry(win = globalThis) {
  const remembered = lastTryNames(win);
  return writeTry(win, remembered.length ? remembered : cleanTryNames(DEFAULT_TRY_NAMES));
}

/** 지금 켤 수 있는 시제품이 있는가. 없으면 메뉴가 그렇다고 알린다. */
export function hasTryNames() {
  return cleanTryNames(DEFAULT_TRY_NAMES).length > 0;
}

/** 이름 하나가 켜져 있는가. */
export function tryOn(name, win = globalThis) {
  return readTry(win).includes(name);
}

/** 주소의 ?try= 를 읽어 기억하고 주소에서 뺀다. 셸이 뜰 때 한 번 부른다. 돌려주는 값: 지금 켜진 이름들. */
export function applyTryFromUrl(win = globalThis) {
  let url;
  try { url = new URL(win.location.href); } catch { return readTry(win); }
  if (!url.searchParams.has('try')) return readTry(win);
  const asked = url.searchParams.getAll('try').join(',').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
  let names;
  if (asked.includes('off')) { clearTry(win); names = []; }
  else names = writeTry(win, cleanTryNames([...readTry(win), ...asked]));
  url.searchParams.delete('try');
  try { win.history.replaceState(win.history.state, '', url.pathname + url.search + url.hash); } catch {}
  return names;
}
