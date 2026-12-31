// 따라 하기를 여는 순서: 글 → 누구인가(필요할 때만 기다린다) → 입체 그림을 그릴 수 있는가 → 화면. 화면 코드는 묶지 않은 스크립트라 차례로 받는다.
import { VW, dress } from './words.js';
import { first, owned, script, urlOf } from './member.js';
import { came, read, toSeat } from './came.js';
import '../goback11.js';

const $ = (id) => document.getElementById(id), body = document.body;
window.VW = VW;
dress(); $('decoN').placeholder = VW('decoN'); $('addL').placeholder = VW('addLp');

// 주소에 실린 영상: 우리 공연 목록에 있는 것만 연다. 답이 오면 known 에 적어 돌아갈 때도 쓴다
let known = null;
window.DanceCame = came().then((c) => (known = c));
// 영상을 들고 왔으면 춤보다 먼저 여는 중이라고 말한다. 그사이 [닫기]를 누르면 열지 않는다
const hold = window.top === window && read(location.search).asked && !!navigator.mediaDevices?.getDisplayMedia;
window.DanceCame.off = () => { if (hold) { body.classList.remove('linking'); $('lkBar').hidden = true; } };
if (hold) { body.classList.add('linking'); $('lkT').textContent = VW('lkOpen'); $('lkGo').hidden = true; $('lkBar').hidden = false; $('lkX').onclick = () => { window.DanceCame.shut = true; window.DanceCame.off(); }; }

// 나가기: 다가가기에서 왔으면 보던 그 자리로, 5.1 의 다른 자리에서 왔으면 그 자리로
window.DanceOut = () => {
  let from = ''; try { from = sessionStorage.getItem('lt72.vipFrom') || ''; } catch { /* 저장할 수 없는 브라우저 */ }
  if (new URLSearchParams(location.search).get('from') === 'vip') toSeat(known); else window.GoBack11(/^\/v51\/[a-z?]/i.test(from) ? from : '/v51/');
};
$('out').onclick = window.DanceOut;

// 대문의 시연 창이면(top 이 아니고 ?tour=1) 시연 조각을 먼저 받는다
const demo = window.top !== window && new URLSearchParams(location.search).has('tour') ? await import('/v51/dance/demo.js') : null;
const FILES = ['/v51/dance/three-min.js', '/v51/dance/calm.js', '/v51/dance/turn.js', '/v51/dance/gltf.js', '/v51/dance/pics.js', '/v51/dance/look.js', '/v51/dance/flow.js', '/v51/dance/avatar.js', '/v51/dance/wear.js', '/v51/dance/glass.js', '/v51/dance/doll.js', '/v51/dance/fingers.js', '/v51/dance/rooms.js', '/v51/dance/nightbeat.js', '/v51/dance/cheer.js', '/v51/dance/together.js', '/v51/dance/send.js', '/v51/dance/app.js'];

// 못 여는 까닭을 말한다. g3 입체 그림을 그릴 수 없다 · lost 그리던 것이 끊겼다 · net 파일을 받지 못했다 · '' 다시 된다
window.DanceStop = (why) => {
  if (demo && why) { demo.skip(); return; }
  $('stop').hidden = !why; body.classList.toggle('stopped', !!why); if (!why) return; window.DanceCame.off();
  $('stop').querySelector('img').src = '/v5/lemon/sleep.png';
  $('stopB').textContent = VW('stop_' + why); $('stopP').textContent = VW('stop_' + why + '_say');
  $('stopGo').textContent = VW(why === 'g3' ? 'stop_back' : 'stop_again'); $('stopGo').onclick = why === 'g3' ? window.DanceOut : () => location.reload();
};
// 큰 파일을 받기 전에 먼저 본다. 확인에 쓴 자리는 바로 돌려준다
function can3d() {
  try { const c = document.createElement('canvas'), g = c.getContext('webgl2') || c.getContext('webgl'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; }
}

if (demo) await demo.ready(FILES.map(urlOf));
if (owned) await first;
if (!can3d()) window.DanceStop('g3');
else {
  try {
    for (const path of FILES) await script(path);
    if (window.dance) { await script('/v51/dance/phone.js'); body.classList.add('on9'); void demo?.run(); }
  } catch { window.DanceStop('net'); }
}
$('helpB').onclick = () => import('/v51/dance/guide.js').then((m) => m.open(), () => {});
