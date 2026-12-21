// #1443 개인 페이지(1·2단계) — @아이디로 그 사람의 공개 트리와 최근 공개 순간을 본다.
// #2504 2단계: 대표가 고른 C안 모양 — 머리(이름·트리·순간 수·소개 한 줄) + 공개 트리 카드 줄 + 최근 순간 격자('순간 모두 보기').
// 둘러보기처럼 머리줄 아래를 채우는 화면(비모달 칸)이고 보는 사람의 테마를 쓴다.
// 무엇이 공개인지는 서버(GET /api/public/people/:handle, 순간 더 보기는 …/moments)가 정한다 — 화면에서 골라 숨기지 않는다.
// 팔로우 부품과 공개 트리 감상 주소(#share/<id>/<보기>)를 그대로 쓴다. 문구는 모두 ko·en 사전(t)이다.
// #2824 D: 주인이 쓴 한마디(없으면 자동 소개 줄)와 대표 트리 큰 카드(주인이 고른 것, 없으면 최근 활동 트리), 그 아래 '다른 공개 트리'.
import {openDialog} from './dialog-host.mjs';
import {createCommunityApi} from './community-api.mjs';
import {parsePersonHash,personHash,personVisitHash,personShareUrl} from './person-route.mjs';
import {setThumbnailCandidates} from './thumb-fallback.mjs';
import {displayTreeTitle} from './tree-name.mjs';
import {newsDayLabel} from './my-news.mjs';
import {t} from './i18n/index.mjs';

export const PERSON_DIALOG_ID='person-page';
const INTRO_SUBJECTS=3;

/** 머리 줄에 놓는 사실들: 공개 트리 수 · 팔로워 수 · 순간 수 · 마지막 순간. 값이 없으면 그 칸은 뺀다. */
export function personFacts(person,year=new Date().getFullYear()){
 const facts=[];
 const trees=Number(person?.treeCount);
 if(Number.isFinite(trees))facts.push(t('person.factTrees',{count:trees}));
 // #3001: 팔로워 수는 공개 정수다. 없거나 잘못된 값이면 칸을 두지 않는다.
 const followers=person?.followerCount;
 if(typeof followers==='number'&&Number.isFinite(followers)&&followers>=0)facts.push(t('person.factFollowers',{count:followers}));
 const moments=Number(person?.momentCount);
 if(Number.isFinite(moments))facts.push(t('person.factMoments',{count:moments}));
 const last=newsDayLabel(person?.lastMomentDate,year);
 if(last)facts.push(t('person.factLast',{date:last}));
 return facts;
}

/** 소개 한 줄: 서버에 소개 칸이 없어서 공개 트리의 '좋아하는 대상'을 모아 만든다(새 칸 없음). */
export function personIntro(trees){
 const subjects=[];
 for(const tree of Array.isArray(trees)?trees:[]){
  const subject=String(tree?.subject||'').trim();
  if(subject&&!subjects.includes(subject))subjects.push(subject);
 }
 if(!subjects.length)return '';
 const shown=subjects.slice(0,INTRO_SUBJECTS).join(' · ');
 return subjects.length>INTRO_SUBJECTS?t('person.introMore',{subjects:shown,count:subjects.length-INTRO_SUBJECTS}):t('person.intro',{subjects:shown});
}

/** 대표 트리: 주인이 고른 트리가 이 페이지에 있으면 그것, 아니면 서버 목록의 첫 트리(최근 활동순 — 둘러보기 자동 대표와 같다). */
export function representativeTree(person,trees){
 const list=Array.isArray(trees)?trees.filter(tree=>tree&&typeof tree.shareId==='string'):[];
 const chosenId=typeof person?.representativeShareId==='string'?person.representativeShareId:'';
 const chosen=chosenId?list.find(tree=>tree.shareId===chosenId):null;
 if(chosen)return {tree:chosen,chosen:true};
 return list.length?{tree:list[0],chosen:false}:null;
}
/** 한마디: 서버가 준 글(본인이 썼고 숨기지 않은 것)만 한 줄로. 없으면 ''. */
export function personBio(person){return typeof person?.bio==='string'?person.bio.replace(/\s+/g,' ').trim():'';}

