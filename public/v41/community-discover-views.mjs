import {youtubeStageThumbUrl} from './youtube-id.mjs';
import {t} from './i18n/index.mjs';

const VIEW_KEY='lt41.discover.cardView';
const ROTATE_KEY='lt41.discover.cardRotate';
const VIEWS=[['tree',()=>t('explore.viewCover')],['shelf',()=>t('explore.viewShelf')],['board',()=>t('explore.viewBoard')],['map',()=>t('explore.viewMap')]];
const make=(tag,kind,text)=>{
  const element=document.createElement(tag);
  if(kind)element.className=kind;
  if(text)element.textContent=text;
  return element;
};

export function createDiscoverViewPicker(onChange,onRotateChange){
  let view='tree';
  let rotating=false;
  try{
    const saved=localStorage.getItem(VIEW_KEY);
    if(VIEWS.some(([key])=>key===saved))view=saved;
    rotating=localStorage.getItem(ROTATE_KEY)==='1';
  }catch{}

  const element=make('div','community-discover-picker');
  const buttons=make('div','community-discover-view-buttons');
  buttons.setAttribute('role','group');
  buttons.setAttribute('aria-label',t('explore.cardViewAria'));
  const choices=VIEWS.map(([key,label])=>{
    const button=make('button','community-discover-view-button',label());
    button.type='button';
    button.onclick=()=>choose(key);
    buttons.append(button);
    return [key,button];
  });
  // #2543: 자동 순환은 기본 꺼짐. 켜기 단추를 두고 켠 값을 기기에 기억한다.
  const rotateButton=make('button','community-discover-rotate-toggle',t('explore.rotate'));
  rotateButton.type='button';
  rotateButton.setAttribute('aria-pressed',String(rotating));
  rotateButton.onclick=()=>setRotate(!rotating);
  // 휴대폰: 접은 단추 하나 + 정렬 목록과 같은 모양의 목록(키보드 동작 포함).
  const mobile=make('div','community-discover-view-mobile');
  const mobileButton=make('button','community-discover-view-menu-button');
  mobileButton.type='button';
  mobileButton.setAttribute('aria-label',t('explore.cardViewAria'));
  mobileButton.setAttribute('aria-haspopup','menu');
  mobileButton.setAttribute('aria-expanded','false');
  const mobileMenu=make('div','community-sort-menu community-discover-view-menu');
  mobileMenu.setAttribute('role','menu');
  mobileMenu.setAttribute('aria-label',t('explore.cardViewAria'));
  mobileMenu.hidden=true;
  const menuChoices=VIEWS.map(([key,label])=>{
    const option=make('button','community-sort-option',label());
    option.type='button';
    option.setAttribute('role','menuitemradio');
    option.onclick=()=>{choose(key);closeMenu();mobileButton.focus();};
    mobileMenu.append(option);
    return [key,option];
  });
  const rotateItem=make('button','community-sort-option community-discover-rotate-item',t('explore.rotate'));
  rotateItem.type='button';
  rotateItem.setAttribute('role','menuitemcheckbox');
  rotateItem.onclick=()=>{setRotate(!rotating);closeMenu();mobileButton.focus();};
  mobileMenu.append(rotateItem);
  mobile.append(mobileButton,mobileMenu);
  function labelOf(key){const found=(VIEWS.find(([value])=>value===key)||[])[1];return found?found():'';}
  function paint(){
    for(const [key,button] of choices)button.setAttribute('aria-pressed',String(key===view));
    for(const [key,option] of menuChoices){
      const on=key===view;
      option.setAttribute('aria-checked',String(on));
      option.classList.toggle('is-selected',on);
      option.textContent=(on?'✓  ':'')+labelOf(key);
    }
    // #2853: 휴대폰 390·360 한 줄 칩에서 글자가 들어가도록 현재 보기 이름만 보여 준다(글자 크기·누름 영역은 CSS가 지킨다).
    mobileButton.textContent=labelOf(view);
    rotateButton.setAttribute('aria-pressed',String(rotating));
    rotateItem.setAttribute('aria-checked',String(rotating));
    rotateItem.classList.toggle('is-selected',rotating);
    rotateItem.textContent=(rotating?'✓  ':'')+t('explore.rotate');
  }
  function choose(key){
    if(!VIEWS.some(([value])=>value===key))return;
    const changed=key!==view;
    view=key;
    paint();
    try{localStorage.setItem(VIEW_KEY,view);}catch{}
    if(changed)onChange();
  }
  function setRotate(on){
    rotating=!!on;
    paint();
    try{
      if(rotating)localStorage.setItem(ROTATE_KEY,'1');else localStorage.removeItem(ROTATE_KEY);
    }catch{}
    onRotateChange?.();
  }
  function menuOptions(){return [...mobileMenu.querySelectorAll('.community-sort-option')];}
  function closeMenu(){
    if(mobileMenu.hidden)return;
    mobileMenu.hidden=true;
    mobileMenu.classList.remove('is-open');
    mobileButton.setAttribute('aria-expanded','false');
  }
  function openMenu(){
    mobileMenu.hidden=false;
    mobileMenu.classList.add('is-open');
    mobileButton.setAttribute('aria-expanded','true');
    const options=menuOptions();
    (options.find(option=>option.getAttribute('aria-checked')==='true')||options[0])?.focus();
  }
  mobileButton.onclick=()=>{mobileMenu.hidden?openMenu():closeMenu();};
  mobileButton.onkeydown=event=>{
    if(event.key==='ArrowDown'||event.key==='Enter'||event.key===' '){event.preventDefault();openMenu();}
  };
  mobileMenu.onkeydown=event=>{
    const options=menuOptions();
    const index=options.indexOf(document.activeElement);
    if(event.key==='Escape'){event.preventDefault();closeMenu();mobileButton.focus();}
    else if(event.key==='Tab'){closeMenu();}
    else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();
      const next=event.key==='ArrowDown'?(index+1)%options.length:(index-1+options.length)%options.length;
      options[next]?.focus();
    }else if(event.key==='Home'){event.preventDefault();options[0]?.focus();}
    else if(event.key==='End'){event.preventDefault();options[options.length-1]?.focus();}
  };
  if(typeof document!=='undefined'&&typeof document.addEventListener==='function')document.addEventListener('pointerdown',event=>{
    if(!mobileMenu.hidden&&!mobile.contains(event.target))closeMenu();
  });
  element.append(buttons,rotateButton,mobile);
  paint();
  return {element,view:()=>view,rotateOn:()=>rotating,menuState:()=>({menu:mobileMenu,trigger:mobileButton,open:!mobileMenu.hidden})};
}

