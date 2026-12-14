import {createMemberSession} from '../../public/v41/member-session.mjs';
import {createWorkspaceApi} from '../../public/v41/api.mjs';
import {validateState} from '../../public/v41/domain.mjs';
import {createApiHandler} from '../../server/http.js';
import {createMemoryWorkspaceRepo} from '../../server/testing/memory-workspace-repo.js';
import {createWorkspaceService} from '../../server/workspace-service.js';

export const fields={subject:'Star',title:'Root',note:'',date:'2026-10-31',emotion:'설렘',url:''};
export const clock=()=>new Date('2026-12-12T00:00:00.000Z');
export const point=(tree, moment=tree.moments[0])=>({treeId:tree.id,momentId:moment.id});
const deferred=()=>{let finish;const promise=new Promise(resolve=>{finish=resolve;});return {promise,finish};};
export const memoryStorage=()=>{const items=new Map();return {getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,v),removeItem:k=>items.delete(k)};};

export async function workspaceContract(state,{subjectId='a',now=clock}={}) {
 const productId='trash-client', repo=createMemoryWorkspaceRepo();
 state=validateState(state);
 await repo.commit({productId,subjectId,doc:state,expectedRevision:0,clientKey:'seed',requestHash:'seed'});
 const service=createWorkspaceService({repo,productId,now});
 const handle=createApiHandler({service,productId,authenticate:async()=>({productId,subjectId})});
 return {handle,read:()=>repo.load({productId,subjectId})};
}

export async function fixture(t, trees, {deltaWrites=true, trash, failWrite, cacheStorage=null}={}) {
 const {handle,read}=await workspaceContract({version:1,trees,...(trash ? {trash} : {})});
 const writes=[];
 let held;
 const api=createWorkspaceApi({fetchImpl:async(url,init)=>{
  const target=new URL(url,'http://local');
  const method=init.method;
  if(method==='GET')target.searchParams.set('features',deltaWrites?'bound-writes,delta-writes':'bound-writes');
  const body=init.body;
  const result=await handle({method,path:target.pathname,query:target.searchParams,headers:init.headers,body});
  if(method!=='GET'){
   const record={method,body:JSON.parse(body),keepalive:init.keepalive===true,result};
   writes.push(record);
   if(held){const waiting=held;held=null;waiting.arrived.finish(record);await waiting.release.promise;}
   if(failWrite?.(record))throw new TypeError('response lost');
  }
  return new Response(JSON.stringify(result.body),{status:result.status});
 }});
 const open=async options=>{const session=createMemberSession({api,delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage,...options});t.after(()=>session.dispose());await session.start();return session;};
 const session=await open();
 return {session,writes,open,read,hold:()=>{held={arrived:deferred(),release:deferred()};return held;}};
}
