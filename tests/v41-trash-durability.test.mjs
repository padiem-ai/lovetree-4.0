import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree, quickAdd, moveMoment, treeFromMoments, organizeMoments, undoOrganize, importTrees, validateState} from '../public/v41/domain.mjs';
import {createMemberSession} from '../public/v41/member-session.mjs';
import {guardWorkspaceState} from '../public/v41/workspace-guard.mjs';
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
test('board save preserves trash',async()=>{
 const s=fixture(); const api={get:async()=>({ok:true,revision:0,state:s,subject:'a',writeSubjectBound:true}),put:async()=>({ok:true,revision:1})};
 const session=createMemberSession({api,delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage:null}); await session.start();
 const t=session.state().trees[0]; session.apply('boardSync',{moments:t.moments},{treeId:t.id,momentId:t.moments[0].id});
 assert.deepEqual(session.state().trash,s.trash);session.dispose();
});
test('invalid trash entries are rejected by validation',()=>{
 const s=fixture();
 for(const trash of [null,{},[{id:'x',kind:'tree'}],[{...s.trash[0],index:-1}],[s.trash[0],s.trash[0]]]) assert.throws(()=>validateState({...s,trash}));
});
test('guard rejects malformed trash instead of adopting it',()=>{
 assert.throws(()=>guardWorkspaceState({...fixture(),trash:[{id:'x',kind:'tree'}]}));
});
test('restoring a tree selects it when no trees remain',async()=>{
 const api={get:async()=>({ok:true,revision:0,state:{version:1,trees:[]},subject:'a',writeSubjectBound:true}),put:async()=>({ok:true,revision:1})};
 const session=createMemberSession({api,delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage:null});await session.start();
 const root=session.apply('new',fields), deleted=session.apply('deleteTree',{},root);
 const selection=session.apply('trashRestore',{trashId:deleted.trashId},{});
 assert.equal(selection.treeId,root.treeId);assert.equal(selection.momentId,root.momentId);session.dispose();
});