function videoCover(videoId,scene=0){
  const art=make('span','community-mini-cover');
  const variant=Number.isInteger(scene)&&scene>=1&&scene<=3?'mq'+scene:'mqdefault';
  const url=youtubeStageThumbUrl(videoId,variant);
  if(url){
    const image=make('img','community-mini-image');
    image.alt='';
    image.loading='lazy';
    image.decoding='async';
    image.referrerPolicy='no-referrer';
    image.onerror=()=>{image.hidden=true;};
    image.src=url;
    art.append(image);
  }
  return art;
}

function shelfPreview(host,trees){
  const list=Array.isArray(trees)?trees.filter(tree=>tree&&typeof tree.title==='string').slice(0,4):[];
  host.dataset.shelfCount=String(list.length);
  for(const tree of list){
    if(!tree||typeof tree.title!=='string')continue;
    const book=make('span','community-mini-book');
    book.append(videoCover(tree.videoId,tree.scene),make('span','community-mini-book-title',tree.title));
    host.append(book);
  }
}

function boardPreview(host,moments){
  for(const moment of Array.isArray(moments)?moments.slice(0,4):[]){
    if(!moment||typeof moment!=='object')continue;
    const card=make('span','community-mini-moment');
    if(moment.videoId)card.append(videoCover(moment.videoId));
    const words=make('span','community-mini-moment-words');
    words.append(
      make('span','community-mini-moment-emotion',typeof moment.emotion==='string'?t(moment.emotion):''),
      make('span','community-mini-moment-note',typeof moment.note==='string'?moment.note:'')
    );
    card.append(words);
    host.append(card);
  }
}

