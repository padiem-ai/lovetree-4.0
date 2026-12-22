import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { workspaceModel } from '../public/v41/workspace-model.mjs';
import { withImportSource, validateState } from '../public/v41/domain.mjs';
import { createBootRuntime } from '../public/v41/shell/boot-runtime.mjs';
import vm from 'node:vm';
import { MSG } from '../public/v41/frame-messages.mjs';
import fs from 'node:fs';

const time = '2026-10-31T00:00:00Z';
const moment = (id, parentId, links = []) => ({id, parentId, links, title:id,
  note:'기록 본문', relation:parentId ? '이어진 이유' : '', emotion:'설렘', date:'2026-10-31', url:'', createdAt:time});
const document = () => ({revision:7,state:{version:1,trees:[{id:'tree1',title:'기억',subject:'대상',coverMomentId:'a',
  createdAt:time,updatedAt:time,moments:[moment('root',null),moment('a','root',['b']),
  moment('b','root',['a']),moment('c','root')]}]}});
test('all children and related connections survive without being confused',()=>{
  const input=document(), before=structuredClone(input), result=workspaceModel(input,{treeId:'tree1',momentId:'c'});
  assert.equal(result.trees[0].edges.filter(e=>e.kind==='parent').length,3);
  assert.equal(result.trees[0].edges.filter(e=>e.kind==='related').length,1);
  assert.deepEqual(result.selection,{treeId:'tree1',momentId:'c'});
  assert.equal(result.revision,7);assert.deepEqual(input,before);
  assert.deepEqual(result.trees[0].moments,input.state.trees[0].moments);
  assert.equal(result.trees[0].subject,'대상');assert.equal(result.trees[0].coverMomentId,'a');
});
test('백업 파일로 내보낸 네 트리의 열 화면을 파일 가져오기에서 그대로 읽는다', async () => {
  const { state } = document();
  const views = ['tree', 'board', 'book', 'network'];
  state.trees = views.map(openView => ({ ...state.trees[0], id: 'tree-' + openView, openView }));
  const runtime = { member: { state: () => state } };
  createBootRuntime(runtime);
  let downloaded;
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  try {
    globalThis.document = { createElement: () => ({ click() { downloaded = resolveObjectURL(this.href); } }) };
    await runtime.backup();
  } finally {
    if (original) Object.defineProperty(globalThis, 'document', original);
    else delete globalThis.document;
  }
  const imported = workspaceModel({ revision: 0, state: JSON.parse(await downloaded.text()) });
  assert.deepEqual(imported.trees.map(tree => [tree.id, tree.openView]), views.map(view => ['tree-' + view, view]));
});

