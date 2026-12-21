let active = false;
let sessionTheme = null;
let sessionPrefs = null;
// #1615: 셸과 안쪽 화면은 각각의 저장소 원형을 방문 중에만 감싼다.
// 방문 종료 시 같은 함수와 속성 정의를 그대로 복구한다.
let storageMethods = null;
function syncVisitStorageGuard(next) {
  if (!next) {
    if (storageMethods) {
      Object.defineProperties(storageMethods.proto, storageMethods.originals);
      storageMethods = null;
    }
    return;
  }
  if (storageMethods || typeof Storage === 'undefined') return;
  const proto = Storage.prototype;
  const originals = Object.fromEntries(['getItem','setItem','removeItem','clear'].map(name => [name,Object.getOwnPropertyDescriptor(proto,name)]));
  const blocked = key => /^(lt41\.|lovetree\.v41\.)/.test(String(key));
  // #3043: 화면 말은 이 기기의 저장 언어(lt41.lang)와 주소 ?lang 세션값(lt41.lang.query)을 그대로 읽어 i18n 고르기 함수(readStored)가 정하게 둔다 — 방문 중에 이 둘까지 막아 저장 언어 en이 ko로 떨어졌다.
  const languageKey = key => /^lt41\.lang(\.query)?$/.test(String(key));
  Object.defineProperties(proto, {
    // #1443 2단계: 방문 중에는 내 기기 설정·작업 공간 저장본을 읽지 않는다(값은 그대로 두고 null로 본다).
    getItem: {...originals.getItem, value:function(key) {
      if (!blocked(key) || languageKey(key)) return originals.getItem.value.apply(this, arguments);
      return null;
    }},
    setItem: {...originals.setItem, value:function(key, value) {
      if (!blocked(key)) return originals.setItem.value.apply(this, arguments);
    }},
    removeItem: {...originals.removeItem, value:function(key) {
      if (!blocked(key)) return originals.removeItem.value.apply(this, arguments);
    }},
    // 전체 지우기는 보호 키까지 없애므로 두 저장소에서 모두 막는다.
    clear: {...originals.clear, value:function() {}}
  });
  storageMethods = {proto, originals};
}

export function isVisitMode() {
  return active;
}

// #1443 2단계: 방문을 시작하는 순간의 방문자 기기 테마. 저장 읽기 차단이 켜진 뒤에는 읽을 수 없다.
function visitorThemeNow() {
  try {
    return globalThis.localStorage?.getItem('lt41.theme') === 'garden' ? 'garden' : 'night';
  } catch {
    return 'night';
  }
}

export function setVisitMode(value) {
  const next = !!value;
  const starting = next && !active;
  if (active !== next) {
    sessionTheme = null;
    sessionPrefs = null;
  }
  // 공유 주소 방문은 방문자 테마를 쓴다(main 동작 유지). 차단을 켜기 전에 한 번 기억한다.
  if (starting) sessionTheme = visitorThemeNow();
  active = next;
  globalThis.LT41_VISIT_READ_ONLY = active;
  syncVisitStorageGuard(active);
  // 기존 프레임도 주소 교체에 앞서 같은 호출 안에서 보호를 켜거나 해제한다.
  if (typeof window !== 'undefined') window.dispatchEvent?.(new Event('lt41-visit-storage-mode'));
}

export function readVisitTheme() {
  return active ? sessionTheme : null;
}

export function setVisitTheme(value) {
  if (!active) return;
  sessionTheme = value || null;
  if (sessionPrefs) sessionPrefs = {...sessionPrefs, theme:sessionTheme};
}

export function setVisitPrefs(value) {
  if (active) sessionPrefs = value && typeof value === 'object' ? {...value, ...(sessionTheme ? {theme:sessionTheme} : {})} : null;
}

export function readVisitPrefs() {
  return active ? sessionPrefs : null;
}
