import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSession} from '../public/v41/member-session.mjs';
const fields={subject:'Star',title:'Root',note:'',date:'2026-10-31',emotion:'설렘',url:''};
test('deleted tree is kept in trash and can be restored',async()=>{
 const api={get:async()=>({ok:true,revision:0,state:{version:1,trees:[]},subject:'a',writeSubjectBound:true}),put:async()=>({ok:true,revision:1}),logout:async()=>({ok:true})};
 const s=createMemberSession({api,delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage:null});await s.start();
 const root=s.apply('new',fields);const deleted=s.apply('deleteTree',{},root);
 assert.ok(deleted.trashId);assert.equal(s.state().trash[0].title,'Star');
 s.apply('trashRestore',{trashId:deleted.trashId},{});assert.equal(s.state().trees[0].id,root.treeId);assert.equal(s.state().trash.length,0);s.dispose();
});
test('moment restore preserves concurrent changes and falls back to root',async()=>{
 const api={get:async()=>({ok:true,revision:0,state:{version:1,trees:[]},subject:'a',writeSubjectBound:true}),put:async()=>({ok:true,revision:1}),logout:async()=>({ok:true})};
 const s=createMemberSession({api,delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage:null});await s.start();
 const root=s.apply('new',fields), parent=s.apply('add',{...fields,title:'Parent'},root), child=s.apply('add',{...fields,title:'Child'},parent);
 const deleted=s.apply('delete',{},child);s.apply('delete',{},parent);
 s.apply('editTree',{...fields,subject:'Changed'},root);
 s.apply('trashRestore',{trashId:deleted.trashId},{});
 const tree=s.state().trees[0];assert.equal(tree.subject,'Changed');assert.equal(tree.moments.find(m=>m.id===child.momentId).parentId,root.momentId);s.dispose();
});
test('oversized UTF-8 trash deletion is rejected without mutation',async()=>{
 const api={get:async()=>({ok:true,revision:0,state:{version:1,trees:[]},subject:'a',writeSubjectBound:true}),put:async()=>({ok:true,revision:1}),logout:async()=>({ok:true})};
 const first=createMemberSession({api,delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage:null});await first.start();
 const root=first.apply('new',fields),tree=first.state().trees[0];first.dispose();
 const trash=[{id:'large',kind:'tree',deletedAt:new Date().toISOString(),title:'old',tree,index:0,padding:'가'.repeat(5592200)}];
 api.get=async()=>({ok:true,revision:0,state:{version:1,trees:[tree],trash},subject:'a',writeSubjectBound:true});
 const s=createMemberSession({api,delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage:null});await s.start();
 const before=s.state();assert.throws(()=>s.apply('deleteTree',{},root),/휴지통/);assert.deepEqual(s.state(),before);s.dispose();
});
test('root restoration preserves later edits and restores unchanged children',async()=>{
 const api={get:async()=>({ok:true,revision:0,state:{version:1,trees:[]},subject:'a',writeSubjectBound:true}),put:async()=>({ok:true,revision:1}),logout:async()=>({ok:true})};
 const s=createMemberSession({api,delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage:null});await s.start();
 const root=s.apply('new',fields),a=s.apply('add',{...fields,title:'A'},root),b=s.apply('add',{...fields,title:'B'},root);
 const deleted=s.apply('delete',{},root);s.apply('edit',{...fields,title:'Edited'},b);
 s.apply('trashRestore',{trashId:deleted.trashId},{});
 const t=s.state().trees[0];assert.equal(t.moments.find(m=>m.id===root.momentId).parentId,null);assert.equal(t.moments.find(m=>m.id===a.momentId).parentId,root.momentId);assert.equal(t.moments.find(m=>m.id===b.momentId).title,'Edited');s.dispose();
});
test('restore recovers unchanged links and path membership without overwriting edits',async()=>{
 const api={get:async()=>({ok:true,revision:0,state:{version:1,trees:[]},subject:'a',writeSubjectBound:true}),put:async()=>({ok:true,revision:1}),logout:async()=>({ok:true})};
 const s=createMemberSession({api,delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage:null});await s.start();
 const root=s.apply('new',fields),x=s.apply('add',{...fields,title:'X'},root),y=s.apply('add',{...fields,title:'Y'},root),z=s.apply('add',{...fields,title:'Z'},root);
 s.apply('link',{targetId:y.momentId},x);s.apply('pathCreate',{title:'Path',momentIds:[root.momentId,x.momentId,y.momentId]},root);
 const deleted=s.apply('delete',{},x);s.apply('link',{targetId:z.momentId},y);
 s.apply('trashRestore',{trashId:deleted.trashId},{});
 const t=s.state().trees[0];assert.deepEqual(t.paths[0].momentIds,[root.momentId,x.momentId,y.momentId]);assert.ok(t.moments.find(m=>m.id===y.momentId).links.includes(z.momentId));s.dispose();
});
test('deleted moment restores its relations',async()=>{
 const api={get:async()=>({ok:true,revision:0,state:{version:1,trees:[]},subject:'a',writeSubjectBound:true}),put:async()=>({ok:true,revision:1}),logout:async()=>({ok:true})};
 const s=createMemberSession({api,delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage:null});await s.start();
 const root=s.apply('new',fields), child=s.apply('add',{...fields,title:'Child',relation:'reason'},root);
 const before=s.state().trees[0], deleted=s.apply('delete',{},child);
 assert.ok(deleted.trashId);assert.equal(s.state().trash[0].title,'Child');
 s.apply('trashRestore',{trashId:deleted.trashId},{});
 assert.deepEqual(s.state().trees[0].moments,before.moments);s.dispose();
});