const el=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!=null)node.textContent=text;return node;};
const shareHash=(shareId,view,momentId='')=>'#share/'+encodeURIComponent(shareId)+'/'+(['book','board','network'].includes(view)?view:'book')+(typeof momentId==='string'&&momentId?'?moment='+encodeURIComponent(momentId):'');

// 그림 칸: 서버가 준 썸네일을 공통 썸네일 부품(#1805)으로 그린다. 그림이 없으면 제목 첫 글자.
function artBox(className,url,title,{vertical=false}={}){
 const art=el('span',className);art.setAttribute('aria-hidden','true');
 if(url){
  const img=el('img','person-art-image');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
  art.append(img);
  setThumbnailCandidates(img,[url],{video:true,vertical});
 }else art.append(el('span','person-art-mark',String(title||'').trim().slice(0,1)));
 return art;
}

export function createPersonScreen({$=id=>document.getElementById(id),api=createCommunityApi(),follows=()=>null,notify=()=>{},setHandled=()=>{},flowNavigation=()=>{},endVisit=()=>{},closeCommunity=()=>{},isAuthChecking=()=>false,waitAuthSettled=()=>Promise.resolve()}={}){
 const dialog=$(PERSON_DIALOG_ID);
 if(!dialog)return {isOpen:()=>false,openRoute(){},close(){}};
 let token=0,shown='',cameFromApp=false,opener=null,followButton=null,pendingScroll=null,personView=null;
 const page=el('div','person-page');
 const top=el('div','person-top');
 const back=el('button','person-back','←');back.type='button';back.setAttribute('aria-label',t('person.back'));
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
  const status=el('p','person-status',t('person.loading'));status.setAttribute('role','status');
  paint(status);
 }
 function paintMissing(){
  const box=el('section','person-missing');
  const title=el('h1','person-missing-title',t('person.missingTitle'));title.id='person-title';title.tabIndex=-1;
  const home=el('a','primary person-explore',t('person.explore'));home.href='#explore';
  box.append(title,el('p','person-missing-note',t('person.missingNote')),home);
  paint(box);
 }
 function paintError(handle){
  const box=el('section','person-missing');
  const title=el('h1','person-missing-title',t('person.errorTitle'));title.id='person-title';title.tabIndex=-1;
  const retry=el('button','person-retry',t('person.retry'));retry.type='button';
  retry.onclick=()=>{void load(handle);};
  box.append(title,el('p','person-missing-note',t('person.errorNote')),retry);
  paint(box);
 }
 async function copyAddress(handle,notice){
  const url=personShareUrl(handle);
  notice.textContent='';
  try{
   if(globalThis.navigator?.clipboard?.writeText)await navigator.clipboard.writeText(url);
   else{const box=el('textarea');box.value=url;document.body.append(box);box.select();document.execCommand?.('copy');box.remove();}
   notify(t('person.copied'));
  }catch{notice.textContent=t('person.copyFailed',{url});}
 }
 // 트리마다 고정 색(--lt-tree-1~6)의 점 — 순간 카드가 어느 트리 것인지 구분한다.
 function treeDot(number){
  const dot=el('span','person-dot');dot.dataset.tree=String(number);dot.setAttribute('aria-hidden','true');
  return dot;
 }
 function treeItem(tree){
  const item=el('li','person-tree');
  const link=el('a','person-tree-link');link.href=shareHash(tree.shareId,tree.view);
  const title=displayTreeTitle(tree.title||'')||t('person.treeUntitled');
  const art=artBox('person-tree-thumb',tree.cover?.thumbnailUrl||'',title,{vertical:tree.cover?.vertical===true});
  art.append(el('span','person-badge',t('person.treeBadge',{count:Number(tree.momentCount)||0})));
  const last=newsDayLabel(tree.lastMomentDate);
  const meta=[String(tree.subject||'').trim(),last?t('person.treeLast',{date:last}):''].filter(Boolean).join(' · ');
  link.append(art,el('span','person-tree-title',title));
  if(meta)link.append(el('span','person-tree-meta',meta));
  item.append(link);
  return item;
 }
 function repCard({tree,chosen},handle){
  const section=el('section','person-section person-rep');section.setAttribute('aria-labelledby','person-rep-title');
  const heading=el('h2','person-section-title',t('person.repTitle'));heading.id='person-rep-title';
  const link=el('a','person-rep-card');link.href=shareHash(tree.shareId,tree.view);
  const title=displayTreeTitle(tree.title||'')||t('person.treeUntitled');
  const art=artBox('person-rep-art',tree.cover?.thumbnailUrl||'',title,{vertical:tree.cover?.vertical===true});
  const text=el('span','person-rep-text');
  text.append(el('span','person-rep-label',chosen?t('person.repChosen',{handle}):t('person.repAuto')),el('span','person-rep-title',title));
  const subject=String(tree.subject||'').trim();
  if(subject)text.append(el('span','person-rep-story',subject));
  const last=newsDayLabel(tree.lastMomentDate);
  text.append(el('span','person-rep-meta',[t('person.repMoments',{count:Number(tree.momentCount)||0}),last?t('person.treeLast',{date:last}):''].filter(Boolean).join(' · ')));
  link.append(art,text);
  section.append(heading,link);
  return section;
 }
 function momentItem(moment,view,number){
  const item=el('li','person-moment-item');
  const link=el('a','person-moment');link.href=shareHash(moment.shareId,view,moment.momentId);
  const title=String(moment.title||'').trim()||t('person.momentUntitled');
  const art=artBox('person-moment-art',moment.thumbnail||'',title,{vertical:moment.vertical===true});
  const day=newsDayLabel(moment.date)||String(moment.date||'');
  const meta=el('span','person-moment-meta');
  meta.append(treeDot(number),el('span','person-meta-text',[displayTreeTitle(moment.treeTitle||''),day].filter(Boolean).join(' · ')));
  link.append(art,el('span','person-moment-title',title),meta);
  item.append(link);
  return item;
 }
 function paintFacts(summary, person, empty) {
  summary.replaceChildren();
  // #3001: 공개 트리가 없어도 팔로워 수가 있으면 머리 줄에 보여 준다.
  const facts = personFacts(empty ? { followerCount: person.followerCount } : person);
  facts.forEach((text, index) => { if (index) summary.append(' · '); summary.append(el('span', 'person-fact', text)); });
  return facts.length;
 }
 function followerSectionFor(person) {
  if (!Array.isArray(person?.followers)) return null;
  const section = el('section', 'person-section person-followers'); section.setAttribute('aria-labelledby', 'person-followers-title');
  const total = typeof person.followerCount === 'number' && Number.isFinite(person.followerCount) && person.followerCount >= 0 ? person.followerCount : person.followers.length;
  const heading = el('h2', 'person-section-title', t('person.followersTitle')); heading.id = 'person-followers-title';
  heading.append(el('span', 'person-section-count', String(total)));
  section.append(heading);
  const list = el('ul', 'person-followers-list');
  for (const value of person.followers) {
   const name = typeof value === 'string' ? value.trim() : '';
   if (!name) continue;
   const item = el('li', 'person-follower');
   const link = el('a', 'person-follower-link', '@' + name); link.href = personHash(name) || '#explore';
   item.append(link); list.append(item);
  }
  if (list.childElementCount) section.append(list);
  else section.append(el('p', 'person-followers-empty', t('person.followersEmpty')));
  return section;
 }
 // #3022: 팔로우·해제 성공 직후 서버가 돌려주는 최신 팔로워 수·목록으로 머리 줄과 칸을 새로 고침 없이 바꾼다.
 async function refreshFollowers(handle) {
  const my = token;
  if (!dialog.open || shown !== handle) return;
  const answer = await api.person(handle);
  if (my !== token || !dialog.open || shown !== handle) return;
  const view = personView;
  if (!answer?.ok || !answer.person || !Array.isArray(answer.trees) || !view || view.handle !== handle || !view.names.isConnected) return;
  view.person = { ...view.person, followerCount: answer.person.followerCount, followers: answer.person.followers };
  const count = paintFacts(view.summary, view.person, view.empty);
  if (count && !view.summary.isConnected) view.title.after(view.summary);
  if (!count) view.summary.remove();
  if (Array.isArray(view.person.followers)) {
   const next = followerSectionFor(view.person);
   if (view.followerSection?.isConnected) { view.followerSection.replaceWith(next); }
   else {
    const anchor = body.querySelector('.person-moments') || body.querySelector('.person-empty');
    if (anchor) body.insertBefore(next, anchor); else body.append(next);
   }
   view.followerSection = next;
  }
 }
 function paintPerson({person,trees,moments,momentsCursor}){
  const handle=person.handle;
  // #2904: 공개 트리가 없어도 이 사람 자체는 있다 — '공개 트리 0개' 같은 빈 숫자 대신 안내 한 칸을 둔다.
  const empty=Array.isArray(trees)&&trees.length===0;
  const head=el('header','person-head');
  const avatar=el('span','person-avatar',handle.slice(0,1));avatar.setAttribute('aria-hidden','true');
  const names=el('div','person-names');
  if(person.aiTester===true)names.append(el('span','person-ai',t('person.aiMember')));
  const title=el('h1','person-handle','@'+handle);title.id='person-title';title.tabIndex=-1;
  const summary=el('p','person-summary');
  const factCount=paintFacts(summary,person,empty);
  names.append(title,...(factCount?[summary]:[]));
  // #2824 D: 주인이 쓴 한마디가 있으면 그것을, 없으면 지금처럼 공개 트리 주제로 만든 소개 줄을 둔다.
  const bio=personBio(person);
  const introText=bio||personIntro(trees);
  if(introText)names.append(el('p',bio?'person-intro person-bio':'person-intro',introText));
  // 로그아웃 팔로우 안내(공통 로그인 안내 부품)는 이 칸 맨 위에 붙는다.
  const act=el('div','person-act');act.dataset.loginHost='';
  const actions=el('div','person-actions');
  const follow=el('button','person-follow');follow.type='button';follow.hidden=true;
  const copy=el('button','person-copy',t('person.copy'));copy.type='button';
  const visit=el('a','primary person-visit',t('person.visit'));visit.href=personVisitHash(handle,'shelf');
  visit.title=t('person.visitHint');
  const notice=el('p','person-notice');notice.setAttribute('role','status');
  copy.onclick=()=>{void copyAddress(handle,notice);};
  actions.append(follow,copy,...(empty?[]:[visit]));
  act.append(actions,notice);
  head.append(avatar,names,act);

  // #2824 D: 대표 트리 큰 카드 — 그림 + 제목·좋아하는 대상·순간 수·마지막 순간.
  const picked=representativeTree(person,trees);
  const repSection=picked?repCard(picked,handle):null;
  // 다른 공개 트리 카드 줄(대표 트리를 뺀 것): 1440은 4열, 휴대폰은 옆으로 밀어 본다. 없으면 칸을 두지 않는다.
  const others=picked?trees.filter(tree=>tree!==picked.tree):trees;
  const treeSection=el('section','person-section person-trees');treeSection.setAttribute('aria-labelledby','person-trees-title');
  const treeTitle=el('h2','person-section-title',t(picked?'person.otherTreesTitle':'person.treesTitle'));treeTitle.id='person-trees-title';
  treeTitle.append(el('span','person-section-count',String(others.length)));
  const treeList=el('ul','person-tree-list');
  treeList.setAttribute('aria-label',t(picked?'person.otherTreesHint':'person.treesHint'));
  treeList.append(...others.map(treeItem));
  treeSection.append(treeTitle,treeList);

  // #3001: 팔로워 목록(공개 아이디만) — 서버가 공개 규칙으로 거른 목록을 그대로 그린다.
  const followerSection=followerSectionFor(person);

  // 최근 순간 격자(1440 3열, 390 2열) + 순간 모두 보기.
  const viewOf=new Map(trees.map(tree=>[tree.shareId,tree.view]));
  const numberOf=new Map(trees.map((tree,index)=>[tree.shareId,index%6+1]));
  const seen=new Set();
  const momentSection=el('section','person-section person-moments');momentSection.setAttribute('aria-labelledby','person-moments-title');
  const momentTitle=el('h2','person-section-title',t('person.momentsTitle'));momentTitle.id='person-moments-title';
  const momentList=el('ul','person-moment-list');
  const more=el('button','person-more');more.type='button';
  const moreNotice=el('p','person-more-notice');moreNotice.setAttribute('role','status');
  let cursor=typeof momentsCursor==='string'?momentsCursor:'',total=Number(person.momentCount)||0;
  const addMoments=list=>{
   const added=[];
   for(const moment of Array.isArray(list)?list:[]){
    if(!moment||typeof moment.momentId!=='string'||seen.has(moment.momentId))continue;
    seen.add(moment.momentId);
    const item=momentItem(moment,viewOf.get(moment.shareId),numberOf.get(moment.shareId)||1);
    momentList.append(item);added.push(item);
   }
   return added;
  };
  const paintMore=()=>{
   more.hidden=!cursor;
   if(cursor)more.textContent=t('person.momentsMore',{count:Math.max(total,seen.size)});
  };
  addMoments(moments);
  paintMore();
  more.onclick=async()=>{
   if(more.disabled||!cursor)return;
   const my=token;
   more.disabled=true;more.setAttribute('aria-busy','true');moreNotice.textContent='';
   const answer=await api.personMoments(handle,cursor);
   if(my!==token||!dialog.open)return;
   more.disabled=false;more.removeAttribute('aria-busy');
   if(!answer?.ok||!Array.isArray(answer.moments)){moreNotice.textContent=t('person.momentsMoreFailed');return;}
   const added=addMoments(answer.moments);
   cursor=typeof answer.nextCursor==='string'?answer.nextCursor:'';
   if(Number.isFinite(Number(answer.momentCount)))total=Number(answer.momentCount);
   paintMore();
   added[0]?.querySelector('a')?.focus();
  };
  momentSection.append(momentTitle,momentList,more,moreNotice);

  // #2904: '아직 공개한 트리가 없어요' — 팔로우로 이어진 사람에게는 프로필과 함께 이 한 칸을 보여 준다.
  const emptySection=empty?(()=>{const section=el('section','person-section person-empty');section.setAttribute('aria-labelledby','person-empty-title');const heading=el('h2','person-section-title',t('person.emptyTitle'));heading.id='person-empty-title';section.append(heading,el('p','person-empty-note',t('person.emptyNote')));return section;})():null;
  paint(head,...(repSection?[repSection]:[]),...(others.length?[treeSection]:[]),...(followerSection?[followerSection]:[]),...(seen.size?[momentSection]:[]),...(emptySection?[emptySection]:[]));
  followButton=follow;
  personView={handle,person,empty,names,title,summary,followerSection};
  follows()?.bind(follow,handle,{treeCount:Number(person.treeCount)||0,label:t('person.follow'),followingLabel:t('person.following'),confirmUnfollow:true,notice,allowNoTrees:empty,onChange:({handle:changed})=>{void refreshFollowers(changed);}});
 }
 async function load(handle){
  const my=++token;
  shown=handle;
  if(!handle){paintMissing();focusTitle();return;}
  paintLoading();
  let answer=await api.person(handle);
  if(my!==token||!dialog.open)return;
  // #2958: 첫 진입이 아직 로그인 확인 중이면 404(공개 트리 없는 사람은 이어짐을 볼 사람 확인이 필요)를 바로 '없는 페이지'로 그리지 않는다.
  // #2948과 같은 원인 — 로그인 확인(쿠키 갱신 포함)이 끝난 뒤 한 번 더 읽어 판정한다.
  if(answer?.status===404&&isAuthChecking?.()){
    await waitAuthSettled?.();
    if(my!==token||!dialog.open)return;
    answer=await api.person(handle);
    if(my!==token||!dialog.open)return;
  }
  const ok=answer?.ok&&answer.person&&typeof answer.person.handle==='string'&&Array.isArray(answer.trees);
  if(ok)paintPerson({person:answer.person,trees:answer.trees,moments:Array.isArray(answer.moments)?answer.moments:[],momentsCursor:answer.momentsCursor});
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
