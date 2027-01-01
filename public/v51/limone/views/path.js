// #3063 M4b: 5.1 길 — 감정이 변해 가는 길(디자인 v6.24 path.js). /v5/limone/views/path.js 의 자리(#treeShape 바로 안에 그림)와 날짜 · 쉰 기간 · 따라 걷기 · 없어진 영상 표시를 그대로 잇는다.
//   구불구불한 길 위에 순간이 놓이고, 길의 색이 앞 순간의 감정 색에서 다음 순간의 감정 색으로 물들며 넘어간다(고르지 않은 순간은 기본 색).
//   내 트리면 맨 아래 다섯 감정을 눌러 지금 순간의 감정을 고르고(다시 누르면 지움), 순간을 끌어(휴대폰은 꾹 눌러) 다른 순간에 놓으면 둘의 차례가 바뀐다.
//   날짜는 날이 바뀌는 곳에만 적고, 90일 넘게 비면 쉰 기간을 적는다. 남의 공개 트리에는 [이 길 따라 걷기](어디까지 걸었는지 이 기기에만 기억).
import {pocket} from './common.js';
export function register(){
 const {el,button}=LT,DAY=864e5,GONE=new Set();let drawn=0;
 const dayOf=ms=>{if(!ms)return '';const d=new Date(ms),p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())};
 const short=k=>k?k.slice(2).replaceAll('-','.'):'';
 const rest=(a,b)=>{const [y1,m1,d1]=a.split('-').map(Number),[y2,m2,d2]=b.split('-').map(Number),all=(y2-y1)*12+m2-m1-(d2<d1?1:0),y=Math.floor(all/12),m=all%12;return y&&m?T('restYM',{y,m}):y?T('restY',y):T('restM',Math.max(1,m))};
 const {mood,tints,glyphs,feelName,feelWord,word,more,FEELS,ETC,theme}=Feel51,n1=v=>v.toFixed(1);
 // 길가: 그 순간의 색으로 피는 꽃과 작은 나무. 사진과 글을 피해 줄 사이의 빈 곳에 둔다
 const flower=c=>'<svg viewBox="0 0 40 60"><path d="M20 58V26" stroke="#7fb56a" stroke-width="3" stroke-linecap="round"/><path d="M20 46q-11 0-13-9q11-1 13 9Zm0-5q10-1 12-9q-10 0-12 9Z" fill="#8fc86f"/>'+[0,72,144,216,288].map(a=>'<ellipse transform="rotate('+a+' 20 18)" cx="20" cy="9" rx="6.500" ry="8.500" fill="'+c+'"/>').join('')+'<circle cx="20" cy="18" r="5" fill="#fff3b0"/></svg>',
  bush=c=>'<svg viewBox="0 0 60 70"><path d="M30 68V40" stroke="#a97b45" stroke-width="6" stroke-linecap="round"/><circle cx="30" cy="25" r="21" fill="#8ccb75"/><circle cx="17" cy="33" r="13" fill="#7dbf67"/><circle cx="43" cy="33" r="13" fill="#99d583"/>'+[[24,16],[38,22],[20,32],[40,37],[30,29]].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="3.600" fill="'+c+'"/>').join('')+'</svg>';
 function sides(land,items,pts,per,size){
  items.forEach((m,i)=>{const [x,y]=pts[i],r=Math.floor(i/per),next=pts[i+1];if(!next||Math.floor((i+1)/per)!==r)return;const mx=(x+next[0])/2,big=i%3===1,w=clamp(size*(big?.42:.27),20,big?58:38),e=el('i','roadSide');e.innerHTML=big?bush(theme(m)):flower(theme(m));e.setAttribute('aria-hidden','true');
   e.style.cssText='left:'+n1(mx)+'px;top:'+n1((y+next[1])/2-24-w*.62)+'px;width:'+n1(w)+'px';land.append(e)})
 }
 SHAPES.path={name:T(Lang.now==='ko'?'path51':'pathView'),draw(host,tree,o){
  if(host.lifting)return;      // 들고 있는 동안에는 다시 그리지 않는다
  const all=tree.items,wide=o.mode==='full',from=wide&&innerWidth<=760&&host.id==='treeShape'&&all.length>30?Math.floor(o.selected/30)*30:0,items=wide&&innerWidth<=760&&host.id==='treeShape'?all.slice(from,from+30):all,n=items.length,selected=o.selected-from,W=host.clientWidth,sign=[tree.key,from,n].join(' ');
  if(host.pathSign!==sign){host.pathSign=sign;host.pathTop=null}
  const was=host.querySelector('.roadRoll');if(was&&host.pathTop!==null)host.pathTop=was.scrollTop;
  const own=!!o.onFeel,pk=pocket(o.mode),phone=pk&&host.id==='treeShape',add=phone&&!!o.onAdd&&from+n===all.length&&n<30,cnt=n+(add?1:0),H=host.clientHeight,dated=phone&&Order51.way(TreePage.tree)==='day',extra=dated?18:0;
  let size=pk?clamp((W-24)*.213,58,84):wide?W<560?66:92:58,per=pk?4:clamp(Math.floor((W-24)/(size*(wide?1.62:1.5))),3,9),tight=false;
  // 디자인 11판: 서른 묶음은 유지하고 휴대폰의 판 높이와 폭으로 칸과 길의 크기를 고른다.
  if(phone){let best=0;for(let p=3;p<=4;p++){const z=Math.min((W-24)/p/1.45,(H-100)/Math.ceil(cnt/p)-84,92);if(z>best){best=z;per=p}}tight=best<74;
   if(tight){best=0;for(let p=3;p<=6;p++){const z=Math.min((W-24)/p/1.2,(H-128)/Math.ceil(cnt/p)-34,92);if(z>best){best=z;per=p}}best=Math.max(44,best)}
   size=best}
  const cell=(W-24)/per,rowH=size+(phone?tight?32:98:pk?71:wide?74:62)+extra,rows=Math.ceil(cnt/per),top0=size/2+(phone?50:wide?44:36),bare=top0+(rows-1)*rowH+size/2+(phone?64:44),room=phone?Math.max(0,H-72-bare):0,
   rowG=rowH+(phone&&rows>1?tight?Math.min(size*1.3,Math.max(0,H-14-bare)/(rows-.4)):Math.min(size*.7,room/(rows+.6)):0),
   top=top0+(phone?Math.max(0,(H-72-(bare+(rows-1)*(rowG-rowH)))/2):0),full=top+(rows-1)*rowG+size/2+(phone?64:44);
  const pts=Array.from({length:cnt},(_,i)=>{const r=Math.floor(i/per),c=i%per,x=r%2?per-1-c:c;return [12+cell*(x+.5),top+r*rowG+(c%2?1:-1)*(wide?11:7)]});
  const box=el('div','roadView'+(phone?' roadPhone'+(tight?' roadTight':''):'')),roll=el('div','roadRoll'),land=el('div','roadLand'),id='rd'+(++drawn)+'-';land.style.height=full+'px';
  // 길: 한 토막마다 앞 순간의 색에서 다음 순간의 색으로
  let defs='',edge='',road='',mid='';
  for(let i=0;i<cnt-1;i++){
   const [x,y]=pts[i],[a,b]=pts[i+1],turn=Math.floor(i/per)!==Math.floor((i+1)/per),s=Math.floor(i/per)%2?-1:1,bow=Math.min(cell*.62,phone?110:wide?86:46);
   const line='M'+n1(x)+' '+n1(y)+(turn?'C'+n1(x+s*bow)+' '+n1(y+rowG*.1)+' '+n1(a+s*bow)+' '+n1(b-rowG*.1)+' ':'C'+n1((x+a)/2)+' '+n1(y)+' '+n1((x+a)/2)+' '+n1(b)+' ')+n1(a)+' '+n1(b);
   defs+='<linearGradient id="'+id+i+'" gradientUnits="userSpaceOnUse" x1="'+n1(x)+'" y1="'+n1(y)+'" x2="'+n1(Math.abs(a-x)<.1?x+.1:a)+'" y2="'+n1(b)+'"><stop offset=".25" stop-color="'+theme(items[i])+'"/><stop offset=".75" stop-color="'+(items[i+1]?theme(items[i+1]):'#cfc6b4')+'"/></linearGradient>';
   edge+='<path d="'+line+'"/>';road+='<path d="'+line+'" stroke="url(#'+id+i+')"/>';mid+='<path d="'+line+'"/>'
  }
  land.innerHTML='<svg width="'+W+'" height="'+full+'" aria-hidden="true"><defs>'+defs+'</defs><g class="roadEdge" stroke-width="'+(wide?40:26)+'">'+edge+'</g><g class="roadInk" stroke-width="'+(wide?32:20)+'">'+road+'</g><g class="roadMid">'+mid+'</g></svg>';
  if(phone)sides(land,items,pts,per,size);
  let prev='';
  items.forEach((m,i)=>{
   const [x,y]=pts[i],k=mood(m),d=dayOf(m.at),b=button('roadOne','',()=>o.onPick(from+i),LT.list(m.label||T('momentNo',from+i+1),k<5?feelWord(m):'',short(d))),pic=LT.pic(el('img'),{...m,thumb:true}),dot=el('i','');
   pic.alt='';pic.draggable=false;pic.loading='lazy';
   // 없어진 영상(회색 기본 그림으로 온 것)은 흐리게
   pic.addEventListener('load',()=>{if(pic.naturalWidth<=120)GONE.add(m.id);b.classList.toggle('gone',GONE.has(m.id))});b.classList.toggle('gone',GONE.has(m.id)||!!m.out);
   dot.append(pic);b.append(dot);b.style.cssText='left:'+n1(x)+'px;top:'+n1(y)+'px;--z:'+size+'px;--c:'+theme(m);b.dataset.k=k;b.dataset.i=i;
   if(k<5)b.append(el('em','',feelWord(m)));
   // 제품이 넘긴 공개 범위를 지킨다. 남의 비공개 속마음을 이름의 대체 글로도 쓰지 않는다.
   if(phone&&!tight){const canMemo=!!TreePage.tree?.mine||tree.memoOpen,memo=canMemo?m.memo:'',caption=memo||(canMemo?m.label:m.note||m.videoTitle);
    if(caption){const t=el('span','roadName'+(memo?' memo':''),String(caption).replace(/\s+/g,' ').trim());t.style.cssText='left:'+n1(x)+'px;top:'+n1(y+size/2+extra+(k<5?18:8)+(i===selected?9:0))+'px;width:'+n1(cell-14)+'px';land.append(t)}
    if((i+1)%10===0&&i+1<n){const t=el('small','roadMile',(Lang.now==='ko'?T('roadMile',from+i+1):T('momentNo',from+i+1)));t.style.cssText='left:'+n1(Math.min(W-42,x+size*.62))+'px;top:'+n1(y-size*.5)+'px';land.append(t)}}
   if(dated&&d)b.append(el('small','roadDate',d.slice(5).replace('-','.')));if(m.memo)b.append(el('u','','✎'));
   b.setAttribute('aria-pressed',i===selected);land.append(b);
   if(d&&d!==prev&&!(dated&&i&&prev.slice(0,4)===d.slice(0,4))){
    const day=(d===tree.anniversaryDate?'♥ ':'')+(prev&&prev.slice(0,4)===d.slice(0,4)?d.slice(5).replace('-','.'):short(d)),t=el('small','roadDay',phone&&!from&&!i?(Lang.now==='ko'?T('roadStart',day):T('segStart')+' · '+day):day);t.style.cssText='left:'+n1(x)+'px;top:'+n1(y-size/2-5)+'px';land.append(t);
    if(prev&&(Date.parse(d)-Date.parse(prev))/DAY>90){const [a,c]=pts[i-1],r=el('small','roadRest',rest(prev,d));r.style.cssText='left:'+n1((a+x)/2)+'px;top:'+n1((c+y)/2+(phone?0:a===x?0:size*.46))+'px';land.append(r)}
   }
   if(d)prev=d
  });
  if(add){const [x,y]=pts[n],b=button('roadPlus','+',o.onAdd,T('saveMore')),z=Math.max(44,size*.8);b.style.cssText='left:'+n1(x)+'px;top:'+n1(y)+'px;width:'+n1(z)+'px;height:'+n1(z)+'px';land.append(b)}
  roll.append(land);box.append(roll);
  const foot=el('div','roadFoot'),m=items[selected];
  if(own&&m){
   const cur=mood(m),had=word(m),other=!!had||cur===ETC;
   foot.append(...[0,1,2,3,4].map(k=>{const b=button('roadFeel',feelName(k),()=>{host.pathTop=roll.scrollTop;o.onFeel(m.momentKey,k===cur&&!had?'':glyphs[k])});b.style.setProperty('--c',tints[k]);b.prepend(el('i',''));b.setAttribute('aria-pressed',k===cur&&!had);return b}),(()=>{const b=button('roadFeel',other?feelWord(m):T('feelMore'),()=>more(had,(s,w)=>{host.pathTop=roll.scrollTop;o.onFeel(m.momentKey,s,w)}));b.style.setProperty('--c',tints[other?cur:ETC]);b.prepend(el('i',''));b.setAttribute('aria-pressed',other);return b})())
  }else if(!own){
   foot.append(...FEELS.map(k=>[k,items.filter(x=>mood(x)===k).length]).filter(x=>x[1]).map(([k,c])=>{const s=el('span','roadFeel',feelName(k)+' '+c);s.style.setProperty('--c',tints[k]);s.prepend(el('i',''));return s}));
   // 따라 걷기: 남의 공개 트리에서만
   if(tree.key){
    const walks=readJson('walks',{}),at=+walks[tree.key]||0;
    if(tree.key in walks&&o.selected>at){walks[tree.key]=o.selected;storeLocal('walks',JSON.stringify(walks))}
    foot.append(button('roadWalk',T(tree.key in walks?'keepWalking':'walkThisPath'),()=>{const w=readJson('walks',{}),start=clamp(+w[tree.key]||0,0,all.length-1);w[tree.key]=start;storeLocal('walks',JSON.stringify(w));o.onPick(start)}))
   }
  }
  if(foot.children.length)box.append(foot);host.lime=null;host.replaceChildren(box);
  const y=pts[selected]?.[1]||0;roll.scrollTop=host.pathTop??0;if(y-size<roll.scrollTop||y+size>roll.scrollTop+roll.clientHeight)roll.scrollTop=y-roll.clientHeight/2;
  if(!o.onOrder||n<2)return;
  // 끌어서 차례 바꾸기: 마우스는 바로, 휴대폰은 0.4초 꾹 눌러서. 위아래 끝에 닿으면 길이 저절로 굴러간다.
  roll.classList.add('can');let edgeRun=0;
  const near=e=>{const r=roll.getBoundingClientRect(),d=e.clientY<r.top+36?-1:e.clientY>r.bottom-36?1:0;clearInterval(edgeRun);edgeRun=d?setInterval(()=>{if(roll.isConnected&&host.lifting)roll.scrollTop+=d*7;else clearInterval(edgeRun)},16):0};
  swappable(roll,{grip:'.roadOne',card:'.roadOne',
   hold(v){host.lifting=v;if(v)addEventListener('pointermove',near);else{removeEventListener('pointermove',near);clearInterval(edgeRun)}},
   done(a,b){const keys=all.map(m=>m.momentKey),i=from+ +a.dataset.i,j=from+ +b.dataset.i;host.pathTop=roll.scrollTop;[keys[i],keys[j]]=[keys[j],keys[i]];o.onOrder(keys)}})
 }};
}
