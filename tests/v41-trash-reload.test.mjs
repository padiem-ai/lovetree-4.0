import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSession} from '../public/v41/member-session.mjs';
test('trash survives a saved workspace reload',async()=>{
 let state={version:1,trees:[]},revision=0;
 const api={get:async()=>({ok:true,revision,state:structuredClone(state),subject:'a',writeSubjectBound:true}),put:async body=>{state=structuredClone(body.state);return {ok:true,revision:++revision}},logout:async()=>({ok:true})};
 const make=()=>createMemberSession({api,delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage:null});
 const s=make();await s.start();const root=s.apply('new',{subject:'Star',title:'Root',note:'',date:'2026-10-31',emotion:'설렘',url:''});const {trashId}=s.apply('deleteTree',{},root);await s.act('retry');s.dispose();
 const reloaded=make();await reloaded.start();assert.equal(reloaded.state().trash?.[0]?.id,trashId);reloaded.dispose();
});
