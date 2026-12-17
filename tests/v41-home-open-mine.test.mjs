// #379 결함 회귀: 내 카드 클릭은 그 카드의 '트리·순간'을 그대로 들고 셸에 열려야 한다.
// 셸의 lt41-open-book 가 트리 전환 + 순간 선택 + 기억책 열기를 한 번에 처리한다
// (public/v41/shell/messages.mjs) — 예전 방식은 lt41-select(현재 트리 안에서만 통한다)
// + lt41-navigate 라서 다른 트리 카드가 무시되고 엉뚱한 순간이 열렸다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHomeActions} from '../v41/home-actions.js';

const tree=(id, momentIds, extra={}) => ({id, title:`트리 ${id}`, moments:momentIds.map(id=>({id})), ...extra});
const harness=(trees, extra={}) => {
  const sent=[];
  const actions=createHomeActions({getContext:()=>trees?{source:'server',member:'in',tree:null,trees}:null,send:m=>sent.push(m),gallery:true,...extra}).actions;
  return {sent, actions};
};
const openBookMessages=sent=>sent.filter(m=>m.type==='lt41-open-book');

test('다른 트리 내 순간 카드는 실 트리와 순간을 싣고 바로 기억책을 연다', () => {
  const {sent, actions}=harness([tree('tree-a',['m-a1']),tree('tree-b',['m-b1'])]);
  actions.openMine('tree-b','m-b1');
  assert.deepEqual(sent,[{type:'lt41-open-book',treeId:'tree-b',id:'m-b1'}]);
});

test('같은 트리 내 순간 카드도 트리·순간을 그대로 싣는다', () => {
  const {sent, actions}=harness([tree('tree-a',['m-a1','m-a2'])]);
  actions.openMine('tree-a','m-a2');
  assert.deepEqual(sent,[{type:'lt41-open-book',treeId:'tree-a',id:'m-a2'}]);
});

test('모아둔 순간(비어 있는 트리 처럼 보이지 않게 숨긴 inbox 트리)도 그대로 싣는다', () => {
  const {sent, actions}=harness([tree('tree-inbox',['m-i1'],{inbox:true})]);
  actions.openMine('tree-inbox','m-i1');
  assert.deepEqual(sent,[{type:'lt41-open-book',treeId:'tree-inbox',id:'m-i1'}]);
});

test('카드 그물이 합성 래퍼 treeId 여도 실제 트리·순간으로 풀어 보낸다', () => {
  const {sent, actions}=harness([tree('tree-a',['m-a1'])]);
  actions.openMine('home-cards','m-a1');
  assert.deepEqual(sent,[{type:'lt41-open-book',treeId:'tree-a',id:'m-a1'}]);
});

test('내 순간이 아니면 아무것도 보내지 않는다(없는 순간·빈 값)', () => {
  const {sent, actions}=harness([tree('tree-a',['m-a1'])]);
  actions.openMine('tree-a','ghost');
  actions.openMine(null,null);
  assert.deepEqual(sent,[]);
});

test('대화창의 기억책 버튼도 갤러리 내 순간이면 같은 메시지로 연다', () => {
  const {sent, actions}=harness([tree('tree-a',['m-a1'])]);
  actions.openBook('tree-a','m-a1');
  assert.deepEqual(sent,[{type:'lt41-open-book',treeId:'tree-a',id:'m-a1'}]);
});

test('셸 컨텍스트가 없으면 안전한 no-op 다', () => {
  const {sent, actions}=harness(undefined);
  actions.openMine('tree-a','m-a1');
  assert.deepEqual(sent,[]);
  assert.ok(openBookMessages(sent).length===0);
});

// #1375 1단계: 첫 화면의 보기 틀. 기본 보기(궤도)와 끼워 넣은 가짜 보기가 같은 입력·같은 공용 동작으로 돈다.
const {registerHomeViews,createHomeView,homeViewNames,homeViewContext,homeViewActions,HOME_SCREEN,HOME_DEFAULT_VIEW}=await import('../v41/home-views.mjs');
const {registerView}=await import('../public/v41/views/view-registry.mjs');

test('#1375 첫 화면 보기: 기본은 지금 보기(궤도)이고, 가짜 보기를 끼워도 열기·담기·순간 추가·뒤로 가기가 같은 길로 나간다', () => {
  const mounts=[];
  // 화면에 그리는 일만 다르고 약속은 같은 두 보기. 진짜 궤도는 화면 시험이 본다.
  const drawing=label=>(ctx,scope)=>{
   mounts.push(label);
   scope.track(()=>mounts.push(label+':released'));
   const first=ctx.data.moments[0];
   ctx.actions.open(first);ctx.actions.collect();ctx.actions.add(first);ctx.actions.add();ctx.actions.back();
   ctx.actions.open({source:'public',shareId:'s1'});
   return {requests:{motion:paused=>mounts.push(label+':motion:'+paused)}};
  };
  registerHomeViews({orbit:drawing('orbit')});
  registerView(HOME_SCREEN,'probe',()=>{let handle=null;return {mount(ctx,scope){handle=drawing('probe')(ctx,scope);},layout(){},move(){},get requests(){return handle?.requests;},destroy(){handle=null;}};});
  assert.deepEqual(homeViewNames(),['orbit','probe']);
  assert.equal(createHomeView().name,HOME_DEFAULT_VIEW);
  assert.equal(createHomeView('ghost').name,HOME_DEFAULT_VIEW);
  for(const name of homeViewNames()){
   mounts.length=0;
   const {sent,actions}=harness([tree('tree-a',['m-a1'])]);
   const shared=[];let backs=0;
   const cards=[{id:'m-a1',treeId:'tree-a'}];
   const ctx=homeViewContext({host:{},trees:[{id:'home-cards',moments:cards}],moments:cards,cardsKind:'mine',signedIn:true,
    actions:homeViewActions({actions,history:{},openShared:card=>shared.push(card.shareId),back:()=>{backs+=1;}})});
   assert.deepEqual(Object.keys(ctx.data),['moments','trees','examples','momentList','recent','cardsKind','signedIn','readOnly']);
   const view=createHomeView(name);
   view.mount(ctx);
   view.request('motion',true);
   view.layout();view.move('next');
   view.destroy();view.destroy();
   assert.deepEqual(sent,[
    {type:'lt41-open-book',treeId:'tree-a',id:'m-a1'},
    {type:'lt41-write',mode:'new'},
    {type:'lt41-write',mode:'add',treeId:'tree-a',momentId:'m-a1'},
    {type:'lt41-write',mode:'add'}
   ],name+' 보기의 공용 동작');
   assert.deepEqual(shared,['s1']);
   assert.equal(backs,1);
   assert.deepEqual(mounts,[name,name+':motion:true',name+':released']);
  }
});
