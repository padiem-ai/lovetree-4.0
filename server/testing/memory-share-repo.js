import { SHARE_LIST_PAGE_SIZE, decodeShareListCursor, encodeShareListCursor } from '../share-list-pagination.js';
import { storedTreeIds } from '../workspace-stored.js';
import { isHiddenShare } from '../hidden-share.js';
import { hiddenStatusForTrees } from '../hidden-moments.js';
import { ApiError } from '../errors.js';

// 운영 저장소의 기본 목록 상한(shares-postgres.js list의 LIMIT 50)과 같은 값.
const SHARE_LIST_DEFAULT_LIMIT=50;

export function createMemoryShareRepo({now=Date.UTC(2026,10,1)}={}) {
  const rows=new Map(),previews=new Map();let tick=0;const key=(p,id)=>p+'\0'+id,stamp=()=>new Date(now+(++tick)*1000).toISOString();
  const clone=value=>structuredClone(value);
  const modeOf=value=>value?.mode==='video'?'video':'memo';
  const sameTree = (value, input) => value.productId === input.productId && value.subjectId === input.subjectId && value.treeId === input.treeId;
  async function checkOwnedTree(workspaceRepo, { productId, subjectId, treeId }) {
    const stored = await workspaceRepo.load({ productId, subjectId });
    if (!storedTreeIds(stored?.doc)?.includes(treeId)) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
  }
  function activeShare(input, shareId) {
    const value = rows.get(key(input.productId, shareId));
    return value && sameTree(value, input) && value.status === 'active' ? value : null;
  }
  function checkedVisibility(visibilityRepo, input, expected) {
    const current = visibilityRepo?.publication(input) ?? { visibility: 'public' };
    if (expected && (current.visibility !== expected.visibility || current.version !== expected.version)) return null;
    return current.visibility;
  }
  function insertShare(input){
    const k=key(input.productId,input.shareId);
    if(rows.has(k))return null;
    const value={...input,origin:input.origin||'owner',momentCount:Number(input.momentCount??0),ownerCountryCode:input.ownerCountryCode||'',status:'active',createdAt:stamp(),revokedAt:null,discoverable:false,discoverableAt:null};
    if(value.mode==='video')value.mode='video';
    else delete value.mode;
    rows.set(k,value);return clone(value);
  }
  return {
    async readTreeAccess(input, { workspaceRepo, visibilityRepo, discoverRepo, communityRepo, shareStateRepo }) {
      const { productId, subjectId, treeId } = input;
      const active = () => [...rows.values()].filter(value => sameTree(value, input) && value.status === 'active');
      // 보조 정보를 기다리는 동안 주소가 바뀌면 다시 읽는다. 최종 판정과 복사 사이에는 양보하지 않는다.
      for (let attempt = 0; attempt < 3; attempt++) {
        const candidates = active();
        const [hidden, memo, flags] = await Promise.all([
          hiddenStatusForTrees(communityRepo, { productId, subjectId, treeIds: [treeId] }),
          shareStateRepo?.memoShareIds?.({ productId, subjectId }),
          Promise.all(candidates.map(value => isHiddenShare(communityRepo, value)))
        ]);
        await checkOwnedTree(workspaceRepo, input);
        const current = active();
        if (current.length !== candidates.length || current.some((value, i) => value !== candidates[i])) continue;
        const visibility = visibilityRepo?.isPrivate(productId, subjectId, treeId) ? 'private' : 'public';
        const discover = discoverRepo?.isOn(productId, subjectId, treeId) ?? true;
        const shares = current.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.shareId.localeCompare(a.shareId))
          .map(value => ({ ...clone(value), withMemo: memo?.has(value.shareId) === true }));
        return { visibility, discover, shares, moderationHidden: flags.some(Boolean), hiddenMomentCount: hidden.get(treeId).hiddenMomentCount };
      }
      throw new ApiError(409, 'share_changed', '공유 상태가 바뀌었어요.');
    },
    // #3213: 쓰기 준비 중에는 기존 상태를 유지한다. 마지막 검사부터 반영까지 await 없이 한 번에 끝낸다.
    async changeTreeAccess(input, { workspaceRepo, visibilityRepo, discoverRepo }) {
      const { productId, subjectId, treeId } = input;
      const writes = [];
      async function prepare(repo, change, expected) {
        let commit;
        const result = await repo?.set(change, write => { commit = write; });
        if (result !== expected || typeof commit !== 'function')
          throw new ApiError(503, 'share_unavailable', '공유 상태를 저장하지 못했어요.');
        writes.push(commit);
      }
      if (input.closeLinks === true) {
        await prepare(visibilityRepo, { productId, subjectId, treeId, visibility: 'private' }, 'private');
        await prepare(discoverRepo, { productId, subjectId, treeId, discover: false }, true);
      } else if (input.discover) await prepare(discoverRepo, input, true);
      else await prepare(visibilityRepo, input, 'public');
      await checkOwnedTree(workspaceRepo, input);
      if (input.closeLinks !== true) {
        const reservation = input.discover && !input.shareId && !!input.expectedVisibility;
        const previousVisibility = checkedVisibility(visibilityRepo, input, input.expectedVisibility);
        if (!previousVisibility) return null;
        if (!reservation && (!activeShare(input, input.shareId) || (input.discover && previousVisibility !== 'public'))) return null;
        for (const write of writes) write();
        return { previousVisibility };
      }
      const active = [...rows.values()].filter(value => sameTree(value, input) && value.status === 'active');
      const revokedAt = stamp();
      for (const write of writes) write();
      for (const value of active) { value.status = 'revoked'; value.revokedAt = revokedAt; }
      for (const [hash, preview] of previews) {
        if (sameTree(preview, input) && !preview.consumedAt) previews.delete(hash);
      }
      return { closedLinks: active.length };
    },
    async create(input){return insertShare(input);},
    async createPreview(input, ensure) {
      if (ensure && checkedVisibility(ensure.visibilityRepo, input, ensure.expectedVisibility) !== 'public') return false;
      previews.set(input.tokenHash, clone(input));
      return true;
    },
    async createShareWithPreview(input, { ensure, requiredShareId, workspaceRepo } = {}) {
      if (ensure || requiredShareId) await checkOwnedTree(workspaceRepo, input);
      if (requiredShareId && !activeShare(input, requiredShareId)) return { status: 'changed' };
      if (ensure) {
        const { productId, subjectId, treeId } = input;
        if (checkedVisibility(ensure.visibilityRepo, input, ensure.expectedVisibility) !== 'public') return { status: 'changed' };
        if (ensure.requireDiscover && !ensure.discoverRepo.isOn(productId, subjectId, treeId)) return { status: 'stale' };
      }
      const preview=previews.get(input.tokenHash);
      if(!preview||preview.productId!==input.productId)return {status:'missing'};
      if(preview.subjectId!==input.subjectId)return {status:'forbidden'};
      if(Date.parse(preview.expiresAt)<=(input.now??Date.now()))return {status:'expired'};
      if(preview.treeId!==input.treeId||preview.requestHash!==input.requestHash)return {status:'stale'};
      if(preview.consumedAt){
        if(!preview.resultShareId)return {status:'stale'};
        const value = activeShare(input, preview.resultShareId);
        return value ? {status:'replayed', share:clone(value)} : {status:'stale'};
      }
      if(input.mode==='video' || ensure){
        const existing = [...rows.values()].findLast(value => sameTree(value, input) && value.status === 'active' &&
          (input.mode !== 'video' || modeOf(value) === 'video'));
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
