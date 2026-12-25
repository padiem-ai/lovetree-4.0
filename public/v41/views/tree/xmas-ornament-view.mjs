// #1423 second preview. The native tree owns moment open, playback and navigation.
import { ornamentOverlaps, arrangeHangingOrnaments } from './xmas-ornament-layout.mjs';
import { xmasStarPhotoPolygon } from './xmas-outline.mjs';
import { XMAS_PLATES } from './xmas-plates.mjs';
import { XMAS_ORNAMENTS } from './xmas-ornaments.mjs';
import { thumbnailCandidates, treeThumbAutoLoad, setThumbnailCandidates, isVideoMoment, isVerticalMoment } from '/v41/thumb-fallback.mjs';
import { displayMoment } from '/v41/moment-display.mjs';
import { t } from '/v41/i18n/index.mjs';

const SVG = 'http://www.w3.org/2000/svg';
// 누름 영역 44픽셀. 화면에서 잰 값이 반올림으로 44보다 작아지지 않게 조금 여유를 둔다.
const MIN_TOUCH = 44.25;
const byId = id => document.getElementById(id);
const make = (tag, className, content) => {
  const node = document.createElement(tag);
  if(className) node.className = className;
  if(content != null) node.textContent = content;
  return node;
};
const draw = (tag, className, attrs = {}) => {
  const node = document.createElementNS(SVG,tag);
  if(className) node.setAttribute('class',className);
  for(const [key,value] of Object.entries(attrs)) node.setAttribute(key,String(value));
  return node;
};
const themeName = () =>
  document.documentElement.getAttribute('data-lt-theme') === 'garden' ? 'garden' : 'night';
const NARROW_BELOW = 700;

// 화면이 뜨는 동안 바탕 그림 한 장을 미리 받는다. 넓은·좁은 경계 가까이에서는
// 어느 그림을 쓸지 아직 모르므로 받지 않는다(한 장만 받는다).
let warmed = null;
export function warmXmasPlate() {
  const width = document.documentElement.clientWidth || window.innerWidth || 0;
  if (warmed || !width || Math.abs(width - NARROW_BELOW) < 60) return;
  const src = XMAS_PLATES[width < NARROW_BELOW ? 'phone' : 'wide'].files[themeName()];
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  warmed = { src, img };
}

