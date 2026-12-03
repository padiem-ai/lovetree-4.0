// #2015 방문 분위기 시제품 — '다른 사람의 세계에 들어온' 느낌(대표 결정 2026-12-03, 추천안 1·2·3 묶음).
// 숨김 스위치 뒤에 있다: 주소에 ?try=visit-mood 를 붙여 연 브라우저에서만 켜진다(?try=off 로 끈다, try-flags.mjs).
// 꺼져 있으면 이 모듈은 아무 요소도 만들지 않고 아무 속성도 바꾸지 않는다 — 방문 화면은 스위치가 없던 때와 같다.
// ① 가장자리 빛 테두리: 방문 중 화면 네 가장자리를 방문한 트리의 표지 색으로 반투명하게 물들인다(누름은 통과, 가운데 내용은 그대로).
// ② 문을 지나는 전환: 방문 길이 시작되면 약 0.5초 화면이 살짝 다가가며 표지 색으로 물든다(나가기는 반대). 그리기와 겹쳐 돌아 방문 화면을 늦추지 않는다.
// ③ 문패 띠의 표지 그림 색도 같은 값이다.
// 테마는 보는 사람 것(11-27 결정 5) — 표지 색 토큰(--lt-cover-N) 번호만 고른다. 방문 중 기기 저장은 읽지도 쓰지도 않는다(스위치만 셸이 뜰 때 한 번 읽는다).
// 영상 '크게 보기'는 브라우저 전체 화면(맨 위 층)이라 이 층들이 영상 위에 오지 않는다. 움직임 줄이기 설정이면 전환을 하지 않는다.
import {normalizeCoverDesign, coverDesignPaletteIndex, coverModeOf} from './domain.mjs';
import {isVisitMode} from './visit-mode.mjs';
import {tryOn} from './try-flags.mjs';

const DOOR_MS = 520;

// 스위치는 셸이 뜰 때 한 번만 읽는다(읽기만 하고 쓰지 않는다). 방문 중에는 내 기기 저장 읽기가 막혀(#1443) 그때 읽으면 늘 꺼짐으로 보인다.
// 켜고 끄는 길(?try=…, ☰ '시험 보기 켜짐 · 끄기')은 모두 화면을 다시 불러오므로 한 번 읽은 값이 그 화면 내내 맞다.
// 'visit-mood-bold' 는 밤 테마 테두리를 조금 더 또렷하게 그리는 견줌용 안이다(기본은 지금 안, 'visit-mood' 와 함께 켤 때만).
let on = false, bold = false;
export function readVisitMoodSwitch(win = globalThis) {
  on = tryOn('visit-mood', win);
  bold = on && tryOn('visit-mood-bold', win);
  return on;
}
export const visitMoodOn = () => on;

// 들어오기 전 화면 — 문패 띠의 '나가기'가 돌아갈 곳. 기기에 남기지 않고 이 화면이 떠 있는 동안만 기억한다.
let returnHash = '';
export function rememberVisitReturn(hash) { if (on && hash) returnHash = String(hash); }
export const visitReturnHash = () => returnHash || '#explore';

// 표지 색 번호(1~4) — 서재 책 표지와 같은 규칙: 디자인 표지면 그 색, 아니면 방문 서재 안 자리 순서.
export function visitTintIndex(tree, shelf = []) {
  if (!tree) return 1;
  if (coverModeOf(tree) === 'design') {
    const design = normalizeCoverDesign(tree.coverDesign);
    if (design) return (Math.max(0, coverDesignPaletteIndex(design)) % 4) + 1;
  }
  const at = Array.isArray(shelf) ? shelf.findIndex(item => item?.shareId === tree.id) : -1;
  return (Math.max(0, at) % 4) + 1;
}

export const reducedMotion = () => { try { return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true; } catch { return false; } };

function layer(id) {
  const doc = globalThis.document;
  if (!doc?.body || typeof doc.createElement !== 'function') return null;
  let el = doc.getElementById(id);
  if (!el) { el = doc.createElement('div'); el.id = id; el.setAttribute('aria-hidden', 'true'); doc.body.append(el); }
  return el;
}

// 방문 상태와 트리에 맞춰 테두리를 켜고 끈다. 셸 머리를 그릴 때마다 부른다(같은 값이면 아무것도 바꾸지 않는다).
export function paintVisitMood({active = false, tree = null, shelf = []} = {}) {
  if (!on) return;
  const body = globalThis.document?.body;
  if (!body?.classList) return;
  if (!active || !tree) { body.classList.remove('lt-visit-mood'); return; }
  layer('lt-visit-edge');
  const tint = String(visitTintIndex(tree, shelf));
  if (body.dataset.ltVisitTint !== tint) body.dataset.ltVisitTint = tint;
  body.classList.add('lt-visit-mood');
  body.classList.toggle('lt-visit-mood-bold', bold);
}

// 방문이 끝나면(나가기·뒤로·다른 화면) 다음 머리 그리기를 기다리지 않고 테두리를 바로 거둔다.
if (typeof globalThis.addEventListener === 'function') globalThis.addEventListener('lt41-visit-storage-mode', () => {
  if (on && !isVisitMode()) globalThis.document?.body?.classList?.remove('lt-visit-mood');
});

// 문을 지나는 전환. 'enter'는 다가가며 물든 뒤 펼쳐지고, 'exit'는 뒤로 빠지며 물든 뒤 내 화면이 펼쳐진다.
export function playVisitDoor(kind = 'enter') {
  if (!on || reducedMotion()) return false;
  const body = globalThis.document?.body;
  const door = layer('lt-visit-door'), stage = globalThis.document?.getElementById?.('stage');
  if (!body || !door || typeof door.animate !== 'function') return false;
  if (!body.dataset.ltVisitTint) body.dataset.ltVisitTint = '1';
  for (const node of [door, stage]) for (const running of node?.getAnimations?.() || []) running.cancel();
  door.animate([{opacity: 0}, {opacity: 0.6, offset: 0.45}, {opacity: 0}], {duration: DOOR_MS, easing: 'ease-in-out'});
  const scale = kind === 'exit' ? ['scale(1)', 'scale(0.965)', 'scale(1)'] : ['scale(1)', 'scale(1.035)', 'scale(1)'];
  stage?.animate?.([{transform: scale[0]}, {transform: scale[1], offset: 0.45}, {transform: scale[2]}], {duration: DOOR_MS, easing: 'cubic-bezier(.2,.7,.2,1)'});
  return true;
}
