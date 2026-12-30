// 놀이 화면(plays.js)과 편 고르기(packs.js)에 11판에서 더한 말. 공용 사전에 넣지 않는 까닭: 첫 문서가 무거워지지 않게, 놀이를 열 때만 받는다.
// 지금은 한국어 표뿐이라 다른 말에서도 한국어로 보인다. 옮긴 말이 생기면 MORE 에 그 언어의 표를 더한다.
const KO = {
  blindT: '첫눈에 반한 사람은?',
  blindS: '이름을 가리고 번호만 보며 골라요. 다 고르면 누구였는지 나와요',
  no: '{n}번',
  palT: '이 말, 누구한테 끌려?',
  palS: '얼굴을 가린 일곱 친구. 끌리는 말만 고르면 내 덕질 단짝이 나와요',
  sayT: '이 말, 누가 했을까?',
  sayS: '스타가 방송에서 정말 한 말. 고르면 그 장면이 바로 나와요',
  mvT: '뮤비 한 장면, 몇 초 만에?',
  mvS: '장면을 보고 노래를 맞혀요. 친구는 몇 초 걸릴지도 걸어 봐요',
  mvN: '0.0초',
  early: '첫 장면부터 웃었네. 솔직해서 좋다',
  bed: '여기서 잔다고? 내일 또 보자',
  seek: '최애 이름으로 찾기',
  near1: '사람 마음을 읽네? 딱 거기야',
  near3: '아깝다. 거의 다 왔어',
  far1: '딱 거기야! {n}초 차이',
  far3: '아깝다! {n}초 차이',
  far: '{n}초 차이',
  mostSeen: '제일 많이 본 순간',
  gotStop: '친구는 {n}초 차이였어요. 더 가까이 맞힐 수 있어요?',
  stopSame: '친구랑 똑같네. 텔레파시야?',
  stopWin: '네가 이겼어! 더 가까이 맞혔어',
  stopLose: '친구가 더 가까웠어. 다시 해 볼래?',
  tipFirst: '아래에서 장면을 하나 골라 [보내기] 를 누르세요',
  tipReply: '친구 장면에 답할 장면을 아래에서 골라 [답장하기] 를 누르세요',
  tipWait: '친구가 답장할 장면을 고르고 있어요',
  tipInvite: '이제 [친구 초대] 를 눌러 링크를 보내세요. 친구가 장면으로 답장해요',
  send: '보내기',
  note: '속마음',
  faceSays: '춤선 좀 봐|이름만 알려 줘',
  faceHow: '궁금한 얼굴을 골라 보세요',
  faceMore: '다른 얼굴 보기',
  make: '직접 만들기',
  share: '공유',
  everyone: '전체',
  rest: '드라마 · 스포츠',
  solo: '솔로·밴드·트로트',
  old: '추억·노래',
  show: '드라마·영화',
  pov: '1인칭·축구',
  pet: '동물',
  videos: '영상 {n}개',
  cup: '둘 중 더 끌리는 쪽을 고르세요',
  cupRule: '둘 중에 더 끌리는 쪽을 고르세요. 마지막에 한 명만 남아요',
  cupNeed: '순간이 넷은 있어야 해요',
  cupSame: '친구랑 {n}개 같음',
  cupTypes: '우리 이상형 {n}개 겹침',
  cupCommon: '위로 올린 것 가운데 {n}개가 친구랑 같아. 취향이 통하네',
  cupNone: '친구랑 하나도 안 겹치네. 그것도 신기하다',
  binge: '한 편만 더? 여기서 잘래? 골라 보세요',
  more: '더 보기',
  back: '뒤로'
};
// 한 판을 마친 화면의 약 올리는 한마디(디자인 11판 packs.js 의 dare). 놀이마다 돌아가며 나온다. {w} 는 이번 판의 우승
export const DARE = {
  cup: ['우승이 {w}? 네 최애가 졌으면 갖고 와', '이 결과에 억울한 팬, 네가 판을 짜 봐'],
  laugh: ['내 최애 영상이면 넌 첫 번째에서 끝나', '친구가 어디서 웃나 네 영상으로 해 봐'],
  v: ['찐팬만 맞히는 문제, 네가 내 봐', '이 정도는 쉽지? 더 어려운 거 내 봐'],
  past: ['너는 언제 입덕했어? 그 첫날을 자랑해 봐'],
  yeo: ['그 사람 이름, 친구도 모를걸? 내 봐'],
  binge: ['네가 밤새운 드라마로도 만들어 봐'],
  first: ['네 최애도 첫눈에 알아보나 친구한테 물어봐'],
  rest: ['네 최애 장면으로 바꾸면 훨씬 재밌을걸']
};
// 카드만 보고 무엇을 하는 놀이인지 알게 하는 한 줄(디자인 11판 card.js 의 HOW9). 한국어 화면에서만 쓴다
export const HOW = {
  whothis: '이름 모르고 먼저 보기. 궁금하면 눌러서 누구인지 봐요',
  first: '몇 초 만에 반했나? 다른 나라 팬과 견줘요',
  cup: '둘 중 하나씩 골라 내 우승을 뽑아요',
  kin: '나와 같은 초에 멈춘 사람을 찾아요',
  binge: '딱 한 편만… 몇 편까지 보게 될까?',
  yeo: '이름도 몰랐다가 팬이 되는 다섯 장면',
  laugh: '웃으면 져요. 몇 번째까지 버틸까?',
  v: '영상을 보고 연도와 순서를 맞혀요',
  past: '요즘 무대에서 데뷔 때로 되감아요',
  talk: '말 대신 영상 장면으로 답장해요',
  stop: '사람들이 제일 많이 돌려 본 순간 맞히기',
  relay: '친구와 한 장면씩 번갈아 이어요'
};
const MORE = {};
export const keys = Object.keys(KO);
export const PW = (k, v = {}) => (MORE[globalThis.Lang?.now]?.[k] ?? KO[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');

// 목록과 놀이판에서 같은 이름·편·그림을 쓴다. 이름은 빌드에서도 읽으므로 언어를 인자로 받는다.
export const nameKey=(id,names,ko)=>names[id]||(ko&&id==='cup'?'menuPlay.cup':'');
export const packGames=['laugh','cup','v','yeo','stop','first','past','binge'];
export const hasPack=g=>Lang.now==='ko'&&packGames.includes(g);
export const packPicture=(m,big)=>'https://i.ytimg.com/vi/'+String(m.id).replace(/[^\w-]/g,'')+'/'+(m.still?(big?'hq':'mq')+m.still:big?'hqdefault':'mqdefault')+'.jpg';
