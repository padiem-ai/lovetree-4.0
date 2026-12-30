// 담기 창에서만 쓰는 말. 창을 처음 열 때 함께 온다. 다른 말은 아직 번역을 기다린다.
for (const [k, s] of Object.entries({
 cp_tapHint: '여기다 싶을 때 [{x}]을 눌러요. 앞뒤 몇 초가 담겨요',
 cp_from: '여기부터', cp_stamp: '{x} 찍기', cp_stampSay: '{x} 찍기. 이 순간에 속마음 쓰기', cp_toSec: '{x} 로 가기',
 cp_list: '재생목록 통째로', cp_listSay: '유튜브 재생목록 주소 하나면 트리 한 그루', cp_bring: '북마크 이사', cp_bringSay: '즐겨찾기를 폴더째 옮겨요',
 cp_show: '공연에서 담기', cp_showSay: '공연을 고르면 직캠까지 트리 한 그루로'
})) (globalThis.LT_LANG_FALLBACK?.ko || LANG)[k] ??= s;

const en = globalThis.LT_LANG_FALLBACK?.en;
if (en) en.cp_tapHint ??= 'Tap [{x}] to save a few seconds before and after this moment.';