// 바탕 그림 층: 그림 한 장과 그 위의 전구 반짝임. 누름과 초점을 받지 않는다.
function plateLayer() {
  const root = make('div', 'lt-xmas-plate');
  root.setAttribute('aria-hidden', 'true');
  return { root, img: null, src: '', kind: '', lights: null, readyMs: null };
}
function plateLights(kind) {
  const plate = XMAS_PLATES[kind];
  const lights = make('div', 'lt-xmas-plate-lights');
  plate.bulbs.forEach(([x, y], index) => {
    const dot = make('i', 'lt-xmas-twinkle');
    dot.style.left = (x / plate.width * 100).toFixed(3) + '%';
    dot.style.top = (y / plate.height * 100).toFixed(3) + '%';
    dot.style.setProperty('--lt-xmas-delay', (-(index * .37 % 3.6)).toFixed(2) + 's');
    lights.append(dot);
  });
  return lights;
}
function noteMark() {
  const mark=make('span','lt-xmas-note-mark');
  const image=draw('svg','lt-xmas-note-icon',{
    viewBox:'0 0 40 40','aria-hidden':'true',focusable:'false'
  });
  image.append(draw('path','',{
    d:'M12 8H26L32 14V33H12Z M26 8V14H32 M16 20H27 M16 25H25 M16 30H23',
    fill:'none',stroke:'currentColor','stroke-width':2,
    'stroke-linecap':'round','stroke-linejoin':'round'
  }));
  mark.append(image);
  return mark;
}
function momentTitle(moment) {
  const display=displayMoment({...moment,note:moment.note??moment.memo});
  const title=String(display.title||moment.title||moment.memo||t('tree.untitled')).trim();
  const full=String(moment.mediaMetadata?.title||moment.title||moment.memo||title).trim()||title;
  return {title,full,date:display.date||String(moment.date||'')};
}
// Pastel glass baubles follow the chosen warm Christmas direction without room scenery.
const COZY_BAUBLE_COLORS=['#ebadb6','#edcf9e','#b6d0bf','#bacde3','#cbb4de','#f2c2a2','#c5d5d0'];
function momentButton(card,selected) {
  const m=card.moment;
  const title=momentTitle(m);
  const node=make('button','ts-card lt-tree-xmas-card lt-xmas-moment'+
    (card.isStar?' is-star':'')+(card.root?' is-root':''));
  node.type='button';
  node.dataset.kind='moment';
  node.dataset.id=card.id;
  node.dataset.row=String(card.row);
  node.dataset.col=String(card.col);
  node.dataset.depth=card.depth||'middle';
  node.setAttribute('aria-controls','treeDetail');
  node.setAttribute('aria-pressed',String(card.id===selected));
  node.classList.toggle('is-pick',card.id===selected);
  for(const [key,value] of Object.entries({
    '--x':card.x+'px','--y':card.y+'px','--w':card.w+'px',
    '--h':card.h+'px','--lt-xmas-diameter':(card.visualDiameter||card.diameter)+'px'
  })) node.style.setProperty(key,value);
  node.style.setProperty('--lt-xmas-ball-color',
    COZY_BAUBLE_COLORS[(card.row*5+card.col*3)%COZY_BAUBLE_COLORS.length]);
  const fixture=make('span',card.isStar?'lt-xmas-star-shell':'lt-xmas-ball-shell');
  const candidates=Array.isArray(m.thumbs) ? m.thumbs : thumbnailCandidates(m,{autoLoad:treeThumbAutoLoad(window.LTDEMO?.source)});
  if(candidates.length) {
    const img=make('img','lt-xmas-moment-image');
    img.alt='';
    img.draggable=false;
    img.decoding='async';
    fixture.append(img);
    setThumbnailCandidates(img,candidates,{
      video:isVideoMoment(m),
      vertical:isVerticalMoment(m),
      onResult:({status})=>{
        if(status!=='fallback'||isVideoMoment(m))return;
        img.remove();
        fixture.append(noteMark());
        node.classList.add('is-note');
      }
    });
  } else {
    fixture.append(noteMark());
    node.classList.add('is-note');
  }
  if(!card.isStar) {
    node.append(make('span','lt-xmas-hanger'));
    node.append(make('span','lt-xmas-loop'));
    node.append(make('span','lt-xmas-cap'));
  } else {
    // 별 테두리와 그 아래 리본은 바탕 그림에 있다. 여기서는 빛 번짐만 얹는다.
    node.append(make('span','lt-xmas-star-halo'));
  }
  node.append(fixture,make('span','lt-xmas-caption',title.title));
  const emotion=t(m.emotion||'emotion.unpicked');
  node.setAttribute('aria-label',[
    card.isStar?t('tree.ornamentStar'):card.root?t('tree.firstMoment'):t('tree.ornamentMoment'),
    title.date,emotion,title.full
  ].filter(Boolean).join(' · '));
  node.title=[title.date,emotion,title.full].filter(Boolean).join(' · ');
  return node;
}
function giftButton(gift,expanded) {
  const node=make('button','ts-chip lt-xmas-gift-group');
  node.type='button';
  node.dataset.id=gift.id;
  node.dataset.kind='bundle';
  node.dataset.row=String(gift.row);
  node.dataset.col='0';
  for(const [key,value] of Object.entries({
    '--x':gift.x+'px','--y':gift.y+'px','--w':gift.w+'px','--h':gift.h+'px'
  })) node.style.setProperty(key,value);
  // 그림 속 선물 상자가 곧 단추다. 숫자 표만 얹는다.
  node.append(make('span','lt-xmas-gift-caption',expanded?t('tree.fold'):t('tree.foldedCount', {count: gift.count})));
  node.setAttribute('aria-label',expanded?t('tree.ornamentRefoldAria'):t('tree.ornamentUnfoldAria', {count: gift.count}));
  return node;
}

