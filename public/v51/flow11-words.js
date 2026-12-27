// [순간]과 [트리]의 말(flow11.js · moments11.js · trees11.js). 지금은 한국어 표뿐이다. 다른 언어는 표가 생기면 MORE 에 더한다.
const KO={
  pick:'골라 보기',all:'전체',channel:'내 채널',follow:'팔로우',seen:'최근 본',star:'즐겨찾기',fresh:'새로 올라온',
  shorts:'쇼츠',more:'모두 보기 ›',near:'방금 본 순간과 비슷한 순간',newTrees:'팔로우한 러비의 새 트리',
  noFollow:'팔로우한 러비가 담은 순간이 아직 없어요',
  go:'골라서 이어 보기',line:'차례로 보기',mix:'섞어서 보기',picked:'트리 {t}그루 · 순간 {n}개',pickedT:'고른 트리',allT:'트리 이어 보기',
  count:'순간 {n}개',per:'한 줄에 몇 개씩',per1:'한 줄에 하나씩 크게 보기',per2:'한 줄에 둘씩 보기',per3:'한 줄에 셋씩 작게 보기',
  tip:'내가 본 것에 맞춰 바뀌어요',tipGo:'직접 고르기',tipOk:'알겠어요',
  kpop:'K팝',music:'음악',drama:'영화 · 드라마',fun:'예능 · 일상',react:'리액션',sport:'스포츠',beauty:'패션 · 뷰티',food:'먹방 · 요리',nature:'반려동물 · 자연',asmr:'ASMR',anime:'애니 · 웹툰',game:'게임',travel:'여행',tech:'테크',hobby:'취미 · 만들기',study:'공부 · AI',money:'투자 · 경제'
};
const MORE={};
export const keys=Object.keys(KO);
export const FW=(k,v={})=>(MORE[globalThis.Lang?.now]?.[k]??KO[k]??k).replace(/\{(\w+)\}/g,(_,x)=>v[x]??'');
