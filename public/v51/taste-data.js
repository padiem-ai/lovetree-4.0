'use strict';
// #3183 내 취향 창의 자료. 질문의 차례와 보이는 이름을 바꿀 때는 이 파일만 고친다(그리는 일은 taste.js).
//   steps   질문의 차례. 빼면 그 질문이 나오지 않는다: friend(친구) auto(저절로 들어온 것) people(사람) field(분야) feel(느낌) land(나라) tone(말투) memo(메모) forget(잊은 것)
//   people  사람 칸에서 앞에 세울 사람의 번호(limone 의 이름표). 비우면 많이 담은 차례다.
//   fields · feels · friends · tones  그 칸에 보일 것과 차례
globalThis.TASTE_DATA={
 steps:['friend','auto','people','field','feel','land','tone','memo','forget'],
 people:[],
 fields:['kpop','music','drama','fun','sport','anime','nature','study','money'],
 feels:[0,1,2,3,4],
 friends:['wave','heart','sleep','laugh','glasses','phones','rewind'],
 tones:['chat','sweet','chic']
};
