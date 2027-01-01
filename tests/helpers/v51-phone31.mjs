// 휴대폰 트리 화면의 네 모양(회전 카드 · 달력 · 그림책 · 서재)을 디자인 11판과 맞춘 시험이 함께 쓰는 도움 함수(#3376)
import { device, VIDEO } from './v5-server-2840.mjs';
import { until } from './v51-pocket.mjs';
// 손가락: 휴대폰에서는 밀기가 터치로 온다. 끝에서 잠깐 멈췄다 뗀다.
export const finger = async (dev) => {
  const cdp = await dev.ctx.newCDPSession(dev.p), at = (x, y) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return async (from, to, { steps = 6 } = {}) => {
    await send('touchStart', at(from.x, from.y));
    for (let i = 1; i <= steps; i += 1) { await send('touchMove', at(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps)); await dev.p.waitForTimeout(20); }
    await dev.p.waitForTimeout(120);
    await send('touchEnd', []);
  };
};
// 가로 둘(속마음 있음 · 없음)과 세로 하나. 담은 날은 2026년 12월 1 · 2 · 3일이다
export const MOMENTS31 = (k = 'ph31') => [['여기서 처음 빠졌다', '하트', false], ['', '별', false], ['', '', true]].map(([memo, shape, vertical], i) => ({
  momentKey: k + '-' + String(i + 1).padStart(5, '0'), id: VIDEO, start: 2 + i, hit: 3 + i, end: 50, whole: false, out: false, note: '순간 ' + (i + 1), memo, shape, vertical, videoTitle: '영상 ' + (i + 1), at: Date.UTC(2026, 11, 1 + i, 9, 0, 0)
}));
// 모양의 그림자 뿌리(디자인 11판의 보기로 그렸으면 ph11 표시가 있다)
export const view11 = (p) => until(p, () => document.getElementById('treeShape').lime?.el.classList.contains('ph11'));
const ready = (p) => until(p, () => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && !!document.querySelector('#pkBar')?.getClientRects().length && !!document.getElementById('treeShape').lime?.el.firstElementChild);
// 남의 휴대폰으로 공개한 트리를 연다
export const guestPhone = async (browser, server, shareId, as = 'subject-b') => {
  const dev = await device(browser, server.origin, { width: 390, as }); await dev.p.setViewportSize({ width: 390, height: 844 });
  await dev.go('/v51/tree?t=' + encodeURIComponent(shareId)); await ready(dev.p); return dev;
};
export const reopen = async (dev, key) => { await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await ready(dev.p); };
// 주인이 속마음 공개를 켜고 끈다. 서버에 남았는지까지 본다
export const memoOpen = (p, key, on) => p.evaluate(async ([key, on]) => {
  await account.saveTreeExtras(key, { memoOpen: on });
  const res = await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(key), { credentials: 'same-origin', headers: { accept: 'application/json' } });
  return res.ok ? (await res.json())?.extras?.memoOpen === true : null;
}, [key, on]);
