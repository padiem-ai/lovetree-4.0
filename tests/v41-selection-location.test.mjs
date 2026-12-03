import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSelectionRoute, memberStartupView, ownerSelectionRoute, accountPosition,
  rememberAccountPosition, resolveAccountPosition,
  stashPendingOwnerRoute, pendingOwnerRoute, takePendingOwnerRoute, selectionStorageKeys,
  isPublicSelectionRoute, isVisitSelectionRoute, visitSelectionRoute, visitEntryRoute
} from '../public/v41/selection-location.mjs';
import {shouldLoadMemberRecords} from '../public/v41/member-entry.mjs';

const storage = () => {
  const values = new Map();
  return {
    getItem:key=>values.has(key)?values.get(key):null,
    setItem:(key,value)=>values.set(key,String(value)),
    removeItem:key=>values.delete(key),
    dump:()=>Object.fromEntries(values)
  };
};
const trees = [
  {id:'tree A',moments:[{id:'root-a',parentId:null},{id:'next-a',parentId:'root-a'}]},
  {id:'tree-b',moments:[{id:'root-b',parentId:null}]}
];

test('owner routes keep view/tree/moment while public routes stay a separate scope',()=>{
  const hash=ownerSelectionRoute({view:'board',treeId:'tree A',momentId:'next-a'});
  assert.equal(hash,'#my/board?tree=tree+A&moment=next-a');
  assert.deepEqual(parseSelectionRoute(hash),{
    scope:'owner',view:'board',treeId:'tree A',momentId:'next-a',explicit:true
  });
  assert.equal(parseSelectionRoute('#share/public-token/book').scope,'public');
  assert.deepEqual(parseSelectionRoute('#book'),{
    scope:'screen',view:'book',treeId:null,momentId:null,explicit:true
  });
  assert.equal(parseSelectionRoute('#unknown').explicit,false);
});

test('#map은 지도 별칭이다 — #network와 같은 화면을 가리킨다',()=>{
  assert.deepEqual(parseSelectionRoute('#map'),{
    scope:'screen',view:'network',treeId:null,momentId:null,explicit:true
  });
  assert.deepEqual(parseSelectionRoute('#network'),{
    scope:'screen',view:'network',treeId:null,momentId:null,explicit:true
  });
  const saved={view:'book',treeId:'tree-a',momentId:'m1'};
  assert.equal(memberStartupView(parseSelectionRoute('#map'),null,saved),'network');
  assert.equal(memberStartupView(parseSelectionRoute('#network'),null,saved),'network');
});

test('owner address loads account records but public address never opens private records',()=>{
  const cookie='__Host-lovetree-shared=1';
  assert.equal(shouldLoadMemberRecords('','','#my/book?tree=a&moment=b'),true);
  assert.equal(shouldLoadMemberRecords('?account=1','','#home'),true);
  assert.equal(shouldLoadMemberRecords('',cookie,'#home'),true);
  assert.equal(shouldLoadMemberRecords('?account=1',cookie,'#share/token/book'),false);
  assert.equal(shouldLoadMemberRecords('?account=1',cookie,'#visit/token/book'),false);
});

