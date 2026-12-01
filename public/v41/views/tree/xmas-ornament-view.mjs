// #1423 second preview. The native tree owns moment open, playback and navigation.
import { ornamentOverlaps, arrangeHangingOrnaments } from './xmas-ornament-layout.mjs';
import { xmasTreeOutline, xmasOutlineHalfAt, xmasOutlinePath, xmasLightString } from './xmas-outline.mjs';
import { XMAS_ORNAMENTS } from './xmas-ornaments.mjs';
import { thumbnailCandidates, setThumbnailCandidates, isVideoMoment, isVerticalMoment } from '/v41/thumb-fallback.mjs';
import { displayMoment } from '/v41/moment-display.mjs';

const SVG = 'http://www.w3.org/2000/svg';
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
const ornamentOf = id => XMAS_ORNAMENTS.find(item => item.id === id);
const imageSymbol = (container,item,cx,y,size) => {
  if(!item) return;
  const w=size||item.size.width;
  const h=size||item.size.height;
  container.append(draw('use','lt-xmas-decoration',{
    href:item.graphic,x:cx-w/2,y,width:w,height:h
  }));
};
function boughShape(i,tiers,tip,bottom,outline) {
  const y0 = tip + (bottom-tip)*i/tiers-17;
  const y1 = tip + (bottom-tip)*(i+1)/tiers+12;
  const w = xmasOutlineHalfAt(outline, Math.min(y1, bottom)) * .81;
  return [
    'M0',y0,
    'C',-w*.28,y0+16,-w*.62,y0+48,-w,y1-13,
    'L',-w-7,y1-5,'L',-w*.87,y1-8,
    'L',-w*.80,y1+2,'L',-w*.70,y1-5,
    'Q',-w*.56,y1+11,-w*.45,y1-3,
    'Q',-w*.22,y1+13,0,y1-2,
    'Q',w*.22,y1+13,w*.45,y1-3,
    'Q',w*.56,y1+11,w*.70,y1-5,
    'L',w*.80,y1+2,'L',w*.87,y1-8,
    'L',w+7,y1-5,'L',w,y1-13,
    'C',w*.62,y0+48,w*.28,y0+16,0,y0,'Z'
  ].join(' ');
}
function treeArt(layout) {
  const art = draw('svg','lt-tree-xmas-art lt-xmas-v2-art',{
    'aria-hidden':'true',focusable:'false'
  });
  const {bottomY,rows}=layout;
  const packed=layout.total>=100;
  const outline=xmasTreeOutline(layout);
  const tip=outline.tip;
  // 화면 나무와 공 배치 시험은 같은 윤곽 계산을 사용한다.
  const defs=draw('defs','');
  const canopyLight=draw('linearGradient','',{id:'lt-xmas-canopy-a',x1:'0%',y1:'0%',x2:'92%',y2:'84%'});
  canopyLight.append(
    draw('stop','lt-xmas-canopy-stop-dark',{offset:'0%'}),
    draw('stop','lt-xmas-canopy-stop-mid',{offset:'53%'}),
    draw('stop','lt-xmas-canopy-stop-light',{offset:'100%'})
  );
  defs.append(canopyLight);
  art.append(defs);
  // 나뭇줄기는 겹친 가지 층 아래로 내려오게 한다.
  art.append(draw('path','lt-xmas-v2-trunk',{
    d:'M-30 '+(bottomY-63)+'H30V'+(bottomY+51)+'Q0 '+(bottomY+62)+' -30 '+(bottomY+51)+'Z'
  }));
  art.append(draw('path','lt-xmas-v2-canopy',{d:xmasOutlinePath(outline)}));
  const tiers=rows<5?3:rows<11?4:5;
  for(let i=0;i<tiers;i++) {
    art.append(draw('path','lt-xmas-v2-bough tier-'+i,{
      d:boughShape(i,tiers,tip,bottomY,outline)
    }));
    const y=tip+(bottomY-tip)*(i+1)/tiers-15;
    const w=xmasOutlineHalfAt(outline,y)*.78;
    art.append(draw('path','lt-xmas-v2-needle',{
      d:'M'+(-w*.78)+' '+(y-3)+' Q'+(-w*.25)+' '+(y+13)+' 0 '+(y+2)+
        ' Q'+(w*.25)+' '+(y+13)+' '+(w*.78)+' '+(y-3)
    }));
    // 옅은 잎 결은 공 뒤쪽, 가지 안쪽에만 놓는다.
    for(let etch=-3;etch<=3;etch++) {
      const x=w*etch*.19;
      const yy=y-11-(Math.abs(etch+i)%3)*5;
      art.append(draw('path','lt-xmas-v4-leaf-etch',{
        d:'M'+x+' '+yy+'l-6 -5 m6 5l7 -6'
      }));
    }
    // Small distinct leaf strokes add fir texture in the gaps between the hanging balls.
    for(const side of [-1,1])for(let twig=0;twig<(packed?1:4);twig++) {
      const x=side*w*(.24+.17*twig);
      const yy=y-(twig%2?12:6);
      art.append(draw('path','lt-xmas-v3-sprig',{
        d:'M'+x+' '+yy+'l'+(side*17)+' '+(-9-twig%2*4)+
          'm'+(-side*12)+' '+6+'l'+(side*14)+' '+1
      }));
    }
  }
  // A small bow sits beneath the first-moment star, behind the hanging balls.
  // Snow on branch tips and berries/cones are behind, never over a moment hit target.
  for(let tier=0;tier<tiers;tier++) {
    const y=tip+(bottomY-tip)*(tier+1)/tiers-25;
    const w=xmasOutlineHalfAt(outline,y)*.80;
    for(const side of [-1,1]) {
      const edge=side*w*.91;
      art.append(draw('path','lt-xmas-v3-frost',{
        d:'M'+(edge-side*17)+' '+(y-1)+'Q'+(edge-side*6)+' '+(y-7)+' '+(edge+side*5)+' '+(y-1)
      }));
      // 작은 가지 끝으로 평평한 윤곽에 결을 주되 나무 밖으로 넘기지 않는다.
      const edgeRadius=xmasOutlineHalfAt(outline,y)-10;
      const x=side*edgeRadius;
      art.append(draw('path','lt-xmas-v4-edge-needles',{
        d:'M'+(x-side*20)+' '+(y+5)+'L'+(x+side*3)+' '+(y-12)+
          'L'+(x-side*2)+' '+(y+3)+'L'+(x+side*6)+' '+(y-1)+
          'L'+(x-side*5)+' '+(y+12)+'Z'
      }));
      if(!packed && tier===tiers-2) {
        art.append(draw('path','lt-xmas-v3-cone',{
          d:'M'+(edge-side*20)+' '+(y+1)+'q'+(side*7)+' '+(-6)+' '+(side*10)+' '+1+
            'l'+(-side*5)+' '+12+'q'+(-side*9)+' '+3+' '+(-side*5)+' '+(-13)+'Z'
        }));
        art.append(draw('circle','lt-xmas-v3-berry',{
          cx:edge+side*3,cy:y-5,r:3.4
        }));
      }
    }
  }
  // Fine branch lines reach every ornament suspension wire.
  const cards=layout.cards.filter(c=>c.kind==='moment');
  for(const card of cards) {
    if(card.isStar) continue;
    art.append(draw('path','lt-xmas-hanging-thread',{
      d:'M'+card.cx+' '+(card.y-21)+'Q'+(card.cx+3)+' '+(card.y-10)+' '+card.cx+' '+(card.y+7)
    }));
  }
  // 꺾이는 모서리 없이 매끄럽게 이어지는 전구 줄 한 개를 만든다.
  // 전구는 공과 동일한 나무 윤곽 안에 둔다.
  const lights=xmasLightString(outline,packed);
  if(!packed)art.append(draw('path','lt-xmas-v3-wire-glow',{d:lights.d}));
  art.append(draw('path','lt-xmas-v2-wire',{d:lights.d}));
  for(const lamp of lights.lamps) {
    const bulb=draw('circle','lt-xmas-v2-bulb',{
      cx:lamp.x.toFixed(2),cy:lamp.y.toFixed(2),r:lamp.r
    });
    bulb.style.setProperty('--lt-xmas-delay',(-lamp.index*.19)+'s');
    art.append(bulb);
  }
  // 밑동 양옆 선물은 장식이며 가운데 숫자가 붙은 선물 묶음만
  // 넘친 순간을 펼치고 접는 단추로 사용한다.
  const gift=ornamentOf('small-gift');
  const narrow=layout.diameter<=50;
  const giftSize=narrow?65:Math.min(138,layout.diameter+62);
  const side=Math.min(outline.maxHalf*.52,outline.maxHalf-giftSize*.50);
  const giftY=bottomY-(narrow?14:77);
  for(const direction of [-1,1])
    imageSymbol(art,gift,direction*side,giftY,giftSize);
  return art;
}
function snowLayer() {
  const layer=draw('svg','lt-xmas-v2-snow',{
    viewBox:'0 0 1000 1000',preserveAspectRatio:'none',
    'aria-hidden':'true',focusable:'false'
  });
  for(let i=0;i<38;i++) {
    // Fixed deterministic positions: no timer or observer for the background.
    const x=(i*193+79)%1000;
    const y=(i*127+41)%1000;
    const flake=draw('circle','lt-xmas-v2-flake',{cx:x,cy:y,r:1.3+(i%4)*.42});
    flake.style.setProperty('--lt-xmas-delay',(-i*.39)+'s');
    flake.style.setProperty('--lt-xmas-drift',(17+i%7*8)+'px');
    layer.append(flake);
  }
  return layer;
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
  const title=String(display.title||moment.title||moment.memo||'제목 없음').trim();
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
  const candidates=Array.isArray(m.thumbs) ? m.thumbs : thumbnailCandidates(m,{autoLoad:window.LTDEMO?.source==='server'});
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
    node.append(make('span','lt-xmas-star-halo'));
    const bow=draw('svg','lt-xmas-star-bow',{'aria-hidden':'true',viewBox:'0 0 48 40'});
    bow.append(draw('use','',{href:ornamentOf('red-ribbon').graphic}));
    node.append(bow);
  }
  node.append(fixture,make('span','lt-xmas-caption',title.title));
  node.setAttribute('aria-label',[
    card.isStar?'꼭대기 별 순간':card.root?'첫 순간':'장식 순간',
    title.date,m.emotion,title.full
  ].filter(Boolean).join(' · '));
  node.title=[title.date,m.emotion,title.full].filter(Boolean).join(' · ');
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
  const art=draw('svg','lt-xmas-gift-icon',{'aria-hidden':'true',viewBox:'0 0 56 56'});
  art.append(draw('use','',{href:ornamentOf('small-gift').graphic}));
  node.append(art,make('span','lt-xmas-gift-caption',expanded?'접기':'+'+gift.count+'개'));
  node.setAttribute('aria-label',expanded?'펼친 순간 다시 묶기':'묶인 순간 '+gift.count+'개 펼치기');
  return node;
}

