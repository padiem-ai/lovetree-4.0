// 나란히 보기를 여는 순서: 글 → 스위치 → 화면. 화면 코드는 묶지 않은 스크립트라 차례로 받는다.
import { VW, dress, lang, ready } from './words.js';
import { script } from './member.js';

window.VW = VW;
if (ready) document.documentElement.lang = lang;
dress();
for (const path of ['/v51/vip/switch.js', '/v51/vip/split.js']) await script(path);
