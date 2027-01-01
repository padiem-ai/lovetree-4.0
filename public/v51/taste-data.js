'use strict';
// #3183 내 취향 창의 자료. 질문의 차례와 보이는 이름을 바꿀 때는 이 파일만 고친다(그리는 일은 taste.js).
//   질문의 차례는 디자인 v7.12 를 따른다(welcome.js · taste.js).
//   people  사람 칸에서 앞에 세울 사람의 번호(limone 의 이름표). 비우면 많이 담은 차례다.
//   fields · feels · friends · tones  그 칸에 보일 것과 차례
globalThis.TASTE_DATA={
 people:[],
 fields:['kpop','music','drama','fun','react','sport','beauty','food','nature','asmr','anime','game','travel','tech','hobby','study','money'],
 feels:[0,1,2,3,4],
 friends:['wave','heart','sleep','laugh','glasses','phones','rewind'],
 tones:['chat','sweet','chic']
};