const publicCount=value=>Number.isSafeInteger(value)&&value>=0?value:0;
const unitPoint=({x,y}={})=>Number.isFinite(x)&&x>=0&&x<=1&&Number.isFinite(y)&&y>=0&&y<=1;
const atPoint=(element,{x,y})=>{
  element.style.setProperty('--lt-preview-x',x*100+'%');
  element.style.setProperty('--lt-preview-y',y*100+'%');
};

function mapPreview(host,preview){
  if(!preview)return;
  const moments=publicCount(preview.momentCount),connections=publicCount(preview.connectionCount);
  const plot=make('span','community-mini-map-plot');
  plot.setAttribute('aria-hidden','true');
  const rawPoints=Array.isArray(preview.points)?preview.points:[];
  const points=rawPoints.map((point,index)=>({point,index})).filter(({point})=>point&&unitPoint(point)).slice(0,6);
  const pointByIndex=new Map(points.map(({point,index})=>[index,point]));
  // #2543: 선은 서버가 준 실제 양 끝(edges)을 그대로 잇는다. 표지로 되돌리지 않는다.
  const edges=Array.isArray(preview.edges)?preview.edges:[];
  for(const def of edges){
    const first=pointByIndex.get(def?.from),last=pointByIndex.get(def?.to);
    if(!first||!last)continue;
    const edge=make('span','community-mini-map-edge');
    const dx=last.x-first.x,dy=(last.y-first.y)/3;
    atPoint(edge,first);
    edge.style.setProperty('--lt-preview-length',Math.hypot(dx,dy)*100+'%');
    edge.style.setProperty('--lt-preview-angle',Math.atan2(dy,dx)+'rad');
    plot.append(edge);
  }
  for(const {point} of points){
    const dot=make('span','community-mini-map-dot');
    atPoint(dot,point);
    plot.append(dot);
  }
  host.append(plot,make('span','community-mini-map-counts',t('explore.miniMapCounts', {moments,connections})));
}

export function renderDiscoverPreview(view,preview){
  const host=make('div','community-discover-preview');
  host.dataset.previewView=view;
  if(view==='shelf')shelfPreview(host,preview?.trees);
  if(view==='board')boardPreview(host,preview?.moments);
  if(view==='map')mapPreview(host,preview);
  if(!host.firstElementChild)host.append(make('span','community-discover-preview-empty',t('explore.previewEmpty')));
  return host;
}

