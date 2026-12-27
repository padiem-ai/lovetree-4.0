// 따라 하기를 여는 순서: 글 → 누구인가(필요할 때만 기다린다) → 입체 그림을 그릴 수 있는가 → 화면. 화면 코드는 묶지 않은 스크립트라 차례로 받는다.
import { VW, dress } from './words.js';
import { first, owned, script } from './member.js';

const $ = (id) => document.getElementById(id), body = document.body;
window.VW = VW;
dress();

// 나가기: 다가가기에서 왔으면 다가가기로, 5.1 의 다른 자리에서 왔으면 그 자리로
window.DanceOut = () => {
  let from = ''; try { from = sessionStorage.getItem('lt72.vipFrom') || ''; } catch { /* 저장할 수 없는 브라우저 */ }
  location.href = new URLSearchParams(location.search).get('from') === 'vip' ? '/v51/vip/' : /^\/v51\/[a-z?]/i.test(from) ? from : '/v51/';
};
$('out').onclick = window.DanceOut;

// 못 여는 까닭을 말한다. g3 입체 그림을 그릴 수 없다 · lost 그리던 것이 끊겼다 · net 파일을 받지 못했다 · '' 다시 된다
window.DanceStop = (why) => {
  $('stop').hidden = !why; body.classList.toggle('stopped', !!why); if (!why) return;
  $('stop').querySelector('img').src = '/v5/lemon/sleep.png';
  $('stopB').textContent = VW('stop_' + why); $('stopP').textContent = VW('stop_' + why + '_say');
  $('stopGo').textContent = VW(why === 'g3' ? 'stop_back' : 'stop_again'); $('stopGo').onclick = why === 'g3' ? window.DanceOut : () => location.reload();
};
// 큰 파일을 받기 전에 먼저 본다. 확인에 쓴 자리는 바로 돌려준다
function can3d() {
  try { const c = document.createElement('canvas'), g = c.getContext('webgl2') || c.getContext('webgl'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; }
}

if (owned) await first;
if (!can3d()) window.DanceStop('g3');
else {
  $('say').textContent = VW('wait'); $('say').hidden = false;
  try {
    for (const path of ['/v51/dance/three-min.js', '/v51/dance/glass.js', '/v51/dance/doll.js', '/v51/dance/rooms.js', '/v51/dance/roompics.js', '/v51/dance/nightbeat.js', '/v51/dance/together.js', '/v51/dance/app.js']) await script(path);
    if (window.dance) { await script('/v51/dance/phone.js'); body.classList.add('on9'); }
  } catch { window.DanceStop('net'); }
}
$('helpB').onclick = () => import('/v51/dance/guide.js').then((m) => m.open(), () => {});