export function createXmasOrnamentView() {
  const stage=byId('stage'),world=byId('world'),cardsEl=byId('cards');
  const shared=window.__LT_TREE_VIEW__;
  if(!stage||!world||!cardsEl||!shared)throw new Error('tree view is not ready');
  const state=shared.state;
  const local={
    active:false,star:'first',expanded:false,art:null,snow:null,snapshot:null,
    observer:null,resize:null,frame:0,paintFrames:[],firstPaintMs:null,metrics:{}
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
    const minimum=local.expanded?44/touchSize:0;
    state.scale=Math.max(fitScale,minimum);
    state.tx=stage.clientWidth/2-(bounds.minX+bounds.maxX)/2*state.scale;
    state.ty=stage.clientHeight/2-(bounds.minY+bounds.maxY)/2*state.scale;
    state.mode='fit';
    applyTransform();
  };
  const centerMoment=(id)=>{
    const card=state.layout.cards.find(c=>c.id===id);
    if(!card)return;
    state.scale=Math.max(1,44/state.layout.touchSize);
    state.tx=stage.clientWidth/2-card.cx*state.scale;
    state.ty=Math.min(180,stage.clientHeight*.32)-(card.y+card.h/2)*state.scale;
    state.mode='free';
    applyTransform();
  };
  const preventShared=e=>{e.preventDefault();e.stopImmediatePropagation();};
  const onRoot=e=>{if(!local.active)return;preventShared(e);centerMoment(String(state.root?.id));};
  const onFit=e=>{if(!local.active)return;preventShared(e);fit();};
  const onZoomOut=e=>{
    if(!local.active)return;
    preventShared(e);
    const before=state.scale;
    const next=Math.max(44/state.layout.touchSize,before/1.3);
    if(next>=before)return;
    const cx=stage.clientWidth/2,cy=stage.clientHeight/2,k=next/before;
    state.tx=cx-(cx-state.tx)*k;
    state.ty=cy-(cy-state.ty)*k;
    state.scale=next;state.mode='free';
    applyTransform();
  };
  const keepVisible=target=>{
    const box=target.getBoundingClientRect(),outer=stage.getBoundingClientRect();
    const m=10;
    const dx=box.left<outer.left+m?outer.left+m-box.left:
      box.right>outer.right-m?outer.right-m-box.right:0;
    const dy=box.top<outer.top+m?outer.top+m-box.top:
      box.bottom>outer.bottom-m?outer.bottom-m-box.bottom:0;
    if(dx||dy){state.tx+=dx;state.ty+=dy;state.mode='free';applyTransform();}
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
      if(state.mode==='fit')fit();
    });
  };
  function render(){
    if(!local.active)return;
    const started=performance.now();
    const first=cardsEl.firstElementChild;
    if(first && !first.classList.contains('lt-xmas-moment'))local.snapshot=nativeSnapshot();
    const model=arrangeHangingOrnaments(window.LTDEMO?.moments||[],{
      star:local.star,expanded:local.expanded,
      narrow:stage.clientWidth<700,
      stageWidth:stage.clientWidth,stageHeight:stage.clientHeight
    });
    // The native tree may briefly reconcile its cards when a moment opens.
    // Supply its normal thumbnail fields without modifying the saved moments.
    for(const card of model.cards) {
      if(card.kind!=='moment')continue;
      const thumbs=thumbnailCandidates(card.moment,{
        autoLoad:window.LTDEMO?.source==='server'
      });
      card.moment={...card.moment,thumbs,thumb:thumbs[0]||''};
    }
    const fragment=document.createDocumentFragment();
    const chosen=state.pick==null?'':String(state.pick);
    for(const card of model.cards) {
      fragment.append(card.kind==='bundle'?giftButton(card,local.expanded):momentButton(card,chosen));
    }
    const art=treeArt(model);
    local.art?.remove();local.art=art;
    world.insertBefore(art,cardsEl);
    cardsEl.replaceChildren(fragment);
    state.layout=model;
    state.ribbons=new Map();
    document.documentElement.dataset.ltTreeShape='xmas';
    document.documentElement.dataset.ltXmasDense=model.total>=100?'true':'false';
    stage.classList.toggle('has-pick',!!state.pick);
    const label=model.hidden?' · 선물에 '+model.hidden+'개':'';
    if(byId('treeDetail')?.hidden)byId('note').textContent='순간 '+model.visible+'/'+model.total+'개'+label;
    const perf=window.__LT_TREE_VIEW__?.perf;
    local.metrics={
      cards:model.cards.filter(c=>c.kind==='moment').length,
      total:model.total,visible:model.visible,hidden:model.hidden,
      grouped:model.grouped,expanded:local.expanded,star:local.star,
      collisions:ornamentOverlaps(model.cards),drawMs:performance.now()-started,
      firstPaintMs:local.firstPaintMs,nativeFirstPaintMs:perf?.firstPaintMs??null,
      targetPx:model.touchSize*Math.max(model.fitScale,local.expanded?44/model.touchSize:0)
    };
    window.__LT_XMAS_VIEW__={layout:model,metrics:local.metrics,ornaments:XMAS_ORNAMENTS};
  }
  const mount=(context={})=>{
    local.star=context.star==='recent'?'recent':'first';
    if(local.active){render();fit();return;}
    local.active=true;local.snapshot=nativeSnapshot();
    local.snow=snowLayer();stage.prepend(local.snow);
    render();fit();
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
    stage.addEventListener('keydown',onKey,true);
    // Intercept at document capture before the native tree's stage capture handler.
    document.addEventListener('click',onGift,true);
    const first=requestAnimationFrame(()=>{
      const second=requestAnimationFrame(()=>{
        local.firstPaintMs=performance.now();
        local.metrics.firstPaintMs=local.firstPaintMs;
      });
      local.paintFrames.push(second);
    });
    local.paintFrames.push(first);
  };
  const destroy=()=>{
    if(!local.active)return;
    local.active=false;
    local.observer?.disconnect();local.resize?.disconnect();
    byId('goRoot').removeEventListener('click',onRoot,true);
    byId('goFit').removeEventListener('click',onFit,true);
    byId('zoomOut').removeEventListener('click',onZoomOut,true);
    stage.removeEventListener('keydown',onKey,true);
    document.removeEventListener('click',onGift,true);
    if(local.frame)cancelAnimationFrame(local.frame);
    for(const frame of local.paintFrames)cancelAnimationFrame(frame);
    local.paintFrames.length=0;
    local.art?.remove();local.snow?.remove();
    local.art=null;local.snow=null;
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
