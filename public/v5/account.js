// 러브트리 5 (2 연결): 이 주소 뒤에 4.x 서버가 있으면 서버 층(server-api.js)이 답하고 — 로그인·세션은 4.x 그대로,
// 트리는 4.1 과 같은 워크스페이스에 4.1 형식으로 — 서버가 없는 곳(로컬 정적 미리 보기)에서만 샘플 층(sample-api.js)이 답한다.
// #3021: 운영(서버 연결 상태)에서는 서버가 답하지 않아도 샘플 자료를 내지 않는다 — 샘플 층은 로컬 정적 확인용이다.
'use strict';
const account=(()=>{
 let api=null;
 // 로컬 정적 확인(파일 열기·localhost·127.0.0.1)일 때만 샘플 층을 허용한다.
 const previewHost=(()=>{try{const h=String(location.hostname||'');return location.protocol==='file:'||h===''||h==='localhost'||h==='127.0.0.1'||h==='::1'||h==='[::1]'}catch{return false}})();
 async function layer(){
   if(await ServerApi.probe())return ServerApi;
   return previewHost?SampleApi:ServerApi
 }

 // 서버가 있다고 알아도 회원 확인은 진행 중일 수 있다. 첫 조회와 저장은 같은 확인을 기다린다.
 let checking=null;
 async function engine(){
   if(api)return api;
   checking??=layer();
   try{api=await checking;return api}
   finally{checking=null}
 }
 // 배우기의 연습 트리는 보내지 않는다
 const practice=(method,data)=>data?.treeKey==='ex'||data?.treeId==='ex'?method==='comments'?{rows:[],part:false}:method==='near'?[]:{}:null;
 async function call(method,data={}){
   const play=practice(method,data);if(play)return play;
   const a=await engine();
   return a.call(method,data)
 }
 // #3000 묶음 E: 서버 층(server-api.js)에 함수가 있으면 그것을, 없으면(미리 보기) 샘플 층의 같은 이름 길을 부른다.
 async function via(fn,method,data){
   const play=practice(method,data);if(play)return play;
   const a=await engine();
   return a===ServerApi&&typeof ServerApi[fn]==='function'?ServerApi[fn](data):a.call(method,data)
 }
 // 놀이 수 세기: 서버 층은 같은 날 같은 사람을 한 번만 센다(표의 기본키).
 async function countPlayNow(game,shareId=''){
   const a=await engine();
   if(a===ServerApi&&typeof ServerApi.countPlay==='function')return ServerApi.countPlay(game,shareId);
   try{return await a.call('countPlay',{game:String(game||''),shareId:String(shareId||'')})}catch{return {counted:false,duplicate:false,game:String(game||'')}}

 }
 // #3021 5·7번: 미리 보기(샘플 층)에서는 기기에만 남기고, 서버 층에서는 서버가 답한다.
 const PREVIEW_SETTINGS='lt5.preview.settings';
 const previewState=()=>{try{const v=JSON.parse(localStorage.getItem(PREVIEW_SETTINGS)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch{return {}}};
 const previewSave=patch=>{const next={...previewState(),...patch};try{localStorage.setItem(PREVIEW_SETTINGS,JSON.stringify(next))}catch{}return next};
 const previewTreeIds=v=>Array.isArray(v.treeIds)?v.treeIds.filter(x=>typeof x==='string'):[];
 return Object.freeze({
   // 샘플 층을 써도 되는 자리인가(로컬 정적 확인용) — 시험이 확인한다.
   sampleLayer:()=>previewHost,
   // 4.x 서버에 붙어 있으면 참(운영 주소에서는 서버가 답하지 않아도 참 — 샘플로 떨어지지 않는다). 로그인은 별명 대신 4.x 로그인 화면으로 간다.
   server:()=>!previewHost||api===ServerApi||ServerApi.mode()==='server',
   // 로그인하고 돌아왔을 때 떠나기 전 자리(한 번만)
   back:()=>ServerApi.back(),
   // 사람: {name, characterId(레몬 친구)} 또는 null
   enter:name=>call('enter',{name}),
   leave:()=>call('leave'),
   current:()=>call('current'),
   lemon:characterId=>call('lemon',{characterId}),
   // 트리: 새로 심기 · 순간 더하기는 {key} 를 돌려준다.
   // dare: 도전 링크로 와서 심을 때, 그 트리의 번호
   save:(tree,dare='',visitor='')=>call('save',{tree,dare,visitor,clientKey:typeof tree?.clientKey==='string'?tree.clientKey:''}).then(async r=>{await globalThis.NewTree51?.(r?.key,tree);return r}),      // #3213 5.1 의 [새 트리] 공개 범위(v51/mymenu.js). /v5/ 에는 없는 이름이라 그대로다
   add:(treeKey,moments,clientKey)=>call('add',{treeKey,moments,...(typeof clientKey==='string'&&clientKey?{clientKey}:{})}),
   // take: 남의 공개 트리 번호(shareId). opt.into(내 트리 번호) · opt.momentKey(순간 하나) · opt.momentKeys(그 트리의 순간 여럿)를 주면 그 자리로 담는다.
   take:(treeKey,opt={})=>call('take',{treeKey,...opt}),
   list:()=>call('list'),
   // 트리 하나. 번호를 아는 사람은 가입하지 않고 연다.
   tree:treeKey=>call('tree',{treeKey}),
   look:(treeKey,skin)=>call('look',{treeKey,skin}),
   looks:(treeKey,looks)=>call('looks',{treeKey,looks}),
   order:(treeKey,keys)=>call('order',{treeKey,keys}),
   rename:(treeKey,name)=>call('rename',{treeKey,name}),
   remove:(treeKey,momentKey)=>call('remove',{treeKey,momentKey}),
   restore:(treeKey,moment,at)=>call('restore',{treeKey,moment,at}),
   // 순간 하나 고치기: {note, memo, start, hit, end, shape} 가운데 바뀐 것만
   change:(treeKey,momentKey,change)=>call('change',{treeKey,momentKey,change}),
   // 메모 떼기 · 붙이기
   detach:(treeKey,momentKey,memoKey)=>call('detach',{treeKey,momentKey,memoKey}),
   attach:(treeKey,memoKey,momentKey)=>call('attach',{treeKey,memoKey,momentKey}),
   carry:(treeKey,from,to)=>call('carry',{treeKey,from,to}),
   loose:(treeKey,memoKey,text)=>call('loose',{treeKey,memoKey,text}),
   // 댓글과 마음은 트리 번호와 순간 번호를 따른다.
   // #3376: 넷째는 부모 댓글 번호(옛 호출) 또는 {parentId, sec}, 수면 초(디자인 account.js), 다섯째는 초.
   comment:(treeKey,momentKey,text,extra,sec)=>{const opt=extra&&typeof extra==='object'?extra:typeof extra==='number'?{sec:extra}:{parentId:extra,sec};const parentId=opt.parentId,at=opt.sec===undefined?sec:opt.sec;return call('comment',{treeKey,momentKey,text,...(parentId?{parentId}:{}),...(at!==undefined?{sec:at}:{})})},
   comments:(treeKey,momentKey,opt)=>call('comments',{treeKey,momentKey,...(opt?.includeDeleted?{includeDeleted:true}:{})}),
   editComment:(treeKey,momentKey,id,text)=>call('editComment',{treeKey,momentKey,id,text}),
   uncomment:id=>call('uncomment',{id}),
   restoreComment:id=>call('restoreComment',{id}),
   like:(treeKey,momentKey,on)=>call('like',{treeKey,momentKey,on}),
   // #2954: 순간 하나를 내 다른 트리로 옮긴다(4.1 순간 옮기기와 같은 길).
   move:(treeKey,momentKey,toKey)=>call('move',{treeKey,momentKey,toKey}),
   // #3379: 순간 하나로 새 트리를 만들어 옮긴다(한 번의 작업 기록 저장).
   moveToNewTree:(treeKey,momentKey,name)=>call('moveToNewTree',{treeKey,momentKey,name}),
   // #2953: 댓글 번역 — 4.1 과 같은 서버 번역 창구.
   translateStatus:()=>call('translateStatus',{}),
   translateComment:(id,shareId)=>call('translate',{id,shareId}),
   // 놀이: 도전 한 판을 끝냈다 / 둘이 하는 방
   dared:(treeKey,visitor)=>call('dared',{treeKey,visitor}),
   // #3000 묶음 E: 2인 방 — 만들기·들어가기·차례·나가기(서버 층은 visitor 자기신고를 보내지 않는다).
   room:fields=>via('room','room',fields),
   // #3034 4): 로그인 전에 방 상태만 묻는다(open·full·closed·expired).
   roomPeek:async key=>{const a=await engine();return a===ServerApi&&typeof ServerApi.roomPeek==='function'?ServerApi.roomPeek(key):''},
   // 혼자 놀이 기록(#2884 ①): 끝난 판 요약을 남긴다 / 내 판 목록(다른 기기에서도 보이게)
   savePlay:play=>call('savePlay',play),
   // #3000 묶음 E: 2판 새 놀이 7종의 확장 값(made·genre·who·say·data·versus·source)까지 남긴다.
   savePlayFull:async play=>{const a=await engine();return a===ServerApi&&typeof ServerApi.savePlayFull==='function'?ServerApi.savePlayFull(play):a.call('savePlay',play)},
   // 놀이 수: 공개 합계 읽기 · 오늘 한 번 세기(같은 날 같은 사람은 서버가 한 번만 센다).
   playCounts:async q=>{const a=await engine();if(a===ServerApi&&typeof ServerApi.playCounts==='function')return ServerApi.playCounts(q||{});try{return await a.call('playCounts',q||{})}catch{return {games:[],today:''}}},
   countPlay:countPlayNow,
   taps:async(video,tap={})=>{const a=await engine();return a===ServerApi&&typeof ServerApi.taps==='function'?ServerApi.taps(video,tap):a.call('taps',{video,...(tap&&typeof tap==='object'?tap:{})})},
   played:(game,shareId='')=>countPlayNow(game,shareId),
   plays:q=>call('plays',q),
   // #3021: 발견 게시물 '뭐야, 이 사람? / 뭐야, 이거?' — 서버 층이 있을 때만. 없으면 빈 목록·null.
   discoverList:async q=>{const a=await engine();return a===ServerApi&&typeof ServerApi.discoverList==='function'?ServerApi.discoverList(q||{}):[]},
   discoverRead:async id=>{const a=await engine();return a===ServerApi&&typeof ServerApi.discoverRead==='function'?ServerApi.discoverRead(id):null},
   discoverCreate:async p=>{const a=await engine();if(a!==ServerApi)throw Error('404');return ServerApi.discoverCreate(p)},
   discoverUpdate:async(id,p)=>{const a=await engine();if(a!==ServerApi)throw Error('404');return ServerApi.discoverUpdate(id,p)},
   discoverRemove:async id=>{const a=await engine();if(a!==ServerApi)throw Error('404');return ServerApi.discoverRemove(id)},
   discoverReact:async(id,kind,on)=>{const a=await engine();if(a!==ServerApi)throw Error('404');return ServerApi.discoverReact(id,kind,on)},
   // #3021 5번: 세계 첫눈 지도 — 공개 게시물의 대상 나라 집계(빈 나라는 채우지 않는다). 미리 보기에서는 빈 지도.
   discoveryCountries:async()=>{const a=await engine();return a===ServerApi&&typeof ServerApi.discoveryCountries==='function'?ServerApi.discoveryCountries():{countries:[],total:0}},
   // #3021 5번: 반응할 때 내 나라 보이기(기본 꺼짐)와 내 나라 고르기.
   countryConsent:async()=>{const a=await engine();if(a===ServerApi&&typeof ServerApi.countryConsent==='function')return ServerApi.countryConsent();return previewState().countryOn===true},
   saveCountryConsent:async on=>{const a=await engine();if(a===ServerApi&&typeof ServerApi.saveCountryConsent==='function')return ServerApi.saveCountryConsent(on);previewSave({countryOn:on===true});return on===true},
   myCountry:async()=>{const a=await engine();if(a===ServerApi&&typeof ServerApi.myCountry==='function')return ServerApi.myCountry();const c=String(previewState().country||'').toLowerCase();return /^[a-z]{2}$/.test(c)?c:''},
   saveMyCountry:async code=>{const a=await engine();if(a===ServerApi&&typeof ServerApi.saveMyCountry==='function')return ServerApi.saveMyCountry(code);const raw=String(code??'').trim().toLowerCase(),c=/^[a-z]{2}$/.test(raw)?raw:'';previewSave({country:c});return c},
   // #3021 7번: 취향 닮은 러비 매칭 참여(기본 꺼짐)와 매칭에 쓸 내 공개 트리 고르기(최대 50).
   matchPrefs:async()=>{const a=await engine();if(a===ServerApi&&typeof ServerApi.matchPrefs==='function')return ServerApi.matchPrefs();const v=previewState();return {matchOn:v.matchOn===true,treeIds:previewTreeIds(v)}},
   saveMatchPrefs:async(p={})=>{const a=await engine();if(a===ServerApi&&typeof ServerApi.saveMatchPrefs==='function')return ServerApi.saveMatchPrefs(p);const cur=previewState(),next={matchOn:p&&p.matchOn!==undefined?p.matchOn===true:cur.matchOn===true,treeIds:p&&p.treeIds!==undefined?(Array.isArray(p.treeIds)?p.treeIds.map(String).slice(0,50):[]):previewTreeIds(cur)};previewSave(next);return {matchOn:next.matchOn,treeIds:next.treeIds}},
   // #3213 닮은 러비(5.1): 서버가 견준 것만 있다. 미리 보기에서는 지어내지 않는다.
   kin:async()=>{const a=await engine();return a===ServerApi?ServerApi.kin():{on:false,trees:0,people:[]}},
   // #3105 내 재생목록: 서버 저장만 있다. 서버가 없는 미리 보기에서는 쓰지 않는다(기기에만 두지 않는다).
   playlists:async()=>{const a=await engine();return a===ServerApi?ServerApi.playlists():[]},
   changePlaylists:async change=>{const a=await engine();if(a!==ServerApi)throw new Error('no_server');return ServerApi.changePlaylists(change)},
   // #3183 내 취향과 책장 차례: 계정(작업 공간)에 둔다. 서버가 없는 미리 보기에서는 null 이고 화면이 이 기기에만 둔다.
   tasteNow:()=>api===ServerApi?ServerApi.tasteNow():null,
   changeTaste:async(change,opt)=>{const a=await engine();return a===ServerApi?ServerApi.changeTaste(change,opt):null},
   shelfOrder:()=>api===ServerApi?ServerApi.shelfOrder():[],
   saveShelfOrder:async ids=>{const a=await engine();if(a!==ServerApi)throw new Error('no_server');return ServerApi.saveShelfOrder(ids)},
   // #3115 한꺼번에 정리하기: 서버 저장만 있다.
   records:async()=>{const a=await engine();return a===ServerApi?ServerApi.records():{trees:[],shown:[]}},
   tidy:async(run,undone=null)=>{const a=await engine();if(a!==ServerApi)throw new Error('no_server');return ServerApi.tidy(run,undone)},
   matchTrees:async()=>{const a=await engine();if(a===ServerApi&&typeof ServerApi.matchTrees==='function')return ServerApi.matchTrees();const rows=typeof Store==='object'&&Array.isArray(Store.trees)?Store.trees:[];
     return rows.map(t=>({id:t.key,name:t.name,open:t.open===true})).sort((x,y)=>Number(y.open)-Number(x.open)||x.name.localeCompare(y.name))},
   // #3021 6번: 취향 월드컵 — 공개·내 목록, 하나 읽기, 만들기·고치기·지우기, 참여 기록. 서버 층이 있을 때만.
   cupList:async q=>{const a=await engine();return a===ServerApi&&typeof ServerApi.cups==='function'?ServerApi.cups(q||{}):[]},
   cupRead:async id=>{const a=await engine();return a===ServerApi&&typeof ServerApi.cup==='function'?ServerApi.cup(id):null},
   cupCreate:async p=>{const a=await engine();if(a!==ServerApi)throw Error('404');return ServerApi.saveCup(p)},
   cupUpdate:async(id,p)=>{const a=await engine();if(a!==ServerApi)throw Error('404');return ServerApi.saveCup({...p,cupId:id})},
   cupRemove:async id=>{const a=await engine();if(a!==ServerApi)throw Error('404');return ServerApi.removeCup(id)},
   cupPlay:async(id,p)=>{const a=await engine();if(a!==ServerApi)throw Error('404');return ServerApi.playCup(id,p)},
   handleInfo:async()=>{const a=await engine();return a===ServerApi&&typeof ServerApi.handleInfo==='function'?ServerApi.handleInfo():null},
   setHandle:async v=>{const a=await engine();if(a!==ServerApi)throw Error('404');return ServerApi.setHandle(v)},
   // 둘러보기: {trees, shelf(대문 트리의 수), follows}. 트리는 주인이 공개한 것만 나온다.
   browse:()=>call('browse'),
   channels:body=>call('channels',body||{}),
   // #3000 묶음 D: 러비 목록 · 사람 화면 · 사람 모으기 · 빠졌다(5 전용 경로, 공개 읽기는 로그인 없이도)
   lovees:()=>call('lovees'),
   person:person=>call('person',{person}),
   collect:(person,on)=>call('collect',{person,on}),
   collects:()=>call('collects'),
   crush:person=>call('crush',{person}),
   crushes:()=>call('crushes'),
   open:(treeKey,on)=>call('open',{treeKey,on}),
   follows:()=>call('follows'),
   follow:(who,on)=>call('follow',{who,on}),
   // 알림: 4.1 처럼 news() 를 부르면(목록을 열면) 서버가 읽음으로 남긴다. newsUnread() 는 안 읽은 수만 센다.
   news:(q={})=>call('news',q),
   newsUnread:(q={})=>call('newsUnread',q),
   read:(ids=null)=>call('read',{ids}),
   // #3000 묶음 F: 축하 공유 상태(LOVETREE 5 공유 행 하나에 얹는다) · 공유 만들기/취소. 서버가 없으면(샘플 층) null.
   shareState:async shareId=>{if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.shareState(shareId):null},
   saveShareState:async(shareId,state,more)=>{if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.saveShareState(shareId,state,more):null},
   shareTree:async(treeKey,mode,options)=>{
     if(!ServerApi.mode())await ServerApi.probe();
     return ServerApi.mode()==='server'?ServerApi.shareTree(treeKey,mode,options):''
   },
   // #3034: 이미 있는 공유 번호만 읽기(만들지 않음) · 놀이 공개 범위 바꾸기.
   treeShare:async treeKey=>{if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.shareOf(treeKey):''},
   setPlayVisibility:async(playId,visibility)=>{if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.savePlayVisibility(playId,visibility):null},
   revokeShare:async shareId=>{if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.revokeShare(shareId):false},
   // #3135: 읽기 전용 공유 목록·공개 상태와 공개 상태만 바꾸는 길.
   listMyShares:async()=>{if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.listMyShares():[]},
   treeVisibilityAll:async()=>{if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.treeVisibilityAll():null},
   treeVisibility:async treeKey=>{if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.getTreeVisibility(treeKey):null},
   treeAccess:async treeKey=>{if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.treeAccess(treeKey):null},
   shareStamp:treeKey=>ServerApi.shareStamp(treeKey),
   setTreeDiscover:async(treeKey,on,shareId)=>{
     if(!ServerApi.mode())await ServerApi.probe();
     return ServerApi.mode()==='server'?ServerApi.setTreeDiscover(treeKey,on,shareId):null
   },
   setTreeVisibility:async(treeKey,vis)=>{if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.setTreeVisibility(treeKey,vis):false},
   // #3000 묶음 C: 트리 전용 값(서버 표 lovetree_v5_tree_extras). 서버가 없는 곳(샘플 층)에서는 null 을 돌려준다.
   treeExtras:(treeId)=>treeId==='ex'?Promise.resolve(null):ServerApi.mode()==='server'?ServerApi.readExtras({treeId}):Promise.resolve(null),
   saveTreeExtras:async(treeId,part)=>{if(treeId==='ex')return {};if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.saveExtras(treeId,part):null},
   saveTreeExtrasStrict:async(treeId,part)=>{if(treeId==='ex')return {};if(!ServerApi.mode())await ServerApi.probe();return ServerApi.mode()==='server'?ServerApi.saveExtrasStrict(treeId,part):null},
   importExtras:()=>ServerApi.mode()==='server'?ServerApi.importLocalExtras():Promise.resolve(null)
 })
})();
