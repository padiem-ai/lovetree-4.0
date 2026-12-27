// #3213: 폭 761px 이상의 감정길 — 확정 디자인 v7.12 path.js 를 그대로 옮긴다. 휴대폰은 ../path.js 그대로다.
//   구불구불한 길 위에 순간이 놓이고, 길의 색이 다음 순간의 느낌 색으로 물들며 넘어간다. 날짜는 날이 바뀌는 곳에만, 90일 넘게 비면 쉰 기간을 적는다.
//   [전체 보기]에서는 칸을 가장 크게 채우는 줄 수를 고르고, 한마디나 메모 · [출발] · 열 번째마다의 푯말 · 길가의 꽃과 나무 · 끝의 [+] · [감정길 걷기] 가 나온다.
//   이어 붙인 기능: 끌어서 차례 바꾸기, 없어진 영상 흐리게, 남의 트리에서 어디까지 걸었는지 이 기기에 기억하기([이 길 따라 걷기]가 [감정길 걷기] 하나로 합쳐졌다).
const {el,button}=LT,DAY=864e5,GONE=new Set(),{mood,tints,glyphs,feelName,feelWord,word,more,FEELS,ETC}=Feel51;let drawn=0;
const GREY=tints[5],tint=m=>tints[mood(m)],n1=v=>v.toFixed(1);
const dayOf=ms=>{if(!ms)return '';const d=new Date(ms),p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())};
const short=k=>k?k.slice(2).replaceAll('-','.'):'';
const rest=(a,b)=>{const [y1,m1,d1]=a.split('-').map(Number),[y2,m2,d2]=b.split('-').map(Number),all=(y2-y1)*12+m2-m1-(d2<d1?1:0),y=Math.floor(all/12),m=all%12;return y&&m?T('restYM',{y,m}):y?T('restY',y):T('restM',Math.max(1,m))};
// 길가: 그 순간의 색으로 피는 꽃과 작은 나무. 사진과 글을 피해 줄 사이의 빈 곳에 둔다
const flower=c=>'<svg viewBox="0 0 40 60"><path d="M20 58V26" stroke="#7fb56a" stroke-width="3" stroke-linecap="round"/><path d="M20 46q-11 0-13-9q11-1 13 9Zm0-5q10-1 12-9q-10 0-12 9Z" fill="#8fc86f"/>'+[0,72,144,216,288].map(a=>'<ellipse transform="rotate('+a+' 20 18)" cx="20" cy="9" rx="6.500" ry="8.500" fill="'+c+'"/>').join('')+'<circle cx="20" cy="18" r="5" fill="#fff3b0"/></svg>',
 bush=c=>'<svg viewBox="0 0 60 70"><path d="M30 68V40" stroke="#a97b45" stroke-width="6" stroke-linecap="round"/><circle cx="30" cy="25" r="21" fill="#8ccb75"/><circle cx="17" cy="33" r="13" fill="#7dbf67"/><circle cx="43" cy="33" r="13" fill="#99d583"/>'+[[24,16],[38,22],[20,32],[40,37],[30,29]].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="3.600" fill="'+c+'"/>').join('')+'</svg>';