export function createXmasOrnamentView() {
  const stage=byId('stage'),world=byId('world'),cardsEl=byId('cards');
  const shared=window.__LT_TREE_VIEW__;
  if(!stage||!world||!cardsEl||!shared)throw new Error('tree view is not ready');
  const state=shared.state;
  const local={
    active:false,star:'first',expanded:false,plate:null,backdrop:null,roomy:null,moved:false,press:null,snapshot:null,
    observer:null,resize:null,theme:null,frame:0,paintFrames:[],afterPaint:[],firstPaintMs:null,metrics:{}
  };
  const nativeSnapshot=()=>({
    nodes:[...cardsEl.childNodes],layout:state.layout,ribbons:state.ribbons,
    tx:state.tx,ty:state.ty,scale:state.scale,mode:state.mode,
    transform:world.style.transform,lod:stage.dataset.lod,
    note:byId('note')?.textContent||''
  });
  const applyTransform=()=>{
    world.style.transform='translate3d('+state.tx+'px,'+state.ty+'px,0) scale('+state.scale+')';
    stage.dataset.lod=state.scale*64<40?'far':'near';
  };
  const fit=()=>{
    if(!state.layout)return;
    const {bounds,touchSize,fitScale}=state.layout;
    const minimum=local.expanded?MIN_TOUCH/touchSize:0;
    // 순간 판이 열려 무대가 잠시 줄면 공 자리는 그대로 두고 크기만 줄여 보여 준다.
    const now=Math.min(fitScale,(stage.clientWidth-26)/bounds.width,(stage.clientHeight-26)/bounds.height);
    state.scale=Math.max(now,minimum,.01);
    state.tx=stage.clientWidth/2-(bounds.minX+bounds.maxX)/2*state.scale;
    state.ty=stage.clientHeight/2-(bounds.minY+bounds.maxY)/2*state.scale;
    state.mode='fit';
    local.moved=false;
    applyTransform();
  };
  // 사람이 끌거나 키우고 줄여 옮겼는지 기억한다. 순간 판을 닫을 때 기존 트리가 스스로
  // 화면을 다시 맞추고 미는 것은 사람이 옮긴 것이 아니므로, 그 뒤에는 그림에 맞춰 되돌린다.
  const markMoved=()=>{local.moved=true;};
  const onPress=e=>{local.press={x:e.clientX,y:e.clientY};};
  const onDrag=e=>{
    if(local.press&&e.buttons&&Math.hypot(e.clientX-local.press.x,e.clientY-local.press.y)>=5)markMoved();
  };
  const onRelease=()=>{local.press=null;};
  const onStageKey=e=>{
    if(e.key==='+'||e.key==='='||e.key==='-'||
      (e.key.startsWith('Arrow')&&!e.target.closest?.('.lt-xmas-moment,.lt-xmas-gift-group')))markMoved();
  };
  // 무대가 그림보다 넓거나 높으면 남는 곳에 같은 그림을 작게 줄여 흐리게 깐다(새로 받지 않는다).
  const setBackdrop=img=>{
    const w=64,h=Math.max(8,Math.round(64*img.naturalHeight/img.naturalWidth));
    const canvas=make('canvas','lt-xmas-backdrop');
    canvas.width=w;canvas.height=h;
    canvas.setAttribute('aria-hidden','true');
    const put=source=>{
      if(!local.active||local.plate?.img!==img)return;
      try{canvas.getContext('2d').drawImage(source,0,0,w,h);}catch{return;}
      local.backdrop?.remove();
      stage.prepend(canvas);
      local.backdrop=canvas;
    };
    // 작게 줄이는 일은 화면을 막지 않게 뒤에서 한다.
    if(typeof createImageBitmap==='function'){
      createImageBitmap(img,{resizeWidth:w,resizeHeight:h,resizeQuality:'low'}).then(put,()=>put(img));
    }else put(img);
  };
  // 공이 처음 그려진 뒤에 할 일을 모아 둔다.
  const afterFirstPaint=task=>{
    if(local.firstPaintMs!=null)task();
    else local.afterPaint.push(task);
  };
  // 바탕 그림을 배치에 맞춰 놓는다. 그림이 늦게 와도 공과 단추는 이미 보이고 눌린다.
  const syncPlate=model=>{
    const p=model.plate,theme=themeName(),src=p.files[theme];
    if(!local.plate)local.plate=plateLayer();
    const node=local.plate;
    for(const [key,value] of Object.entries({
      '--lt-xmas-plate-x':p.x+'px','--lt-xmas-plate-y':p.y+'px',
      '--lt-xmas-plate-w':p.w+'px','--lt-xmas-plate-h':p.h+'px'
    })) node.root.style.setProperty(key,value);
    // 그림이 오기 전 바탕색은 그 그림의 주된 색이다.
    stage.style.setProperty('--lt-xmas-plate-color',p.colors[theme]);
    stage.style.setProperty('--lt-xmas-star-clip',xmasStarPhotoPolygon(p.kind==='phone'));
    if(node.src!==src){
      node.img?.remove();
      const ready=warmed&&warmed.src===src?warmed.img:null;
      warmed=null;
      const img=ready||new Image();
      img.className='lt-xmas-plate-image';
      img.alt='';img.draggable=false;img.decoding='async';
      node.img=img;node.src=src;node.readyMs=null;
      local.backdrop?.remove();local.backdrop=null;
      if(!ready)img.src=src;
      // 그림은 공이 처음 그려진 뒤에만 화면에 넣는다. 받는 일과 푸는 일은 그동안 뒤에서 한다.
      const show=()=>{
        if(node.img!==img||!local.active)return;
        node.root.prepend(img);
        requestAnimationFrame(()=>{
          if(node.img!==img||!local.active)return;
          img.classList.add('is-ready');
          node.readyMs=performance.now();
          local.metrics.plateReadyMs=node.readyMs;
          setBackdrop(img);
        });
      };
      const loaded=()=>afterFirstPaint(()=>{
        (img.decode?img.decode():Promise.resolve()).catch(()=>{}).then(show);
      });
      if(img.complete&&img.naturalWidth)loaded();
      else img.addEventListener('load',loaded,{once:true});
    }
    if(node.kind!==p.kind){
      node.lights?.remove();
      node.lights=plateLights(p.kind);
      node.root.append(node.lights);
      node.kind=p.kind;
    }
    if(node.root.parentNode!==world||node.root.nextSibling!==cardsEl)world.insertBefore(node.root,cardsEl);
  };
  const centerMoment=(id)=>{
    const card=state.layout.cards.find(c=>c.id===id);
    if(!card)return;
    state.scale=Math.max(1,MIN_TOUCH/state.layout.touchSize);
    state.tx=stage.clientWidth/2-card.cx*state.scale;
    state.ty=Math.min(180,stage.clientHeight*.32)-(card.y+card.h/2)*state.scale;
    state.mode='free';
    markMoved();
    applyTransform();
  };
  const preventShared=e=>{e.preventDefault();e.stopImmediatePropagation();};
  const onRoot=e=>{if(!local.active)return;preventShared(e);centerMoment(String(state.root?.id));};
  const onFit=e=>{if(!local.active)return;preventShared(e);fit();};
  const onZoomOut=e=>{
    if(!local.active)return;
    preventShared(e);
    const before=state.scale;
    const next=Math.max(MIN_TOUCH/state.layout.touchSize,before/1.3);
    if(next>=before)return;
    const cx=stage.clientWidth/2,cy=stage.clientHeight/2,k=next/before;
    state.tx=cx-(cx-state.tx)*k;
    state.ty=cy-(cy-state.ty)*k;
    state.scale=next;state.mode='free';
    markMoved();
    applyTransform();
  };
  const keepVisible=target=>{
    const box=target.getBoundingClientRect(),outer=stage.getBoundingClientRect();
    const m=10;
    const dx=box.left<outer.left+m?outer.left+m-box.left:
      box.right>outer.right-m?outer.right-m-box.right:0;
    const dy=box.top<outer.top+m?outer.top+m-box.top:
      box.bottom>outer.bottom-m?outer.bottom-m-box.bottom:0;
    if(dx||dy){state.tx+=dx;state.ty+=dy;state.mode='free';markMoved();applyTransform();}
  };
  const onKey=e=>{
    if(!local.active)return;
    if(e.key==='Home'){preventShared(e);centerMoment(String(state.root?.id));return;}
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    const target=e.target.closest('.lt-xmas-moment,.lt-xmas-gift-group');
    if(!target||!cardsEl.contains(target))return;
    preventShared(e);
    const rows=state.layout.cards;
    const current=rows.find(c=>c.id===target.dataset.id);
    if(!current)return;
    let next;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      const list=rows.filter(c=>c.row===current.row).sort((a,b)=>a.cx-b.cx);
      const index=list.indexOf(current);
      next=list[index+(e.key==='ArrowLeft'?-1:1)];
      if(!next){
        const all=rows.filter(c=>c.kind==='moment'||c.kind==='bundle');
        const i=all.indexOf(current)+(e.key==='ArrowLeft'?-1:1);
        next=all[Math.max(0,Math.min(all.length-1,i))];
      }
    } else {
      const direction=e.key==='ArrowUp'?-1:1;
      const possible=rows.filter(c=>c.row===current.row+direction);
      next=possible.sort((a,b)=>Math.abs(a.cx-current.cx)-Math.abs(b.cx-current.cx))[0];
      if(!next)next=current;
    }
    const node=next&&cardsEl.querySelector('[data-id="'+CSS.escape(next.id)+'"]');
    node?.focus({preventScroll:true});
    if(node)keepVisible(node);
  };
  const onGift=e=>{
    if(!local.active)return;
    const node=e.target.closest('.lt-xmas-gift-group');
    if(!node||!cardsEl.contains(node))return;
    preventShared(e);
    local.expanded=!local.expanded;
    render();
    fit();
    const next=cardsEl.querySelector('.lt-xmas-gift-group');
    if(e.detail===0){next?.focus({preventScroll:true});if(next)keepVisible(next);}
  };
  const schedule=()=>{
    if(!local.active||local.frame)return;
    local.frame=requestAnimationFrame(()=>{
      local.frame=0;
      if(!local.active)return;
      if(!cardsEl.firstElementChild?.classList.contains('lt-xmas-moment'))local.snapshot=nativeSnapshot();
      render();
      if(!local.moved)fit();
    });
  };
  function render(){
    if(!local.active)return;
    const started=performance.now();
    const first=cardsEl.firstElementChild;
    if(first && !first.classList.contains('lt-xmas-moment'))local.snapshot=nativeSnapshot();
    // 순간 판이 열려 있는 동안에는 판이 닫혀 있을 때의 무대 크기로 배치한다.
    // 그래야 순간을 여는 동안 공이 다시 묶이거나 자리를 옮기지 않는다.
    const size={w:stage.clientWidth,h:stage.clientHeight};
    const detail=byId('treeDetail');
    const open=!!detail&&!detail.hidden;
    if(!open||!local.roomy||local.roomy.w!==size.w)local.roomy=size;
    const model=arrangeHangingOrnaments(window.LTDEMO?.moments||[],{
      star:local.star,expanded:local.expanded,
      narrow:size.w<NARROW_BELOW,
      stageWidth:local.roomy.w,stageHeight:local.roomy.h
    });
    // The native tree may briefly reconcile its cards when a moment opens.
    // Supply its normal thumbnail fields without modifying the saved moments.
    for(const card of model.cards) {
      if(card.kind!=='moment')continue;
      const thumbs=thumbnailCandidates(card.moment,{
        autoLoad:treeThumbAutoLoad(window.LTDEMO?.source)
      });
      card.moment={...card.moment,thumbs,thumb:thumbs[0]||''};
    }
    const fragment=document.createDocumentFragment();
    const chosen=state.pick==null?'':String(state.pick);
    for(const card of model.cards) {
      fragment.append(card.kind==='bundle'?giftButton(card,local.expanded):momentButton(card,chosen));
    }
    cardsEl.replaceChildren(fragment);
    syncPlate(model);
    state.layout=model;
    state.ribbons=new Map();
    document.documentElement.dataset.ltTreeShape='xmas';
    document.documentElement.dataset.ltXmasDense=model.total>=100?'true':'false';
    stage.classList.toggle('has-pick',!!state.pick);
    const label=model.hidden?' · '+t('tree.statusGifted', {count: model.hidden}):'';
    if(byId('treeDetail')?.hidden)byId('note').textContent=t('tree.statusCount', {visible: model.visible, total: model.total, count: model.total})+label;
    const perf=window.__LT_TREE_VIEW__?.perf;
    local.metrics={
      cards:model.cards.filter(c=>c.kind==='moment').length,
      total:model.total,visible:model.visible,hidden:model.hidden,
      grouped:model.grouped,expanded:local.expanded,star:local.star,
      collisions:ornamentOverlaps(model.cards),drawMs:performance.now()-started,
      firstPaintMs:local.firstPaintMs,nativeFirstPaintMs:perf?.firstPaintMs??null,
      plate:model.plate.files[themeName()],plateReadyMs:local.plate?.readyMs??null,
      targetPx:model.touchSize*Math.max(model.fitScale,local.expanded?44/model.touchSize:0)
    };
    window.__LT_XMAS_VIEW__={layout:model,metrics:local.metrics,ornaments:XMAS_ORNAMENTS};
  }
  const mount=(context={})=>{
    local.star=context.star==='recent'?'recent':'first';
    if(local.active){render();fit();return;}
    local.active=true;local.snapshot=nativeSnapshot();
    render();fit();
    // 밤·정원을 바꾸면 그 테마의 그림 한 장으로 바꾼다.
    local.theme=new MutationObserver(schedule);
    local.theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-lt-theme']});
    local.observer=new MutationObserver(mutations=>{
      if(mutations.some(m=>m.type==='childList')&&
          !cardsEl.firstElementChild?.classList.contains('lt-xmas-moment')) schedule();
    });
    local.observer.observe(cardsEl,{childList:true});
    local.resize=new ResizeObserver(schedule);
    local.resize.observe(stage);
    byId('goRoot').addEventListener('click',onRoot,true);
    byId('goFit').addEventListener('click',onFit,true);
    byId('zoomOut').addEventListener('click',onZoomOut,true);
    byId('zoomIn')?.addEventListener('click',markMoved,true);
    stage.addEventListener('wheel',markMoved,{capture:true,passive:true});
    stage.addEventListener('pointerdown',onPress,true);
    stage.addEventListener('pointermove',onDrag,true);
    stage.addEventListener('pointerup',onRelease,true);
    stage.addEventListener('pointercancel',onRelease,true);
    stage.addEventListener('keydown',onStageKey,true);
    stage.addEventListener('keydown',onKey,true);
    // Intercept at document capture before the native tree's stage capture handler.
    document.addEventListener('click',onGift,true);
    const first=requestAnimationFrame(()=>{
      const second=requestAnimationFrame(()=>{
        local.firstPaintMs=performance.now();
        local.metrics.firstPaintMs=local.firstPaintMs;
        for(const task of local.afterPaint.splice(0))task();
      });
      local.paintFrames.push(second);
    });
    local.paintFrames.push(first);
  };
  const destroy=()=>{
    if(!local.active)return;
    local.active=false;
    local.observer?.disconnect();local.resize?.disconnect();local.theme?.disconnect();
    byId('goRoot').removeEventListener('click',onRoot,true);
    byId('goFit').removeEventListener('click',onFit,true);
    byId('zoomOut').removeEventListener('click',onZoomOut,true);
    byId('zoomIn')?.removeEventListener('click',markMoved,true);
    stage.removeEventListener('wheel',markMoved,{capture:true});
    stage.removeEventListener('pointerdown',onPress,true);
    stage.removeEventListener('pointermove',onDrag,true);
    stage.removeEventListener('pointerup',onRelease,true);
    stage.removeEventListener('pointercancel',onRelease,true);
    stage.removeEventListener('keydown',onStageKey,true);
    stage.removeEventListener('keydown',onKey,true);
    document.removeEventListener('click',onGift,true);
    if(local.frame)cancelAnimationFrame(local.frame);
    for(const frame of local.paintFrames)cancelAnimationFrame(frame);
    local.paintFrames.length=0;
    local.afterPaint.length=0;
    local.plate?.root.remove();
    local.plate=null;
    local.backdrop?.remove();
    local.backdrop=null;
    stage.style.removeProperty('--lt-xmas-plate-color');
    stage.style.removeProperty('--lt-xmas-star-clip');
    if(local.snapshot){
      cardsEl.replaceChildren(...local.snapshot.nodes);
      state.layout=local.snapshot.layout;
      state.ribbons=local.snapshot.ribbons;
      Object.assign(state,{
        tx:local.snapshot.tx,ty:local.snapshot.ty,
        scale:local.snapshot.scale,mode:local.snapshot.mode
      });
      world.style.transform=local.snapshot.transform;
      stage.dataset.lod=local.snapshot.lod;
      if(byId('treeDetail')?.hidden)byId('note').textContent=local.snapshot.note;
    }
    document.documentElement.removeAttribute('data-lt-tree-shape');
    document.documentElement.removeAttribute('data-lt-xmas-dense');
    delete window.__LT_XMAS_VIEW__;
  };
  return {mount,layout:render,destroy,get metrics(){return local.metrics;}};
}
