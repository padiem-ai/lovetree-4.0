import { logServerError } from './error-log.js';
// Private product media: canonical identity from the existing PADIEM authenticator.
// Local single-process store; no public URLs, external fetching, or filename paths.
import {createHash, randomUUID} from 'node:crypto';
import {mkdir, readdir, open, readFile, writeFile, link, unlink, rm, rename, lstat} from 'node:fs/promises';
import {join, isAbsolute} from 'node:path';
import {ApiError} from './errors.js';
import {parsePrincipal} from './principal.js';
import {mediaAssetUrl} from '../public/v41/youtube-id.mjs'; // A-11: 올린 사진 주소도 화면과 같은 정본에서 만든다.

// #1960: 서버 묶음(install.sh 가 까는 lovetree-api)에는 public/v41 이 통째로 들어가지 않는다.
// 그래서 크기·보관 한도는 여기 서버 모듈 안에 적고, 화면 정본(public/v41/media-limits.mjs)과
// 같은 바이트인지는 tests/v41-media-size-notice-1960.test.mjs 가 두 벌을 함께 읽어 본다.
export const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
export const IMAGE_LIMIT_BYTES = 4 * 1024 * 1024;
export const MEDIA_QUOTA_BYTES = 100 * 1024 * 1024;
export const MEDIA_MAX_ITEMS = 200;
export const MEDIA_SIZE_MESSAGE = "사진은 4MB, 영상은 8MB 이하만 올릴 수 있어요.";
export const MEDIA_ITEM = /^\/api\/media\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\.(png|jpg|gif|webp|mp4|webm)$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const UUID_PART = UUID.source.slice(1,-1);
const TRASH_ITEM = new RegExp(`^/api/media/trash/(${UUID_PART})$`);
const QUARANTINE = new RegExp(`^(${UUID_PART})\\.(\\d{1,13})\\.(${UUID_PART})\\.trash$`);
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const types = {'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp','video/mp4':'mp4','video/webm':'webm'};
const failure=(s,c,m)=>new ApiError(s,c,m);
// 올릴 때 원래 파일 이름(표시용). 경로·제어 문자를 빼고 길이를 끊는다.
function sanitizeLabel(raw){
 try{
  const decoded=decodeURIComponent(String(raw||''));
  const cleaned=decoded.split(/[\\/]/).pop().replace(/[\x00-\x1f\x7f]/g,'').trim();
  if(!cleaned)return null;
  return cleaned.slice(0,100);
 }catch{return null;}
}
const digest=b=>createHash('sha256').update(b).digest('hex');
const missing=()=>failure(404,'media_not_found',"파일이 없거나 이 계정에서 볼 수 없어요.");
function checkFile(bytes,mime) {
 const b=Buffer.from(bytes),ext=types[mime];
 if(!ext)throw failure(415,'media_type',"PNG·JPEG·GIF·WebP 사진과 MP4·WebM 영상만 올릴 수 있어요.");
 if(!b.length||b.length>(mime.startsWith('image/')?IMAGE_LIMIT_BYTES:MAX_MEDIA_BYTES))throw failure(413,'media_size',MEDIA_SIZE_MESSAGE);
 const ok=ext==='png'?b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
 ext==='jpg'?b[0]===255&&b[1]===216&&b[2]===255:
 ext==='gif'?['GIF87a','GIF89a'].includes(b.subarray(0,6).toString()):
 ext==='webp'?b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP':
 ext==='mp4'?b.subarray(4,8).toString()==='ftyp':
 b.subarray(0,4).equals(Buffer.from([26,69,223,163]));
 if(!ok)throw failure(415,'media_signature',"파일 내용과 형식이 맞지 않아요. 원본 파일을 확인해 주세요.");
 return ext;
}
async function listDirectory(dir){
 try{return await readdir(dir,{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return [];throw error;}
}
async function syncDirectory(dir){
 // Windows does not expose directory handles through fs.open. The API host uses Linux.
 if(process.platform==='win32')return;
 const handle=await open(dir,'r');
 try{await handle.sync();}finally{await handle.close();}
}

export function createPrivateMediaStore({directory,quotaBytes=MEDIA_QUOTA_BYTES,maxItems=MEDIA_MAX_ITEMS,now=Date.now}={}) {
 if(!directory||!isAbsolute(directory))throw Error('Private media requires an absolute directory');
 const queues=new Map();
 const folder=p=>join(directory,digest(p.productId+'\0'+p.subjectId));
 async function serial(key,fn){const before=queues.get(key)||Promise.resolve();let release;const gate=new Promise(r=>release=r);const tail=before.catch(()=>{}).then(()=>gate);queues.set(key,tail);await before.catch(()=>{});try{return await fn(key);}finally{release();if(queues.get(key)===tail)queues.delete(key);}}
 const owned=(p,fn)=>serial(folder(p),fn);
 async function metadata(path){const f=await open(path,'r');try{const b=Buffer.alloc(4096);const {bytesRead}=await f.read(b,0,b.length,0),end=b.subarray(0,bytesRead).indexOf(10);if(end<0)throw Error('invalid asset');const m=JSON.parse(b.subarray(0,end).toString());const stat=await f.stat();if(!UUID.test(m.id)||types[m.mime]!==m.ext||!Number.isSafeInteger(m.size)||m.size<=0||m.size>MAX_MEDIA_BYTES||stat.size!==end+1+m.size)throw Error('invalid asset');return {...m,offset:end+1};}finally{await f.close();}}
 // #1073 B-17: 머리 정보가 틀린 손상 파일 하나가 목록·올리기 전체를 막지 않게 — 손상 항목은 건너뛰고 개수를 센다.
 // 읽는 사이 사라진 파일(ENOENT)은 손상이 아니라 그냥 건너뜀이다.
 async function items(dir){
  const entries=(await listDirectory(dir)).filter(entry=>entry.isFile());
  const names=entries.map(entry=>entry.name);
  const settled=await Promise.allSettled(names.filter(n=>UUID.test(n.replace(/\.asset$/,''))&&n.endsWith('.asset')).map(n=>metadata(join(dir,n))));
  const rows=settled.filter(r=>r.status==='fulfilled').map(r=>r.value);
  const damaged=settled.filter(r=>r.status==='rejected'&&r.reason?.code!=='ENOENT').length;
  const trash=await quarantine(dir,entries);
  return {rows,damaged,trash};}
 const exposed=m=>({id:m.id,name:m.id+'.'+m.ext,mime:m.mime,size:m.size,createdAt:m.createdAt,label:m.label||null});
 async function quarantine(dir,entries){
  const all=entries??await listDirectory(dir);
  return all.flatMap(entry=>{
   const match=entry.isFile()&&QUARANTINE.exec(entry.name);
   return match?[{filename:entry.name,id:match[1],deletedAt:Number(match[2]),trashId:match[3]}]:[];
  });
 }
 const expires=row=>row.deletedAt+RETENTION_MS;
 const receipt=row=>({trashId:row.trashId,deletedAt:new Date(row.deletedAt).toISOString(),expiresAt:new Date(expires(row)).toISOString()});
 async function purgeExpiredIn(dir,rows,at){
  const kept=[];
  let removed=0,failed=0;
  for(const row of rows){
   if(at<expires(row)){kept.push(row);continue;}
   try{await unlink(join(dir,row.filename));removed++;}
   catch(error){if(error.code!=='ENOENT'){failed++;kept.push(row);}}
  }
  if(removed)await syncDirectory(dir);
  return {kept,removed,failed};
 }
 async function usage(dir,{rows,trash}){
  let usedBytes=rows.reduce((n,m)=>n+m.size,0);
  for(const row of trash){
   const path=join(dir,row.filename);
   usedBytes+=await metadata(path).then(m=>m.size,async()=>(await lstat(path)).size);
  }
  return {usedBytes,usedItems:rows.length+trash.length};
 }
 async function changeTrash(p,trashId,restore){
  if(!UUID.test(trashId||''))throw missing();
  return owned(p,async dir=>{
   const row=(await quarantine(dir)).find(item=>item.trashId===trashId);
   if(!row||now()>=expires(row))throw missing();
   const from=join(dir,row.filename);
   if(!restore){await unlink(from);await syncDirectory(dir);return {deleted:true};}
   const m=await metadata(from),to=join(dir,row.id+'.asset');
   if(m.id!==row.id)throw Error('invalid asset identity');
   const exists=await lstat(to).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error;});
   if(exists)throw failure(409,'media_request_conflict',"같은 번호의 파일이 이미 있어요.");
   const bytes=(await readFile(from)).subarray(m.offset);
   if(digest(bytes)!==m.sha256)throw Error('invalid asset checksum');
   if(now()>=expires(row))throw missing();
   await rename(from,to);
   await syncDirectory(dir);
   return {restored:true};
  });
 }
 return {
  // #2528: 무제한 회원(관리자·AI 고객·베타 표시)에게는 보관 개수·용량 한도를 비워 알린다(화면은 이 값을 따른다).
  async list(p,{unlimited=false}={}){return owned(p,async dir=>{const inventory=await items(dir);const {rows,damaged}=inventory;return {items:rows.map(exposed).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),...await usage(dir,inventory),quotaBytes:unlimited?null:quotaBytes,maxItems:unlimited?null:maxItems,...(unlimited?{unlimited:true}:{}),damagedCount:damaged};});},
  async put(p,{id,mime,bytes,label=null,unlimited=false}){if(!UUID.test(id||''))throw failure(400,'media_request_id',"파일 요청 번호가 올바르지 않아요.");const ext=checkFile(bytes,mime),hash=digest(bytes);
   return owned(p,async dir=>{await mkdir(dir,{recursive:true,mode:0o700});const path=join(dir,id+'.asset');let old;try{old=await metadata(path);}catch(e){if(e.code!=='ENOENT')throw e;}
    if(old){if(old.sha256!==hash||old.mime!==mime)throw failure(409,'media_request_conflict',"같은 요청 번호에 다른 파일이 있어요. 파일을 다시 선택해 주세요.");return exposed(old);}
    const inventory=await items(dir);
    inventory.trash=(await purgeExpiredIn(dir,inventory.trash,now())).kept;
    if(inventory.trash.some(row=>row.id===id))throw failure(409,'media_request_conflict',"최근 삭제에 같은 파일이 있어요. 되살리거나 새로 선택해 주세요.");
    if(!unlimited){const {usedItems,usedBytes}=await usage(dir,inventory);if(usedItems>=maxItems||usedBytes+bytes.length>quotaBytes)throw failure(413,'media_quota',"파일 보관 한도에 도달했어요. 최근 삭제에서 파일을 완전히 지우면 공간이 비어요.");}
    const cleanLabel=sanitizeLabel(label);const m={id,mime,ext,size:bytes.length,sha256:hash,createdAt:new Date().toISOString(),...(cleanLabel?{label:cleanLabel}:{})},tmp=join(dir,'.'+randomUUID()+'.tmp');
    try{await writeFile(tmp,Buffer.concat([Buffer.from(JSON.stringify(m)+'\n'),Buffer.from(bytes)]),{flag:'wx',mode:0o600});const f=await open(tmp,'r+');try{await f.sync();}finally{await f.close();}await link(tmp,path);}
    finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
    return exposed(m);
   });
  },
  async get(p,name){const match=MEDIA_ITEM.exec('/api/media/'+name);if(!match)throw missing();return owned(p,async dir=>{const path=join(dir,match[1]+'.asset');let m;try{m=await metadata(path);}catch(e){if(e.code==='ENOENT')throw missing();throw e;}if(m.ext!==match[2])throw missing();const file=await readFile(path),bytes=file.subarray(m.offset);if(digest(bytes)!==m.sha256)throw Error('invalid asset checksum');return {mime:m.mime,bytes};});},
  async removeAccount(p){return owned(p,async dir=>{await rm(dir,{recursive:true,force:true});return {deleted:true};});},
  async remove(p,name){
   const match=MEDIA_ITEM.exec('/api/media/'+name);
   if(!match)throw missing();
   return owned(p,async dir=>{
    const id=match[1],path=join(dir,id+'.asset');
    const prior=(await quarantine(dir)).find(row=>row.id===id);
    if(prior){
     if(now()>=expires(prior)||(await metadata(join(dir,prior.filename))).ext!==match[2])throw missing();
     await syncDirectory(dir);
     return {deleted:true,...receipt(prior)};
    }
    const m=await metadata(path).catch(error=>{if(error.code==='ENOENT')throw missing();throw error;});
    if(m.ext!==match[2]||m.id!==id)throw missing();
    const row={deletedAt:now(),trashId:randomUUID()};
    await rename(path,join(dir,`${id}.${row.deletedAt}.${row.trashId}.trash`));
    await syncDirectory(dir);
    return {deleted:true,...receipt(row)};
   });
  },
  async listTrash(p){
   return owned(p,async dir=>{
    const at=now();
    const rows=(await quarantine(dir)).filter(row=>at<expires(row)).sort((a,b)=>b.deletedAt-a.deletedAt);
    const files=[];
    for(const row of rows){
     const m=await metadata(join(dir,row.filename)).catch(()=>null);
     files.push(m&&m.id===row.id?{...exposed(m),...receipt(row)}:{...receipt(row),damaged:true});
    }
    return {items:files};
   });
  },
  restore:(p,id)=>changeTrash(p,id,true),
  purge:(p,id)=>changeTrash(p,id,false),
  async purgeExpired(){
   const at=now();
   let removed=0,failed=0;
   for(const entry of await listDirectory(directory)){
    if(!entry.isDirectory()||!/^[a-f0-9]{64}$/.test(entry.name))continue;
    await serial(join(directory,entry.name),async dir=>{
     const result=await purgeExpiredIn(dir,await quarantine(dir),at);
     removed+=result.removed;
     failed+=result.failed;
    }).catch(()=>{failed++;});
   }
   return {removed,failed};
  }
 };
}

