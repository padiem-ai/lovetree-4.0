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
