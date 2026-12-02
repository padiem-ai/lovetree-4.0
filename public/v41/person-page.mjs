// #1443 1단계 개인 페이지 — @아이디로 그 사람의 공개 트리와 최근 공개 순간을 본다.
// 둘러보기처럼 머리줄 아래를 채우는 화면(비모달 칸)이고 보는 사람의 테마를 쓴다.
// 무엇이 공개인지는 서버(GET /api/public/people/:handle)가 정한다 — 화면에서 골라 숨기지 않는다.
// 서재 책 표지(visitShelfBooks·coverStyle), 팔로우 부품, 공개 트리 감상 주소(#share/<id>/<보기>)를 그대로 쓴다.
import {openDialog} from './dialog-host.mjs';
import {createCommunityApi} from './community-api.mjs';
import {parsePersonHash,personVisitHash,personShareUrl} from './person-route.mjs';
import {visitShelfBooks,coverStyle,COVER_PALETTE} from './views/shelf/shelf-model.mjs';
import {setThumbnailCandidates} from './thumb-fallback.mjs';
import {displayTreeTitle} from './tree-name.mjs';
import {newsDayLabel} from './my-news.mjs';

export const PERSON_DIALOG_ID='person-page';
export const PERSON_NOT_FOUND='없는 페이지예요';
export const PERSON_NOT_FOUND_NOTE='주소가 바뀌었거나 볼 수 있는 공개 트리가 없어요.';

export function personSummary(person,year=new Date().getFullYear()){
 const count=Number(person?.treeCount)||0;
 const last=newsDayLabel(person?.lastMomentDate,year);
 return `공개 트리 ${count}개`+(last?` · 마지막 순간 ${last}`:'');
}

const el=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!=null)node.textContent=text;return node;};
const shareHash=(shareId,view,momentId='')=>'#share/'+encodeURIComponent(shareId)+'/'+(['book','board','network'].includes(view)?view:'book')+(typeof momentId==='string'&&momentId?'?moment='+encodeURIComponent(momentId):'');