// The API process owns the directory and all per-owner queues; no external cleaner races them.
export function startMediaTrashCleanup(store,{intervalMs=60 * 60 * 1000,onFailure=()=>console.warn('[lovetree-media] 휴지통 정리 실패; 다음 실행에 다시 시도합니다.')}={}) {
 let running=null;
 function tick(){
  if(!running)running=Promise.resolve().then(()=>store.purgeExpired()).then(result=>{
   if(result.failed)onFailure();
  },onFailure).finally(()=>{running=null;});
  return running;
 }
 const timer=setInterval(tick,intervalMs);
 timer.unref?.();
 void tick();
 return async()=>{clearInterval(timer);await running;};
}
// #2022: 저작권 정리가 끝날 때까지 새 파일 올리기를 막는다(대표 결정 2026-12-03). 기본은 막힘이다.
// 설정 값 하나(LOVETREE_UPLOADS_ENABLED=1)로만 다시 연다 — 서버를 다시 띄우면 값이 바뀌고,
// 운영 설정은 건드리지 않아도 기본값이 막힘이라 운영도 그대로 막힌다.
export const UPLOAD_DISABLED = {status:403,code:'upload_disabled',message:"지금은 파일 올리기를 열지 않았어요."};
export function createMediaHandler({authenticate,productId,store,publicOrigin,additionalPublicOrigins=[],uploadsEnabled=false,unlimited=null}) {
 const origins=new Set();
 try{
  if(!Array.isArray(additionalPublicOrigins))throw Error('invalid origins');
  for(const origin of [publicOrigin,...additionalPublicOrigins]){
   const u=new URL(origin);
   if(u.origin!==origin||u.username||u.password||!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))throw Error('invalid origin');
   origins.add(origin);
  }
 }catch{origins.clear();publicOrigin=null;}
 const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox"};
 return async request=>{
  try{
   const principal=parsePrincipal(await authenticate(request),productId),path=request.path,method=request.method;
   const item=MEDIA_ITEM.exec(path),collection=path==='/api/media',trash=path==='/api/media/trash',trashed=TRASH_ITEM.exec(path);
   if(!collection&&!item&&!trash&&!trashed)throw missing();
   const methods=collection?['GET','POST']:item?['GET','DELETE']:trash?['GET']:['PATCH','DELETE'];
   if(!methods.includes(method))throw failure(405,'method_not_allowed',"이 요청은 지원하지 않아요.");
   if(!store||!publicOrigin)throw failure(503,'media_unavailable',"파일 보관이 아직 준비되지 않았어요.");
   if(method!=='GET'){
    if(!origins.has(request.headers?.origin))throw failure(403,'media_origin',"이 화면에서 다시 요청해 주세요.");
    if(request.headers?.['x-lovetree-subject']!==principal.subjectId)throw failure(401,'account_changed',"계정이 바뀌었어요. 내 기록을 다시 불러와 주세요.");
   }
   let body;
   // 파일 하나의 크기(사진 4MB·영상 8MB)는 요청 크기라 모두에게 그대로다. 개수·보관 용량만 무제한 회원을 건너뛴다.
   const open=unlimited?await unlimited.isUnlimited(principal.subjectId).catch(()=>false):false;
   if(collection&&method==='GET')body=await store.list(principal,{unlimited:open});
   if(collection&&method==='POST'){
    // 새 업로드는 설정이 켜져 있을 때만 받는다. 목록·내려받기·지우기는 그대로 둔다.
    if(uploadsEnabled!==true)throw failure(UPLOAD_DISABLED.status,UPLOAD_DISABLED.code,UPLOAD_DISABLED.message);
    if(request.bodyTooLarge)throw failure(413,'media_size',MEDIA_SIZE_MESSAGE);
    body=await store.put(principal,{id:request.headers?.['x-lovetree-upload-id'],mime:String(request.headers?.['content-type']||'').split(';')[0].toLowerCase(),bytes:request.rawBody||Buffer.alloc(0),label:request.headers?.['x-lovetree-file-name'],unlimited:open});
    body={...body,url:mediaAssetUrl(body.name,request.headers.origin)};
   }
   if(item&&method==='GET'){const asset=await store.get(principal,path.slice(11));return {status:200,headers:{...headers,'content-type':asset.mime},binary:asset.bytes};}
   if(item&&method==='DELETE')body=await store.remove(principal,path.slice(11));
   if(trash)body=await store.listTrash(principal);
   if(trashed)body=await store[method==='PATCH'?'restore':'purge'](principal,trashed[1]);
   return {status:200,headers,body:{...body,subject:principal.subjectId}};
  }catch(e){if(!(e instanceof ApiError)||e.status>=500)logServerError(e,'lovetree-media');return {status:e instanceof ApiError?e.status:503,headers,body:{error:{code:e instanceof ApiError?e.code:'media_unavailable',message:e instanceof ApiError?e.message:"파일 보관에 연결하지 못했어요. 다시 시도해 주세요."}}};}
 };
}

