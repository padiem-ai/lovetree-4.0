// 고르는 창의 그림(우리 화면에서 찍은 것). 주소만 적어 두고, 보일 때 받는다
(function(){
  'use strict';
  var at = function(dir, list){ var o = {}; list.split(' ').forEach(function(k){ o[k] = '/v51/dance/' + dir + '/' + k + '.webp'; }); return o; };
  window.FACES = at('face', 'sky cloud coco ruby cherry hood street varsity cardi neon pinkhood limehood noir ivory trot gent hiker prince silver crimson snow starlet onyx lilac ember'); FACES.line = '/v51/dance/face/line.svg';
  window.BODIES = at('body', 'sky cloud coco ruby cherry hood street varsity cardi neon');
  window.ROOMPIC = at('room', 'slate wood grid white amber court tv arena ballet pilates fitness club night cabaret');
  // 나이트클럽의 손님 · 옆 사람들의 다른 몸짓 · 성인나이트의 손님
  window.CROWDPIC = '/v51/dance/crowd/1.webp'; window.CROWDPIC2 = '/v51/dance/crowd/2.webp'; window.CROWDPIC3 = '/v51/dance/crowd/3.webp';
})();