export function createPersonScreen({$=id=>document.getElementById(id),api=createCommunityApi(),follows=()=>null,notify=()=>{},setHandled=()=>{},flowNavigation=()=>{},endVisit=()=>{},closeCommunity=()=>{}}={}){
 const dialog=$(PERSON_DIALOG_ID);
 if(!dialog)return {isOpen:()=>false,openRoute(){},close(){}};
 let token=0,shown='',cameFromApp=false,opener=null,followButton=null,pendingScroll=null;
 const page=el('div','person-page');
 const top=el('div','person-top');
 const back=el('button','person-back','←');back.type='button';back.setAttribute('aria-label','돌아가기');
 top.append(back);
 const body=el('div','person-body');
 page.append(top,body);
 dialog.replaceChildren(page);

 function goBack(){
  // 앱 안에서 들어왔으면 이전 화면(보던 쇼츠·감상)으로, 주소로 바로 열었으면 둘러보기로 간다.
  if(cameFromApp)history.back();
  else location.hash='#explore';
 }
 back.onclick=goBack;
 dialog.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||event.defaultPrevented)return;
  if([...document.querySelectorAll('dialog[open]')].some(node=>node!==dialog&&node.matches(':modal')))return;
  event.preventDefault();goBack();
 });

 function detachFollow(){if(followButton)follows()?.detach(followButton);followButton=null;}
 function focusTitle(){dialog.querySelector('#person-title')?.focus({preventScroll:true});}
 function paint(...nodes){detachFollow();body.replaceChildren(...nodes);dialog.scrollTop=0;}

 function paintLoading(){
  const status=el('p','person-status','불러오는 중이에요.');status.setAttribute('role','status');
  paint(status);
 }
 function paintMissing(){
  const box=el('section','person-missing');
  const title=el('h1','person-missing-title',PERSON_NOT_FOUND);title.id='person-title';title.tabIndex=-1;
  const home=el('a','primary person-explore','둘러보기로 가기');home.href='#explore';
  box.append(title,el('p','person-missing-note',PERSON_NOT_FOUND_NOTE),home);
  paint(box);
 }
 function paintError(handle){
  const box=el('section','person-missing');
  const title=el('h1','person-missing-title','페이지를 불러오지 못했어요');title.id='person-title';title.tabIndex=-1;
  const retry=el('button','person-retry','다시 시도');retry.type='button';
  retry.onclick=()=>{void load(handle);};
  box.append(title,el('p','person-missing-note','잠시 뒤 다시 시도해 주세요.'),retry);
  paint(box);
 }
 async function copyAddress(handle,notice){
  const url=personShareUrl(handle);
  notice.textContent='';
  try{
   if(globalThis.navigator?.clipboard?.writeText)await navigator.clipboard.writeText(url);
   else{const box=el('textarea');box.value=url;document.body.append(box);box.select();document.execCommand?.('copy');box.remove();}
   notify('주소를 복사했어요');
  }catch{notice.textContent='복사하지 못했어요. 주소: '+url;}
 }
 function treeItem(book,tree){
  const item=el('li','person-tree');
  const link=el('a','person-book');link.href=shareHash(tree.shareId,tree.view);
  const cover=el('span','book-cover');cover.setAttribute('aria-hidden','true');
  cover.setAttribute('style',coverStyle(book));
  if(book.design)cover.dataset.coverDesign=book.design;
  // 서재와 같은 규칙(#212): 사진 표지에는 제목을 올리지 않고, 색·디자인 표지에만 제목을 쓴다.
  if(book.coverMedia){
   const img=el('img','book-cover-media');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
   img.onerror=()=>{img.replaceWith(el('strong','cover-title',book.name));cover.classList.remove('has-media');};
   img.src=book.coverMedia;
   cover.classList.add('has-media');
   cover.append(img);
  }else cover.append(el('strong','cover-title',book.name));
  link.append(cover,el('span','person-book-title',book.name),el('span','person-book-meta','순간 '+(Number(tree.momentCount)||0)+'개'));
  item.append(link);
  return item;
 }
 function momentItem(moment,view){
  const item=el('li','person-moment-item');
  const link=el('a','person-moment');link.href=shareHash(moment.shareId,view,moment.momentId);
  const art=el('span','person-moment-art');art.setAttribute('aria-hidden','true');
  const title=String(moment.title||'').trim()||'제목 없는 순간';
  if(moment.thumbnail){
   const img=el('img','person-moment-image');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
   art.append(img);
   setThumbnailCandidates(img,[moment.thumbnail],{video:true,vertical:moment.vertical===true});
  }else art.append(el('span','person-moment-mark',title.slice(0,1)));
  const day=newsDayLabel(moment.date)||String(moment.date||'');
  link.append(art,el('span','person-moment-title',title),el('span','person-moment-meta',[displayTreeTitle(moment.treeTitle||''),day].filter(Boolean).join(' · ')));
  item.append(link);
  return item;
 }
 function paintPerson({person,trees,moments}){
  const handle=person.handle;
  const head=el('header','person-head');
  const avatar=el('span','person-avatar',handle.slice(0,1));avatar.setAttribute('aria-hidden','true');
  const names=el('div','person-names');
  if(person.aiTester===true)names.append(el('span','person-ai','✦ AI 명예회원'));
  const title=el('h1','person-handle','@'+handle);title.id='person-title';title.tabIndex=-1;
  names.append(title,el('p','person-summary',personSummary(person)));
  // 로그아웃 팔로우 안내(공통 로그인 안내 부품)는 이 칸 맨 위에 붙는다.
  const act=el('div','person-act');act.dataset.loginHost='';
  const actions=el('div','person-actions');
  const follow=el('button','person-follow');follow.type='button';follow.hidden=true;
  const copy=el('button','person-copy','주소 복사');copy.type='button';
  const visit=el('a','primary person-visit','방문하기');visit.href=personVisitHash(handle,'shelf');
  visit.title='그 사람의 공개 트리 서재를 읽기 전용으로 엽니다.';
  const notice=el('p','person-notice');notice.setAttribute('role','status');
  copy.onclick=()=>{void copyAddress(handle,notice);};
  actions.append(follow,copy,visit);
  act.append(actions,notice);
  head.append(avatar,names,act);

  const momentItems=Array.isArray(moments)?moments:[];
  const momentViewOf=new Map(trees.map(tree=>[tree.shareId,tree.view]));
  const momentSection=el('section','person-section person-moments');momentSection.setAttribute('aria-labelledby','person-moments-title');
  const momentTitle=el('h2','person-section-title','최근 공개 순간');momentTitle.id='person-moments-title';
  const momentList=el('ul','person-moment-list');
  momentList.setAttribute('aria-label','최근 공개 순간, 휴대폰에서는 옆으로 밀어 보세요');
  for(const moment of momentItems)momentList.append(momentItem(moment,momentViewOf.get(moment.shareId)));
  momentSection.append(momentTitle,momentList);

  const treeSection=el('section','person-section person-trees');treeSection.setAttribute('aria-labelledby','person-trees-title');
  const treeTitle=el('h2','person-section-title','공개 트리');treeTitle.id='person-trees-title';
  const treeList=el('ul','person-tree-list');
  const books=visitShelfBooks(trees.map(tree=>({...tree,title:tree.title||'트리'})),[],COVER_PALETTE,displayTreeTitle);
  books.forEach((book,i)=>treeList.append(treeItem(book,trees[i])));
  treeSection.append(treeTitle,treeList);

  // 최근 공개 순간을 공개 트리보다 먼저 둔다 — 많은 표지 때문에 감상할 순간이 아래로 밀리지 않는다.
  paint(head,...(momentItems.length?[momentSection]:[]),treeSection);
  followButton=follow;
  follows()?.bind(follow,handle,{treeCount:Number(person.treeCount)||0,label:'팔로우',followingLabel:'팔로우 중',confirmUnfollow:true,notice});
 }
 async function load(handle){
  const my=++token;
  shown=handle;
  if(!handle){paintMissing();focusTitle();return;}
  paintLoading();
  const answer=await api.person(handle);
  if(my!==token||!dialog.open)return;
  const ok=answer?.ok&&answer.person&&typeof answer.person.handle==='string'&&Array.isArray(answer.trees)&&answer.trees.length>0;
  if(ok)paintPerson({person:answer.person,trees:answer.trees,moments:Array.isArray(answer.moments)?answer.moments:[]});
  else if(answer?.ok||answer?.status===404)paintMissing();
  else paintError(handle);
  // #1443 2단계: 사람 아이디 방문에서 돌아오면 들어가기 전 스크롤 자리를 되돌린다.
  if(pendingScroll!=null){dialog.scrollTop=pendingScroll;pendingScroll=null;}
  focusTitle();
 }
 function open(){
  if(dialog.open)return;
  const active=document.activeElement;
  opener=active&&active!==document.body&&!dialog.contains(active)?active:null;
  closeCommunity();
  openDialog(dialog,{modal:false});
  document.body.classList.add('person-screen');
  // 둘러보기와 같이 방문 상태(공유 감상의 읽기 전용 쓰기 막기)를 끝낸다.
  endVisit();
 }
 function openRoute({initial=false}={}){
  const route=parsePersonHash(location.hash);
  if(!route)return;
  cameFromApp=!initial;
  setHandled(location.hash);
  const wasOpen=dialog.open;
  open();
  flowNavigation();
  if(wasOpen&&route.handle===shown&&body.querySelector('#person-title'))return;
  void load(route.handle);
 }
 function close(){
  if(!dialog.open)return;
  token+=1;shown='';
  detachFollow();
  dialog.open=false;
  document.body.classList.remove('person-screen');
  flowNavigation();
  if(opener?.isConnected&&opener.getClientRects?.().length)opener.focus({preventScroll:true});
  opener=null;
 }
 function rememberScroll(value){pendingScroll=Number.isFinite(value)?value:null;}
 return {isOpen:()=>dialog.open,openRoute,close,rememberScroll};
}
