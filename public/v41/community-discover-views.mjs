import {youtubeStageThumbUrl} from './youtube-id.mjs';

const VIEW_KEY='lt41.discover.cardView';
const VIEWS=[['tree','트리'],['shelf','서재'],['board','보드'],['map','지도']];
const make=(tag,kind,text)=>{
  const element=document.createElement(tag);
  if(kind)element.className=kind;
  if(text)element.textContent=text;
  return element;
};

export function createDiscoverViewPicker(onChange){
  let view='tree';
  try{
    const saved=localStorage.getItem(VIEW_KEY);
    if(VIEWS.some(([key])=>key===saved))view=saved;
  }catch{}

  const element=make('div','community-discover-picker');
  const buttons=make('div','community-discover-view-buttons');
  buttons.setAttribute('role','group');
  buttons.setAttribute('aria-label','카드 보기');
  const compact=make('label','community-discover-view-compact');
  const select=make('select','community-discover-view-select');
  select.setAttribute('aria-label','카드 보기');
  compact.append(make('span','community-discover-view-label','카드 보기'),select);
  const choices=VIEWS.map(([key,label])=>{
    const button=make('button','community-discover-view-button',label);
    button.type='button';
    button.onclick=()=>choose(key);
    buttons.append(button);
    const option=make('option','',label);
    option.value=key;
    select.append(option);
    return [key,button];
  });
  function paint(){
    for(const [key,button] of choices)button.setAttribute('aria-pressed',String(key===view));
    select.value=view;
  }
  function choose(key){
    if(key===view||!VIEWS.some(([value])=>value===key))return;
    view=key;
    paint();
    try{localStorage.setItem(VIEW_KEY,view);}catch{}
    onChange();
  }
  select.onchange=()=>choose(select.value);
  element.append(make('span','community-discover-view-heading','카드 보기'),buttons,compact);
  paint();
  return {element,view:()=>view};
}

function videoCover(videoId){
  const art=make('span','community-mini-cover');
  const url=youtubeStageThumbUrl(videoId,'mqdefault');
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
  for(const tree of Array.isArray(trees)?trees.slice(0,4):[]){
    if(!tree||typeof tree.title!=='string')continue;
    const book=make('span','community-mini-book');
    book.append(videoCover(tree.videoId),make('span','community-mini-book-title',tree.title));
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
      make('span','community-mini-moment-emotion',typeof moment.emotion==='string'?moment.emotion:''),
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
  const points=Array.isArray(preview.points)?preview.points.filter(point=>point&&unitPoint(point)).slice(0,6):[];
  // 점이 둘이 미만이면 빈 그림이 아니라 안내를 남긴다(순환에서 지도를 건너뛰는 것과 같은 기준).
  if(points.length<2){
    host.append(make('span','community-discover-preview-empty','미리보기 자료가 없어요'),make('span','community-mini-map-counts','순간 '+moments+' · 연결 '+connections));
    return;
  }
  // 응답에는 연결의 양 끝이 없다. 점을 받은 순서로 잇는 작은 그림이고, 실제 연결 수는 아래에 표시한다.
  for(let i=1;i<points.length&&i<=connections;i++){
    const edge=make('span','community-mini-map-edge');
    const first=points[i-1],last=points[i],dx=last.x-first.x,dy=(last.y-first.y)/3;
    atPoint(edge,first);
    edge.style.setProperty('--lt-preview-length',Math.hypot(dx,dy)*100+'%');
    edge.style.setProperty('--lt-preview-angle',Math.atan2(dy,dx)+'rad');
    plot.append(edge);
  }
  for(const point of points){
    const dot=make('span','community-mini-map-dot');
    atPoint(dot,point);
    plot.append(dot);
  }
  host.append(plot,make('span','community-mini-map-counts','순간 '+moments+' · 연결 '+connections));
}

export function renderDiscoverPreview(view,preview){
  const host=make('div','community-discover-preview');
  host.dataset.previewView=view;
  if(view==='shelf')shelfPreview(host,preview?.trees);
  if(view==='board')boardPreview(host,preview?.moments);
  if(view==='map')mapPreview(host,preview);
  if(!host.firstElementChild)host.append(make('span','community-discover-preview-empty','미리보기 자료가 없어요'));
  return host;
}

// #2318 둘러보기 카드 미리보기 순환(트리→보드→지도, 각 4초).
// 보충(12-10 운영): PC에서 올리면 바로 다음 단계로 넘어가고 올려 둔 채로도 돌며, 휴대폰에서 누르면 넘어가되 바로 열지 않고 시간 안에 다시 누르면 연다.
// opacity 300ms 전환, 화면에 보일 때만 돌고, 포커스·마우스 누름 중에는 멈추며,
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
  const advance=()=>{
    index=(index+1)%stages.length;
    paint();
    nextAt=Date.now()+CYCLE_MS;
    schedule();
  };
  let tapAdvancedAt=0;
  let suppressClick=false;
  // PC: 올리면 바로 다음 단계로 넘어간다(올려 둔 채로는 자동 순환이 그대로 돈다). 누른 뒤 닿는 호환 마우스 입장도 한 번만 센다.
  const onEnter=()=>{if(Date.now()-tapAdvancedAt<500)return;advance();};
  const onLeave=()=>{};
  const onFocus=()=>hold();
  const onBlur=()=>release();
  const onPointerDown=event=>{
    if(event.pointerType==='touch'||event.pointerType==='pen')return;
    hold();
  };
  const onPointerUp=event=>{
    if(event.pointerType==='touch'||event.pointerType==='pen'){
      if(!event.target?.closest?.('.community-discover-cycle'))return;
      // 휴대폰: 누르면 다음 단계로 넘어간다. 바로 이어진 같은 누름의 열기는 막고, 시간 안에 다시 누르면 연다.
      if(Date.now()-tapAdvancedAt<CYCLE_MS)return;
      tapAdvancedAt=Date.now();
      suppressClick=true;
      advance();
      return;
    }
    release();
  };
  const onPointerCancel=event=>{
    if(event.pointerType==='touch'||event.pointerType==='pen'){suppressClick=false;return;}
    release();
  };
  const onClickCapture=event=>{
    if(!suppressClick)return;
    suppressClick=false;
    event.preventDefault();
    event.stopPropagation();
  };
  paint();
  article.addEventListener('mouseenter',onEnter);
  article.addEventListener('mouseleave',onLeave);
  article.addEventListener('focusin',onFocus);
  article.addEventListener('focusout',onBlur);
  article.addEventListener('pointerdown',onPointerDown);
  article.addEventListener('pointerup',onPointerUp);
  article.addEventListener('pointercancel',onPointerCancel);
  slot.addEventListener('click',onClickCapture,true);
  observer=new IntersectionObserver(entries=>{
    visible=entries.some(entry=>entry.isIntersecting);
    if(visible)schedule();else clear();
  },{threshold:0});
  observer.observe(article);
  const handle={slot,stages,stop(){
    clear();
    observer?.disconnect();
    article.removeEventListener('mouseenter',onEnter);
    article.removeEventListener('mouseleave',onLeave);
    article.removeEventListener('focusin',onFocus);
    article.removeEventListener('focusout',onBlur);
    article.removeEventListener('pointerdown',onPointerDown);
    article.removeEventListener('pointerup',onPointerUp);
    article.removeEventListener('pointercancel',onPointerCancel);
    slot.removeEventListener('click',onClickCapture,true);
    cycleTimers.delete(article);
  }};
  cycleTimers.set(article,handle);
  return handle;
}
export function stopDiscoverPreviewCycle(article){
  cycleTimers.get(article)?.stop();
}
