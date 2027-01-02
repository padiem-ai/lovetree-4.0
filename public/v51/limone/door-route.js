// 주소로 바로 연 방·트리, 로그인 복귀와 공유는 예전대로 모든 보기가 등록된 뒤 시작한다.
function direct(){
 try{
  const query=new URLSearchParams(location.search);
  query.delete('lang');
  query.delete('lab');
  return window===top&&['/','/door'].includes(LT.here().split('?')[0])&&!query.size&&!location.hash&&
   !sessionStorage.getItem('lt5.next')&&readLocal('shortsAt')!=='first'
 }catch{return false}
}
export const firstVisit=direct();
// 다른 주소는 첫 줄의 자료를 기다리지 않는다. 실행과 오류 처리는 main.js와 같은 약속을 쓴다.
export const opening=firstVisit?null:import('./door.js');
opening?.catch(()=>{});
