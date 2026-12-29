'use strict';
// #3063: 목록과 순위가 함께 쓰는 공개 자료 읽기. 이미 있는 공개 목록 길만 부르고, 받은 수를 그대로 쓴다.
//   비공개 · 숨김 · 제재 · 차단은 서버가 빼고 준다. 이 기기에서 방금 가린 것은 Safe 가 한 번 더 뺀다.
const Pool=(()=>{
 const VIDEO=/^[\w-]{11}$/,SHARE=/^[A-Za-z0-9_-]{20,64}$/,KEEP=60000;
 const cut=(v,n)=>String(v||'').trim().slice(0,n),count=v=>Number.isFinite(v)&&v>0?v:0;
 const vid=url=>/(?:[?&]v=|shorts\/|embed\/|live\/|youtu\.be\/)([\w-]{11})(?![\w-])/.exec(String(url||''))?.[1]||'';
 let held=new Map(),owner='',peopleNewest=false;
 async function send(path,method='GET'){
   const ask=()=>fetch(path,{method,credentials:'same-origin',headers:{accept:'application/json'}}),res=await(method==='GET'?ServerApi.patient(ask):ask()),data=await res.json().catch(()=>null);
   if(!res.ok){const e=new Error('pool');e.status=res.status;e.code=data?.error?.code||'';if(method!=='GET')ServerApi.notifySanction(e.code,res.status);throw e}
   // 새 차례(newest)를 아는 서버인지 머리글로 본다. 옛 서버면 이 머리글이 없다.
   if(String(path).includes('/api/community/people'))peopleNewest=res.headers.get('x-lt-people-sort')==='newest';
   ServerApi.learnFaces(data);      // #3213 별명과 함께 온 캐릭터
   return data
 }
 // 같은 물음은 1분 동안 한 번만 보낸다. 실패는 남기지 않는다. 사람이 바뀌거나 가림이 바뀌면 처음부터.
 function ask(path,how=send){
   const who=(Store.nick||'')+' '+Safe.rev;if(who!==owner){owner=who;held=new Map()}
   const had=held.get(path);if(had&&performance.now()-had.at<KEEP)return had.p;
   const p=how(path);held.set(path,{p,at:performance.now()});p.catch(()=>{if(held.get(path)?.p===p)held.delete(path)});return p
 }
 // 스물넷까지 함께 부른다. 트리마다의 순간과 마음 수는 server-api 가 한 물음으로 모으고, 모으지 못하면 여섯씩 묻는다(#3135).
 async function each(rows,fn,size=24){let i=0;await Promise.all(Array.from({length:Math.min(size,rows.length)},async()=>{while(i<rows.length)await fn(rows[i++])}))}
 const live=()=>ServerApi.mode()==='server';
 const synth=key=>{let h=2166136261;for(let i=0;i<String(key).length;i++){h^=String(key).charCodeAt(i);h=Math.imul(h,16777619)}return 'n'+((h>>>0).toString(36).padStart(10,'0').slice(-10))};
 // #791: 공개 순간 목록은 종류를 적지 않는다. 주소가 틱톡이면 틱톡 순간으로 알아본다.
 const kindOf=it=>String(it?.kind||(!VIDEO.test(it?.videoId||'')&&TikTok51.parse(it?.url)?'tiktok':''));
 function moment(it){
   if(!VIDEO.test(it?.videoId||'')){
    const raw=typeof it?.url==='string'?it.url.trim():'',safe=raw&&/^https?:\/\//i.test(raw)&&new URL(raw,'https://lovetree.invalid').pathname.startsWith('/api/media/')===false?raw:'',thumb=typeof it?.thumbnail==='string'&&/^https?:\/\//i.test(it.thumbnail)?it.thumbnail:'';
    return {momentKey:String(it?.id),id:synth(String(it?.id)),kind:kindOf(it)||'text',...(kindOf(it)==='tiktok'?{videoId:TikTok51.parse(safe)?.videoId||''}:{}),url:safe,openUrl:safe,site:(()=>{try{return new URL(safe).hostname.replace(/^www\./,'')}catch{return ''}})(),poster:thumb,start:0,hit:0,end:0,whole:true,out:false,note:cut(it?.note,160),memo:'',shape:'',vertical:kindOf(it)==='tiktok',videoTitle:cut(it?.title,64),comments:0,likes:0,liked:false}
   }
   const s=Number.isInteger(it.startSeconds)?it.startSeconds:null,n=Number.isInteger(it.endSeconds)?it.endSeconds:null,whole=s===null&&n===null,start=whole?0:s??0;
   return {momentKey:String(it.id),id:it.videoId,start,hit:start,end:whole?0:n!==null&&n>start?n:start+60,whole,out:false,note:cut(it.note,160),memo:'',shape:'',vertical:false,videoTitle:cut(it.title,100),comments:0,likes:0,liked:false,at:Date.parse(it.createdAt||'')||0}      // #3063: 담은 때(공개 사본의 createdAt). 옛 서버면 0
 }
 // 공개 순간 → 트리로 묶는다
 function group(items){
   const by=new Map();
   for(const it of Array.isArray(items)?items:[]){
     if(!SHARE.test(it?.shareId||'')||(!VIDEO.test(it?.videoId||'')&&!kindOf(it)))continue;
     if(!by.has(it.shareId))by.set(it.shareId,{key:it.shareId,name:cut(it.treeTitle,64)||T('lovetree'),who:it.owner?.handle||'',characterId:'wave',moments:[]});
     const t=by.get(it.shareId),m=moment(it);if(!t.moments.some(x=>x.momentKey===m.momentKey)&&Safe.shows(t,m))t.moments.push(m)
   }
   return [...by.values()].filter(t=>t.moments.length)
 }
 function tree(c){
   const cover=c?.cover||{},id=VIDEO.test(cover.videoId||'')?cover.videoId:vid(cover.url)||vid((c?.previews?.board?.moments||[])[0]?.url)||(c?.previews?.board?.moments||[]).map(m=>m?.videoId).find(v=>VIDEO.test(v||''))||'';
   // #791 유튜브가 하나도 없고 표지가 틱톡인 트리도 목록에서 빠지지 않게 한다.
   const tik=id?null:TikTok51.parse(cover.url)||(c?.previews?.board?.moments||[]).map(m=>TikTok51.parse(m?.url)).find(Boolean)||(/^https:\/\/[^/]*tiktokcdn/.test(cover.thumbnailUrl||'')?{kind:'tiktok',url:''}:null);
   if(tik&&SHARE.test(c?.shareId||''))return {key:c.shareId,name:cut(c.title||c.subject,64)||T('lovetree'),subject:cut(c.subject,64),who:c.owner?.handle||'',characterId:'wave',count:count(c.momentCount),week:count(c.stats?.weeklyFavorites),at:Date.parse(c.lastActivityAt||'')||0,
     brief:true,moments:[{...moment({id:cover.momentId||c.entryMomentId||'',kind:'tiktok',url:tik.url,thumbnail:cover.thumbnailUrl,title:cover.title}),videoId:tik.videoId||'',vertical:true}]};
   if(!SHARE.test(c?.shareId||'')||!id)return null;
   return {key:c.shareId,name:cut(c.title||c.subject,64)||T('lovetree'),subject:cut(c.subject,64),who:c.owner?.handle||'',characterId:'wave',count:count(c.momentCount),week:count(c.stats?.weeklyFavorites),at:Date.parse(c.lastActivityAt||'')||0,
     brief:true,moments:[{...moment({id:cover.momentId||c.entryMomentId||'',videoId:id,title:cover.title}),whole:true}]}
 }
 // 공개 트리 목록: popular = 이번 주 표가 많은 차례, latest = 최근에 움직인 차례
 async function shares({sort='latest',land=''}={}){
   if(!live())return {rows:[],total:0};
   const got=await ask('/api/community/shares?sort='+sort+'&limit=24'+(land?'&region='+encodeURIComponent(land.toLowerCase()):''));
   const all=(Array.isArray(got?.items)?got.items:[]).map(tree).filter(Boolean),rows=all.filter(t=>Safe.shows(t));
   return {rows,total:Math.max(rows.length,count(got?.totalVisible)-(all.length-rows.length))}
 }
 // 나라: 서버의 나라 수에는 내가 차단한 사람의 트리도 들어 있어서, 많은 나라 스물은 내게 보이는 수로 다시 묻는다.
 async function lands(){
   if(!live())return [];
   const got=await ask('/api/community/regions'),rows=(Array.isArray(got?.countries)?got.countries:[]).map(c=>[String(c?.code||'').toUpperCase(),count(c?.count)]).filter(([c,n])=>/^[A-Z]{2}$/.test(c)&&n).sort((a,b)=>b[1]-a[1]).slice(0,20);
   await each(rows,async r=>{r[1]=(await shares({sort:'popular',land:r[0]})).total},6);
   return rows.filter(r=>r[1]>0).sort((a,b)=>b[1]-a[1])
 }
 // 순간마다의 마음 · 댓글 수를 트리에 붙인다
 async function hearts(t){
   if(!live()||t.counted)return t;
   const got=await ask('/api/community/shares/'+encodeURIComponent(t.key)+'/moments',()=>ServerApi.momentStats(t.key)),by=new Map((Array.isArray(got?.stats)?got.stats:[]).map(s=>[String(s.momentId),s]));
   t.hearts=[...by.values()].reduce((n,s)=>n+count(s.hearts),0);t.says=[...by.values()].reduce((n,s)=>n+count(s.comments),0);
   for(const m of t.moments){const s=by.get(m.momentKey);if(s){m.likes=count(s.hearts);m.comments=count(s.comments);m.liked=!!s.hearted}}
   t.counted=true;return t
 }
 // #3063 서버 순위 수: 순간의 마음(전체·오늘·이번 주), 트리의 오늘 표, 러비의 기간별 팔로워. 지어내지 않고 서버가 준 것만 돌려준다.
 // 길이 없는 옛 서버면 404·400 오류를 그대로 올려 보낸다(status 를 단다).
 async function ranks(kind,span){
   if(!live())return []
   const got=await ask('/api/community/ranks?kind='+encodeURIComponent(kind)+'&span='+encodeURIComponent(span))
   return Array.isArray(got?.items)?got.items:[]
 }
 // #3213 한 사람을 담은 다른 러비들(기록 창). 보내는 것은 이름 책의 번호 하나뿐이다. 서버가 공개한 순간만 세고, 화면은 1분 동안 다시 묻지 않는다.
 const fans=person=>live()?ask('/api/community/person-fans?person='+encodeURIComponent(person)):Promise.resolve(null);
 const feed=q=>live()?ask('/api/public/moments?orientation=all&'+q).then(got=>group(got?.items)):Promise.resolve([]);
 const whole=async key=>live()?group((await ask('/api/public/moments?orientation=all&limit=30&shareId='+encodeURIComponent(key),()=>ServerApi.treeMoments(key,{limit:30,orientation:'all'})))?.items).find(t=>t.key===key)||null:null;
 async function inLand(land){const l=await feed('limit=30&region='+encodeURIComponent(land.toLowerCase()));await each(l,t=>hearts(t).catch(()=>t));return l}
 const byOwner=who=>feed('limit=12&owner='+encodeURIComponent(who)).then(l=>l.filter(t=>t.who===who));
 // 마음을 받은 공개 순간: 목록에 나온 트리의 수를 먼저 묻고, 받은 것이 있는 트리만 순간을 가져온다
 async function loved(){
   const [a,b]=await Promise.all([shares({sort:'popular'}),shares({sort:'latest'})]),by=new Map([...a.rows,...b.rows].map(t=>[t.key,t])),trees=[...by.values()];
   let bad=0;await each(trees,t=>hearts(t).catch(()=>{bad++}));if(trees.length&&bad===trees.length)throw new Error('pool');
   const out=[];await each(trees.filter(t=>t.hearts>0),async t=>{const f=await whole(t.key);if(!f)return;await hearts(f);for(const m of f.moments)if(m.likes>0)out.push({m,t:{...f,name:t.name},likes:m.likes})});
   return {trees,moments:out.sort((x,y)=>y.likes-x.likes||x.m.momentKey.localeCompare(y.m.momentKey))}
 }
 // 러비 차례: latest = 최근에 움직인 차례, land = 그 나라
 async function people({sort='latest',land=''}={}){
   if(!live())return [];
   const out=[];let cursor='';
   for(let i=0;i<3;i++){
     const got=await ask('/api/community/people?limit=24&sort='+sort+(land?'&region='+encodeURIComponent(land.toLowerCase()):'')+(cursor?'&cursor='+encodeURIComponent(cursor):''));
     out.push(...(Array.isArray(got?.items)?got.items:[]).map(p=>p?.owner?.handle||p?.card?.owner?.handle||'').filter(Boolean));cursor=got?.nextCursor||'';if(!cursor)break
   }
   return [...new Set(out)]
 }
 // 즐겨찾기는 4.1 과 같은 서버 값이다
 let stars=new Set();
 async function favorites(){if(!live()||!Store.nick)return stars=new Set();const got=await send('/api/community/me/favorites');return stars=new Set((Array.isArray(got?.shareIds)?got.shareIds:[]).filter(x=>SHARE.test(x)))}
 async function star(key,on){await send('/api/community/shares/'+encodeURIComponent(key)+'/favorite',on?'PUT':'DELETE');on?stars.add(key):stars.delete(key);held.clear()}
 return {shares,lands,hearts,each,whole,inLand,byOwner,loved,ranks,fans,people,favorites,star,starred:key=>stars.has(key),get stars(){return [...stars]},live,newest:()=>peopleNewest}
})();
