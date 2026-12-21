// 놀이 판들의 순간(영상 번호 · 구간 · 글). data.js 에서 나눴다 — 고칠 곳은 여기 한 곳이다.
export const boards=(()=>{
/* 세 편의 순간. 영상 번호 · 구간 · 글은 이 파일 한 곳에만 적는다.
   s · e = 시작 · 끝 초.  ko · en = 한국어 · 영어로 볼 때의 글.
   · laugh  웃으면 짐 (방탄소년단)            글 없음
   · woni   세 번 안에 (리센느 원이)           t = 순간마다 꾀는 사람의 한마디
   · men    세계 미남, 어디까지 버텨?          c = 나라(나오기 전부터 보인다) · n = 이름 · y = 어디서 · 언제(순간이 끝나면 보인다)
   얼굴에 점수나 순위를 매기지 않는다. 나라나 피부색으로 견주는 말, 놀리는 말을 쓰지 않는다. */
const LT_SETS = {
  laugh: { moms: [
    { v: 'N6f8-4qqYxg', s: 101, e: 112 },
    { v: 'dlEsRb69eGs', s: 109, e: 121 },
    { v: 'xiUmlZJdg5Y', s: 136, e: 148 },
    { v: '_gRU2pk4s80', s: 248, e: 262 },
    { v: 'Fis6Y1NUIwQ', s: 146, e: 158 }] },
  woni: { who: { ko: '원이', en: 'Woni' }, tag: { ko: '리센느 원이', en: 'RESCENE WONI' }, moms: [
    { v: 'VINDNiicjb4', s: 147, e: 158, t: { ko: '일단 무대부터', en: 'Stage first' } },
    { v: 'NS7tSrMrWsc', s: 976, e: 990, t: { ko: '근데 입을 열면', en: 'Now let her talk' } },
    { v: 'z9pVFFikowI', s: 1124, e: 1138, t: { ko: '이래도 버텨?', en: 'Still standing?' } }] },
  men: { moms: [
    { v: 'GAiC7k5wins', s: 1, e: 8, c: { ko: '오스트리아', en: 'Austria' }, n: { ko: '베르너 슈라이어', en: 'Werner Schreyer' }, y: { ko: '향수 광고', en: 'Fragrance ad' } },
    { v: 'QuNsvggutkI', s: 84, e: 94, c: { ko: '프랑스', en: 'France' }, n: { ko: '알랭 드롱', en: 'Alain Delon' }, y: { ko: '태양은 가득히, 1960', en: 'Purple Noon, 1960' } },
    { v: '2WoJ4GN5MaQ', s: 106, e: 116, c: { ko: '미국', en: 'USA' }, n: { ko: '리버 피닉스', en: 'River Phoenix' }, y: { ko: '아이다호, 1991', en: 'My Own Private Idaho, 1991' } },
    { v: '_p0nSJeyRcw', s: 103, e: 111, c: { ko: '미국', en: 'USA' }, n: { ko: '브래드 피트', en: 'Brad Pitt' }, y: { ko: '델마와 루이스, 1991', en: 'Thelma & Louise, 1991' } },
    { v: 'Af5kii_Iq_E', s: 203, e: 208, c: { ko: '한국', en: 'Korea' }, n: { ko: '원빈', en: 'Wonbin' }, y: { ko: '라이즈', en: 'RIIZE' } }] }
};


'use strict';
// 원본 영상 시간(초) 및 화면에 쓰는 두 언어의 문구
const series = {
 suga:{
  title:['슈가가 지는 순간','times Suga lost'],
  ending:['진 적 없음. 다 져 준 거.','he never lost. he let them.'],
  ask:['너는 누구한테 늘 져?','who do you always lose to?'],
  left:['슈가','Suga'],
  moments:[
   {id:'cZg_ErhIfRQ',start:7.5,end:15.6,hit:11.2,opponent:['정국','Jungkook'],line:['이마 짚음 = 게임 끝','hand on forehead = game over']},
   {id:'94FfBBKoM1I',start:0,end:12,hit:9.9,opponent:['정국','Jungkook'],line:['말이 되냐고 ㅋㅋㅋ 근데 짐','logic: 0. still wins.']},
   {id:'BGKaP9KHicw',start:24,end:34,hit:30,opponent:['뷔','V'],line:['주머니에 넣겠대. 이걸 어떻게 이겨',`he said "in my pocket". it's over.`]},
   {id:'6MlDASWElcg',start:4.5,end:14.2,hit:9.5,opponent:['뷔','V'],line:['구경 왔다면서 쌈장을 찾음','came to watch. asked for ssamjang.']},
   {id:'K7wCYzUevww',start:17,end:27.6,hit:22.2,opponent:['멤버들','members'],line:['웃참 실패. 그래도 운동 많이 된다','lost again. good workout though.']},
   {id:'3yg5mRXr1fk',start:10,end:24.5,hit:18.4,line:['이건 이길 생각이 없는 얼굴','not even trying to win this one']}
  ]
 },
 v:{
  results:[
    ['축하해. 볼 게 이렇게 많이 남았어','lucky you. so much left to watch'],
    ['꽤 하는데. 어디까지 봤어?','not bad. how deep are you in?'],
    ['혹시 가족이세요?','are you family?']
  ],
  title:["뷔잘알 능력시험","how well do you know V?"],
  moments:[
   {"id":"0qYQvK1pl_U","start":5.5,"end":13.8,"pause":10,"hit":12.3,"q":["본인이 제일 자신 있다는 곳은?","the part he's most confident in?"],"opts":[["얼굴","손"],["face","hands"]],"answer":1,"line":["얼굴 두고 손이래","that face. and he said hands."]},
   {"id":"a2CobokuTzE","start":7.9,"end":18.8,"pause":14.4,"hit":16.4,"q":["칭찬받은 뷔, 다음 말은?","V gets a compliment. he says?"],"opts":[["당연하지","그만하시죠"],["of course","stop it"]],"answer":1,"line":["기강 잡으러 왔다가 본인이 잡힘","came in tough. left shy."]},
   {"id":"7txfCtzWtEE","start":12,"end":21.5,"pause":14.4,"hit":18,"q":["멋있게 들었다. 결과는?","he lifts it in style. then?"],"opts":[["원샷","다 흘림"],["one shot","spills it all"]],"answer":1,"line":["멋은 남고 술은 없음","style: yes. drink: gone."]},
   {"id":"BGKaP9KHicw","start":24,"end":34,"pause":27.2,"hit":30,"q":["슈가 형을 어디에 넣겠대?","where is he putting Suga?"],"opts":[["마음속","주머니"],["his heart","his pocket"]],"answer":1,"line":["형을 왜 주머니에","why the pocket"]},
   {"id":"6MlDASWElcg","start":4,"end":11,"pause":5.6,"hit":9.5,"q":["놀러 와서 찾은 것은?","first thing he asks for?"],"opts":[["쌈장","앉을 자리"],["ssamjang","a seat"]],"answer":0,"line":["남의 촬영장에서 쌈장 찾는 재능","a guest with no shame"]},
   {"id":"3yg5mRXr1fk","start":9.6,"end":24.5,"pause":12,"hit":13.4,"q":["오로라, 누구랑 보고 싶대?","northern lights, with who?"],"opts":[["일곱이서","일곱이서"],["all seven","all seven"]],"answer":-1,"line":["이 문제는 다 맞음","everyone gets this one right"]}
  ]
 },
 jimin:{
  task:['앨범 홍보','promote the album'],
  ending:['홍보 0초. 근데 끝까지 봄.','promotion: 0 sec. you watched it all.'],
  title:["지민이의 할 일","Jimin's to-do list"],
  moments:[
   {"id":"KqixF4uZGTg","start":8.6,"end":16.2,"hit":13.8,"line":["왜 안 일어나 주냐고 따지기","complain about the welcome"]},
   {"id":"5jN-LtPjFrY","start":7.2,"end":16,"hit":14.9,"line":["슈가(마리모) 안부 묻기","say hi to Suga (the moss ball)"]},
   {"id":"yF251Qy5IT0","start":18.2,"end":30.6,"hit":25.5,"line":["형 말하는데 덥다고 하기","feel hot mid-conversation"]},
   {"id":"KB-1bm0K2wI","start":27,"end":40.5,"hit":33.5,"line":["\"내가 누구?\" 해 놓고 울었던 얘기","confess: \"who am I?\" then cried"]},
   {"id":"gdYfXUCSfVU","start":41,"end":52,"hit":47.9,"line":["방탄이 뭐냐고? 아빠는 아빠지","define BTS: \"dad is just dad\""]},
   {"id":"yF251Qy5IT0","start":35.5,"end":44,"hit":41.5,"line":["앨범 홍보 (딴 데 가서 할 예정)","promote the album (somewhere else)"]}
  ]
 },
 six:{
  title:["말 없이 여섯 순간","six moments, no words"],
  moments:[
   {"id":"cZg_ErhIfRQ","start":10.6,"end":15.4,"hit":10.88},
   {"id":"BGKaP9KHicw","start":27.6,"end":32.4,"hit":27.88},
   {"id":"6MlDASWElcg","start":6,"end":11,"hit":6.28},
   {"id":"94FfBBKoM1I","start":7.4,"end":12,"hit":7.68},
   {"id":"K7wCYzUevww","start":20.4,"end":25,"hit":20.68},
   {"id":"3yg5mRXr1fk","start":12.4,"end":22.6,"hit":12.68}
  ]
 }
};

// 여상에게 빠진 하루 · 시간은 원본 동영상의 초 단위입니다.
// start 시작 / end 끝 / hit 쿵 / shape 감정 / note 한마디
const STORY = {
  title: "어제까지 이름도 몰랐는데",
  name: "여상",
  moments: [
    // 1. 알고리즘에 뜬 얼굴 (팬 편집 쇼츠)
    {id:"zzKUi17erkM", start:2, end:7, hit:4, shape:"별", vertical:true,
      note:"어? 이 얼굴 누구야"},
    // 2. 바로 검색 · 디스패치
    {id:"EQt2ZmVr6GM", start:65, end:71, hit:66.55, thumb:"hq1", shape:"하트", typing:"에이티즈 여상",
      note:"에이티즈 여상. 진짜 사람이었어"},
    // 3. 무대 찾아보기 · SBS 페이스캠 HALAZIA
    {id:"Hh1QBf0OGwo", start:66.5, end:72, hit:68.7, shape:"별",
      note:"무대에서는 눈빛이 또 달라"},
    // 4. 옛날 영상까지 파기 · M2 HALA HALA
    {id:"GgF46ZLAgyc", start:88, end:94, hit:90, shape:"물방울", root:"2019",
      note:"2019년에도 있었잖아. 나 왜 몰랐지"},
    // 5. 반전 · 팬 편집 쇼츠
    {id:"WsENwWR0oPE", start:0.5, end:5.5, hit:3, shape:"별", vertical:true,
      note:"얼굴이랑 팔이랑 주인이 다른 것 같은데"},
    // 6. 완전히 넘어감 · 주간아이돌 공식
    {id:"b3lbmzY6I8I", start:73, end:79, hit:75, shape:"하트",
      note:"단무지 하나에 이렇게 진심이라고? ㅋㅋ"}
  ]
};

// 3~8명. 원본과 장면, 색, 현지어, 한국어, 만날 때 외치는 한마디를 여기서 교체한다.
const gather = {
  title:'카리나 취향 다 다른 {수} 명이 똑같은 데서 멈춤',
  meeting:{id:'9ngVGRJNVzs', start:26, at:32, duration:7, title:'LEMONADE'},
  people:[
    {country:'한국',pick:'귀여운',color:'#ff799f',id:'vR6_TtiSiKE',start:12,
     line:'아이스크림 먹는 거 봐 ㅋㅋ',ko:'',call:'여기!'},
    {country:'USA',pick:'멋진',color:'#9aafff',id:'7E6Fmoh_oTw',start:40,
     line:'That look. On repeat.',ko:'저 눈빛 때문에 계속 돌려 봐.',call:'Right here!'},
    {country:'日本',pick:'예쁜',color:'#ffc974',id:'cEmnz-KO580',start:31,
     line:'この横顔、ずっと見てたい。',ko:'이 옆모습 계속 보고 싶어.',call:'ここ！'},
    {country:'India',pick:'춤',color:'#58e9df',id:'d8I8d844s4g',start:47,
     line:'ये स्टेप फिर से देखो!',ko:'이 동작 한 번 더 봐!',call:'यहीं!'},
    {country:'Brasil',pick:'수다',color:'#d899ff',id:'VXhW_5nimPc',start:14,
     line:'Amo quando ela conversa assim.',ko:'이렇게 얘기할 때가 참 좋아.',call:'Aqui!'}
  ]
};


'use strict';
const scripts={
 deny:{
  title:['입덕 부정기','I was in denial'],
  subject:['레오나르도 디카프리오','Leonardo DiCaprio'],
  invite:['나도 자백하기','My confession'],
  question:['누구?','Who?'],
  thumbs:['hq1','hq1','hq2',null,'hq2'],
  rows:[
   ['R8VswzDwS0c',43,52,45.5,'옛날 배우잖아',"He's an old actor"],
   ['1YGfrGKK9Mo',37,47,40,'영화가 좋은 거지','I just like the movie'],
   ['_qTZRD1_ybQ',28,38,31.4,'지금 몇 살이지','How old is he now'],
   ['2zHHkSu1br4',52,62,54.6,'한 번만 더','One more time'],
   ['8JoOpx6VwHk',45,55,50.4,'그래 인정. 30년 늦었다',"Fine. I'm 30 years late."]
  ],
  prompts:[
   ['관심 없음','Not interested'],['노래가 좋은 거지','I just like the song'],
   ['얘 이름이 뭐였지','Wait, who is that'],['한 번만 더','One more time'],['그래 인정','Fine. I admit it.']
  ]
 },
 binge:{
  title:['이 장면 때문에 끝까지 봤다','The scene that kept me up'],
  subject:['재혼 황후','The Remarried Empress'],
  invite:['내 밤샘 드라마','My all-nighter'],
  question:['무슨 드라마?','What did you watch?'],
  prompts:[
   ['1화만 보고 자야지','Just one episode'],['잠깐. 얘 뭐야','Wait, who is this'],
   ['아니 왜 여기서 끝나','Why would it end there'],['소리 지름. 옆집 미안','I screamed. Sorry, neighbors'],
   ['출근 2시간 전','Work in 2 hours']
  ],
  thumbs:['hq1','hq2','hq1','hq1','hq3'],
  rows:[
   ['_geZe5GYDus',73,85,75.6,'1화만 보고 자야지','Just one episode'],
   ['_geZe5GYDus',333,345,337.4,'잠깐. 이 왕자 뭐야','Wait, who is this prince'],
   ['MYhfdxeay0Y',80,98,86.2,'애들 싸움을 내가 왜 보고 있지','Why am I watching two kids fight'],
   ['Vf16odpIfU4',64,76,75.95,'소리 지름. 옆집 미안','I screamed. Sorry, neighbors'],
   ['cle5dSjQkkM',103,113,106.8,'출근 2시간 전','Work in 2 hours']
  ]
 }
};

const tuples={"jk":[["p0nPyE-dv9Q",56,63,56,"이 눈빛 법적으로 괜찮은 거야?"],["Z3x9i7njCCo",78,84,78,"심장 빠질 뻔 (빠짐)"],["TxcjtVPqDTs",63,70,63,"잠깐, 이 아기 토끼가 그 사람이라고?"],["bV9Svms-LYY",67,73,67,"연습실 바닥 닳겠다… 황금막내 예약 완료"],["Q2ddFsSwqLQ",3,9,3,"멋있다는 말 취소… 아니 취소 안 해 ㅋㅋㅋ"]],"san":[["6hdU3fVJafg",79.6,107.1,79.6,"산타산… 올해 선물은 이걸로 충분합니다"],["xsEHc0xSdOY",75,81,75,"숨 쉬는 법 까먹음"],["Fn5Oyi4aZiw",144.3,151,144.3,"같은 사람 맞아요? 세월이 일을 했네"],["9ZbJeycf4-k",0.5,43.4,0.5,"우산즈는 오늘도 평화롭지 않다"],["M_SykJ4ns78",0.6,10.6,0.6,"그 옷… 본인 선택이었다고요? 패션 철학 존중합니다 (존중 못 함)"]],"stop":[["bJ7Ni0Skdyk",50,76,66,"이 웃음 때문에 백 번 돌려 봤어"]],"meet":[["9ngVGRJNVzs",117,123,118.5,"나 이걸로 입덕함"],["7E6Fmoh_oTw",43.5,50,44.5,"나는 이 무대부터 봤어"],["DfPy8twWgXg",124,130.5,128,"이건 하루에 세 번 봄"],["d8I8d844s4g",36.5,41.5,38.5,"이건 매일 봐"],["ikEFlDQkLGY",55,63.5,60,"근데 제일 좋은 건 여기"]],"then":[["cnhel_I3UcI",54,62,54,"심장이 먼저 알았어"],["cnhel_I3UcI",84.8,90.6,84.8,"아무 말 없이 이것만 봤어"],["cnhel_I3UcI",57.5,62,57.5,"이제는 보기만 해도 웃음이 나"]],"relay":[["XyF4L_h7Yp0",58,61.6,58,"내가 먼저 걸어 둘게"],["xwO84ghtvXU",58,61.6,58,"그럼 나는 이 순간"],["7E6Fmoh_oTw",58,61.6,58,"이것도 빠지면 섭섭해"],["5SP8NYp7oJ0",58,61.6,58,"귀여운 건 내가 맡을게"],["butDFq_MMMI",58,61.6,58,"여기서 울컥했어"],["TvKBOA-MmRM",58,61.6,58,"자, 받아"]]};
tuples.one=[['cnhel_I3UcI',53.8,59.6,57.7,'원희'],['9ngVGRJNVzs',26,33,27.7,'카리나'],['vS_4CTgA1QY',41.6,49.6,44.3,'대군부인']];
// #3061: 2인 방(duel·talk·duo) 카드 이름도 화면 언어를 따른다(한국어를 데이터에 박지 않는다).
tuples.counter=[['vBSV9jQi034',257.8,262.8,258.8,T('theMomentHeSmiles')],['2QyBhTb0a6c',235,240.8,239,T('fingerHeart')],['Af5kii_Iq_E',203,208,205,T('theMomentOurEyesMet')],['n3iGzEURcMY',192.4,197.6,194,T('andOneMore')]];
tuples.yeotalk=[['EQt2ZmVr6GM',65,71,68,T('doYouKnowHim')],['z_5ynR5i0jk',152,157,156,T('yeosangLookAtThatFace')],['Hh1QBf0OGwo',89,94,92,T('weBothStoppedRightHere')]];
tuples.cortis=[['e2OpbOv_JiQ',16,28,20,T('ourEyesMetAtThe')],['U6BDbXIah-Y',56,68,60,T('iWantedToSeeIt')],['WXS-o57VJ5w',56,68,60,T('iEndedUpLearningAll')]];
// #3067: '입덕 부정기' 예문도 사전 열쇠로 읽는다(화면 언어를 따른다 — 다른 말은 번역 묶음이 채운다).
const denyNote=(i)=>[T('denyExample1'),T('denyExample2'),T('denyExample3'),T('denyExample4'),T('denyExample5')][i];
tuples.deny=scripts.deny.rows.map(([id,start,end,hit],i)=>[id,start,end,hit,denyNote(i)]);tuples.binge=scripts.binge.rows;
const b={};
for(const [k,a]of Object.entries(tuples))b[k]=a.map(([id,start,end,hit,note])=>({id,start,end,hit,note}));
for(const [k,s]of Object.entries(LT_SETS))b[k]=s.moms.map(m=>({id:m.v,start:m.s,end:m.e,hit:(m.s+m.e)/2,country:m.c?.ko,who:m.n?.ko,note:m.t?.ko||m.y?.ko||''}));
for(const [k,s]of Object.entries(series))b[k]=s.moments.map(m=>({...m,note:m.line?.[0]||''}));
b.yeo=STORY.moments;
b.gather=gather.people.map(m=>({id:m.id,start:m.start,end:m.start+6,hit:m.start,country:m.country,note:m.ko||m.line,call:m.call,color:m.color}));
const j=gather.meeting;
b.gather.push({id:j.id,start:j.start,end:j.start+j.duration,hit:j.at,note:'다 같이 여기!'});
b.talk=b.yeotalk;b.duo=b.cortis;b.duel=b.counter;b.plant=[b.cortis[0],b.deny[4],b.woni[1]];
b.back=[{...b.jk[0],year:2026},{...b.jk[1],year:2023},{...b.jk[2],year:2013}];
b.jk[2].note='잠깐, 이 아기 토끼가 그 사람이야?';b.jk[3].note='저렇게 어릴 때부터?';b.jk[4].note='귀여워서 한 번 더!';
// #3000 묶음 E: 2판 새 놀이 여섯의 판 — 이미 쓰는 순간들로 짜고, 해는 영상 제목에 적힌 해를 쓴다.
const eight=(id,i,note)=>{const m=b[id][i],hit=m.hit||m.start,start=Math.max(0,hit-4);return {...m,start,hit,end:start+8,note}};
b.past=[{...b.deny[3],year:2013,note:T('stillThisScene')},{...b.deny[0],year:2002,note:T('thatFaceEvenThen')},{...b.deny[4],year:1996,note:T('itWasHere')}];
b.person=[{...b.jk[2]},{...b.jk[0]},{...b.yeo[3]},{...b.yeo[2]},{...b.san[2]},{...b.san[1]}];
b.first=[{...b.one[0],start:50,hit:57.7,end:70,note:T('illitWonhee')}];
b.cup=[...[T('resceneWoni'),T('iveJangWonyoung'),T('aespaKarina'),T('illitWonhee'),T('nmixxSullyoon'),T('hearts2heartsIan')].map((n,i)=>eight('relay',i,n)),...[T('wernerSchreyer'),T('alainDelon'),T('riverPhoenix'),T('bradPitt'),T('riizeWonbin')].map((n,i)=>eight('men',i,n)),eight('yeo',2,T('ateezYeosang')),eight('san',1,T('ateezSan')),eight('jk',0,T('btsJungKook')),eight('v',2,T('btsV')),eight('deny',4,T('leonardoDicaprio'))];
b.faces=[];b.kin=[];b.whothis=b.first;
return b
})();
