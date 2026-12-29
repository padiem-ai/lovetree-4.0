// 다가가기를 여는 순서: 글 → 누구인가(필요할 때만 기다린다) → 화면. 화면 코드는 묶지 않은 스크립트라 차례로 받는다.
import { videoStart, songSecond, countsInRecord } from './song.js';
import { VW, dress, lang, ready } from './words.js';
import { first, owned, script } from './member.js';
import { createWatchTogether, readInvite } from './with9.js';
import './post9.js';

window.VW = VW;
window.VipSong = { videoStart, songSecond, countsInRecord };
window.VipKeep = { soon: (fresh) => window.VipMember.sync(fresh) };
if (ready) document.documentElement.lang = lang;
dress();

// 대문의 시연에서는 골라 담기 · 누구야 · 객석을 받지 않는다
const tour = document.documentElement.classList.contains('tour');
if (!tour) window.VipWatchTogether = { create: createWatchTogether, read: readInvite };
if (owned) await first;
for (const path of ['/v51/vip/bridge.js', '/v51/vip/scene.js', '/v51/vip/record.js', '/v51/vip/check.js', '/v51/vip/ticket.js', '/v51/vip/switch.js', '/v51/goback11.js', '/v51/vip/app.js', '/v51/vip/calm9.js', ...(tour ? [] : ['/v51/vip/gather.js', '/v51/know.js', '/v51/vip/who.js', '/v51/vip/crowd.js', '/v51/vip/ways9.js'])]) await script(path);
if (!owned && await first) dispatchEvent(new Event('vip:fresh'));
// 회원이면 화면이 다 선 뒤에 계정의 기록과 맞춘다
(window.requestIdleCallback || setTimeout)(() => void window.VipMember.sync(false), { timeout: 2000 });