test('visit routes reuse share validation and keep a safe public view',()=>{
  for (const view of ['shelf','tree','book','board','network']) {
    assert.deepEqual(parseSelectionRoute(`#visit/public-token/${view}`),{
      scope:'public',kind:'visit',shareId:'public-token',view,explicit:true
    });
  }
  // #1443 3단계(11-27 결정 6): 보기가 없는 방문 주소는 주인이 정한 첫 보기로 연다 — 빈 값을 넘긴다.
  assert.equal(parseSelectionRoute('#visit/public-token').view,'');
  assert.equal(parseSelectionRoute('#visit/public-token?moment=m1').view,'');
  assert.equal(visitEntryRoute('public-token'),'#visit/public-token');
  assert.equal(visitEntryRoute('public-token',{view:'tree',momentId:'m 1'}),'#visit/public-token/tree?moment=m%201');
  assert.equal(visitEntryRoute('public-token',{view:'network'}),'#visit/public-token/map');
  assert.equal(visitEntryRoute('public-token',{view:'home'}),'#visit/public-token');
  assert.equal(visitEntryRoute(''),'');
  assert.equal(parseSelectionRoute('#visit/public-token/map').view,'network');
  assert.equal(visitSelectionRoute('public-token','network'),'#visit/public-token/map');
  for (const view of ['unknown','home','graph']) {
    assert.equal(parseSelectionRoute(`#visit/public-token/${view}`).view,'book');
  }
  for (const id of ['', 'bad\u0000id', 'x'.repeat(257)]) {
    assert.equal(parseSelectionRoute(`#visit/${id}/board`).shareId,null);
  }
  assert.deepEqual(parseSelectionRoute('#share/public-token/book'),{
    scope:'public',shareId:'public-token',view:'book',explicit:true
  });
  assert.equal(isPublicSelectionRoute('#visit/public-token/book'),true);
  assert.equal(isVisitSelectionRoute('#visit/public-token/book'),true);
  assert.equal(isVisitSelectionRoute('#share/public-token/book'),false);
});

test('account positions are isolated and contain pointers only',()=>{
  const local=storage();
  rememberAccountPosition(local,'member-A',{treeId:'tree A',momentId:'next-a',view:'book',note:'must not persist'});
  rememberAccountPosition(local,'member-B',{treeId:'tree-b',momentId:'root-b',view:'network'});
  assert.deepEqual(accountPosition(local,'member-A'),{treeId:'tree A',momentId:'next-a',view:'book'});
  assert.deepEqual(accountPosition(local,'member-B'),{treeId:'tree-b',momentId:'root-b',view:'network'});
  assert.equal(accountPosition(local,'member-C'),null);
  const serial=local.dump()[selectionStorageKeys.position];
  assert.doesNotMatch(serial,/must not persist|note|token|secret/);
});

test('missing or unauthorized ids fall back without exposing another account selection',()=>{
  assert.deepEqual(resolveAccountPosition(trees,
    {treeId:'not-visible',momentId:'foreign',view:'book'},
    {treeId:'tree-b',momentId:'root-b',view:'network'}),{
      position:{treeId:'tree-b',momentId:'root-b',view:'book'},
      treeMissing:true,momentMissing:false
    });
  assert.deepEqual(resolveAccountPosition(trees,
    {treeId:'tree A',momentId:'deleted',view:'board'}),{
      position:{treeId:'tree A',momentId:'root-a',view:'board'},
      treeMissing:false,momentMissing:true
    });
});

test('pending owner route is one-time and rejects public routes',()=>{
  const session=storage();
  assert.equal(stashPendingOwnerRoute(session,'#share/token/book'),false);
  assert.equal(stashPendingOwnerRoute(session,'#my/book?tree=tree-b&moment=root-b'),true);
  assert.equal(pendingOwnerRoute(session).treeId,'tree-b');
  assert.equal(pendingOwnerRoute(session).treeId,'tree-b');
  assert.equal(takePendingOwnerRoute(session).treeId,'tree-b');
  assert.equal(takePendingOwnerRoute(session),null);
});

test('bare domain starts at home without losing explicit or pending routes',()=>{
 const saved={view:'book',treeId:'tree-a',momentId:'m1'};
 assert.equal(memberStartupView(parseSelectionRoute(''),null,saved),'home');
 assert.equal(memberStartupView(parseSelectionRoute('#home'),null,saved),'home');
 assert.equal(memberStartupView(parseSelectionRoute('#board'),null,saved),'board');
 const owner=parseSelectionRoute('#my/network?tree=tree-a&moment=m1');
 assert.equal(memberStartupView(owner,null,saved),'network');
 assert.equal(memberStartupView(parseSelectionRoute(''),owner,saved),'network');
});
