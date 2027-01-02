import {refreshUnauthorized, memberRefreshAllowed, guardVisitWrite} from './api.mjs';
import {noticeIfWriteRestricted} from './write-restricted.mjs';
const TIMEOUT=8_000;
// 다른 판의 복사 직전 비교용 표식일 뿐이다. 권한과 닫기 결과는 서버가 결정한다.
function markLinkClosure(treeId) {
  try { globalThis.localStorage?.setItem('lt:share-close:'+treeId, Date.now()+':'+Math.random()); } catch {}
}
export function createShareApi({fetchImpl=(...args)=>fetch(...args)}={}) {
  async function call(path,init={},closingTreeId=null) {
    const blocked=guardVisitWrite(path,init);
    if(blocked)return blocked;
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),TIMEOUT);
    try {
      if(closingTreeId)markLinkClosure(closingTreeId);
      const request=()=>fetchImpl(path,{credentials:'same-origin',headers:{accept:'application/json',...(init.body?{'content-type':'application/json'}:{})},...init,signal:controller.signal});let response=await request();if(response.status===401&&!path.startsWith('/api/public/'))response=await refreshUnauthorized({fetchImpl,request,response,signal:controller.signal,canRefresh:memberRefreshAllowed});
      const text=await response.text();let payload=null;try{payload=text?JSON.parse(text):null;}catch{}
      if(!response.ok)noticeIfWriteRestricted(payload?.error?.code,{path});
      return {ok:response.ok,status:response.status,code:payload?.error?.code||null,message:payload?.error?.message||null,...(payload&&typeof payload==='object'?payload:{})};
    } catch(error) {
      return {ok:false,status:0,code:error?.name==='AbortError'?'timeout':'network',message:null};
    } finally {
      clearTimeout(timer);
      if(closingTreeId)markLinkClosure(closingTreeId);
    }
  }
  return {
    preview:input=>call('/api/shares/preview',{method:'POST',body:JSON.stringify(input)}),
    create:input=>call('/api/shares',{method:'POST',body:JSON.stringify(input)}),
    list:cursor=>call('/api/shares'+(cursor?'?cursor='+encodeURIComponent(cursor):'')),
    getTreeDiscover:treeId=>call('/api/trees/'+encodeURIComponent(treeId)+'/discover'),
    setTreeDiscover:(treeId,discover)=>call('/api/trees/'+encodeURIComponent(treeId)+'/discover',{method:'PUT',body:JSON.stringify({discover})}),
    revoke:id=>call('/api/shares/'+encodeURIComponent(id),{method:'DELETE'}),
    read:id=>call('/api/public/shares/'+encodeURIComponent(id)),
    readVisit:id=>call('/api/public/visits/'+encodeURIComponent(id)),
    // #1443 3단계: 방문 화면의 서버 담기 — 담을 내 트리 이름과 저장 번호만(트리 요약 읽기, 순간 내용 없음).
    readSaveTargets:()=>call('/api/workspace?view=summary'),
    readSaveTargetsTree:treeId=>call('/api/workspace?tree='+encodeURIComponent(treeId)),
    readOwnerVisit:handle=>call('/api/public/people/'+encodeURIComponent(String(handle||'').trim().toLowerCase())+'/visit'),
    saveVisitTree:(shareId,input,key)=>call('/api/visits/'+encodeURIComponent(shareId)+'/tree/save',{
      method:'POST',headers:{accept:'application/json','content-type':'application/json',...(typeof key==='string'?{'idempotency-key':key}:{})},body:JSON.stringify(input)
    }),
    saveVisitMoment:(shareId,momentId,input,key)=>call(`/api/visits/${encodeURIComponent(shareId)}/moments/${encodeURIComponent(momentId)}/save`,{
      method:'POST',headers:{accept:'application/json','content-type':'application/json',...(typeof key==='string'?{'idempotency-key':key}:{})},body:JSON.stringify(input)
    }),
    async resolveVisitSource(source) {
      if (!source || typeof source.shareId !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(source.shareId) ||
          typeof source.momentId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(source.momentId)) return {state:'unavailable'};
      const read = await call('/api/public/shares/'+source.shareId);
      if (!read.ok) return {state:[403,404,410,413,422].includes(read.status)?'unavailable':'retry',status:read.status};
      if (!read.tree?.moments?.some(moment=>moment.id===source.momentId)) return {state:'unavailable'};
      return {state:'available',href:'#visit/'+source.shareId+'/tree',momentId:source.momentId};
    },
    // #538: 트리 공개 상태. 비공개는 누구나 무료 — 본인 트리만 바꿀 수 있다(#830).
    async setTreeVisibility(treeId,visibility,{closeLinks=false}={}) {
      // #3213: 직접 고른 나만 보기만 주소까지 닫는다. 옛 서버의 공개 여부 응답만으로는 닫힘을 확정할 수 없다.
      const closing=visibility==='private'&&closeLinks===true;
      const body=JSON.stringify(closing?{visibility,closeLinks:true}:{visibility});
      const answer=await call('/api/trees/'+encodeURIComponent(treeId)+'/visibility',{method:'PUT',body},closing?treeId:null);
      if(closing&&answer.ok&&(answer.treeId!==treeId||answer.visibility!=='private'||answer.discover!==false||
          !Number.isSafeInteger(answer.closedLinks)||answer.closedLinks<0))return {...answer,ok:false,code:'close_links_unconfirmed'};
      return answer;
    },
    getTreeVisibility:treeId=>call('/api/trees/'+encodeURIComponent(treeId)+'/visibility'),
    getTreeAccess:treeId=>call('/api/trees/'+encodeURIComponent(treeId)+'/visibility?active=1')
  };
}
