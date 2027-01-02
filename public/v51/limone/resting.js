// 쉬는 놀이. 목록과 그리로 가는 길에서만 뺀다 — 놀이도 자료도 그대로라, 여기서 지우면 다시 나온다.
// 이미 보낸 놀이 주소 · 둘이 하는 방 · 내가 만든 놀이 · 지난 기록은 그대로 열리고, /v51/play?lab=1 로 들어오면 모두 보인다.
// 값은 설명서와 친구의 말에서 그 놀이를 부르는 이름이다.
export const REST={
 relay:['함께 키우는 트리'],
 stop:['어디서 멈출래'],
 yeo:['빠져든 하루'],
 kin:['취향 닮은 러비'],
 whothis:['뭐야, 이 사람'],
 binge:['어느새 밤샘'],
 first:['세계 첫눈'],
 v:['영상 퀴즈'],
 laugh:['어디까지 버텨','웃음 참기']
};
// 안에서 화면을 옮기면 주소의 ?lab=1 이 없어지므로 처음 연 주소도 본다.
const lab=[location.href,globalThis.performance?.getEntriesByType('navigation')[0]?.name].some(u=>/[?&]lab=1/.test(u||''));
export const rests=id=>!lab&&Object.hasOwn(REST,id);
export const named=text=>!lab&&Object.values(REST).flat().some(n=>String(text).replace(/\*/g,'').startsWith(n));
