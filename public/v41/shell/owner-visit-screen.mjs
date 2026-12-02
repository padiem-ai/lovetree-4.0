// #1443 2단계 방문하기 — 개인 페이지에서 사람의 공개 트리를 기존 #visit 화면으로 연다.
// 데이터는 서버의 공개 방문 읽기만, 편집은 window.LT41.visitReadOnly 신호 하나로 막는다.
import {visitSelectionRoute} from '../selection-location.mjs';
import {setVisitMode,setVisitPrefs,setVisitTheme,isVisitMode} from '../visit-mode.mjs';

export const VISIT_FILES={shelf:'track32-bookshelf.html',tree:'track61-tree.html',book:'track59-sketchbook.html',board:'track58-pinboard.html',network:'track56-network.html'};

export const personVisitView=hash=>{
 const parts=String(hash).split('/');
 return Object.hasOwn(VISIT_FILES,parts[2]||'')?parts[2]:null;
};

export function captureVisitStorage(storage=globalThis){
 const read=kind=>{try{const source=storage[kind+'Storage'];return Object.fromEntries(Object.keys(source).sort().map(key=>[key,String(source.getItem(key))]));}catch{return {};};};
 return {local:read('local'),session:read('session')};
}

function restoreStorage(snapshot){
 // 방문 중 보호한 lt41.*·lovetree.v41.* 값만 되돌린다. 로그인 표식 등 다른 키는 건드리지 않는다.
 const protectedKey=key=>/^(lt41\.|lovetree\.v41\.)/.test(String(key));
 for(const [kind,values] of Object.entries(snapshot||{})){
  const storage=globalThis[kind+'Storage'];
  const wanted=new Set(Object.keys(values));
  for(const key of Object.keys(storage))if(protectedKey(key)&&!wanted.has(key))storage.removeItem(key);
  for(const [key,value] of Object.entries(values))if(protectedKey(key))storage.setItem(key,value);
 }
}

export function createOwnerVisitScreen({$,shareApi,load,show,writeLocation,setCurrent,setSource,setActiveShareId,setHandled,flowNavigation,personScreen,applyTheme}){
 let handle='',active=false,entryHash='',fromApp=false,token=0,snapshot=null,band=null,currentShareId='',entryScroll=null,entryHistoryLength=0;
 function paintBand(){
  if(!band){band=document.createElement('div');band.id='owner-visit-band';$('stage').before(band);}
  const text=document.createElement('span');text.className='owner-visit-caption';text.textContent='@'+handle+'의 러브트리 방문 중 · 나가기';
  band.setAttribute('role','region');band.setAttribute('aria-label','방문하기 상태');
  band.replaceChildren(text);
  const home=document.createElement('a');home.className='owner-visit-home';home.href='#u/'+handle;home.textContent='개인 페이지';
  const exit=document.createElement('button');exit.id='owner-visit-exit';exit.type='button';exit.textContent='방문 나가기';
  exit.setAttribute('aria-label','방문하기 나가기');exit.onclick=leave;
  band.append(home,exit);band.hidden=false;document.body.classList.add('owner-visit-screen');
 }
 function hideBand(){document.body.classList.remove('owner-visit-screen');if(band)band.hidden=true;}
 async function leave(){
  token+=1;
  const next=fromApp?entryHash:'#u/'+handle;
  // 방문 중 보기를 옮기며 쌓인 기록과 방문으로 들어온 기록 한 칸을 되돌려 들어오기 전 화면으로 간다.
  const back=fromApp?entryHistoryLength-history.length-1:0;
  if(back<0)history.go(back);else location.hash=next;
 }
 function finish(){
  if(!active)return;
  active=false;
  setVisitMode(false);
  // 방문 중 막아 둔 내 기기 저장을 방문 전 값으로 되돌린다(읽기·쓰기 모두 막혀 보통은 이미 같다).
  if(snapshot){restoreStorage(snapshot);snapshot=null;}
  // 나가면 주인 테마가 아닌 내 테마로 돌아온다(기기 저장값은 그대로다).
  applyTheme?.();
  if(fromApp&&entryScroll!=null&&/^#u\//.test(location.hash))personScreen?.rememberScroll?.(entryScroll);
  entryScroll=null;
  hideBand();
  flowNavigation();
 }
 function missing(){finish();const empty=$('empty');if(!empty)return;empty.hidden=false;$('empty-sample').hidden=true;$('empty-records').hidden=true;$('empty-file').hidden=true;$('view').hidden=true;$('view-next').hidden=true;
  empty.querySelector('h1').textContent='없는 페이지예요';
  empty.querySelector('p').textContent='주소가 바뀌었거나 볼 수 있는 공개 트리가 없어요.';}
 async function reveal(my,hash,body,requestedView){
  if(my!==token||location.hash!==hash)return;
  if(!body?.tree?.moments?.length){missing();return;}
  const metadata=body.visit,view=Object.hasOwn(VISIT_FILES,requestedView)?requestedView:metadata.view;
  const theme=metadata.prefs?.theme==='garden'?'garden':'night';
  setVisitMode(true);setVisitPrefs({...metadata.prefs,theme});setVisitTheme(theme);
  currentShareId=metadata.shareId;setActiveShareId(currentShareId);
  setCurrent(VISIT_FILES[view]);
  load({revision:0,state:{version:1,trees:[body.tree],prefs:{...metadata.prefs,theme}},visitShelf:Array.isArray(body.shelf)?body.shelf:[]},'share',{treeId:body.tree.id,momentId:metadata.entryMomentId||''});
  const canonical=visitSelectionRoute(currentShareId,view);
  setHandled(/^#u\/[^/]+\/(?:shelf|tree|book|board|network)$/.test(hash)?hash:canonical);
  show(VISIT_FILES[view],false);
  writeLocation('replace');
  setHandled(location.hash);
  paintBand();flowNavigation();
 }
 async function openShare(id,view='tree'){
  if(!isVisitMode())return openRoute({handle});
  const my=++token,hash=location.hash;
  const answer=await shareApi.readVisit(id);
  if(my!==token||location.hash!==hash)return;
  if(!answer?.ok){missing();return;}
  await reveal(my,hash,answer,view);
 }
 async function openRoute({handle:requested='',view='shelf',initial=false}={}){
  const owner=(requested||handle).trim().toLowerCase();
  if(!owner)return;
  if(isVisitMode()&&owner===handle){
   // 보기만 옮길 때는 지금 보고 있는 트리를 그대로 두고 화면만 바꾼다(서재에서 다른 트리를 고르면 openShare로 간다).
   return openShare(currentShareId,view);
  }
  handle=owner;
  if(!active){entryHash=!initial?location.hash:'#u/'+owner;fromApp=!initial;entryScroll=fromApp?$('person-page')?.scrollTop??null:null;entryHistoryLength=history.length;active=true;snapshot=captureVisitStorage();}
  const my=++token,hash=location.hash;
  paintBand();
  const answer=await shareApi.readOwnerVisit(owner);
  if(my!==token||location.hash!==hash)return;
  if(!answer?.ok){missing();return;}
  await reveal(my,hash,answer,view);
 }
 return {openRoute,openShare,leave,finish,current:()=>({handle,shareId:currentShareId}),isOpen:()=>active};
}