function sides(land,items,pts,per,size){
 items.forEach((m,i)=>{const [x,y]=pts[i],r=Math.floor(i/per),next=pts[i+1];if(!next||Math.floor((i+1)/per)!==r)return;const mx=(x+next[0])/2,big=i%3===1,w=clamp(size*(big?.42:.27),20,big?58:38),e=el('i','roadSide');e.innerHTML=big?bush(tint(m)):flower(tint(m));e.setAttribute('aria-hidden','true');
  e.style.cssText='left:'+n1(mx)+'px;top:'+n1((y+next[1])/2-24-w*.62)+'px;width:'+n1(w)+'px';land.append(e)})
}
// 남의 공개 트리에서 어디까지 걸었는지: 이 기기에만 남는다
const walks=()=>readJson('walks',{}),keepWalk=(key,i)=>{const w=walks();w[key]=i;storeLocal('walks',JSON.stringify(w))};
// 메모 읽고 쓰기: 전체 보기의 메모 칸을 편다
const readMemo=()=>{if(!$('treePage').classList.contains('wMemo'))$('treePage').querySelector('.wideBar .wMemo')?.click()};
// 감정길 걷기: 트리의 친구가 길을 따라 한 칸씩 걸어가며 그때의 느낌과 한마디를 읽어 준다(영상은 틀지 않는다). 다 걸으면 모두 몇 번 멈췄는지 말한다
function walker(host,land,pts,i,tree){
 const a=pts[host.walkAt??i]||pts[i],p=pts[i],g=Object.assign(el('img','roadPal'),{src:LT.lemon(globalThis.Pal51?.GUIDE?.path?.[0]||'wave'),alt:''});
 g.style.left=n1(a[0])+'px';g.style.top=n1(a[1])+'px';land.append(g);void g.offsetWidth;g.style.left=n1(p[0])+'px';g.style.top=n1(p[1]-26)+'px';host.walkAt=i;
 const m=tree.items[i],k=mood(m),b=el('div','roadSay'),memo=String(m.memo||'').replace(/\s+/g,' ').trim(),mine=!!TreePage.tree?.mine&&!TreePage.tree.mix,text=host.walkEnd||memo.slice(0,120)+(memo.length>120?'…':''),W=land.clientWidth,low=p[1]<(memo.length>60?290:200);
 if(host.dueAt!==i){host.dueAt=i;host.due=performance.now()+(memo?clamp(1700+Math.min(120,memo.length)*70,2300,9500):2100)}
 if(!text&&k>4&&!mine)return;
 b.setAttribute('role','status');if(!host.walkEnd&&k<5)b.append(el('b','',feelWord(m)));b.classList.toggle('roadLong',memo.length>60);
 if(text)b.append(text);else if(mine){b.classList.add('quiet');b.append(T('roadNoMemo'))}
 if(memo.length>120&&!host.walkEnd)b.append(el('u','',T('roadMore')));
 if(!host.walkEnd&&(memo||mine))b.onclick=()=>{halt(host);host.again();readMemo()};
 if(k<5)b.style.setProperty('--c',tints[k]);b.classList.toggle('below',low);land.append(b);
 const half=b.offsetWidth/2+8;b.style.left=n1(clamp(p[0],half,Math.max(half,W-half)))+'px';b.style.top=n1(low?p[1]+34:p[1]-96)+'px'
}
function told(items){const x=Feel51.top(items,feelName);return x?T('roadTold',{n:items.length,f:x.w,k:x.n}):T('roadToldNone',items.length)}
function halt(host){clearInterval(host.walking);host.walking=0;host.walkAt=undefined;host.walkEnd='';host.dueAt=undefined;host.due=0}
function walk(host,n,from){
 if(host.walking){halt(host);host.again();return}
 if(TreePage.playing)TreePage.rest();
 host.walkEnd='';host.walkAt=from>=n-1?0:from;const key=TreePage.tree?.key;
 const step=()=>{
  if(!host.isConnected||!host.offsetParent||host.dataset.shape!=='path'||!host.querySelector('.roadPc')||!$('treePage').classList.contains('bigStage')||TreePage.tree?.key!==key||TreePage.playing){halt(host);if(host.isConnected&&host.dataset.shape==='path'&&TreePage.tree)host.again();return}
  if(performance.now()<(host.due||0))return;
  const to=TreePage.at+1;
  if(to>=TreePage.tree.moments.length){clearInterval(host.walking);host.walkEnd=told(TreePage.tree.moments);host.again();host.walking=setInterval(()=>{halt(host);if(host.isConnected&&host.dataset.shape==='path'&&TreePage.tree)host.again()},4200);return}
  TreePage.show(TreePage.tree.moments[to].momentKey)
 };
 host.due=performance.now()+2100;host.walking=setInterval(step,250);
 if(from>=n-1)TreePage.show(TreePage.tree.moments[0].momentKey);else if(from!==TreePage.at)TreePage.show(TreePage.tree.moments[from].momentKey);else host.again()
}
export function draw(host,tree,o){
 if(host.lifting)return;      // 들고 있는 동안에는 다시 그리지 않는다
 const items=tree.items,n=items.length,wide=o.mode==='full',W=host.clientWidth,H=host.clientHeight,sign=[tree.key,n].join(' ');
 if(host.pathSign!==sign){host.pathSign=sign;host.pathTop=null}
 if(!wide&&host.walking)halt(host);
 const was=host.querySelector('.roadRoll');if(was)host.pathTop=was.scrollTop;
 const own=!!o.onFeel,more=wide&&!!o.onAdd,dated=!!TreePage.tree&&Order51.way(TreePage.tree)==='day',extra=dated?18:0,cnt=n+(more?1:0),id='rp'+(++drawn)+'-';
 // 전체 화면: 칸을 가장 크게 채우는 줄 수를 고른다. 작은 화면은 전처럼 가지런히
 let size=58,per=clamp(Math.floor((W-24)/(size*1.5)),3,9);
 if(wide){let best=0;for(let p=4;p<=9;p++){const s=Math.min((W-24)/p/1.62,(H-70-30)/Math.ceil(cnt/p)-88,158);if(s>best){best=s;per=p}}if(best<78){best=92;per=clamp(Math.floor((W-24)/(best*1.62)),3,9)}size=best*(typeof Dress==='object'?Dress.get(tree,'path',o.mode).size:1)}
 const cell=(W-24)/per,rowH=(wide?Math.max(size+104,0):size+46)+extra,rows=Math.ceil(cnt/per),top0=size/2+(wide?50:32),bare=top0+(rows-1)*rowH+size/2+(wide?64:44),room=wide?Math.max(0,H-72-bare):0,rowG=rowH+(rows>1?Math.min(size*.7,room/(rows+.6)):0),top=top0+Math.max(0,(H-72-(bare+(rows-1)*(rowG-rowH)))/2)*(wide?1:0),full=top+(rows-1)*rowG+size/2+(wide?64:44);
 const spot=i=>{const r=Math.floor(i/per),c=i%per,x=r%2?per-1-c:c;return [12+cell*(x+.5),top+r*rowG+(c%2?1:-1)*(wide?11:7)]};
 const pts=Array.from({length:cnt},(_,i)=>spot(i)),box=el('div','roadView roadPc'),roll=el('div','roadRoll'),land=el('div','roadLand');land.style.height=full+'px';
 // 길: 한 토막마다 앞 순간의 색에서 다음 순간의 색으로
 let defs='',edge='',road='',mid='';
 for(let i=0;i<cnt-1;i++){
  const [x,y]=pts[i],[a,b]=pts[i+1],turn=Math.floor(i/per)!==Math.floor((i+1)/per),s=Math.floor(i/per)%2?-1:1,bow=Math.min(cell*.62,wide?110:46);
  const line='M'+n1(x)+' '+n1(y)+(turn?'C'+n1(x+s*bow)+' '+n1(y+rowG*.1)+' '+n1(a+s*bow)+' '+n1(b-rowG*.1)+' ':'C'+n1((x+a)/2)+' '+n1(y)+' '+n1((x+a)/2)+' '+n1(b)+' ')+n1(a)+' '+n1(b);
  defs+='<linearGradient id="'+id+i+'" gradientUnits="userSpaceOnUse" x1="'+n1(x)+'" y1="'+n1(y)+'" x2="'+n1(Math.abs(a-x)<.1?x+.1:a)+'" y2="'+n1(b)+'"><stop offset=".25" stop-color="'+tint(items[i])+'"/><stop offset=".75" stop-color="'+(items[i+1]?tint(items[i+1]):GREY)+'"/></linearGradient>';
  edge+='<path d="'+line+'"/>';road+='<path d="'+line+'" stroke="url(#'+id+i+')"/>';mid+='<path d="'+line+'"/>'
 }
 land.innerHTML='<svg width="'+W+'" height="'+full+'" aria-hidden="true"><defs>'+defs+'</defs><g class="roadEdge" stroke-width="'+(wide?40:26)+'">'+edge+'</g><g class="roadInk" stroke-width="'+(wide?32:20)+'">'+road+'</g><g class="roadMid">'+mid+'</g></svg>';
 if(wide)sides(land,items,pts,per,size);
 let prev='';
 items.forEach((m,i)=>{
  const [x,y]=pts[i],k=mood(m),d=dayOf(m.at),b=button('roadOne','',()=>o.onPick(i),LT.list(m.label||T('momentNo',i+1),k<5?feelWord(m):'',short(d))),pic=LT.pic(el('img'),{...m,thumb:true}),dot=el('i','');
  pic.alt='';pic.draggable=false;pic.loading='lazy';
  // 없어진 영상(회색 기본 그림으로 온 것)은 흐리게
  pic.addEventListener('load',()=>{if(pic.naturalWidth<=120)GONE.add(m.id);b.classList.toggle('gone',GONE.has(m.id))});b.classList.toggle('gone',GONE.has(m.id)||!!m.out);
  dot.append(pic);b.append(dot);b.style.cssText='left:'+n1(x)+'px;top:'+n1(y)+'px;--z:'+size+'px;--c:'+tint(m);b.dataset.k=k;b.dataset.i=i;b.title=m.label||'';
  if(k<5)b.append(el('em','',feelWord(m)));
  if(wide&&(m.memo||m.label)){const t=el('span','roadName'+(m.memo?' memo':''),String(m.memo||m.label).replace(/\s+/g,' ').trim());t.style.cssText='left:'+n1(x)+'px;top:'+n1(y+size/2+extra+(k<5?18:8)+(i===o.selected?9:0))+'px;width:'+n1(cell-14)+'px';land.append(t)}
  if(wide&&(i+1)%10===0&&i+1<n){const t=el('small','roadMile',T('roadMile',i+1));t.style.cssText='left:'+n1(Math.min(W-42,x+size*.62))+'px;top:'+n1(y-size*.5)+'px';land.append(t)}
  if(dated&&d)b.append(el('small','roadDate',d.slice(5).replace('-','.')));if(m.memo)b.append(el('u','','✎'));
  b.setAttribute('aria-pressed',i===o.selected);land.append(b);
  if(d&&d!==prev&&!(dated&&i&&prev.slice(0,4)===d.slice(0,4))){
   const day=(d===tree.anniversaryDate?'♥ ':'')+(prev&&prev.slice(0,4)===d.slice(0,4)?d.slice(5).replace('-','.'):short(d)),t=el('small','roadDay',wide&&!i?T('roadStart',day):day);t.style.cssText='left:'+n1(x)+'px;top:'+n1(y-size/2-5)+'px';land.append(t);
   if(prev&&(Date.parse(d)-Date.parse(prev))/DAY>90){const [a,c]=pts[i-1],r=el('small','roadRest',rest(prev,d));r.style.cssText='left:'+n1((a+x)/2)+'px;top:'+n1((c+y)/2)+'px';land.append(r)}
  }
  if(d)prev=d
 });
 if(more){const [x,y]=pts[n],b=button('roadPlus','+',o.onAdd,T('saveMore'));b.style.cssText='left:'+n1(x)+'px;top:'+n1(y)+'px;width:'+n1(size*.8)+'px;height:'+n1(size*.8)+'px';land.append(b)}
 roll.append(land);box.append(roll);
 const foot=el('div','roadFoot'),m=items[o.selected],away=!own&&!!tree.key,w=away?walks():{};
 if(away&&tree.key in w&&o.selected>(+w[tree.key]||0))keepWalk(tree.key,o.selected);
 if(own&&m){
  const cur=mood(m),had=word(m),other=!!had||cur===ETC;
  foot.append(...[0,1,2,3,4].map(k=>{const b=button('roadFeel',feelName(k),()=>{host.pathTop=roll.scrollTop;o.onFeel(m.momentKey,k===cur&&!had?'':glyphs[k])});b.style.setProperty('--c',tints[k]);b.prepend(el('i',''));b.setAttribute('aria-pressed',k===cur&&!had);return b}),(()=>{const b=button('roadFeel',other?feelWord(m):T('feelMore'),()=>more(had,(s,w)=>{host.pathTop=roll.scrollTop;o.onFeel(m.momentKey,s,w)}));b.style.setProperty('--c',tints[other?cur:ETC]);b.prepend(el('i',''));b.setAttribute('aria-pressed',other);return b})())
 }else if(!own){
  foot.append(...FEELS.map(k=>[k,items.filter(x=>mood(x)===k).length]).filter(x=>x[1]).map(([k,c])=>{const s=el('span','roadFeel',feelName(k)+' '+c);s.style.setProperty('--c',tints[k]);s.prepend(el('i',''));return s}));
  // 작은 칸에서 누르면 전체 보기로 커지고, 거기서 걷는다
  if(!wide&&n>1&&$('seeBig'))foot.append(button('roadGo',T('roadGo'),()=>{$('seeBig').click();setTimeout(()=>{if(!host.walking)$('treeShape').querySelector('.roadGo')?.click()},700)}))
 }
 if(wide&&n>1)foot.prepend(button('roadGo',T(host.walking?'roadStop':'roadGo'),()=>{const at=away?clamp(Math.max(o.selected,+w[tree.key]||0),0,n-1):o.selected;if(away&&!host.walking&&!(tree.key in w))keepWalk(tree.key,at);walk(host,n,at)}));
 if(foot.children.length)box.append(foot);
 host.lime=null;host.replaceChildren(box);host.classList.toggle('walkOn',!!(wide&&host.walking));if(wide&&host.walking)walker(host,land,pts,o.selected,tree);
 const y=pts[o.selected]?.[1]||0;roll.scrollTop=host.pathTop??0;if(y-size<roll.scrollTop||y+size>roll.scrollTop+roll.clientHeight)roll.scrollTop=y-roll.clientHeight/2;
 if(!o.onOrder||n<2)return;
 // 끌어서 차례 바꾸기: 위아래 끝에 닿으면 길이 저절로 굴러간다.
 roll.classList.add('can');let edgeRun=0;
 const near=e=>{const r=roll.getBoundingClientRect(),d=e.clientY<r.top+36?-1:e.clientY>r.bottom-36?1:0;clearInterval(edgeRun);edgeRun=d?setInterval(()=>{if(roll.isConnected&&host.lifting)roll.scrollTop+=d*7;else clearInterval(edgeRun)},16):0};
 swappable(roll,{grip:'.roadOne',card:'.roadOne',
  hold(v){host.lifting=v;if(v)addEventListener('pointermove',near);else{removeEventListener('pointermove',near);clearInterval(edgeRun)}},
  done(a,b){const keys=items.map(m=>m.momentKey),i=+a.dataset.i,j=+b.dataset.i;host.pathTop=roll.scrollTop;[keys[i],keys[j]]=[keys[j],keys[i]];o.onOrder(keys)}})
}
