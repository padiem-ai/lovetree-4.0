// 체험 화면(near.js)의 말. 지금은 한국어 표뿐이다. 다른 언어는 표가 생기면 여기 MORE 에 더한다.
const KO={
  tabs:'체험',
  t0:'다가가기',s0:'가장 가까운 자리에서 봐요. 멤버를 바꿔도 노래는 이어져요',
  t1:'따라 하기',s1:'사랑하면 닮고 싶으니까, 그 사람의 몸짓까지 간직해요',
  one:'방송, 직캠, 객석, 안무. 노래는 하나',same:'누구 앞에 있어도 같은 순간',
  seat:'{who} {n} 앞자리로 가기',prev:'앞 공연',next:'다음 공연',
  loud:'소리 켜기',hush:'소리 끄기',all:'모든 공연',go:'입장하기',
  dance:'여러 명도, 캐릭터도, 무대도 내 마음대로',danceSay:'들어 있는 예시 춤을 돌려 보고 따라 해요',danceGo:'춤추러 가기',danceIn:'춤추러 들어가기'
};
const MORE={};
export const keys=Object.keys(KO);
export const NW=(k,v={})=>(MORE[globalThis.Lang?.now]?.[k]??KO[k]??k).replace(/\{(\w+)\}/g,(_,x)=>v[x]??'');