test('empty account stays empty; stale selection falls back to root',()=>{
  assert.deepEqual(workspaceModel({revision:0,state:{version:1,trees:[]}}).selection,{treeId:null,momentId:null});
  assert.equal(workspaceModel(document(),{momentId:'missing'}).selection.momentId,'root');
});
test('invalid revision or dangling parent is rejected',()=>{
  assert.throws(()=>workspaceModel({...document(),revision:-1}));
  const input=document();input.state.trees[0].moments[1].parentId='missing';
  assert.throws(()=>workspaceModel(input));
});
test('300 moments and multiple trees preserve all parents and selection',()=>{
  const input=document();
  input.state.trees[0].moments=[moment('root',null),...Array.from({length:299},(_,i)=>moment('n'+i,'root'))];input.state.trees[0].coverMomentId='';
  input.state.trees.push({...input.state.trees[0],id:'tree2',moments:[moment('second',null)]});
  const output=workspaceModel(input,{treeId:'tree1',momentId:'n298'});
  assert.equal(output.trees[0].moments.length,300);
  assert.equal(output.trees[0].edges.length,299);
  assert.equal(output.selection.momentId,'n298');
  assert.equal(workspaceModel(input,{treeId:'tree2'}).selection.momentId,'second');
});
test('shelf management uses real metadata and removes unsupported fixed classifications',()=>{
  // 2026-11-09 #231 후속: 스타일·스크립트는 views/shelf/로 나눴다(마크업+옮긴 파일을 함께 본다).
  const shelf=[
    fs.readFileSync(new URL('../public/v41/views/track32-bookshelf.html',import.meta.url),'utf8'),
    fs.readFileSync(new URL('../public/v41/views/shelf/shelf.js',import.meta.url),'utf8'),
    fs.readFileSync(new URL('../public/v41/views/shelf/shelf.css',import.meta.url),'utf8'),
    fs.readFileSync(new URL('../public/v41/views/shelf/shelf-reader.js',import.meta.url),'utf8'),
    fs.readFileSync(new URL('../public/v41/views/shelf/shelf-model.mjs',import.meta.url),'utf8')
  ].join('\n');
  // #231 1.5단계 ⑥: 안쪽 화면은 views/ 한 벌만 있다.
  assert.equal(fs.existsSync(new URL('../public/v41/design/views/track32-bookshelf.html',import.meta.url)),false);
  const navigation=fs.readFileSync(new URL('../public/v41/view-navigation.js',import.meta.url),'utf8');
  // #231 1-B③-2: 책 정보 관리(editTree·tree-manager)는 shell/panels.mjs로 옮겼다. 두 파일을 함께 본다.
  const shell=fs.readFileSync(new URL('../public/v41/shell.mjs',import.meta.url),'utf8')+fs.readFileSync(new URL('../public/v41/shell/panels.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(shelf,/data-filter="(?:kpop|actor|series)"/);
  assert.doesNotMatch(shelf,/categoryLabel\(/);
    // #212: 카드 정보 줄은 '순간 N개 · 마지막 YYYY-MM-DD'로 바뀌었지만, 책 값은 계속 실제 tree 메타데이터에서 온다(고정 분류 없음).
  // 2026-11-09: 책 값 계산은 shelf-model.mjs의 shelfBook이 맡는다(같은 출처를 그대로 본다).
  assert.match(shelf,/subject: tree\.subject \|\| ''/);assert.match(shelf,/book\.lastDate/);assert.match(shelf,/coverMedia/);assert.match(shelf,/tree\.coverMomentId/);
});

test('view runtime uses imported text only, keeps every edge, and does not persist',()=>{
  const input=document();input.state.trees[0].moments[0].title='<b>원문 그대로</b>';input.state.trees[0].moments[0].importedFrom='bookmark';
  const model=workspaceModel(input), context={tree:model.trees[0],momentId:'root'},sent=[];
  const scope={parent:{LT41:context,postMessage:value=>sent.push(value)},window:{},location:{origin:'https://example.test'},LT41_MSG:MSG};
  vm.runInNewContext(fs.readFileSync(new URL('../public/v41/runtime.js',import.meta.url),'utf8'),scope);
  const data=scope.window.LTDEMO;
  assert.equal(data.moments.length,4);assert.equal(data.edges.length,4);
  assert.equal(data.moments[0].title,'<b>원문 그대로</b>');
  assert.equal(data.moments[0].importedFrom,'bookmark','책 화면이 가져온 출처를 받는다(#1759)');
  assert.ok(data.moments.every(m=>m.type==='memo'&&m.image===''));
  data.select('c');assert.equal(context.momentId,'c');assert.equal(sent.length,1);
  data.select('missing');assert.equal(context.momentId,'c');
});

test('#1759 백업 가져오기 출처는 새 순간에만 붙고 이미 있는 출처는 남긴다', () => {
 const state={version:1,trees:[{id:'t1',moments:[{id:'m1',title:'가져온 순간',importedFrom:'bookmark'},{id:'m2',title:'그냥 순간'}]}]};
 const tagged=withImportSource(state,'backup');
 assert.equal(tagged.trees[0].moments[0].importedFrom,'bookmark','이미 붙은 출처를 덮어쓰지 않는다');
 assert.equal(tagged.trees[0].moments[1].importedFrom,'backup');
 assert.equal(state.trees[0].moments[1].importedFrom,undefined,'원본은 바뀌지 않는다');
 assert.equal(withImportSource(state,'other'),state,'허용 밖 출처는 무시한다');
});

// #1871: 세션이 이미 검증한 기록은 다시 검증하지 않고, 관련 간선은 방향과 상관없이 한 쌍만 남는다.
test('#1871 모델: validated 표시가 있으면 다시 검증하지 않고 같은 모양으로 투영한다', () => {
  const input = document();
  input.state = validateState(input.state);
  const checked = workspaceModel(input, {treeId:'tree1'});
  const trusted = workspaceModel(input, {treeId:'tree1'}, {validated:true});
  assert.deepEqual(trusted, checked);
  // 밖에서 온 기록은 기본값대로 검증한다 — 어긋난 기록은 거절된다.
  const broken = document();
  broken.state.trees[0].moments[1].parentId = 'nowhere';
  assert.throws(() => workspaceModel(broken), /연결된 순간|시작 순간/);
  assert.doesNotThrow(() => workspaceModel(broken, {}, {validated:true}), '검증은 부른 쪽 몫이라는 표시를 믿는다');
});

test('#1871 모델: 서로를 가리키는 관련 연결은 한 쌍으로, 순서는 처음 나온 대로 남는다', () => {
  const result = workspaceModel(document());
  assert.deepEqual(result.trees[0].edges.filter(e => e.kind === 'related'), [{kind:'related', from:'a', to:'b'}]);
  const many = document();
  many.state.trees[0].moments = [moment('root', null, ['a', 'b']), moment('a', 'root', ['root', 'b']), moment('b', 'root', ['a'])];
  const related = workspaceModel(many).trees[0].edges.filter(e => e.kind === 'related').map(e => `${e.from}>${e.to}`);
  assert.deepEqual(related, ['root>a', 'root>b', 'a>b']);
});
