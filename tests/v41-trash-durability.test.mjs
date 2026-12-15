import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree, createPath, quickAdd, moveMoment, treeFromMoments, organizeMoments, undoOrganize, importTrees, validateState} from '../public/v41/domain.mjs';
import {guardWorkspaceState} from '../public/v41/workspace-guard.mjs';
import {fixture as integration,memoryStorage,point} from './helpers/v41-trash-client.mjs';
const fields={subject:'Star',title:'Root',note:'',date:'2026-10-31',emotion:'설렘',url:''};
const tree=()=>createTree(fields);
const fixture=()=>{const a=tree(),b=tree(),gone=tree(); return {version:1,trees:[a,b],trash:[{id:'deleted',kind:'tree',deletedAt:'2026-12-01T00:00:00.000Z',title:gone.title,index:0,tree:gone}]};};
test('state operations preserve trash',()=>{
 const s=fixture(), [a,b]=s.trees, id=a.moments[0].id;
 const checks=[quickAdd(s,{url:'https://example.com',treeId:a.id}).state,moveMoment(s,a.id,id,b.id).state,treeFromMoments(s,a.id,[id],{subject:'New'}).state,importTrees(s,{version:1,trees:[]})];
 const organized=organizeMoments(s,{mode:'copy',fromTreeId:a.id,momentIds:[id],toTreeIds:[b.id]});
 checks.push(organized.state,undoOrganize(organized.state,organized.record).state);
 for(const result of checks)assert.deepEqual(result.trash,s.trash);
});
test('board save preserves known trash but never uploads it in a full PUT',async t=>{
 const s=fixture(), h=await integration(t,s.trees,{trash:s.trash,deltaWrites:false});
 const tree=h.session.state().trees[0];
 h.session.apply('boardSync',{moments:[{...tree.moments[0],note:'Changed'}]},point(tree));
 assert.equal(await h.session.flushPending(),true);
 assert.equal(h.writes[0].method,'PUT');
 assert.equal(Object.hasOwn(h.writes[0].body.state,'trash'),false);
 assert.deepEqual(h.session.state().trash,s.trash);
 assert.deepEqual((await h.read()).doc.trash,s.trash);
});
test('invalid trash entries are rejected by validation',()=>{
 const s=fixture();
 for(const trash of [null,{},[{id:'x',kind:'tree'}],[{...s.trash[0],index:-1}],[s.trash[0],s.trash[0]]]) assert.throws(()=>validateState({...s,trash}));
});
test('guard rejects malformed trash instead of adopting it',()=>{
 assert.throws(()=>guardWorkspaceState({...fixture(),trash:[{id:'x',kind:'tree'}]}));
});
test('restoring a tree selects it when no trees remain',async t=>{
 const {trash}=fixture(), h=await integration(t,[],{trash});
 const selections=[];
 const session=await h.open({onState:(_state,selection)=>selections.push(selection)});
 const result=await session.apply('trashRestore',{trashId:trash[0].id});
 const root=point(trash[0].tree);
 assert.equal(result.ok,true);
 assert.deepEqual(result.selection,root);
 assert.deepEqual(selections.at(-1),root);
});

test('rehydrating a local draft does not reinstate trash that was purged elsewhere',async t=>{
 const {trash,trees}=fixture(), draftStorage=memoryStorage();
 const h=await integration(t,trees,{trash});
 const draft=await h.open({draftStorage});
 draft.apply('editTree',{...fields,subject:'Draft'},point(trees[0]));
 assert.equal((await h.session.apply('trashPurge',{trashId:trash[0].id})).ok,true);
 // Save the now-stale draft in the regular conflict/pagehide path.
 await draft.act('retry');
 assert.equal(draft.status().phase,'conflict');
 draft.flushOnHide();
 draft.dispose();
 const restored=await h.open({draftStorage});
 assert.equal(restored.status().phase,'conflict');
 assert.equal(restored.state().trees[0].subject,'Draft');
 assert.deepEqual(restored.state().trash,[]);
});

test('force-saving records does not bring the other device’s purged trash back into the client',async t=>{
 const {trash,trees}=fixture();
 const h=await integration(t,trees,{trash});
 const other=await h.open();
 assert.equal((await other.apply('trashPurge',{trashId:trash[0].id})).ok,true);
 h.session.apply('editTree',{...fields,subject:'Modified'},point(trees[0]));
 await h.session.act('retry');
 assert.equal(h.session.status().phase,'conflict');
 assert.equal((await h.session.act('force')).phase,'synced');
 assert.equal(h.session.state().trees[0].subject,'Modified');
 assert.deepEqual((await h.read()).doc.trash,[]);
 assert.deepEqual(h.session.state().trash,[]);
});

test('read-only trash bytes are not counted against the pagehide PUT body',async t=>{
 const {trash,trees}=fixture();
 trash[0].padding='x'.repeat(70000);
 const h=await integration(t,trees,{trash,deltaWrites:false});
 h.session.apply('editTree',{...fields,subject:'Changed'},point(trees[0]));
 assert.equal(h.session.flushOnHide(),true);
 assert.equal(await h.session.flushPending(),true);
 assert.equal(h.writes.length,1);
 assert.equal(h.writes[0].keepalive,true);
 assert.equal(Object.hasOwn(h.writes[0].body.state,'trash'),false);
 assert.deepEqual((await h.read()).doc.trash,trash);
});
test('deleting a path keeps it in server trash and restoring brings it back after reload',async t=>{
 let s={version:1,trees:[createTree(fields)]};
 s=quickAdd(s,{url:'https://example.com/1',treeId:s.trees[0].id}).state;
 s=quickAdd(s,{url:'https://example.com/2',treeId:s.trees[0].id}).state;
 const tree=createPath(s.trees[0],{title:'봄날 길',momentIds:s.trees[0].moments.map(m=>m.id)},fields.date+'T00:00:00.000Z');
 const h=await integration(t,[tree]);
 h.session.apply('pathRemove',{pathId:tree.paths[0].id},point(tree));
 assert.equal(await h.session.flushPending(),true);
 assert.deepEqual(h.session.state().trees[0].paths,[]);
 const entry=(await h.read()).doc.trash.find(item=>item.kind==='path');
 assert.ok(entry,'서버가 지운 길을 최근 삭제에 넣는다');
 assert.deepEqual([entry.pathId,entry.title,entry.path.momentIds],[tree.paths[0].id,'봄날 길',tree.paths[0].momentIds]);
 const reloaded=await h.open();
 assert.deepEqual(reloaded.state().trash.map(item=>item.id),[entry.id],'다시 열어도 휴지통 항목이 남는다');
 assert.equal((await reloaded.apply('trashRestore',{trashId:entry.id})).ok,true);
 assert.deepEqual(reloaded.state().trees[0].paths,tree.paths,'같은 이름·순서로 되살린다');
 assert.deepEqual((await h.read()).doc.trash,[]);
});
