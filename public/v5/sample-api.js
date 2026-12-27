// 러브트리 5 (1 이식): 실행본의 serve.py 가 하던 /api/ 일을 브라우저 안에서 샘플로 대신한다.
// 저장은 이 기기의 localStorage 한 곳뿐이고 서버로 아무것도 보내지 않는다. 2단계에서 4.x 서버 연결층으로 바뀐다.
// 규칙(값 다듬기·권한·알림)은 serve.py 를 그대로 옮겼다. 함수 이름도 do_<이름> 을 그대로 따른다.
'use strict';
const SampleApi=(()=>{
 const DB_KEY='lt5.sample.db',SESSION_KEY='lt5.sample.session';
 const MOST=1000;
 const LEMONS=['wave','heart','sleep','laugh','glasses','phones'];
 const KEY=/^[\w-]{11}$/;
 class Stop extends Error{constructor(status){super(String(status));this.status=status}}
 const bad=()=>new Stop(400);

 // ---------- 저장 ----------
 const empty=()=>({people:{},trees:{},comments:[],likes:[],rooms:{},follows:[],news:[],plays:{},seq:{comment:0,news:0}});
 function load(){try{const v=JSON.parse(localStorage.getItem(DB_KEY)||'null');return v&&typeof v==='object'?{...empty(),...v}:empty()}catch{return empty()}}
 function save(db){try{localStorage.setItem(DB_KEY,JSON.stringify(db))}catch{throw new Stop(409)}}
 const sessionName=()=>{try{return localStorage.getItem(SESSION_KEY)||null}catch{return null}};
 const setSession=name=>{try{name?localStorage.setItem(SESSION_KEY,name):localStorage.removeItem(SESSION_KEY)}catch{}};
 const now=()=>Date.now()/1000;
 function token(bytes){const a=new Uint8Array(bytes);crypto.getRandomValues(a);return btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}

 // ---------- 들어온 값 다듬기 ----------
 const isKey=v=>typeof v==='string'&&KEY.test(v);
 const UNPRINTABLE=/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]|(?! )\p{Zs}/u;
 function tidy(v,most){
  if(typeof v!=='string')return '';
  const kept=Array.from(v).filter(c=>c==='\u200d'||!UNPRINTABLE.test(c)).join('').trim();
  return Array.from(kept).slice(0,most).join('');
 }
 function tidyMemo(v,most=2000){
  if(typeof v!=='string')return '';
  const joined=v.split('\n').map(x=>tidy(x,most)).join('\n').replace(/\n{3,}/g,'\n\n');
  return Array.from(joined).slice(0,most).join('').trim();
 }
 function cleanLoose(rows){
  const out=[],used=new Set();
  for(const x of Array.isArray(rows)?rows.slice(0,200):[]){
   if(!x||typeof x!=='object'||Array.isArray(x)||!tidyMemo(x.text))continue;
   let key=x.memoKey;
   if(!isKey(key)||used.has(key))key=token(8);
   used.add(key);
   out.push({memoKey:key,text:tidyMemo(x.text),from:isKey(x.from)?x.from:''});
  }
  return out;
 }
 function number(v){if(typeof v!=='number'||!Number.isFinite(v))throw bad();return Math.round(v*100)/100}
 // #3209: 5.1 은 영상 제목을 서버가 받는 240자까지 그대로 넘긴다. 5 는 전과 같다.
 const titleMost=()=>typeof location!=='undefined'&&/^\/v51(?:\/|$)/.test(location.pathname||'')?240:64;
 function cleanMoment(m,used){
  if(!m||typeof m!=='object'||Array.isArray(m)||!isKey(m.id))throw bad();
  const [start,hit,end]=['start','hit','end'].map(k=>number(m[k]));
  const whole=m.whole===true,out=m.out===true;
  // end 0 은 길이를 모르는 통째로(밖에서 재생이 막힌 영상, 생방송)뿐이다.
  if(!(0<=start&&start<=hit)||end>360000||!(hit<end||(whole&&start===0&&hit===0&&end===0)))throw bad();
  let key=m.momentKey;
  // 순간 번호: 샘플이 만든 11자와, 2 연결에서 4.x 순간 아이디(80자까지)를 함께 받는다.
  if(!(typeof key==='string'&&/^[\w-]{1,80}$/.test(key))||used.has(key))key=token(8);
  used.add(key);
  const memo=tidyMemo(m.memo),note=tidy(m.note,500);
  const outRow={momentKey:key,id:m.id,start,hit,end,whole,out,note,memo,shape:tidy(m.shape,8),
   vertical:m.vertical===true,videoTitle:tidy(m.videoTitle,titleMost()),...cleanTik(m)};
  // #3000 묶음 C: 쪽지 줄별 시각(ticks) · 담은 날(at) · 사람 · 연도 — 서버 표(lovetree_v5_tree_extras)와 같은 모양.
  const ticks=cleanTicks(m.ticks,memo);if(ticks.length)outRow.ticks=ticks;
  const feel=tidy(m.feel,8);if(feel&&outRow.shape)outRow.feel=feel;      // '다른 마음'의 낱말. 색이 없으면 두지 않는다
  if(Number.isFinite(m.at)&&m.at>1500000000000)outRow.at=Math.round(m.at/1000)*1000;
  if(Array.isArray(m.people))outRow.people=m.people.filter(x=>typeof x==='string').slice(0,6).map(x=>tidy(x,24)).filter(Boolean);
  if(Number.isInteger(m.year)&&m.year>=1900&&m.year<=2100)outRow.year=m.year;
  return outRow;
 }
 // #791 틱톡 순간의 칸. 모양이 온전할 때만 통과시킨다. 영상 번호는 19자리 글자다.
 function cleanTik(m){
  if(m.kind!=='tiktok'||typeof m.url!=='string'||!/^https:\/\/(?:(?:www\.|m\.)?tiktok|v[mt]\.tiktok)\.com\/[^\s]{1,400}$/.test(m.url))return null;
  const media=m.media&&typeof m.media==='object'?m.media:{},pic=typeof media.thumbnail==='string'&&/^https:\/\//.test(media.thumbnail)&&media.thumbnail.length<=2048?media.thumbnail:'';
  return {kind:'tiktok',platform:'tiktok',videoId:/^\d{19}$/.test(m.videoId)?m.videoId:'',url:m.url,openUrl:m.url,site:'TikTok',poster:pic||(typeof m.poster==='string'&&/^https:\/\//.test(m.poster)?m.poster.slice(0,2048):''),media:{title:tidy(media.title,200),channel:tidy(media.channel,120),thumbnail:pic}}
 }
 function cleanTicks(rows,memo){
  if(!Array.isArray(rows)||!rows.length||rows.length>60)return [];
  const most=String(memo||'').split('\n').length,used=new Set(),out=[];
  for(const x of rows){
   if(!x||typeof x!=='object')continue;
   if(!Number.isInteger(x.line)||x.line<0||x.line>=most||used.has(x.line))continue;
   if(typeof x.t!=='number'||!Number.isFinite(x.t)||x.t<0||x.t>360000)continue;
   used.add(x.line);
   const tick={line:x.line,t:Math.round(x.t*10)/10};
   const who=tidy(x.who,24);
   if(who)tick.who=who;
   out.push(tick);
  }
  return out.sort((a,b)=>a.line-b.line);
 }
 function cleanMoments(rows,old=[]){
  if(!Array.isArray(rows)||!(1<=rows.length&&rows.length<=MOST-old.length))throw bad();
  const used=new Set(old.map(m=>m.momentKey));
  return rows.map(m=>cleanMoment(m,used));
 }
 function cleanLooks(v){if(!v||typeof v!=='object'||Array.isArray(v)||JSON.stringify(v).length>120000)throw bad();return v}
 function cleanPlay(v){
  if(v===null||v===undefined)return null;
  if(typeof v!=='object'||Array.isArray(v)||!tidy(v.name,40)||JSON.stringify(v).length>20000)throw bad();
  return v;
 }

 // ---------- 트리 ----------
 const lemon=(db,name)=>db.people[name]||LEMONS[0];
 const copy=v=>JSON.parse(JSON.stringify(v));
 function seen(db,key,owner,data,name){
  // 화면에 주는 트리: 저장한 것에 주인과 순간마다의 댓글 수 · 마음 수를 붙인다.
  const tree=copy(data);
  for(const m of tree.moments){
   const k=m.momentKey;
   m.comments=db.comments.filter(c=>c.tree===key&&c.moment===k).length;
   m.likes=db.likes.filter(l=>l.tree===key&&l.moment===k).length;
   m.liked=db.likes.some(l=>l.tree===key&&l.moment===k&&l.name===name);
  }
  delete tree.from;
  if(owner!==name)delete tree.loose;
  return {...tree,key,who:owner,mine:owner===name,characterId:lemon(db,owner)};
 }
 // 트리 번호: 샘플이 만든 11자와, 2 연결에서 4.x 트리 아이디(80자까지)를 함께 받는다.
 function anyTree(db,key){const row=typeof key==='string'&&/^[\w-]{1,80}$/.test(key)&&Object.hasOwn(db.trees,key)&&db.trees[key];if(!row)throw new Stop(404);return row}
 const SHELF=/^s\d{1,2}$/;   // 대문의 트리(limone/data.js): 순간은 거기에, 댓글과 마음만 여기에
 function spotOwner(db,p){
  if(SHELF.test(String(p.treeKey))&&isKey(p.momentKey))return null;
  const row=anyTree(db,p.treeKey);
  find(row.data,p.momentKey);
  return row.name;
 }
 function myTree(db,name,p){
  if(!name)throw new Stop(401);
  const row=anyTree(db,p.treeKey);
  if(row.name!==name)throw new Stop(404);
  return [p.treeKey,copy(row.data)];
 }
 function find(tree,key){const m=tree.moments.find(x=>x.momentKey===key);if(!m)throw new Stop(404);return m}
 function put(db,key,tree,touch=true){db.trees[key]={...db.trees[key],data:tree,...(touch?{at:now()}:{})}}
 function tell(db,owner,kind,tree,moment,who,ref=''){
  // 알림은 실제로 일어난 일만, 같은 일은 한 번만.
  if(!owner||owner===who)return;
  const same=db.news.some(n=>n.name===owner&&n.kind===kind&&n.tree===tree&&n.moment===moment&&n.who===who&&n.ref===String(ref));
  if(!same)db.news.push({id:++db.seq.news,name:owner,kind,tree,moment,who,ref:String(ref),at:now(),read:0});
 }
 function newTree(db,name,tree){const key=token(8);db.trees[key]={name,data:tree,at:now()};return key}
 const byAtDesc=(a,b)=>b[1].at-a[1].at;

 const work={
  save(db,name,p){
   if(!name)throw new Stop(401);
   const t=p.tree;
   if(!t||typeof t!=='object'||Array.isArray(t))throw bad();
   const title=tidy(t.name,64);
   if(!title)throw bad();
   const tree={name:title,kind:tidy(t.kind,20)||'basic',skin:tidy(t.skin,20)||'mind',...(t.skinFree===true||!t.skin&&typeof Order51==='object'?{skinFree:true}:{}),firstSavedAt:Date.now(),moments:cleanMoments(t.moments),loose:[]};
   const play=cleanPlay(t.play);
   if(play)tree.play=play;
   if(t.looks)tree.looks=cleanLooks(t.looks);
   tree.loose=cleanLoose(t.loose);
   const keep=typeof t.keepKey==='string'&&/^[\w-]{11,80}$/.test(t.keepKey)?t.keepKey:'';
   const key=keep?(db.trees[keep]={name,data:tree,at:now()},keep):newTree(db,name,tree);
   if(p.dare)dare(db,p.dare,name,p.visitor);
   return {key};
  },
  dared(db,name,p){dare(db,p.treeKey,name,p.visitor);return true},
  // #3000 묶음 E: 놀이 수 — 같은 날 같은 사람·같은 놀이는 한 줄만 센다(서버 표의 기본키와 같은 규칙).
  playCounts(db,name,p){
   const day=new Date().toISOString().slice(0,10),rows=db.playCounts||[],game=tidy(p&&p.game,24);
   const names=[...new Set(rows.filter(r=>!game||r.game===game).map(r=>r.game))].sort();
   return {games:names.map(g=>({game:g,total:rows.filter(r=>r.game===g).length,today:rows.filter(r=>r.game===g&&r.day===day).length})),today:day};
  },
  countPlay(db,name,p){
   if(!name)throw new Stop(401);
   const game=tidy(p&&p.game,24);if(!game)throw bad();
   const day=new Date().toISOString().slice(0,10),rows=db.playCounts||[];
   if(rows.some(r=>r.name===name&&r.game===game&&r.day===day))return {counted:false,duplicate:true,game};
   db.playCounts=[...rows,{name,game,day}];return {counted:true,duplicate:false,game};
  },
  take(db,name,p){
   // 남의 트리를 내 공간에 심는다. 이미 심었으면 그 트리를 돌려준다.
   if(!name)throw new Stop(401);
   const row=anyTree(db,p.treeKey);
   if(row.name===name)return {key:p.treeKey};
   for(const [key,mine] of Object.entries(db.trees))if(mine.name===name&&mine.data.from===p.treeKey)return {key};
   const tree=copy(row.data);
   for(const m of tree.moments)m.momentKey=token(8);
   Object.assign(tree,{from:p.treeKey,firstSavedAt:Date.now(),loose:[]});
   tell(db,row.name,'take',p.treeKey,'',name);
   return {key:newTree(db,name,tree)};
  },
  add(db,name,p){
   const [key,tree]=myTree(db,name,p);
   const fresh=cleanMoments(p.moments,tree.moments);
   tree.moments.push(...fresh);
   put(db,key,tree);
   const root=tree.from&&db.trees[tree.from];
   if(root)tell(db,root.name,'more',tree.from,'',name,fresh[0].momentKey);
   return {key};
  },
  change(db,name,p){
   const [key,tree]=myTree(db,name,p);
   const m=find(tree,p.momentKey),change=p.change;
   if(!change||typeof change!=='object'||Array.isArray(change)||!Object.keys(change).every(k=>['note','memo','start','hit','end','shape','feel','ticks','people','year','at'].includes(k)))throw bad();
   const next=cleanMoment({...m,...change,...('shape' in change&&!('feel' in change)&&change.shape!==m.shape?{feel:''}:{})},new Set());
   Object.assign(m,next);if(!next.feel)delete m.feel;
   put(db,key,tree);
   return true;
  },
  order(db,name,p){
   // 순서 바꾸기: 순간 번호를 새 순서대로 모두 받는다.
   const [key,tree]=myTree(db,name,p);
   const by=new Map(tree.moments.map(m=>[m.momentKey,m])),keys=p.keys;
   if(!Array.isArray(keys)||keys.length!==by.size||new Set(keys).size!==by.size||!keys.every(k=>by.has(k)))throw new Stop(409);
   tree.moments=keys.map(k=>by.get(k));
   put(db,key,tree);
   return true;
  },
  rename(db,name,p){
   const [key,tree]=myTree(db,name,p);
   const title=tidy(p.name,64);
   if(!title)throw bad();
   tree.name=title;put(db,key,tree);return true;
  },
  remove(db,name,p){
   // 순간 하나 지우기. 되돌리면 같은 번호로 돌아오므로 댓글과 마음은 그대로 둔다. 마지막 하나는 지우지 않는다.
   const [key,tree]=myTree(db,name,p);
   const m=find(tree,p.momentKey);
   if(tree.moments.length<2)throw new Stop(409);
   tree.moments.splice(tree.moments.indexOf(m),1);
   put(db,key,tree);return true;
  },
  restore(db,name,p){
   const [key,tree]=myTree(db,name,p);
   const m=cleanMoment(p.moment,new Set(tree.moments.map(x=>x.momentKey)));
   if(m.momentKey!==p.moment?.momentKey||tree.moments.length>=MOST)throw new Stop(409);
   const at=p.at;
   tree.moments.splice(Number.isInteger(at)&&at>=0?at:tree.moments.length,0,m);
   put(db,key,tree);return true;
  },
  looks(db,name,p){const [key,tree]=myTree(db,name,p);tree.looks=cleanLooks(p.looks);put(db,key,tree,false);return true},
  loose(db,name,p){
   // 모음의 메모 고치기. 글을 비우면 없앤다.
   const [key,tree]=myTree(db,name,p);
   const x=tree.loose.find(x=>x.memoKey===p.memoKey);
   if(!x)throw new Stop(404);
   x.text=tidyMemo(p.text);
   tree.loose=tree.loose.filter(x=>x.text);
   put(db,key,tree);return true;
  },
  detach(db,name,p){
   const [key,tree]=myTree(db,name,p);
   const m=find(tree,p.momentKey);
   if(m.memo){loosen(tree,m,p.memoKey);put(db,key,tree)}
   return true;
  },
  attach(db,name,p){
   // 모음의 메모를 카드에 붙인다. 그 카드에 있던 메모는 모음으로 온다.
   const [key,tree]=myTree(db,name,p);
   const m=find(tree,p.momentKey);
   const spot=tree.loose.findIndex(x=>x.memoKey===p.memoKey);
   if(spot<0)throw new Stop(404);
   const [memo]=tree.loose.splice(spot,1);
   loosen(tree,m);
   m.memo=memo.text;
   put(db,key,tree);return true;
  },
  carry(db,name,p){
   // 카드의 메모를 다른 카드로 옮긴다. 그 카드에 있던 메모는 모음으로 온다.
   const [key,tree]=myTree(db,name,p);
   const a=find(tree,p.from),b=find(tree,p.to);
   if(a===b||!a.memo)return true;
   loosen(tree,b);
   [b.memo,a.memo]=[a.memo,''];
   put(db,key,tree);return true;
  },
  look(db,name,p){const [key,tree]=myTree(db,name,p);tree.skin=tidy(p.skin,20)||'mind';delete tree.skinFree;put(db,key,tree,false);return true},
  list(db,name){
   if(!name)return [];
   return Object.entries(db.trees).filter(([,row])=>row.name===name).sort(byAtDesc).map(([key,row])=>seen(db,key,name,row.data,name));
  },
  tree(db,name,p){const row=anyTree(db,p.treeKey);return seen(db,p.treeKey,row.name,row.data,name)},
  // ---------- 댓글 · 마음 · 알림 ----------
  comments(db,name,p){
   const all=db.comments.filter(c=>c.tree===String(p.treeKey)&&c.moment===String(p.momentKey));
   const ids=new Set(all.map(c=>c.id));
   const rows=all.filter(c=>{
    if(c.deleted&&p.includeDeleted!==true&&!all.some(r=>r.parentId===c.id&&!r.deleted))return false;
    if(c.parentId&&!ids.has(c.parentId))return false;
    return true
   }).slice(-100);
   return rows.map(c=>({id:c.id,parentId:c.parentId?String(c.parentId):'',deleted:c.deleted===true,who:c.deleted?'':c.name,text:c.deleted?'':c.text,mine:!c.deleted&&c.name===name,edited:c.edited===true,canEdit:!c.deleted&&c.name===name,canDelete:!c.deleted&&c.name===name,canRestore:c.deleted===true&&c.name===name,authorHandle:'',authorLabel:c.deleted?'':c.name,aiTester:false,isOwner:false,createdAt:new Date((c.at||0)*1000).toISOString()}));
  },
  editComment(db,name,p){
   if(!name)throw new Stop(401);
   const row=db.comments.find(c=>c.id===p.id&&c.name===name&&!c.deleted);
   if(!row)throw new Stop(404);
   const text=tidy(p.text,60);
   if(!text)throw bad();
   row.text=text;row.edited=true;row.at=now();
   return {id:row.id,parentId:row.parentId?String(row.parentId):'',deleted:false,who:row.name,text:row.text,mine:true,edited:true,canEdit:true,canDelete:true,canRestore:false,authorHandle:'',authorLabel:row.name,aiTester:false,isOwner:false,createdAt:new Date((row.createdAt||row.at||0)*1000).toISOString()};
  },
  comment(db,name,p){
   if(!name)throw new Stop(401);
   const owner=spotOwner(db,p);
   const text=tidy(p.text,60);
   if(!text)throw bad();
   const parentId=p.parentId?db.comments.find(c=>String(c.id)===String(p.parentId)&&c.tree===p.treeKey&&c.moment===p.momentKey&&!c.parentId&&!c.deleted):null;
   if(p.parentId&&!parentId)throw bad();
   const ref=++db.seq.comment;
   db.comments.push({id:ref,tree:p.treeKey,moment:p.momentKey,name,text,at:now(),parentId:parentId?parentId.id:null});
   tell(db,owner,parentId?'reply':'comment',p.treeKey,p.momentKey,name,ref);
   return {id:ref};
  },
  uncomment(db,name,p){
   if(!Number.isInteger(p.id))throw bad();
   const row=db.comments.find(c=>c.id===p.id&&c.name===name&&!c.deleted);
   if(!row)throw new Stop(404);
   row.deleted=true;
   db.news=db.news.filter(n=>!(n.kind==='comment'&&n.ref===String(p.id)));
   return true;
  },
  restoreComment(db,name,p){
   if(!Number.isInteger(p.id))throw bad();
   const row=db.comments.find(c=>c.id===p.id&&c.name===name);
   if(!row)throw new Stop(404);
   row.deleted=false;
   return {id:row.id};
  },
  move(db,name,p){
   // #2954: 순간 하나를 내 다른 트리로 옮긴다. 원래 트리가 비면 트리도 사라진다(4.1 규칙).
   if(!name)throw new Stop(401);
   const [fromKey,from]=myTree(db,name,p);
   const toKey=typeof p.toKey==='string'?p.toKey:'';
   if(!toKey||toKey===fromKey)throw bad();
   const toRow=anyTree(db,toKey);
   if(toRow.name!==name)throw new Stop(404);
   if(toRow.data.moments.length>=MOST)throw new Stop(409);
   const m=find(from,p.momentKey);
   from.moments.splice(from.moments.indexOf(m),1);
   toRow.data.moments.push(m);
   // #3379: 속마음 모양과 이 기기의 댓글 · 마음도 옮긴 순간을 따라간다.
   const movedLook=from.looks?.mv?.[p.momentKey];
   if(movedLook!==undefined){toRow.data.looks={...(toRow.data.looks||{}),mv:{...(toRow.data.looks?.mv||{}),[p.momentKey]:movedLook}};from.looks={...from.looks,mv:{...from.looks.mv}};delete from.looks.mv[p.momentKey]}
   for(const c of db.comments)if(c.tree===fromKey&&c.moment===p.momentKey)c.tree=toKey;
   for(const l of db.likes)if(l.tree===fromKey&&l.moment===p.momentKey)l.tree=toKey;
   put(db,toKey,toRow.data);
   if(from.moments.length)put(db,fromKey,from);else delete db.trees[fromKey];
   return {key:toKey};
  },
  // #3379: 순간 하나로 새 트리를 만들어 옮긴다(이름을 비우면 화면이 Store.freeName 을 보낸다).
  moveToNewTree(db,name,p){
   if(!name)throw new Stop(401);
   const [fromKey,from]=myTree(db,name,p);
   const subject=tidy(p.name,60);if(!subject)throw bad();
   const m=find(from,p.momentKey);
   from.moments.splice(from.moments.indexOf(m),1);
   const looks={};
   const movedLook=from.looks?.mv?.[p.momentKey];
   if(movedLook!==undefined){looks.mv={[p.momentKey]:movedLook};from.looks={...from.looks,mv:{...from.looks.mv}};delete from.looks.mv[p.momentKey]}
   const key=newTree(db,subject,{kind:'basic',name:subject,title:subject,skin:from.skin||'mind',moments:[m],looks,loose:[]});
   for(const c of db.comments)if(c.tree===fromKey&&c.moment===p.momentKey)c.tree=key;
   for(const l of db.likes)if(l.tree===fromKey&&l.moment===p.momentKey)l.tree=key;
   if(from.moments.length)put(db,fromKey,from);else delete db.trees[fromKey];
   return {key,name:subject};
  },
  like(db,name,p){
   if(!name)throw new Stop(401);
   const owner=spotOwner(db,p);
   const same=l=>l.tree===p.treeKey&&l.moment===p.momentKey;
   if(p.on===true){
    if(!db.likes.some(l=>same(l)&&l.name===name))db.likes.push({tree:p.treeKey,moment:p.momentKey,name});
    tell(db,owner,'like',p.treeKey,p.momentKey,name);
   }else db.likes=db.likes.filter(l=>!(same(l)&&l.name===name));
   return {likes:db.likes.filter(same).length};
  },
  news(db,name){
   // 마음을 거둔 것은 빼고, 새것부터 마흔 개.
   if(!name)return [];
   const rows=db.news.filter(n=>n.name===name&&(n.kind!=='like'||db.likes.some(l=>l.tree===n.tree&&l.moment===n.moment&&l.name===n.who)))
    .sort((a,b)=>b.id-a.id).slice(0,40);
   const out=[];
   for(const n of rows){
    const base={id:n.id,kind:n.kind,who:n.who,at:Math.trunc(n.at*1000),read:!!n.read};
    if(n.kind==='follow'){out.push({...base,treeKey:'',momentKey:'',title:'',line:'',video:'',characterId:lemon(db,n.who)});continue}
    const tree=db.trees[n.tree]?.data;
    if(!tree)continue;
    const m=tree.moments.find(x=>x.momentKey===n.moment);
    const show=m||tree.moments[0];
    out.push({...base,treeKey:n.tree,momentKey:n.moment,commentId:(n.kind==='comment'||n.kind==='reply')?String(n.ref||''):'',title:tree.name,line:m&&(m.note||m.memo||m.videoTitle)||'',video:show.id});
   }
   return out;
  },
  newsUnread(db,name){
   // 안 읽은 수만 센다(4.1 unread-count 와 같은 몫).
   if(!name)return 0;
   return db.news.filter(n=>n.name===name&&!n.read&&(n.kind!=='like'||db.likes.some(l=>l.tree===n.tree&&l.moment===n.moment&&l.name===n.who))).length;
  },
  read(db,name,p){
   // ids 가 없으면 모두 읽음.
   const ids=p.ids;
   if(ids===null||ids===undefined){for(const n of db.news)if(n.name===name)n.read=1}
   else{
    if(!Array.isArray(ids)||ids.some(i=>!Number.isInteger(i)))throw bad();
    for(const n of db.news)if(n.name===name&&ids.includes(n.id))n.read=1;
   }
   return true;
  },
  lemon(db,name,p){
   if(!name)throw new Stop(401);
   if(!LEMONS.includes(p.characterId)&&!(p.characterId==='rewind'&&/^\/v51(\/|$)/.test(location.pathname)))throw bad();
   db.people[name]=p.characterId;
   return true;
  },
  // ---------- 둘러보기의 순간 · 팔로우 ----------
  open(db,name,p){
   // 둘러보기에 보이기. 처음에는 꺼져 있고, 주인이 켠 트리만 남에게 보인다.
   const [key,tree]=myTree(db,name,p);
   tree.open=p.on===true;
   put(db,key,tree,false);return true;
  },
  browse(db,name,p){
   // 공개한 트리들과, 대문 트리의 댓글 · 마음 수, 내가 팔로우한 러비.
   const rows=Object.entries(db.trees).sort(byAtDesc).slice(0,400);
   const trees=rows.filter(([,row])=>row.data.open).map(([key,row])=>seen(db,key,row.name,row.data,name));
   const shelf={};
   const at=(tree,moment)=>shelf[tree+' '+moment]??=[0,0,false];
   const isShelf=tree=>typeof tree==='string'&&tree.startsWith('s')&&tree.length<4;
   for(const c of db.comments)if(isShelf(c.tree))at(c.tree,c.moment)[0]++;
   for(const l of db.likes)if(isShelf(l.tree)){const s=at(l.tree,l.moment);s[1]++;if(l.name===name)s[2]=true}
   return {trees,shelf,follows:work.follows(db,name,p)};
  },
  follows(db,name){
   if(!name)return [];
   return db.follows.filter(f=>f.name===name).sort((a,b)=>b.at-a.at).map(f=>({who:f.who,characterId:f.who.startsWith('lemon:')?f.who.slice(6):lemon(db,f.who)}));
  },
  follow(db,name,p){
   // 조용한 팔로우: 상대에게 알림은 처음 한 번만.
   if(!name)throw new Stop(401);
   const w=p.who;
   if(typeof w!=='string'||w===name)throw bad();
   const friend=w.startsWith('lemon:')&&LEMONS.includes(w.slice(6));
   if(!friend&&!Object.values(db.trees).some(row=>row.name===w))throw new Stop(404);
   if(p.on===true){
    if(!db.follows.some(f=>f.name===name&&f.who===w))db.follows.push({name,who:w,at:now()});
    if(!friend)tell(db,w,'follow','','',name);
   }else db.follows=db.follows.filter(f=>!(f.name===name&&f.who===w));
   return work.follows(db,name,p);
  },
  // ---------- 세계 첫눈: 한 영상에서 반한 초(11판 taps) ----------
  taps(db,name,p){
   const video=String(p&&p.video||'');if(!KEY.test(video))throw bad();
   if(!db.taps||typeof db.taps!=='object')db.taps={};
   const box=db.taps[video]||(db.taps[video]={});
   if('sec' in p){
    const me=tidy(p.visitor,40),sec=number(p.sec),land=/^[A-Za-z]{2}$/.test(String(p.land||''))?String(p.land).toUpperCase():'';
    if(!me||!/^[\w-]{8,64}$/.test(me))throw bad();
    box[me]={sec,land,at:now()};
   }
   const rows=Object.values(box),secs={};for(const r of rows){const k=Math.round(r.sec);secs[k]=(secs[k]||0)+1}
   let top=null;for(const k of Object.keys(secs).map(Number))if(top===null||secs[k]>secs[top]||(secs[k]===secs[top]&&k<top))top=k;
   const lands={};for(const r of rows)if(r.land){lands[r.land]=lands[r.land]||[0,0];lands[r.land][0]++;lands[r.land][1]+=rows.length>1&&Math.abs(Math.round(r.sec)-top)<=1?1:0}
   return {n:rows.length,top,most:top===null?0:secs[top],lands:Object.entries(lands).map(([k,[n,near]])=>[k,n,near])};
  },
  // ---------- 둘이 하는 놀이 ----------
  room(db,name,p){
   // 방 하나에 둘. 차례대로 순간 하나씩, 여섯 번까지.
   const me=p.visitor;
   if(typeof me!=='string'||!/^[\w-]{11,64}$/.test(me))throw bad();
   let key=p.key;
   if(!key){
    const game=tidy(p.game,20);
    if(!game)throw bad();
    key=token(12);
    db.rooms[key]={host:me,guest:'',turn:0,data:{game,turns:[],done:false}};
   }
   const row=db.rooms[String(key)];
   if(!row)throw new Stop(404);
   if(me!==row.host&&!row.guest)row.guest=me;
   const role=me===row.host?0:me===row.guest?1:-1,data=row.data;
   // 11판: 먼저 나간 사람을 적어 두고 돌아오면 지운다.
   const was=Array.isArray(data.bye)?data.bye:[];
   if('turn' in p&&p.rev===row.turn){
    const t=p.turn;
    if(data.done||row.turn%2!==role||!t||typeof t!=='object')throw new Stop(409);
    if(t.item)data.turns.push({item:cleanMoment(t.item,new Set()),label:tidy(t.label,20)});
    else if(row.turn&&t.end)data.turns.push({label:tidy(t.label,20),end:true});
    else throw bad();
    row.turn++;
    data.done=!!t.end||row.turn>=6;
   }
   let next=was.filter(x=>x!==role);if(p.bye===true&&role>=0&&!next.includes(role))next.push(role);
   data.bye=next;
   return {...copy(data),key,role,rev:row.turn,paired:!!row.guest};
  },
  // ---------- 혼자 놀이 기록(#2884 ①) — 서버 층(server-api.js)과 같은 모양·같은 규칙 ----------
  savePlay(db,name,p){
   if(!name)throw new Stop(401);
   const clientKey=tidy(p.clientKey,64);
   const game=tidy(p.game,24),result=tidy(p.result,60);
   if(!clientKey||!game||!result)throw bad();
   if(!db.plays)db.plays={};
   const mine=Object.values(db.plays).filter(r=>r.name===name);
   const had=mine.find(r=>r.clientKey===clientKey);
   const treeId=typeof p.treeId==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(p.treeId)?p.treeId:'';
   if(had){if(treeId&&!had.treeId)had.treeId=treeId;return {play:pubPlay(had)}}
   const id=token(12);
   db.plays[id]={id,name,clientKey,treeId,game,version:Number.isInteger(p.version)?p.version:1,mode:tidy(p.mode,8),result,
    score:Number.isInteger(p.score)?p.score:null,big:Number.isInteger(p.big)?p.big:null,custom:p.custom===true,
    turns:Array.isArray(p.turns)?p.turns.slice(0,60):[],at:now()};
   // 안 심은 판은 사람마다 최근 100개만 둔다.
   for(const old of mine.filter(r=>!r.treeId).sort((a,b)=>b.at-a.at).slice(100))delete db.plays[old.id];
   return {play:pubPlay(db.plays[id])};
  },
  plays(db,name,p){
   if(!name)return [];
   const treeId=typeof p.treeId==='string'&&p.treeId?p.treeId:'';
   const limit=Math.min(Math.max(1,Number.isInteger(Number(p.limit))?Number(p.limit):20),50);
   return Object.values(db.plays||{}).filter(r=>r.name===name&&(!treeId||r.treeId===treeId))
    .sort((a,b)=>b.at-a.at).slice(0,limit).map(pubPlay);
  }
 };
 // 화면에 주는 판 기록(서버 응답과 같은 칸 이름).
 const pubPlay=r=>({playId:r.id,treeId:r.treeId||null,game:r.game,version:r.version,mode:r.mode,result:r.result,score:r.score,big:r.big,custom:r.custom,turns:copy(r.turns||[]),createdAt:Math.trunc(r.at*1000)});
 function dare(db,key,name,visitor){
  // 도전 링크로 온 사람이 한 판을 끝냈다. 같은 사람의 같은 도전은 알림 하나.
  const row=anyTree(db,key);
  visitor=tidy(visitor,40)||name||'';
  if(!row.data.play||!visitor||row.name===name)return;
  const had=db.news.find(n=>n.name===row.name&&n.kind==='dare'&&n.tree===key&&n.ref===visitor);
  if(!had)tell(db,row.name,'dare',key,'',name||'',visitor);
  else if(name&&!had.who)had.who=name;
 }
 function loosen(tree,m,key=null){
  // 카드의 메모를 떼어 서랍 맨 위에 둔다.
  if(!m.memo)return;
  if(!isKey(key)||tree.loose.some(x=>x.memoKey===key))key=token(8);
  tree.loose.unshift({memoKey:key,text:m.memo,from:m.momentKey});
  m.memo='';
 }
 const who=(db,name)=>name?{name,characterId:lemon(db,name)}:null;

 // account.js 의 call(method,data) 와 같은 약속: 성공하면 JSON 값, 실패하면 Error(상태 번호).
 async function call(method,data={}){
  const p=JSON.parse(JSON.stringify(data??{}));
  if(!p||typeof p!=='object'||Array.isArray(p))throw Error('400');
  const db=load();
  let name=sessionName();
  try{
   if(method==='current')return who(db,name);
   if(method==='leave'){setSession(null);return null}
   if(method==='enter'){
    name=tidy(p.name,20);
    if(!name)throw bad();
    setSession(name);
    return who(db,name);
   }
   const answer=job(db,name,method,p);
   save(db);
   return answer;
  }catch(error){throw plain(error)}
 }
 function job(db,name,method,p){
  const work1=Object.hasOwn(work,method)?work[method]:null;
  if(!work1)throw new Stop(404);
  return JSON.parse(JSON.stringify(work1(db,name,p)));
 }
 function plain(error){
  if(error instanceof Stop)return Error(String(error.status));
  if(error instanceof TypeError||error instanceof RangeError)return Error('400');
  return error;
 }
 // 2 연결(server-api.js): 같은 규칙을 저장 없이 주어진 묶음(db) 위에서만 돌린다. 저장은 부른 쪽이 4.x 서버에 한다.
 function run(db,name,method,data={}){
  const p=JSON.parse(JSON.stringify(data??{}));
  try{return job(db,name,method,p)}catch(error){throw plain(error)}
 }
 return Object.freeze({call,run,blank:empty});
})();
