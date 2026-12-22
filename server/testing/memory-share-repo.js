import { SHARE_LIST_PAGE_SIZE, decodeShareListCursor, encodeShareListCursor } from '../share-list-pagination.js';

// 운영 저장소의 기본 목록 상한(shares-postgres.js list의 LIMIT 50)과 같은 값.
const SHARE_LIST_DEFAULT_LIMIT=50;

export function createMemoryShareRepo({now=Date.UTC(2026,10,1)}={}) {
  const rows=new Map(),previews=new Map();let tick=0;const key=(p,id)=>p+'\0'+id,stamp=()=>new Date(now+(++tick)*1000).toISOString();
  const clone=value=>structuredClone(value);
  const modeOf=value=>value?.mode==='video'?'video':'memo';
  function insertShare(input){
    const k=key(input.productId,input.shareId);
    if(rows.has(k))return null;
    const value={...input,origin:input.origin||'owner',momentCount:Number(input.momentCount??0),ownerCountryCode:input.ownerCountryCode||'',status:'active',createdAt:stamp(),revokedAt:null,discoverable:false,discoverableAt:null};
    if(value.mode==='video')value.mode='video';
    else delete value.mode;
    rows.set(k,value);return clone(value);
  }
  return {
    async create(input){return insertShare(input);},
    async createPreview(input){previews.set(input.tokenHash,clone(input));return true;},
    async createShareWithPreview(input){
      const preview=previews.get(input.tokenHash);
      if(!preview||preview.productId!==input.productId)return {status:'missing'};
      if(preview.subjectId!==input.subjectId)return {status:'forbidden'};
      if(Date.parse(preview.expiresAt)<=(input.now??Date.now()))return {status:'expired'};
      if(preview.treeId!==input.treeId||preview.requestHash!==input.requestHash)return {status:'stale'};
      if(preview.consumedAt){
        if(!preview.resultShareId)return {status:'stale'};
        const value=rows.get(key(input.productId,preview.resultShareId));
        return value?{status:'replayed',share:clone(value)}:{status:'missing'};
      }
      if(input.mode==='video'){
        const existing=[...rows.values()].find(value=>value.productId===input.productId&&value.subjectId===input.subjectId&&value.treeId===input.treeId&&value.status==='active'&&modeOf(value)==='video');
        if(existing){
          preview.consumedAt=new Date(input.now??Date.now()).toISOString();
          preview.resultShareId=existing.shareId;
          return {status:'replayed',share:clone(existing)};
        }
      }
      const share=insertShare(input);
      if(!share)return {status:'collision'};
      preview.consumedAt=new Date(input.now??Date.now()).toISOString();preview.resultShareId=share.shareId;
      return {status:'created',share};
    },
    async prunePreviews(){
      const cutoff=Date.now()-24*60*60*1000;
      for(const [hash,preview] of previews)if(Date.parse(preview.expiresAt)<cutoff)previews.delete(hash);
    },
    async load({productId,shareId}){const value=rows.get(key(productId,shareId));return value?clone(value):null;},
    // 시험·집계용 읽기(#655 2차). 제품의 공유 행 전체.
    async allForProduct({productId}){return [...rows.values()].filter(v=>v.productId===productId).map(clone);},
    // activeOnly: 살아 있는 행만(운영 저장소와 같은 약속, #1916 35번).
    // #1924 57번: 운영 저장소(shares-postgres.js)와 같이 기본 목록은 최신 50개에서 자르고, activeOnly는 자르지 않는다.
    async list({productId,subjectId,activeOnly=false}){const found=[...rows.values()].filter(v=>v.productId===productId&&v.subjectId===subjectId&&(!activeOnly||v.status==='active')).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));return (activeOnly?found:found.slice(0,SHARE_LIST_DEFAULT_LIMIT)).map(clone);},
    async listPage({productId,subjectId,cursor=null}){
      const after=decodeShareListCursor(cursor);
      const sorted=[...rows.values()].filter(value=>value.productId===productId&&value.subjectId===subjectId)
        .sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.shareId.localeCompare(a.shareId));
      const older=after?sorted.filter(value=>Date.parse(value.createdAt)<Date.parse(after.createdAt)||
        (Date.parse(value.createdAt)===Date.parse(after.createdAt)&&value.shareId<after.shareId)):sorted;
      const page=older.slice(0,SHARE_LIST_PAGE_SIZE),tail=page.at(-1);
      return {rows:page.map(clone),nextCursor:older.length>SHARE_LIST_PAGE_SIZE
        ? encodeShareListCursor({createdAt:tail.createdAt,shareId:tail.shareId}):null};
    },
    async setDiscoverable({productId,subjectId,shareId,discoverable}){const value=rows.get(key(productId,shareId));if(!value||value.subjectId!==subjectId||value.status!=='active')return null;value.discoverable=discoverable;value.discoverableAt=discoverable?(value.discoverableAt||stamp()):null;return clone(value);},
    async revoke({productId,subjectId,shareId}){const value=rows.get(key(productId,shareId));if(!value||value.subjectId!==subjectId)return null;if(value.status==='active'){value.status='revoked';value.revokedAt=stamp();}return clone(value);},
    // #538: 저장 성공 뒤 같은 훅으로 순간 수를 갱신한다(주인이 만든 행도 함께).
    async updateMomentCount({productId,subjectId,treeId,momentCount}){let changed=0;for(const value of rows.values())if(value.productId===productId&&value.subjectId===subjectId&&value.treeId===treeId&&value.status==='active'){value.momentCount=momentCount;changed+=1;}return changed;},
    // #2440: 나라 설정을 저장하면 그 회원의 활성 공유 행을 함께 맞춘다(같은 값이면 건드리지 않는다).
    async updateOwnerCountry({productId,subjectId,countryCode}){let changed=0;for(const value of rows.values())if(value.productId===productId&&value.subjectId===subjectId&&value.status==='active'&&(value.ownerCountryCode||'')!==(countryCode||'')){value.ownerCountryCode=countryCode||'';changed+=1;}return changed;},
    // #538: 문서에서 사라진 트리의 공유 행은 즉시 내린다(자동·주인 모두).
    async revokeSharesNotIn({productId,subjectId,treeIds}){const keep=new Set(treeIds);let changed=0;for(const value of rows.values())if(value.productId===productId&&value.subjectId===subjectId&&value.status==='active'&&!keep.has(value.treeId)){value.status='revoked';value.revokedAt=stamp();changed+=1;}return changed;}
  };
}
