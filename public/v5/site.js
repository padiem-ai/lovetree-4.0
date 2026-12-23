'use strict';
// 대문에 나오는 트리(limone/data.js 가 채운다)와 홈에 나오는 놀이
const SITE={trees:[],plays:[['deny','glasses'],['binge','sleep'],['laugh','laugh'],['woni','heart'],['talk','phones']]};

// 트리 모양에 넘기는 자료. 이 사이트 안의 이름(name · moments)을 약속한 모양으로 바꾼다.
// title = 트리 이름, name = 누구의 트리, who = 레몬 번호, characterId = 레몬 친구(lemon/ 의 그림 이름), firstSavedAt = 첫 순간을 심은 때(ms, 모르면 null)
// looks = 모양마다 남긴 것(보드의 자리와 글, 나무의 빛깔 …), big = 놀이에서 크게 열린 열매의 순번
// 순간: id = 유튜브 영상, momentKey = 이 순간의 번호(댓글 · 메모 · 선택이 따른다), pic = 'yt:' + id
//   start 는 이미 4초 당긴 실제 시작이다. whole 인데 end 가 0 이면 길이를 모르는 영상이다.
//   label = 화면에 쓰는 이름(한마디 → 메모 → 영상 제목), videoTitle = 영상 제목, comments · likes = 이 순간의 수
const asTree=t=>({
 key:t.key||'',title:t.name,name:t.who||'',who:Math.max(0,LEMONS.indexOf(t.characterId)),skin:t.skin||'mind',
 characterId:t.characterId||LEMONS[0],loose:t.loose||[],firstSavedAt:t.firstSavedAt||null,looks:t.looks||{},big:t.play?.big??null,
 // #3000 묶음 C: 2판 보기들이 쓰는 트리 전용 값(장르 · 기념일 · 메모 공개 · 머무는 순간)
 genre:t.genre||'',anniversaryDate:t.anniversaryDate||null,memoOpen:!!t.memoOpen,memoTake:!!t.memoTake,stayMomentKey:t.stayMomentKey||'',
 items:t.moments.map(m=>({id:m.id,momentKey:m.momentKey,kind:m.kind||'youtube',url:m.url||'',openUrl:m.openUrl||'',site:m.site||'',poster:m.poster||'',private:m.private===true,start:m.start,hit:m.hit,end:m.end,whole:!!m.whole,note:m.note,memo:m.memo||'',ticks:m.ticks||[],
   pic:(m.kind&&m.kind!=='youtube'?'':'yt:')+m.id,label:LT.line(m),videoTitle:m.videoTitle||'',comments:m.comments||0,likes:m.likes||0,vertical:!!m.vertical,at:m.at||0,out:!!m.out}))
});
