// #1871: 첫 열기 미리보기를 그린 뒤, 그 화면이 보일 때까지만 전체 문서 적용을 미룬다.
//
// 미리보기(트리 요약 + 고른 트리)를 그리고 나면 전체 문서를 받아 온다. 전체 문서를 곧바로 적용하면 방금 그린 첫 그림 위에서
// 풀기·검증·화면 모델·다시 그리기가 한꺼번에 돌아 첫 그림이 늦어진다. 그래서 화면이 그려졌다는 신호(lt41-view-ready)가 올 때까지만 미룬다.
//
// 4초 상한을 둔 까닭: 이 신호가 끝내 오지 않을 수 있다.
//   - 화면이 뜨지 않았거나 도중에 실패한 경우.
//   - 탭이 숨은 채로 열린 경우(숨은 탭은 requestAnimationFrame이 멈춰 첫 그림 신호가 나가지 않는다).
// 신호만 기다리면 전체 문서를 영영 적용하지 못하고 화면이 편집 잠금인 채로 굳는다. 미리보기 첫 그림이 보드에서 최대 약 1.4초
// 걸린 측정값의 3배 남짓인 4초가 지나면 신호와 상관없이 적용한다. 상한 뒤의 동작은 신호가 온 경우와 같다(전체 문서가 통째로 바뀐다).
export const PREVIEW_WAIT_MS = 4000;

// 돌려주는 값: 호출하면 '신호가 오거나 상한이 지나면' 풀리는 약속을 주는 함수.
//   hasScreen: 미리보기로 그린 화면이 없으면(세대가 바뀌었거나 화면이 없다) 기다리지 않는다.
export function createPreviewGate({ target, eventName, hasScreen = () => true, timeoutMs = PREVIEW_WAIT_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  return () => new Promise(resolve => {
    if (!hasScreen()) { resolve('no-screen'); return; }
    let timer = 0, settled = false;
    const finish = reason => {
      if (settled) return;
      settled = true;
      target.removeEventListener(eventName, onReady);
      clearTimer(timer);
      resolve(reason);
    };
    const onReady = () => finish('painted');
    target.addEventListener(eventName, onReady);
    timer = setTimer(() => finish('timeout'), timeoutMs);
  });
}
