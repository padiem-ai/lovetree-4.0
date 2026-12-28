// 놀이 화면(plays.js)과 편 고르기(packs.js)에 11판에서 더한 말. 공용 사전에 넣지 않는 까닭: 첫 문서가 무거워지지 않게, 놀이를 열 때만 받는다.
// 지금은 한국어 표뿐이라 다른 말에서도 한국어로 보인다. 옮긴 말이 생기면 MORE 에 그 언어의 표를 더한다.
const KO = {
  blindT: '첫눈에 반한 사람은?',
  blindS: '이름을 가리고 번호만 보며 골라요. 다 고르면 누구였는지 나와요',
  no: '{n}번',
  palT: '이 말, 누구한테 끌려?',
  palS: '얼굴을 가린 일곱 친구. 끌리는 말만 고르면 내 덕질 단짝이 나와요',
  sayT: '이 말, 누가 했을까?',
  sayS: '스타가 방송에서 정말 한 말. 맞히면 그 장면으로 가요',
  everyone: '전체',
  rest: '드라마 · 스포츠',
  solo: '솔로·밴드·트로트',
  old: '추억·노래',
  show: '드라마·영화',
  pov: '1인칭·축구',
  pet: '동물',
  videos: '영상 {n}개',
  cup: '둘 중 더 끌리는 쪽을 고르세요',
  binge: '한 편만 더? 여기서 잘래? 골라 보세요',
  more: '더 보기',
  back: '뒤로'
};
const MORE = {};
export const keys = Object.keys(KO);
export const PW = (k, v = {}) => (MORE[globalThis.Lang?.now]?.[k] ?? KO[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
