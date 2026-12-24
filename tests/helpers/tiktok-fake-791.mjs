// #791 가짜 틱톡 재생기. 진짜 틱톡은 부르지 않는다. 공식 재생기와 같은 신호(준비 · 상태 · 지금 시각 · 오류)를 주고, 받은 명령을 부모 창의 __tt 에 적는다.
// 영상 번호 끝 네 자리로 까닭을 고른다: 0404 볼 수 없음 · 2005 횟수 넘침이지만 나옴 · 2006 횟수 넘침이고 멈춤 · 0777 처음 한 번은 옮기라는 말을 놓침 · 3002 소리를 켠 채로는 저절로 틀지 못함.
export const TT = (n) => '730000000000000' + String(n).padStart(4, '0');
export const ttUrl = (id) => 'https://www.tiktok.com/@artist/video/' + id;
function fakePlayer() {
  const id = location.pathname.split('/').pop(), end = id.slice(-4), LONG = 60;
  let at = 0, state = -1, last = Date.now(), deaf = end === '0777', loud = true;
  const say = (type, value) => parent.postMessage({ 'x-tiktok-player': true, type, value }, '*');
  const note = (type, value) => parent.postMessage({ 'x-tt-log': true, id, type, value }, '*');
  const set = (s) => { state = s; last = Date.now(); say('onStateChange', s); };
  addEventListener('message', (e) => {
    const d = e.data; if (!d || d['x-tiktok-player'] !== true) return;
    note(d.type, d.value);
    if (d.type === 'mute' || d.type === 'unMute') loud = d.type === 'unMute';
    if (d.type === 'play') { if (end === '3002' && loud) return say('onPlayerError', { errorCode: 3002 }); if (end === '2006' || end === '0404') return; if (state !== 1) set(1); }
    if (d.type === 'pause' && state === 1) set(2);
    if (d.type === 'seekTo') { if (deaf) { deaf = false; return; } at = Number(d.value) || 0; last = Date.now(); say('onCurrentTime', { currentTime: at, duration: LONG }); }
  });
  setInterval(() => {
    const now = Date.now(); if (state === 1) { at += (now - last) / 1000; say('onCurrentTime', { currentTime: Math.min(at, LONG), duration: LONG }); if (at >= LONG) set(0); } last = now;
  }, 200);
  setTimeout(() => {
    say('onPlayerReady');
    if (end === '0404') say('onPlayerError', { errorCode: 1001 });
    if (end === '2005' || end === '2006') say('onPlayerError', { errorCode: 2005 });
  }, 60);
}
const HTML = '<!doctype html><meta charset="utf-8"><title>틱톡</title><body style="margin:0;height:100vh;background:#25f4ee"><script>(' + fakePlayer.toString() + ')()</script>';
// 틱톡으로 나간 물음을 모두 세어 돌려준다. 그림(tiktokcdn)은 작은 그림으로 답한다.
export async function installTikTokFake(context, png) {
  const asked = [];
  await context.addInitScript(() => { window.__tt = []; addEventListener('message', (e) => { if (e.data && e.data['x-tt-log']) window.__tt.push(e.data); }); });
  await context.route(/^https?:\/\/([a-z0-9-]+\.)*tiktok\.com(\/|$)/i, (route) => { asked.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: HTML }); });
  await context.route(/^https?:\/\/([a-z0-9-]+\.)*tiktokcdn[a-z-]*\.com(\/|$)/i, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: png }));
  return asked;
}