// #2318 둘러보기 카드 미리보기 순환(트리→보드→지도, 각 4초). #2543: 기본 꺼짐, 켜기 단추로만 돈다.
// 호버·탭 전진은 없다(#2543). opacity 300ms 전환, 화면에 보일 때만 돌고, 포커스·마우스 누름 중에는 멈추며,
// reduced-motion이면 돌지 않고, 카드는 한 번 그린 뒤 자리 크기가 바뀌지 않는다(단계는 겹쳐 쌓고 opacity만 바꾼다).
// 단계가 2개 미만이면 순환하지 않는다. 지도 단계는 점이 2개 미만이면 건너뛰고, 보드 단계는 카드 1개 미만이면 건너뛴다.
const CYCLE_MS=4000;
const cycleTimers=new WeakMap();
function cycleStages(treeCover,previews){
  const stages=[];
  if(treeCover)stages.push({view:'tree',el:treeCover});
  const boardMoments=previews?.board?.moments;
  // 보드 단계는 영상이 하나라도 있어야 한다(글만 있는 보드는 트리 표지와 같은 내용이라 돌지 않는다).
  if(Array.isArray(boardMoments)&&boardMoments.some(m=>m&&m.videoId))stages.push({view:'board',el:renderDiscoverPreview('board',previews.board)});
  const points=previews?.map?.points;
  const validPoints=Array.isArray(points)?points.filter(p=>p&&unitPoint(p)):[] ;
  if(validPoints.length>=2)stages.push({view:'map',el:renderDiscoverPreview('map',previews.map)});
  return stages;
}
export function startDiscoverPreviewCycle(article,treeCover,previews){
  const stages=cycleStages(treeCover,previews);
  // 단계가 하나뿐이거나 트리 단계가 없으면 순환하지 않는다(트리 표지가 0번 자리다).
  if(stages.length<2||stages[0].view!=='tree')return null;
  if(typeof document==='undefined'||typeof IntersectionObserver==='undefined')return null;
  if(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches)return null;
  const slot=make('span','community-discover-cycle');
  slot.dataset.cycleViews=stages.map(s=>s.view).join(',');
  for(const stage of stages){
    stage.el.dataset.cycleStage=stage.view;
    stage.el.setAttribute('aria-hidden','true');
    slot.append(stage.el);
  }
  article.prepend(slot);
  stopDiscoverPreviewCycle(article);
  let index=0;
  let visible=false,held=false,timer=null,observer=null;
  const paint=()=>{
    stages.forEach((stage,i)=>{
      const on=i===index;
      stage.el.classList.toggle('is-cycle-on',on);
      stage.el.setAttribute('aria-hidden',String(!on));
    });
    slot.dataset.cycleIndex=String(index);
    slot.dataset.cycleView=stages[index].view;
    slot.dataset.cycleAt=String(Date.now());
  };
  const clear=()=>{if(timer!==null){clearTimeout(timer);timer=null;}};
  // #2318 보충: 단계마다 같은 4초를 보장하려면 재설정마다 새로 +4000ms를 하면 안 된다.
  // 전환마다 누적 오차가 쌓여 지도 단계만 짧아 보였다 — 절대 시각 기준으로 다음 전환을 잡는다.
  let nextAt=0;
  const schedule=()=>{
    clear();
    if(!visible||held||stages.length<2)return;
    const now=Date.now();
    if(!nextAt||nextAt<=now)nextAt=now+CYCLE_MS;
    timer=setTimeout(()=>{
      timer=null;
      index=(index+1)%stages.length;
      paint();
      nextAt+=CYCLE_MS;
      schedule();
    },Math.max(0,nextAt-now));
  };
  const hold=()=>{held=true;clear();};
  const release=()=>{held=false;schedule();};
  // #2543: 호버로 넘기기와 휴대폰 탭으로 넘기기는 없다. 순환은 4초 자동 전환뿐이고,
  // 포커스·마우스 누름 중에는 멈춘다. 카드 누름은 그대로 상세로 열린다.
  const onFocus=()=>hold();
  const onBlur=()=>release();
  const onPointerDown=event=>{
    if(event.pointerType==='touch'||event.pointerType==='pen')return;
    hold();
  };
  const onPointerUp=event=>{
    if(event.pointerType==='touch'||event.pointerType==='pen')return;
    release();
  };
  const onPointerCancel=event=>{
    if(event.pointerType==='touch'||event.pointerType==='pen')return;
    release();
  };
  paint();
  article.addEventListener('focusin',onFocus);
  article.addEventListener('focusout',onBlur);
  article.addEventListener('pointerdown',onPointerDown);
  article.addEventListener('pointerup',onPointerUp);
  article.addEventListener('pointercancel',onPointerCancel);
  observer=new IntersectionObserver(entries=>{
    visible=entries.some(entry=>entry.isIntersecting);
    if(visible)schedule();else clear();
  },{threshold:0});
  observer.observe(article);
  const handle={slot,stages,stop(){
    clear();
    observer?.disconnect();
    article.removeEventListener('focusin',onFocus);
    article.removeEventListener('focusout',onBlur);
    article.removeEventListener('pointerdown',onPointerDown);
    article.removeEventListener('pointerup',onPointerUp);
    article.removeEventListener('pointercancel',onPointerCancel);
    cycleTimers.delete(article);
  }};
  cycleTimers.set(article,handle);
  return handle;
}
export function stopDiscoverPreviewCycle(article){
  cycleTimers.get(article)?.stop();
}
