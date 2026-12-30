// 놀이의 장면: 놀이마다 하나뿐인 모양. 사이트 안에서 놀 때(arcade.js), 결과 트리를 볼 때(아래 '이 놀이 모양'), 공유 링크를 열 때가 모두 이 장면이다.
// 구성과 움직임과 차례는 원본 그대로다.
//   밤 · 꽃: 20261214_Astra_참여트리_가입까지 (orchard.js · participate.js) / 멈춰 봐 · 여기서 만났지 · 그때의 나 · 이어 달리기: 20261212_공유편4개_시연 · 2차
//   이런 선택: 20261211_이런선택_시연 / 대화 · 카드 · 두 줄기: 20261213 의 영상으로대화하기 · 순간게임 · 둘의트리심기 / 다섯 빛: 20261213_Astra_모이는순간
// 재생기는 하나이고 장면의 어떤 것도 그 위에 올라가지 않는다(.sc-film 이 재생기 자리).
// 디자인 v7.12 의 scene.js. 공용 조각은 /v5/ 것을 부르고, 열 개가 넘는 벚꽃 · 별밤은 5.1 의 줄 세운 모양(rows51.js)을 그대로 쓴다.
import {esc} from '/v5/limone/views/kit.js';
import '/v5/limone/games/face.js';
import {world,landName} from './world.js';
import {LINED,starryRows,blossomRows} from './rows51.js';
const still=()=>matchMedia('(prefers-reduced-motion:reduce)').matches,clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),TAU=Math.PI*2,f=v=>(+v).toFixed(1);
const A='#6fd8ff',B='#ffc93c',LIT='var(--sc-lit)',FEEL=['#ff4f5e','#ff8fc0','#b08cff','#ffc93c','#9ccc1e'],RELAY=['#ff6b6b','#ffa94d','#ffe066','#69db7c','#4dd4f0','#9d7bff'];
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const pic=(m,big)=>'<img src="https://i.ytimg.com/vi/'+String(m.id).replace(/[^\w-]/g,'')+'/'+(m.still?(big?'hq':'mq')+m.still:big?'hq720':'mqdefault')+'.jpg"'+(big?' onerror="smallPic(this)" onload="this.naturalWidth<=120&&smallPic(this)"':'')+' alt="" draggable="false">';

// ---------- 그림 조각(원본의 그림 그대로) ----------
const PLAIN={size:1,stem:1,deco:1},grow=(cr,D)=>({...cr,tw:cr.tw*D.size,th:cr.th*D.size});      // 144번: 전체 보기 꾸미기(dress.js)
const glint=(x,y,r,c='#ffe5b0')=>'<path fill="'+c+'" transform="translate('+f(x)+' '+f(y)+') scale('+(r/10).toFixed(3)+')" d="M0-12Q1-1 9 0Q1 1 0 12Q-1 1-9 0Q-1-1 0-12"/>';
const leaf=(x,y,r,a,c)=>'<path d="M0 0Q-5-14 16-18Q18-5 0 0" fill="'+c+'" transform="translate('+f(x)+' '+f(y)+') rotate('+f(a)+') scale('+(r/18).toFixed(3)+')"/>';
function blossom(x,y,r,rot=0,i=0){
 const [a,b]=[['#ffacbf','#f4628c'],['#ffe2d4','#ff9f9d'],['#fff3e4','#ffbac9']][i%3];let p='';
 for(let k=0;k<5;k++)p+='<g transform="rotate('+k*72+')"><path fill="'+a+'" d="M0 1C-13-5-9-25 0-17C9-25 13-5 0 1"/><path fill="'+b+'" d="M0 0Q-7-4-3-12L0-8 3-12Q7-4 0 0"/></g>';
 return '<g transform="translate('+f(x)+' '+f(y)+') rotate('+f(rot)+') scale('+(r/20).toFixed(3)+')"><g class="sc-petal" style="--lag:'+i%13*36+'ms">'+p+'<circle r="4.3" fill="#ffe0a2"/><circle r="2.100" fill="#ffb15b"/></g></g>'
}
const moon=(x,y,r,c='#ffe9b1')=>'<path fill="'+c+'" transform="translate('+f(x)+' '+f(y)+') rotate(-25) scale('+(r/20).toFixed(3)+')" d="M0-20A21 21 0 1 0 19 11A20 20 0 0 1 0-20"/>';
const HEART='M0 9S-10 3-10-3C-10-8-4-9 0-4 4-9 10-8 10-3 10 3 0 9 0 9Z',heart=(x,y,r,c)=>'<path fill="'+c+'" transform="translate('+f(x)+' '+f(y)+') scale('+(r/10).toFixed(3)+')" d="'+HEART+'"/>';
// 빛나는 선: 넓고 옅은 것 위에 가늘고 또렷한 것. grow 면 0.64초에 그어진다.
const wire=(d,c,w=3,grow=false)=>{const g=grow?' class="sc-grow" pathLength="1"':'';return '<path d="'+d+'" stroke="'+c+'" stroke-width="'+f(w*3.4)+'" opacity=".2"'+g+'/><path d="'+d+'" stroke="'+c+'" stroke-width="'+f(w)+'"'+g+'/>'};
const dot=(x,y,r,c,more='')=>'<circle cx="'+f(x)+'" cy="'+f(y)+'" r="'+f(r)+'" fill="'+c+'" '+more+'/>';
const won=x=>x.correct??/\uc2b9/.test(x.choice);
const words=(x,y,t,size,c='currentColor',more='')=>'<text x="'+f(x)+'" y="'+f(y)+'" font-size="'+f(size)+'" fill="'+c+'" '+more+'>'+esc(t)+'</text>';
// 여럿을 고르게 놓는 칸
function tiles(n,w,h,r=16/9,gap=10){let best=[0,1];for(let c=1;c<=n;c++){const l=Math.ceil(n/c),tw=Math.min((w-gap*(c-1))/c,((h-gap*(l-1))/l)*r);if(tw>best[0])best=[tw,c]}
 const [tw,c]=best,th=tw/r,l=Math.ceil(n/c);return Array.from({length:n},(_,i)=>{const row=Math.floor(i/c),k=row===l-1?n-row*c:c;return [w/2+(i%c-(k-1)/2)*(tw+gap),h/2+(row-(l-1)/2)*(th+gap),tw,th]})}

// ---------- 장르: 판의 빛깔과 소품 ----------
export const GENRES=[['night',T('bg84_night')],['romance',T('bg84_romance')],['thriller',T('bg84_thriller')],['comedy',T('bg84_comedy')],['fantasy',T('bg84_fantasy')],['music',T('bg84_music')]];
const props={
 night(W,H){let o='';for(let i=0;i<62;i++)o+=glint((i*.618%1)*W,(i*113)%(H*.92),i%5===0?7:2.2,i%2?'#aab5ff':'#ffe8b6');return o},
 bloom(W,H){let o='';for(let i=0;i<30;i++){const x=(i*.618%1)*W;o+=blossom(x,(i*111)%H,3+i%4,i*27,i)}
  for(const s of [0,1]){const arm=Math.min(300,W*.3);let g='<path d="M-12 82Q'+arm*.34+' 58 '+arm*.52+' 15T'+arm+' -4" stroke="#e8a284" stroke-width="1.700"/>';for(let i=1;i<=5;i++){const x=arm*i/6,b=(1-i/6)**1.65*82-3;g+=leaf(x,b,11+i*1.35,i%2?58:-49,i%2?'#91a776':'#70896d')+blossom(x-5,b+(i%2?10:-11),i%2?8:16,i*41,i+s)}o+='<g transform="translate('+(s?W:0)+' '+(H-70)+') scale('+(s?-1:1)+' 1)">'+g+'</g>'}return o},
 romance(W,H){return props.night(W,H)+Array.from({length:12},(_,i)=>blossom((i*.382%1)*W,H*.1+(i*173)%(H*.8),4+i%3,i*40,i)).join('')},
 // 붉은 실과 안개
 thriller(W,H){let d='M0 '+H*.2,o='';for(let i=1;i<=9;i++)d+='L'+f(W*i/9)+' '+f(H*((i*37%61)/61*.8+.08));
  for(let i=0;i<5;i++)o+='<rect class="sc-fog" style="--lag:'+-i*3.1+'s" x="'+-W*.2+'" y="'+f(H*(.16+i*.18))+'" width="'+f(W*1.4)+'" height="'+f(H*.05)+'" rx="'+f(H*.025)+'" fill="#fff" opacity=".035"/>';
  o+='<path d="'+d+'" stroke="#c4202b" stroke-width="1.500" opacity=".8"/>';for(let i=1;i<9;i++)o+=dot(W*i/9,H*((i*37%61)/61*.8+.08),4,'#e8323d');return o+moon(W*.93,H*.12,26,'#d9dbe2')},
 // 통통 튀는 도형
 comedy(W,H){const c=['#ff6f61','#ffd43b','#3bc9db','#9ccc1e','#ff8fc0'];let o='';for(let i=0;i<26;i++){const x=f((i*.618%1)*W),y=f((i*131)%H),r=7+i%4*4;o+='<g class="sc-hop" style="--lag:'+-(i%7)*.21+'s"><g transform="translate('+x+' '+y+') rotate('+i*33+')">'+(i%3===0?'<circle r="'+r+'" fill="'+c[i%5]+'"/>':i%3===1?'<path d="M-20 0Q-13-12-6 0T8 0 22 0" stroke="'+c[i%5]+'" stroke-width="5"/>':'<path d="M0-'+r+'L'+r+' '+r*.8+'H-'+r+'Z" fill="'+c[i%5]+'"/>')+'</g></g>'}return o},
 // 떠 있는 섬과 반딧불
 fantasy(){return ''},
 // 소리 막대와 음표
 music(W,H){const n=Math.round(W/26),c=['#ff5fa2','#ffb02e','#5ad1ff','#a97bff'];let o='';for(let i=0;i<n;i++)o+='<rect class="sc-bar" style="--lag:'+-(i*7%11)*.11+'s" x="'+f(i*W/n+5)+'" y="'+f(H*.8)+'" width="'+f(W/n-10)+'" height="'+f(H*.2)+'" rx="5" fill="'+c[i%4]+'" opacity=".42"/>';
  for(let i=0;i<9;i++)o+='<g class="sc-hop" style="--lag:'+-i*.3+'s"><path transform="translate('+f((i*.382%1)*W)+' '+f(H*.08+(i*89)%(H*.6))+') scale(1.200)" d="M6-22V4M6-22L22-26V-1" stroke="'+c[i%4]+'" stroke-width="3.500"/><g transform="translate('+f((i*.382%1)*W)+' '+f(H*.08+(i*89)%(H*.6))+') scale(1.200)"><ellipse cx="1" cy="4" rx="6" ry="4.500" fill="'+c[i%4]+'"/><ellipse cx="17" cy="0" rx="6" ry="4.500" fill="'+c[i%4]+'"/></g></g>';return o}
};

// ---------- 놀이마다의 모양 ----------
// draw(c) → {ink: 선과 그림, buds: 칸마다 [x, y, 폭, 높이, 테두리색, 모양] 또는 null, side: 글이나 판(HTML), caps: 그림 안의 큰 글}
// c: w · h(그림 자리), n, idx(지금), end(끝 장면), fresh(방금 넘어왔다), rows, s(놀이), R(자리)
const arc=(n,w,h)=>{const many=n>7,per=many?Math.ceil(n/Math.ceil(n/9)):n,lines=Math.ceil(n/per);return Array.from({length:n},(_,i)=>{const r=Math.floor(i/per),k=r===lines-1?n-r*per:per,a=((k>1?(i%per)/(k-1):.5)-.5)*(Math.PI*160/180),rx=many?.46-.085*r:.387,ry=many?.49-.095*r:.434;return [w*(.5+rx*Math.sin(a)),h*(.55-ry*Math.cos(a))]})};
const stem=(bx,by,x,y,w,h,g=-1)=>{const s=x<bx?-1:1,one=[bx+s*w*(g<0?.17:.105),by-h*(g<0?.023:.16)],two=[x-s*w*(g<0?.08:.013),y+h*(g<0?.04:.14)];return {d:'M'+f(bx)+' '+f(by)+'C'+one.map(f).join(' ')+' '+two.map(f).join(' ')+' '+f(x)+' '+f(y),s,pt:t=>[0,1].map(k=>(1-t)**3*[bx,by][k]+3*t*(1-t)**2*one[k]+3*t*t*(1-t)*two[k]+t**3*[x,y][k])}};
const smooth=p=>p.map(([x,y],i)=>{if(!i)return 'M'+f(x)+' '+f(y);const [a,b]=p[i-1],m=(a+x)/2;return 'C'+f(m)+' '+f(b)+' '+f(m)+' '+f(y)+' '+f(x)+' '+f(y)}).join('');
// 얼굴과 문은 재생기 옆(폰은 아래)의 작은 표시다.
const small=(c,h)=>Math.max(40,Math.min(h,c.s.solo?220:c.tall?128:236));
const label=(s,i)=>s.rows[i].note||clock(s.rows[i].hit||s.rows[i].start);
const kinds={
 // 밤샘: 순간을 담을수록 하늘이 밝아지고 마지막에 해가 뜬다.
 night:{dark:true,cap:s=>s.data?.stop?s.result:s.custom?s.name:T('watchedItAll'),name:s=>s.custom?'':T('theRemarriedEmpress'),
  // 중간에 멈춘 판(data.stop)은 거기까지만 밝아진다. data.of 는 모두 몇 편이었는지.
  step:c=>{const n=c.s.data?.of||c.n;return n>1?c.idx/(n-1)*4:4},
  // 9차(102번 5): 지어낸 시각(11 PM → 6 AM) 대신 지금 실제 시각
  when(){return new Date().toLocaleTimeString('ko-KR',{hour:'numeric',minute:'2-digit'})},
  dawn(c){if(c.end&&!c.s.data?.stop)return 1;const v=[0,.085,.14,.26,1],k=this.step(c),a=Math.floor(k);return k>=3&&k<4&&c.hit?.46:v[a]+((v[a+1]??1)-v[a])*(k-a)*(k>3?.3:1)},
  draw(c){
   if(c.s.solo&&c.s.custom&&c.n>LINED)return starryRows(c,glint);
   const {w,h,n,idx,end}=c,k=Math.min(w/500,h/360),bx=w/2,by=h*.725,up=!c.s.data?.stop&&(end||n>1&&idx===n-1),sky=up?'#ffdc97':'#a9bcff',line=up?'#ffcd7f':'#94adf4',pts=arc(n,w,h),D=c.s.dress||PLAIN,tw=Math.min(w*.195,h*.269)*(n<=5?1:n<=7?5.2/n:.62)*D.size,th=tw*.84,sun=Math.min(w*.09,h*.104);
   let o='<path d="M'+f(w*.09)+' '+f(h*.596)+'Q'+f(bx)+' '+f(-h*.38)+' '+f(w*.91)+' '+f(h*.596)+'" stroke="'+sky+'" stroke-dasharray="1 9" opacity=".7"/>';
   for(let i=0;i<34;i++)o+=glint((i*.618%1)*w,(i*211)%(h*.67)+h*.048,(i%5===0?5:1.8)*k*D.deco,sky);
   o+='<path stroke="'+sky+'" d="M'+f(bx)+' '+f(by)+'V'+f(h*.45)+'" stroke-width="'+f(3*k)+'"/>';for(let j=0;j<30;j++)o+='<path transform="translate('+f(bx)+' '+f(h*.465)+') rotate('+j*12+')" d="M0 '+f(-sun*1.19)+'V'+f(-sun*(j%5===0?1.55:1.31))+'" stroke="'+sky+'" opacity=".7"/>';
   pts.forEach(([x,y],i)=>{if(!end&&i>idx)return;const t=stem(bx,by,x,y,w,h);o+='<path d="'+t.d+'" stroke="'+line+'" stroke-width="'+f(2*k*D.stem)+'"'+(i===idx&&c.fresh?' class="sc-grow" pathLength="1"':'')+'/>';if(n%2&&i===(n-1)/2||n>9)return;
    for(let j=0;j<4;j++){const [a,b]=t.pt(.22+j*.154);o+=leaf(a,b,k*(18+j*5)*.56,(j%2?-1:1)*t.s*66,up?'#f0ae79':'#6985ca')+(j%2?glint(a,b,k*5):'')}});
   o+='<g class="'+(up&&c.fresh?'sc-sun':'')+'" style="transform-origin:'+f(bx)+'px '+f(h*.465)+'px"><g transform="translate('+f(bx)+' '+f(h*.465)+')"><circle r="'+f(sun)+'" fill="'+(up?'#ffda92':'#131c37')+'" stroke="'+sky+'" stroke-width="1.300"/>'+(up?Array.from({length:8},(_,j)=>glint(Math.cos(j*2.4)*sun*1.54,Math.sin(j*2.4)*sun*1.54,sun*.22)).join(''):moon(0,0,sun*.62,'#fff1c2'))+'</g></g>';
   return {ink:o,buds:pts.map(([x,y],i)=>end||i<=idx?[x,y,tw,th,up?'#ffdcaa':'#acbdf4','arch']:null),caps:end&&(this.name(c.s)||c.s.custom&&'')?words(bx,by+clamp(k*30,20,44),this.name(c.s),clamp(k*24,14,36),'#ffedc8','text-anchor="middle" font-weight="760"'):''}
  }},
 // 부정기: 아니라고 할 때마다 봉오리가 늘고, 인정하면 한꺼번에 핀다.
 bloom:{dark:true,cap:s=>s.result||s.name,draw(c){
   if(c.s.solo&&c.s.custom&&c.n>LINED)return blossomRows(c,blossom,leaf);
   const {w,h,n,idx,end}=c,k=Math.min(w/500,h/360),bx=w/2,by=h*.8,up=end||idx===n-1&&c.hit,five=[[.138,.489],[.278,.196],[.532,.12],[.775,.234],[.858,.534]],pts=n===5?five.map(([a,b])=>[a*w,b*h]):arc(n,w,h),D=c.s.dress||PLAIN,tw=Math.min(w*.218,h*.334)*(n<=5?1:n<=7?5.2/n:.5)*D.size,th=tw*.636,cy=h*.47,line=up?'#ffc5a4':'#bc8c83';
   let o='<path d="M'+f(bx-6*k)+' '+f(by)+'Q'+f(bx+30*k)+' '+f(h*.66)+' '+f(bx)+' '+f(cy)+'Q'+f(bx-26*k)+' '+f(h*.31)+' '+f(w*.53)+' '+f(h*.1)+'Q'+f(bx-16*k)+' '+f(h*.36)+' '+f(bx+10*k)+' '+f(cy)+'Q'+f(bx+48*k)+' '+f(h*.68)+' '+f(bx+6*k)+' '+f(by)+'Z" fill="'+(up?'#ffb091':'#b88676')+'"/>',top='';
   if(up)for(let j=0;j<26;j++){const t=j*2.39996;top+=blossom(w*(.5+Math.cos(t)*(.18+j%5*.058)),h*(.35+Math.sin(t)*(.16+.018*(j%7))),(7+j%4*2)*k*D.deco,t*25,j)}
   pts.forEach(([x,y],i)=>{if(!end&&i>idx)return;const t=stem(bx,by,x,y,w,h,1);o+='<path d="'+t.d+'" stroke="'+line+'" stroke-width="'+f(4*k*D.stem)+'"'+(i===idx&&c.fresh?' class="sc-grow" pathLength="1"':'')+'/>';
    if(n<10)for(let j=0;j<4;j++){const [a,b]=t.pt(.22+j*.154),e=(j%2?-1:1)*t.s,r=k*(18+j*5),x2=a+e*r,y2=b-r*.64;o+='<path d="M'+f(a)+' '+f(b)+'Q'+f(x2)+' '+f(b)+' '+f(x2)+' '+f(y2)+'" stroke="'+line+'" stroke-width="'+f(1.7*k)+'"/>'+leaf(a,b,15*k,e===1?34:-95,up?'#9bc784':'#62866a');top+=up?blossom(x2,y2,k*(11+j*3)*D.deco,i*24+j*32,j+4*i):'<ellipse cx="'+f(x2)+'" cy="'+f(y2)+'" rx="'+f(4*k)+'" ry="'+f(6.5*k)+'" fill="#dd8298"/>'}});
   return {ink:o+top,buds:pts.map(([x,y],i)=>end||i<=idx?[x,y,tw,th,up?'#ffdcaa':'#d49399','soft']:null)}
  }},
 // 두 나라 팬: 두 색 빛길이 양쪽에서 자라 같은 초에서 한 점으로 만난다.
 paths:{fit:'under',cap:()=>'',who:s=>s.custom?[T('me'),T('friend')]:[T('korea'),'Brasil'],draw(c){
   const {w,h,n,idx,end,s}=c,last=n-1,top=[w/2,h*.13],L=[],R=[];for(let i=0;i<last;i++)(i%2?R:L).push(i);
   const cw=clamp(w*.073,46,118)*(n>9?.7:1),ch=cw*.5625,spot=(list,j,d)=>{const x=.045+(j+.8)*(.36/list.length);return [w*(d<0?1-x:x),h*(j%2?.7:.34)]};
   const side=(list,c1,d)=>{const p=[[w*(d<0?.955:.045),h*.84]];let done=0;list.forEach((i,j)=>{p.push(spot(list,j,d));if(end||i<=idx)done=j+1});const met=end||idx===last;let o=dot(...p[0],4,c1)+dot(...p[0],10,c1,'opacity=".3"');
     for(let j=0;j<done;j++)o+=wire(smooth([p[j],p[j+1]]),c1,2.6,c.fresh&&list[j]===idx);if(met)o+=wire(smooth([p.at(-1),top]),c1,2.6,c.fresh);return o+words(w<600?(d<0?w-8:8):p[0][0],h*.97,this.who(s)[d<0?1:0],15,c1,'text-anchor="'+(w<600?(d<0?'end':'start'):'middle')+'" font-weight="800"')};
   const met=end||idx===last,o=side(L,A,1)+side(R,B,-1)+(met?'<g class="'+(c.fresh?'sc-burst':'')+'" style="transform-origin:'+f(top[0])+'px '+f(top[1])+'px">'+dot(...top,h*.2,LIT,'opacity=".13"')+dot(...top,h*.11,LIT,'opacity=".35"')+dot(...top,h*.07,LIT)+'</g>':'');
   const buds=c.rows.map((m,i)=>{if(i===last)return end&&c.R.card?[c.R.card[0]+c.R.card[2]/2-c.x0,c.R.card[1]+c.R.card[3]/2-c.y0,c.R.card[2],c.R.card[3],'both','big']:null;if(!end&&i>idx)return null;const l=i%2?R:L,[x,y]=spot(l,l.indexOf(i),i%2?-1:1);return [x,y,cw,ch,i%2?B:A,'']});
   // 쪽지: 한국 팬은 왼쪽, 브라질 팬은 오른쪽. 원문이 먼저 나오고 우리말로 바뀐다.
   const say=(i,d,two)=>{const m=c.rows[i],own=two||m?.note;if(!own)return '';return '<p class="sc-say '+(d<0?'right':'left')+'" style="--c:'+(d<0?B:A)+'">'+(m.orig&&d<0&&!end?'<span class="sc-orig">'+esc(m.orig)+'</span><span class="sc-own">'+esc(own)+'</span>':esc(own))+'</p>'};
   const m=c.rows[last];return {ink:o,buds,notes:met?[say(last,1),m.note2?say(last,-1,m.note2):n>1&&s.custom?say(last-1,(last-1)%2?-1:1):'']:idx%2?['',say(idx,-1)]:[say(idx,1),''],caps:met?'<g class="'+(c.fresh?'sc-bang':'')+'" style="transform-origin:'+f(w/2)+'px '+f(h*.62)+'px">'+(s.custom&&w<600?words(w/2,h*.64,T('weMetHere2'),clamp(w*.05,17,30),'currentColor','text-anchor="middle" font-weight="900"'):words(w/2,h*.56,T('howDid'),clamp(w*.033,17,44),'currentColor','text-anchor="middle" font-weight="900"')+words(w/2,h*.56+clamp(w*.033,17,44)*1.22,T('weMetHere2'),clamp(w*.033,17,44),'currentColor','text-anchor="middle" font-weight="900"'))+'</g>':''}
  }},
 // 그때의 나: 볼 때마다 빛이 한 바퀴 돌며 나이테가 하나 는다.
 rings:{foot:84,cap:()=>T('iWasTheOneWho'),draw(c){
   const {w,h,n,idx,end}=c,cx=w/2,cy=h*.5,M=Math.min(w,h)*.47,col=['#ff8fc0','#b08cff','#c4f23a'],when=n===2?[T('meBackThen'),T('meNow')]:n===3?[T('meBackThen'),T('inBetween'),T('meNow')]:[],r0=M*.42,gap=(M-r0)/Math.max(1,n-1);
   const ring=R=>{let d='';for(let k=0;k<=96;k++){const t=k/96*TAU,r=R*(1+.03*Math.sin(3*t)+.017*Math.sin(5*t));d+=(k?'L':'M')+f(cx+Math.sin(t)*r)+' '+f(cy-Math.cos(t)*r)}return d};let o='';
   for(let i=0;i<=(end?n-1:idx);i++){const C=col[i%3],d=ring(r0+i*gap);if(i===idx&&!end)o+='<path d="'+d+'" stroke="'+C+'" stroke-width="2" opacity=".2"/><path class="sc-now" d="'+d+'" stroke="'+C+'" stroke-width="5" pathLength="1" stroke-dasharray="0 1"/>';else o+=wire(d,C,4)}
   for(let i=0;i<5;i++)o+='<path d="'+ring(r0*.82+i*gap*.5)+'" stroke="currentColor" opacity=".07"/>';
   const b=r0*1.15;return {ink:o,buds:c.rows.map((_,i)=>i===(end?n-1:idx)?[cx,cy,b,b,col[(end?n-1:idx)%3],'orb']:null),under:c.rows.slice(0,(end?n:idx+1)).slice(-3).map((m,j,a)=>{const i=(end?n:idx+1)-a.length+j;return '<p class="sc-slip" style="--c:'+col[i%3]+'">'+(when[i]?'<small>'+when[i]+'</small>':'')+esc(label(c.s,i))+'</p>'}).join('')}
  }},
 // 이어 달리기: 빛이 앞사람의 색에서 다음 사람의 색으로 물들며 건너간다. 마지막 자리는 비어 있다.
 baton:{fit:'left',cap:()=>'',draw(c){
   const {w,h,n,idx,end,s}=c,k=Math.min(n,7),from=Math.max(0,n-7),flat=c.tall,at=i=>flat?[w*(.09+i*.82/k),h*(i%2?.66:.3)]:[w*(i%2?.72:.28),h*(.07+i*.8/k)],size=i=>(flat?Math.min(w/(k+1)*.92,h*.4):Math.min(w*.24,h*.115))*(.72+.28*i/Math.max(1,k-1)),free=at(k);let defs='',o='';
   const seg=(p,q)=>flat?'M'+f(p[0])+' '+f(p[1])+'C'+f((p[0]+q[0])/2)+' '+f(p[1])+' '+f((p[0]+q[0])/2)+' '+f(q[1])+' '+f(q[0])+' '+f(q[1]):'M'+f(p[0])+' '+f(p[1])+'L'+f(q[0])+' '+f(q[1]);
   for(let i=1;i<=k;i++){const on=end||i+from<=idx;if(!on&&i<k)continue;if(i===k&&!end)continue;const p=at(i-1),q=at(i),a=RELAY[(i-1)%6],b=i===k?'#b9b9c4':RELAY[i%6];defs+='<linearGradient id="scb'+i+'" gradientUnits="userSpaceOnUse" x1="'+f(p[0])+'" y1="'+f(p[1])+'" x2="'+f(q[0])+'" y2="'+f(q[1])+'"><stop stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient>';o+=wire(seg(p,q),'url(#scb'+i+')',3,c.fresh&&(end?i===k:i+from===idx))}
   const lit=end,fr=size(k-1)*.62;o+='<g class="'+(lit?'sc-call':'')+'" style="transform-origin:'+f(free[0])+'px '+f(free[1])+'px">'+(lit?dot(...free,fr*1.3,'currentColor','opacity=".1"')+dot(...free,fr*.7,'currentColor','opacity=".18"'):'')+'<circle cx="'+f(free[0])+'" cy="'+f(free[1])+'" r="'+f(fr)+'" stroke="currentColor" stroke-width="3" stroke-dasharray="3 7" opacity="'+(lit?1:.4)+'"/><path d="M'+f(free[0]-9)+' '+f(free[1])+'h18m-9-9v18" stroke="currentColor" stroke-width="3" opacity="'+(lit?1:.4)+'"/></g>';
   if(!end&&idx>=from){const i=idx-from,p=at(i);o+='<circle class="sc-left" cx="'+f(p[0])+'" cy="'+f(p[1])+'" r="'+f(size(i)/2+6)+'" stroke="'+RELAY[i%6]+'" stroke-width="4" pathLength="1" stroke-dasharray="1 1" transform="rotate(-90 '+f(p[0])+' '+f(p[1])+')"/>'}
   const cap=end?'<g class="'+(c.fresh?'sc-bang':'')+'" style="transform-origin:'+f(free[0])+'px '+f(free[1])+'px">'+words(flat?Math.min(w-8,free[0]+fr):free[0]+fr+14+(k%2?-0:0),flat?h*.96:free[1]+10,T('youreNext'),clamp(w*.075,18,34),'currentColor',(flat?'text-anchor="end"':k%2?'text-anchor="end" transform="translate('+f(-fr*2-28)+' 0)"':'')+' font-weight="900"')+'</g>':'';
   return {ink:'<defs>'+defs+'</defs>'+o,caps:cap,buds:c.rows.map((_,i)=>{const j=i-from;if(j<0||!end&&i>idx)return null;const p=at(j),z=size(j);return [p[0],p[1],z,z,RELAY[j%6],'orb']}),
    side:end&&c.R.side?tiles(Math.min(n,12),100,100*(c.R.side[3]/c.R.side[2]),16/9,1.6).map(([x,y,a,b],i)=>'<button class="sc-tile" data-bud="'+(i+Math.max(0,n-12))+'" style="left:'+f(x-a/2)+'%;top:'+f((y-b/2)/(c.R.side[3]/c.R.side[2]))+'%;width:'+f(a)+'%;--c:'+RELAY[i%6]+';--lag:'+i*70+'ms">'+pic(c.rows[i+Math.max(0,n-12)],true)+'</button>').join(''):''}
  }},
 // 이런 선택: 번쩍 → 가지 → 칸 톡. 셋째에서 어두워지고 해가 거꾸로 돈다.
 choice:{cap:s=>s.custom?s.name:T('thisIsWhereIMake'),draw(c){
   const {w,h,n,idx,end}=c,at=n<=5?[[.195,.68],[.805,.68],[.5,.19],[.21,.26],[.79,.26]].map(([a,b])=>[a*w,b*h]):arc(n,w,h).map(([x,y])=>[x,y*1.25]),cw=Math.min(w*.2,h*.3)*(n<=5?1:n<=8?.8:.52),ch=cw*.66,bx=w/2,by=h*.93,line=p=>'M'+f(bx)+' '+f(by-14)+'C'+f(bx)+' '+f(p[1]+h*.3)+' '+f(p[0]*.6+bx*.4)+' '+f(p[1]+h*.17)+' '+f(p[0])+' '+f(p[1]);
   let o=wire('M'+f(bx)+' '+f(h)+'V'+f(by-16),'#81ac54',8);at.forEach((p,i)=>{if(i<n&&(end||i<=idx))o+=wire(line(p),FEEL[i%5],3.4,c.fresh&&!end&&i===idx)+(end&&c.fresh?'<path class="sc-run" style="--lag:'+i*Math.max(170,1500/n)+'ms" pathLength="1" d="'+line(p)+'" stroke="'+LIT+'" stroke-width="4"/>':'')});
   return {ink:o+heart(bx,by,13,'#ffe143'),buds:at.slice(0,n).map((p,i)=>end||i<=idx?[p[0],p[1],cw,ch,FEEL[i%5],'']:null),caps:end&&!c.s.custom?words(bx,h*.56,'2026 → '+(c.s.id==='san'?2018:2013),clamp(w*.06,16,34),'#ffe143','text-anchor="middle" font-weight="900"'):''}
  }},
 // 멈춰 봐: 영상과 같이 흐르는 긴 선 위의 두 빛. 가까우면 하나로 합쳐진다.
 cord:{fit:'under',cap:()=>'',draw(c){
   const {w,h,s,end}=c,m=c.rows[end?c.n-1:0],own=end&&c.n>1?c.rows[0]:null,a=end?Math.min(m.hit,own?.hit??m.hit)-8:m.start,b=end?Math.max(m.hit,own?.hit??m.hit)+8:m.end,y=h*.5,x=t=>w*(.02+.96*clamp((t-a)/(b-a),0,1));let o='<path d="M0 '+f(y)+'H'+f(w)+'" stroke="currentColor" stroke-width="2" opacity=".35"/>';
   for(let t=Math.ceil(a);t<=b;t++)o+='<path d="M'+f(x(t))+' '+f(y)+'v'+(t%5?6:14)+'" stroke="currentColor" opacity=".35"/>'+(t%5?'':words(x(t),y+32,clock(t),12.5,'currentColor','text-anchor="middle" opacity=".55"'));
   c.x=x;if(!end)o+='<circle class="sc-me" cx="'+f(x(a))+'" cy="'+f(y)+'" r="11" fill="#ffc400"/>';const R=c.R,card=end&&R.card?[R.card[0]+R.card[2]/2-c.x0,R.card[1]+R.card[3]/2-c.y0,R.card[2],R.card[3],own?'both':'#ffc400','big']:null,far=own?Math.abs(own.hit-m.hit):99;
   if(end){if(own&&far<=3){const z=(x(own.hit)+x(m.hit))/2;o+='<path d="M'+f(z-20)+' '+f(y)+'L'+f(z-46)+' 0H'+f(z+46)+'L'+f(z+20)+' '+f(y)+'Z" fill="#ffd9b0" opacity=".14"/>'+dot(z,y,40,'#ffb98a','opacity=".25"')+dot(z,y,24,LIT)}
     else{o+=own?wire('M'+f(x(own.hit))+' '+f(y)+'H'+f(x(m.hit)),'#ffb0a0',3)+dot(x(own.hit),y,11,'#ffc400'):'';o+=dot(x(m.hit),y,11,'#ff8fc0')}}
   return {ink:o,buds:c.rows.map((_,i)=>end&&i===c.n-1?card:null),notes:end?['',far<=3||s.result?'<strong class="sc-big">'+esc(s.result||'')+'</strong>':'']:['','']}
  }},
 // 주고받는 대화: 나는 하늘색 왼쪽, 친구는 노랑 오른쪽. 끝나면 그 칸들이 그대로 둘의 트리 가지 끝으로 간다.
 chat:{cap:s=>s.custom||s.id==='talk'?s.name:T('sameMoment132'),draw(c){
   const {w,h,n,idx,end}=c;
   if(end){const top=n-1,tw=Math.min(w*.34,h*.42*1.78),th=tw/1.78,k=Math.ceil(top/2)||1,cw=Math.min(w*.2,(h*.9-th)/k*1.5),ch=cw/1.78,p=i=>i===top?[w/2,th/2+6,tw,th,'both','big']:[w*(i%2?.82:.18),th*.75+((i>>1)+.6)*((h-th*.75)/k),cw,ch,i%2?B:A,''];let o='';
     for(let i=0;i<top;i++){const [x,y]=p(i);o+=wire('M'+f(w/2)+' '+f(h)+'C'+f(w/2)+' '+f(y)+' '+f(w/2+(x-w/2)*.4)+' '+f(y)+' '+f(x)+' '+f(y),i%2?B:A,3,c.fresh)}o+=wire('M'+f(w/2)+' '+f(h)+'V'+f(th),LIT,3,c.fresh);
     return {ink:o+words(w*.18,h*.985,T('me'),16,A,'text-anchor="middle" font-weight="850"')+words(w*.82,h*.985,T('friend'),16,B,'text-anchor="middle" font-weight="850"'),buds:c.rows.map((_,i)=>p(i))}}
   const show=Math.max(1,Math.min(idx+1,Math.max(2,Math.floor(h/92)))),rh=Math.min(h/show,132),ph=rh-18,pw=ph*1.78,from=idx+1-show;let side='';
   const buds=c.rows.map((m,i)=>{if(i<from||i>idx)return null;const y=(i-from+.5)*rh,R=i%2,bw=Math.min(pw,w*.46);side+='<p class="sc-talk '+(R?'right':'left')+(i===idx&&c.fresh?' new':'')+'" style="--c:'+(R?B:A)+';top:'+f(y-ph/2)+'px;height:'+f(ph)+'px;--w:'+f(bw+12)+'px"><b>'+clock(m.hit||m.start)+'</b>'+esc(m.note||'')+'</p>';return [R?w-bw/2:bw/2,y,bw,ph,R?B:A,'']});return {ink:'',buds,board:side}
  }},
 // 둘의 트리 심기: 두 줄기가 땅에서 따로 나와 세 번 엇갈리며 올라가고, 순간이 하나씩 가지 끝에 붙는다.
 twist:{cap:s=>s.name,draw(c){
   const {w,h,n,idx,end,s}=c,top=end?n:idx+1,wave=Math.min(w*.07,46),pt=(e,t)=>[w/2+e*Math.cos(t*Math.PI*3)*wave*(1-t*.5),h*(.98-.92*t)],part=(e,a,b)=>{let d='';for(let k=0;k<=40;k++){const p=pt(e,a+(b-a)*k/40);d+=(k?'L':'M')+f(p[0])+' '+f(p[1])}return d},at=i=>{const t=.2+.78*(i+.5)/n,e=i%2?1:-1,cw=Math.min(w*.3,h*.9/Math.ceil(n/2)*1.35,260);return {t,e,x:w/2+e*Math.min(w*.5-cw/2-4,wave+cw*.62+w*.07),y:h*(.98-.92*t),cw}};let o='';
   const tall=end?1:top?at(top-1).t:.12,before=c.fresh&&!end&&idx>0?at(idx-1).t:0;for(const [e,C] of [[-1,A],[1,B]]){if(before)o+=wire(part(e,0,before),C,6);o+='<g class="sc-long">'+wire(part(e,before,tall),C,6,c.fresh)+'</g>'}
   for(let i=0;i<top;i++){const {t,e,x,y}=at(i),p=pt(e,t);o+=wire('M'+f(p[0])+' '+f(p[1])+'Q'+f((p[0]+x)/2)+' '+f(p[1]+8)+' '+f(x)+' '+f(y),e<0?A:B,3,c.fresh&&i===idx)}
   return {ink:o,buds:c.rows.map((_,i)=>{if(i>=top)return null;const {e,x,y,cw}=at(i);return [x,y,cw,cw*.6,e<0?A:B,'']}),plate:s.id==='duo'||s.id==='plant'&&end?'<b>'+T('me')+'</b> × <b>'+T('friend')+'</b>':''}
  }},
 // 모이는 순간: 서로 다른 색의 빛이 한 점으로 접힌다.
 rays:{cap:s=>s.custom?s.name:s.result||T('fivePeopleStoppedHere'),draw(c){
   const {w,h,n,idx,end,s}=c,last=n-1,met=end||idx===last&&(s.custom||s.joined),cx=w/2,cy=h/2,cw=Math.min(w*.23,h*.26),ch=cw*.62,col=i=>c.rows[i].color||FEEL[i%5],p=i=>{const a=-Math.PI/2+i/last*TAU;return [cx+Math.cos(a)*(w/2-cw/2-4),cy+Math.sin(a)*(h/2-ch/2-18)]};let o='';
   for(let i=0;i<last;i++)if(end||i<=idx){const [x,y]=p(i);o+=wire('M'+f(x)+' '+f(y)+'Q'+f((x+cx)/2+(y-cy)*.2)+' '+f((y+cy)/2-(x-cx)*.2)+' '+f(cx)+' '+f(cy),col(i),3.4,c.fresh&&(i===idx||met))+words(x,y+ch/2+16,c.rows[i].country||'',12.5,col(i),'text-anchor="middle" font-weight="750"')}
   if(met&&c.fresh)o='<g class="sc-fold">'+o+'</g>';
   if(met)o+='<g class="'+(c.fresh?'sc-burst':'')+'" style="transform-origin:'+f(cx)+'px '+f(cy)+'px">'+dot(cx,cy,cw*.95,LIT,'opacity=".13"')+dot(cx,cy,cw*.7,LIT,'opacity=".3"')+'</g>';else o+='<circle cx="'+f(cx)+'" cy="'+f(cy)+'" r="'+f(cw*.2)+'" stroke="currentColor" stroke-dasharray="3 7" stroke-width="2.500" opacity=".5"/>';
   return {ink:o,buds:c.rows.map((_,i)=>i===last?(met?[cx,cy,cw*1.28,ch*1.28,'#fff','big']:null):end||i<=idx?[...p(i),cw,ch,col(i),'']:null)}
  }},
 // 받고 하나 더 · 둘이서 게임하기: 굵은 선의 두툼한 카드가 탁 뒤집힌다.
 cards:{cap:s=>s.result||s.name,draw(c){
   const {w,h,n,idx,end}=c,show=end?n:idx+1,k=show+(end?0:1),t=tiles(k,w*.94,h*.92,.86,22),buds=c.rows.map((_,i)=>i<show?[t[i][0]+w*.03,t[i][1]+h*.04,Math.min(t[i][2],230),Math.min(t[i][3],267),'#17171a','card']:null),q=t[k-1];
   return {ink:'',buds,board:end?'':'<i class="sc-back" style="left:'+f(q[0]+w*.03)+'px;top:'+f(q[1]+h*.04)+'px;width:'+f(Math.min(q[2],230))+'px;height:'+f(Math.min(q[3],267))+'px">?</i>'}
  }},
 // 웃으면 짐: 참을수록 얼굴이 부풀고, 웃으면 터진다.
 face:{cap:s=>s.result||s.name,prop:'face',draw(c){
   const {w,h,n,idx,end,s}=c,lost=s.big!=null,big=s.big??idx,cw=Math.min((w-8*(n-1))/Math.max(n,5),h*.2*1.6,150),ch=cw*.6;const ph=small(c,h-ch-18);c.prop={x:0,y:c.tall?0:(h-ch-18-ph)/2,w,h:ph,run:o=>end?(lost?o.burst():o.win()):o.set(Math.min(5,Math.round((idx+1)*5/Math.max(5,n))))};
   return {ink:'',buds:c.rows.map((_,i)=>[w/2+(i-(n-1)/2)*(cw+8),h-ch/2-4,cw,ch,!end&&i>idx||end&&lost&&i>big?'#8886':end&&lost&&i===big?'#ff6b5c':'#ffd257',!end&&i>idx||end&&lost&&i>big?'off':''])}
  }},
 // 버티기: 문을 붙잡고 끌려간다. 졌으면 구멍으로 쏙 빨려 들어간다.
 gate:{cap:s=>s.result||s.name,prop:'gate',draw(c){
   const {w,h,n,idx,end,s}=c,lost=s.big!=null,big=s.big??n-1,cw=Math.min((w-8*(n-1))/Math.max(n,3),h*.24*1.6,170),ch=cw*.6;const ph=small(c,h-ch-18);c.prop={x:0,y:c.tall?0:(h-ch-18-ph)/2,w,h:ph,run:o=>{if(s.id==='men')o.at(end?big:idx);if(end&&lost&&c.fresh)o.fallIn();else o.set(end&&!lost?.12:(idx+.3)/n)}};
   return {ink:'',buds:c.rows.map((_,i)=>[w/2+(i-(n-1)/2)*(cw+8),h-ch/2-4,cw,ch,!end&&i>idx||end&&lost&&i>big?'#8886':'#6fd8ff',!end&&i>idx||end&&lost&&i>big?'off':''])}
  }},
 // 연도 띠: 지금에서 옛날로 감으며 하나씩 꽂는다.
 years:{cap:s=>s.result||s.name,draw(c){
   const {w,h,n,idx,end,s}=c,ys=c.rows.map(m=>m.year||0),now=Math.max(new Date().getFullYear(),...ys),old=Math.min(...ys.filter(Boolean),now),span=Math.max(1,now-old),y=h*.72,x=v=>w*(.93-.86*(now-v)/span),cw=Math.min(w*.24,h*.34,w*.8/Math.max(1,n)*1.5),ch=cw*.62;let o='<path d="M0 '+f(y)+'H'+f(w)+'" stroke="currentColor" stroke-width="'+f(Math.max(24,h*.11))+'" opacity=".09"/>';
   // 가까운 해끼리 글씨가 겹치면 처음·지금·보고 있는 해를 먼저 적고 나머지는 자리가 있을 때만 적는다
   const fs=clamp(w*.034,12,20),put=[];for(const v of new Set([ys[idx]||old,old,now,...ys]))if(v&&put.every(q=>Math.abs(x(q)-x(v))>=fs*2.7))put.push(v);
   for(let v=old;v<=now;v++){const big=ys.includes(v)||v===now;o+='<path d="M'+f(x(v))+' '+f(y-h*.055)+'v'+(big?f(h*.11):10)+'" stroke="currentColor" stroke-width="'+(big?3:1.5)+'" opacity="'+(big?.85:.35)+'"/>'+(put.includes(v)?words(x(v),y+h*.055+21,String(v),fs,'currentColor','text-anchor="middle" font-weight="800"'):'')}
   const at=end?old:ys[idx]||old,from=end?now:idx?ys[idx-1]||now:now;o+='<path d="M'+f(x(at))+' '+f(y)+'H'+f(x(now))+'" stroke="#ffb627" stroke-width="7"'+(c.fresh?' class="sc-grow" pathLength="1"':'')+'/><path d="M'+f(x(at))+' '+f(y-h*.08)+'l-9-15h18Z" fill="#ffb627"/>';
   const zs=c.rows.map((_,i)=>clamp(x(ys[i]||old),cw/2+4,w-cw/2-4));
   for(const lane of [0,1]){const q=zs.map((_,i)=>i).filter(i=>i%2===lane).sort((a,b)=>zs[a]-zs[b]),g=Math.min(cw+6,(w-8-cw)/Math.max(1,q.length-1));for(let k=1;k<q.length;k++)zs[q[k]]=Math.max(zs[q[k]],zs[q[k-1]]+g);for(let k=q.length-1,m=w-cw/2-4;k>=0;k--){zs[q[k]]=Math.min(zs[q[k]],m);m=zs[q[k]]-g}}
   const buds=c.rows.map((m,i)=>{if(!end&&i>idx)return null;const z=zs[i],lane=i%2;o+='<path d="M'+f(x(ys[i]||old))+' '+f(y)+'L'+f(z)+' '+f(h*(lane?.42:.2))+'" stroke="#ffb627" stroke-width="2.500" opacity=".7"/>';return [z,h*(lane?.45:.2),cw,ch,'#ffb627','']});
   return {ink:o,buds,board:end?'':'<b class="sc-reel" style="--from:'+from+';--to:'+at+'"></b>'}
  }},
 // 그때 그 사람: 왼쪽은 그때, 오른쪽은 지금. 둘씩 짝이다.
 pair:{cap:s=>s.name,draw(c){
   const {w,h,n,idx,end}=c,k=Math.ceil(n/2),rh=h/k,cw=Math.min(w*.4,(rh-26)*1.7),ch=cw*.6,p=i=>[w*(i%2?.77:.23),rh*((i>>1)+.5)];let o='';
   for(let i=1;i<n;i+=2)if(end||i<=idx){const [x,y]=p(i),[a]=p(i-1);o+=wire('M'+f(a+cw/2)+' '+f(y)+'Q'+f(w/2)+' '+f(y-rh*.28)+' '+f(x-cw/2)+' '+f(y),'#ff8fc0',3,c.fresh&&i===idx)+heart(w/2,y-rh*.12,11,'#ff8fc0')}
   return {ink:o+c.rows.map((m,i)=>end||i<=idx?words(p(i)[0],p(i)[1]+ch/2+18,(i%2?T('now'):T('then'))+(m.year?' '+m.year:''),14,i%2?'#ffb627':'#9db4e6','text-anchor="middle" font-weight="800"'):'').join(''),buds:c.rows.map((_,i)=>end||i<=idx?[...p(i),cw,ch,i%2?'#ffb627':'#9db4e6',i%2?'':'old']:null)}
  }},
 // 빠진 하루: 우연히 본 하나에서 결국까지, 아래에서 위로 구불구불 올라간다.
 day:{cap:s=>s.name,draw(c){
   const {w,h,n,idx,end}=c,say=[T('byChance'),T('search'),T('onceMore'),T('saved2'),T('rewatch'),T('inTheEnd')],lane=n>8?3:2,k=Math.ceil(n/lane),rh=h/(n>8?k:n),cw=Math.min(w*(lane>2?.28:.36),(n>8?rh-12:rh*1.62)*1.5),ch=cw*.6,p=i=>n>8?[w*(.18+(Math.floor(i/3)%2?2-i%3:i%3)*.32),h-rh*(Math.floor(i/3)+.5)]:[w*(i%2?.7:.3),clamp(h-rh*(i+.5),ch/2+3,h-ch/2-3)],P=c.rows.map((_,i)=>p(i)),seg=(a,b)=>'M'+f(a[0])+' '+f(a[1])+'C'+f(a[0])+' '+f((a[1]+b[1])/2)+' '+f(b[0])+' '+f((a[1]+b[1])/2)+' '+f(b[0])+' '+f(b[1]);let o='';
   for(let i=1;i<n;i++)if(end||i<=idx)o+=wire(seg(P[i-1],P[i]),['#8bc34a','#ff8fb0'][i%2],5,c.fresh&&i===idx)+leaf((P[i-1][0]+P[i][0])/2,(P[i-1][1]+P[i][1])/2,16,i%2?20:-70,'#8bc34a');
   if(n<9)P.forEach(([x,y],i)=>{if(end||i<=idx)o+=words(x+(i%2?-1:1)*(cw/2+10),y+6,(n===6?say[i]:String(i+1)),clamp(w*.04,13,19),'currentColor','font-weight="800" text-anchor="'+(i%2?'end':'start')+'"')});
   return {ink:o,buds:P.map((q,i)=>end||i<=idx?[q[0],q[1],cw,ch,i%2?'#ff8fb0':'#8bc34a','fruit']:null)}
  }},
 // 지는 순간: 큰 숫자판. 칸마다 누가 이겼는지 남는다.
 score:{cap:s=>s.name,draw(c){
   const {w,h,n,idx,end,s}=c,t=s.turns||[],win=t.filter(won).length,lose=t.length-win,me=s.who||(s.custom?T('me'):T('suga')),who=s.custom?T('friends'):c.rows[idx].opponent?.[0]||T('friends'),bh=Math.min(h*.36,190),g=tiles(n,w,h-bh-16,1.5,10);
   return {ink:'',board:'<div class="sc-score" style="height:'+f(bh)+'px"><span style="--c:'+A+'">'+esc(me)+'</span><b>'+win+' : '+lose+'</b><span style="--c:'+B+'">'+esc(who)+'</span></div>',buds:c.rows.map((_,i)=>[g[i][0],g[i][1]+bh+14-(i<t.length?9:0),g[i][2]*.96,g[i][3]-(i<t.length?22:4),i<t.length?(won(t[i])?A:B):'#8886',!end&&i>idx?'off':'']),caps:t.map((x,i)=>words(g[i][0],g[i][1]+bh+14+g[i][3]/2+1,won(x)?T('won'):T('letGo'),13,won(x)?A:B,'text-anchor="middle" font-weight="850"')).join('')}
  }},
 // 능력시험: 문제마다 동그라미와 가위표가 남고 끝에 성적표가 나온다.
 quiz:{cap:s=>s.result||s.name,draw(c){
   const {n,idx,end,s,w,h}=c,t=s.turns||[],g=tiles(n,w,h,1.45,12);return {ink:t.map((x,i)=>{const [a,b,tw,th]=g[i],y=b+th/2-13;return x.correct===false?'<path d="M'+f(a-8)+' '+f(y-8)+'l16 16m0-16-16 16" stroke="#ff6b6b" stroke-width="4.500"/>':'<circle cx="'+f(a)+'" cy="'+f(y)+'" r="9" stroke="#7bc62d" stroke-width="4.500"/>'}).join(''),buds:c.rows.map((_,i)=>[g[i][0],g[i][1]-14,g[i][2]*.94,g[i][3]-34,i<t.length?(t[i].correct===false?'#ff6b6b':'#7bc62d'):i===idx&&!end?'#ffc93c':'#8886',!end&&i>idx?'off':''])}
  }},
 // 할 일: 다 지워 가는데 맨 위의 한 줄만 끝내 남는다.
 todo:{cap:s=>s.custom?s.name:T('n0SecondsOfPromoWatched'),draw(c){
   const {n,idx,end,h,s}=c,k=end?n:idx+1,rh=Math.min(64,h/(n+1.2));return {ink:'',buds:c.rows.map(()=>null),board:'<div class="sc-todo" style="--rh:'+f(rh)+'px"><h4>'+(s.custom?esc(s.name):T('albumPromo'))+'<i></i></h4>'+c.rows.map((m,i)=>'<button data-bud="'+i+'" class="'+(i<k?'done':'')+(i===idx&&c.fresh&&!end?' new':'')+'"><i></i>'+esc(i<k?label(s,i):'')+'</button>').join('')+'</div>'}
  }},
 // 말 없이 여섯 순간: 글 없이 칸만. 좋은 것에는 하트가 켜진다.
 six:{cap:()=>'',draw(c){
   const {w,h,n,idx,end,s}=c,t=s.turns||[],g=tiles(n,w,h,1.5,14);return {ink:c.rows.map((_,i)=>heart(g[i][0],g[i][1]+g[i][3]/2-9,10,/♥/.test(t[i]?.choice)?'#ff5f8f':'#8885')).join(''),buds:c.rows.map((_,i)=>[g[i][0],g[i][1]-12,g[i][2]*.95,g[i][3]-28,/♥/.test(t[i]?.choice)?'#ff5f8f':i===idx&&!end?'#ffc93c':'#8885',!end&&i>idx?'off':''])}
  }},
 // 순간 하나: 감정의 모양이 크게 뜨고 그 안에 순간이 앉는다.
 // 뭐야, 이 사람?: 볼 때는 영상만 가운데에 크게(그림 없음). 트리 화면(solo)에서는 하트 한 장.
 lone:{fit:'only',cap:s=>s.name,draw(c){return c.s.solo?kinds.one.draw(c):{ink:'',buds:[]}}},
 one:{cap:s=>s.name,draw(c){
   const {w,h,n,idx,s}=c,at=s.big??idx,k=n>1?Math.min(96,h*.2):0,M=Math.min(w,h-k)*.92,cx=w/2,cy=(h-k)/2,shape=c.rows[at]?.shape||'하트',means=document.documentElement.lang==='ko'?{하트:'설렌',별:'웃은',물방울:'뭉클한',멋짐:'멋진',귀여움:'귀여운'}[shape]:'',col={하트:'#ff5f8f',별:'#ffc93c',물방울:'#57b8ff',멋짐:'#a884f3',귀여움:'#5cbf80'}[shape]||'#ff5f8f',d={하트:HEART,별:'M0-11L3-3.500 11-3.500 4.800 1.600 7 9.500 0 4.800-7 9.500-4.800 1.600-11-3.500-3-3.500Z',물방울:'M0-11C6-3 9 0 9 4A9 9 0 0 1-9 4C-9 0-6-3 0-11Z'}[shape]||HEART;
   return {ink:'<g class="'+(c.fresh?'sc-bang':'sc-call')+'" style="transform-origin:'+f(cx)+'px '+f(cy)+'px"><path transform="translate('+f(cx)+' '+f(cy)+') scale('+(M/21).toFixed(2)+')" d="'+d+'" fill="'+col+'"/>'+(means?'<text x="'+f(cx)+'" y="'+f(cy+M*.31)+'" text-anchor="middle" font-size="'+f(Math.max(15,M*.062))+'" font-weight="800" fill="#fff" stroke="'+col+'" stroke-width="6" stroke-linejoin="round" paint-order="stroke">'+means+' 장면</text>':'')+'</g>',buds:c.rows.map((_,i)=>i===at?[cx,cy,M*.72,M*.405,'#fff','big']:k?[w/2+((i>at?i-1:i)-(n-2)/2)*(k*1.5+8),h-k/2,k*1.5,k*.86,'#8886','']:null)}
  }},
 // 세계 첫눈 · 나라별 얼굴: 지도 위에 나라마다 빛이 켜진다. 빛은 진짜로 누른 사람 수만큼만.
 world:{cap:s=>s.result||s.name,fit:'map',draw(c){
   const {w,h,s}=c,m=world(w,h),lands=s.data?.lands||[],most=Math.max(1,...lands.map(x=>x[1]));let o=m.ink('currentColor',.2),pins='';
   for(const [code,n,near=0] of lands){const p=m.at(code);if(!p)continue;const mine=code===s.data.mine,r=4+Math.sqrt(n/most)*10;if(near)o+=dot(...p,r*3.4,'#ffe38a','opacity="'+(.12+.3*near/n).toFixed(2)+'"');o+='<g class="sc-light" style="--lag:'+(p[0]%7)*90+'ms;transform-origin:'+f(p[0])+'px '+f(p[1])+'px">'+dot(...p,r*2.1,mine?'#ffc400':'#ff8fc0','opacity=".25"')+dot(...p,r,mine?'#ffc400':'#ff8fc0')+'</g>';
    if(s.onLand)pins+='<button class="sc-pin" data-land="'+code+'" style="left:'+f(p[0])+'px;top:'+f(p[1])+'px">'+esc(landName(code))+' '+n+'</button>'}
   return {ink:o,board:pins,buds:c.rows.map(()=>null)}
  }},
 // 이상형 월드컵: 양쪽에서 이긴 순간만 가운데로 올라간다.
 cup:{cap:s=>s.result||s.name,draw(c){
   const {w,h,s,n,end}=c,d=s.data||{},N=d.order?.length||n,slim=w<640&&N>8,first=d.wins?.[0]||[],o=[],buds=Array(n).fill(null),face=(m,x,y,z)=>'<image href="https://i.ytimg.com/vi/'+String(c.rows[m].id).replace(/[^\w-]/g,'')+'/mqdefault.jpg" x="'+f(x-z/2)+'" y="'+f(y-z*.3)+'" width="'+f(z)+'" height="'+f(z*.6)+'" preserveAspectRatio="xMidYMid slice" style="clip-path:inset(0 round '+f(z*.09)+'px)"/>';
   if(!d.order)return {ink:'',buds};
   // 좁은 자리의 첫 판: 둘씩 짝지은 칸. 이기면 금빛, 지면 흐리게
   if(slim&&first.length<N/2){const t=tiles(N,w,h,16/10,9);d.order.forEach((m,i)=>{const won=first.includes(m),lost=!won&&first.length>i>>1,[x,y,a,b]=t[i];buds[m]=[x,y,a,b,lost?'#8886':won?'#ffc93c':FEEL[m%5],lost?'lose':'']});return {ink:'',buds}}
   const skip=slim?1:0,half=N/2/(skip+1),levels=Math.log2(N)-skip,col=w/(levels*2),final=lv=>lv===levels-1;
   // 16강에서 남은 여덟 장의 높이와 아래 여백을 빼야 결승의 두 장과 겹치지 않는다.
   const retired=Math.min(w/(N/2)-6,92);
   const height=slim?h*.86:h;
   const H=slim&&!end&&s.live?Math.min(height,Math.max(1,h-retired*.6-6)):height;
   // 양쪽 네 칸: 위·아래 두 쌍의 가운데에 각각 44px씩, 경계 반올림 여유 1px을 남긴다.
   const playing=!end&&c.R.film&&c.tall;
   const short=playing&&half===4&&c.y0+H*.75+45>c.H;
   // 4강부터 열면 한쪽에 두 장뿐이다. 마지막 누름 칸이 판 밑에 닿으면 두 장을 함께 올린다.
   const lift=playing&&half===2?Math.max(0,c.y0+H/2+45-c.H):0;
   const room=short?c.H-c.R.film[1]-c.R.film[3]:0;
   const column=short?Math.min(H,Math.max(44,2*(room-90))):H;
   const spot=(lv,i)=>{
    const per=half/2**lv,side=i<per?0:1,k=side?i-per:i,x=(lv+.5)*col;
    if(final(lv))return [w/2+(side?1:-1)*Math.max(w*.068,cw(lv)*.56),H*.82];
    const y=short&&lv===0?c.H-c.y0-45+column*((k+.5)/per-.75):H*(k+.5)/per-lift;
    return [side?w-x:x,y]
   };
   const cw=lv=>final(lv)?Math.min(w*(w<640?.15:.12),H*.28*1.6):Math.min(col*.94,(lv?H:column)/(half/2**lv)*1.5*.86,230);
   let round=skip?first.slice():d.order.slice();
   if(skip)d.order.filter(m=>!first.includes(m)).forEach((m,i,a)=>{const z=retired;buds[m]=[w*(i+.5)/a.length,h-z*.3-4,z,z*.6,'#8886','lose']});
   for(let lv=0;lv<levels;lv++){const next=d.wins?.[lv+skip]||[];round.forEach((m,i)=>{const [x,y]=spot(lv,i),z=cw(lv),won=next.includes(m),lost=!won&&next.length>i>>1;buds[m]=[x,y,z,z*.6,lost?'#8886':won?'#ffc93c':FEEL[m%5],lost?'lose':''];
    // 이기고 올라간 자리에도 얼굴이 남는다.
    if(won)o.push(face(m,x,y,z));
    if(lv<levels-1){const q=spot(lv+1,i>>1);o.push('<path d="M'+f(x)+' '+f(y)+'H'+f((x+q[0])/2)+'V'+f(q[1])+'H'+f(q[0])+'" stroke="'+(won?'#ffc93c':'currentColor')+'" stroke-width="'+(won?4:1.5)+'" opacity="'+(won?.9:.25)+'"/>')}});round=next}
   const top=d.wins?.[levels-1+skip]?.[0];if(top!==undefined){const z=Math.min(w*(w<640?.34:.25),H*.56*1.6);buds[top]=[w/2,H*.34,z,z*.6,'#ffc93c','big']}
   return {ink:o.sort((a,b)=>b.startsWith('<path')-a.startsWith('<path')).join(''),buds}
  }},
 // 취향 닮은 러비: 두 줄의 같은 자리에서 실이 이어진다.
 kin:{cap:s=>s.result||s.name,draw(c){
   const {w,h,n,idx,end,s}=c,met=s.data?.met||[],cw=Math.min(w/n*.86,h*.4*1.6,210),ch=cw*.6,p=i=>[w*(i+.5)/n,h*.28];let o='<path d="M0 '+f(h*.28)+'H'+f(w)+'" stroke="'+A+'" stroke-width="3" opacity=".5"/><path d="M0 '+f(h*.82)+'H'+f(w)+'" stroke="'+B+'" stroke-width="3" opacity=".5"/>';
   c.rows.forEach((m,i)=>{const k=met[i]||0,[x]=p(i);if(end||i<=idx)o+=(k?wire('M'+f(x)+' '+f(h*.28)+'V'+f(h*.82),B,4,c.fresh&&i===idx):'')+dot(x,h*.82,k?13:6,k?B:'#8886')+(k?words(x,h*.82+34,String(k),16,B,'text-anchor="middle" font-weight="850"'):'')});
   return {ink:o,buds:c.rows.map((_,i)=>end||i<=idx?[...p(i),cw,ch,met[i]?B:A,'']:null)}
  }}
};
export const KIND={binge:'night',deny:'bloom',meet:'paths',then:'rings',relay:'baton',jk:'choice',san:'choice',stop:'cord',talk:'chat',yeotalk:'chat',duo:'twist',plant:'twist',gather:'rays',counter:'cards',duel:'cards',laugh:'face',men:'gate',woni:'gate',back:'years',past:'years',person:'pair',yeo:'day',suga:'score',v:'quiz',jimin:'todo',six:'six',one:'one',first:'world',faces:'world',cup:'cup',kin:'kin',whothis:'lone'};

// ---------- 자리: 재생기 · 한마디 · 그림 ----------
// 영상이 주인공이다: 재생기가 먼저 자리를 잡고(폰은 맨 위에 너비 가득, PC 는 화면 너비의 6할) 놀이의 모양은 남은 옆 · 아래를 쓴다.
// solo: 재생기가 장면 밖(트리 페이지의 큰 재생기)에 있는 때. 그림만 그린다.
function place(W,H,K,tall,end,m,foot,solo,id){
 const p=tall?10:18,fit=K.fit||'side',r=m?.vertical?9/16:16/9,u=K.foot||0;
 if(solo&&end){
  const cap=solo===2?0:clamp(H*.13,40,96);      // 2: 휴대폰의 트리 화면. 이름 자리를 두지 않는다
  if(fit==='under'){const strip=clamp(H*.36,120,270),ch=Math.min(H-strip-foot-24,tall?W*.5:999),cw=Math.min(W*(tall?.8:.46),ch*16/9);return {card:[(W-cw)/2,14,cw,cw*9/16],notes:tall?[[p,cw*9/16+20,W/2-p-4,90],[W/2+4,cw*9/16+20,W/2-p-4,90]]:[[p,14,(W-cw)/2-p*2,cw*9/16],[(W+cw)/2+p,14,(W-cw)/2-p*2,cw*9/16]],art:[0,H-strip-foot,W,strip]}}
  if(fit==='left'&&!tall)return {art:[p,10,W*.34,H-20-foot],side:[W*.38,H*.08,W*.6,H*.84-foot]};
  if(fit==='left')return {side:[p,10,W-2*p,H*.5],art:[p,H*.53,W-2*p,H*.45-foot]};
  return {cap:[p,6,W-2*p,cap],art:[p,cap+8,W-2*p,H-cap-14-foot-u],under:u?[p,H-foot-u,W-2*p,u-6]:null}
 }
 if(solo){
  if(fit==='under'){const nh=clamp(H*.26,64,140),ah=Math.min(H-nh-22-foot,320);return {notes:[[p,8,W/2-p-5,nh],[W/2+5,8,W/2-p-5,nh]],art:[0,nh+14+Math.max(0,(H-foot-nh-22-ah)/2),W,ah]}}
  if(fit==='left'){const ah=Math.min(H-20-foot,tall?340:999);return {art:[p,10+(H-20-foot-ah)/2,W-2*p,ah]}}
  const wh=K.when?30:0;return {when:[p,4,W-2*p,wh],art:[p,wh+8,W-2*p,H-wh-14-u-foot],under:u?[p,H-foot-u,W-2*p,u-6]:null}
 }
 // 고른 순간이 아직 없는 때(지도, 러비 고르기): 그림이 판을 넓게 쓴다.
 if(!m){const lh=clamp(H*.13,40,90);return {film:[p,8,200,112],line:[p,4,W-2*p,lh],art:[p,lh+8,W-2*p,H-lh-16]}}
 // 5.1: 가로로 눕힌 폰처럼 낮은 판. 재생기를 먼저 200×200 이상으로 앉히고, 남은 옆이 좁으면 그림은 쉰다(arcade51.css 가 고르는 단추를 옆으로 옮긴다).
 if(innerHeight<=430&&W>H){
  const fw=Math.min(W-2*p,Math.max(200,200*r,Math.min((H-12-(fit==='under'?56:0))*r,W*.62))),fh=r<1?Math.max(200,H-12):Math.max(200,fw/r),y=Math.max(6,(H-fh-(fit==='under'?50:0))/2),ax=p*2+fw,aw=W-ax-p;
  if(fit==='under')return {film:[(W-fw)/2,0,fw,fh],line:null,cap:null,notes:null,art:[0,fh+2,W,Math.max(44,H-fh-4)]};
  const roomy=aw>=150;return {film:[roomy?p:(W-fw)/2,y,fw,fh],line:null,cap:null,when:null,under:null,art:roomy?[ax,8,aw,H-16]:[p,8,200,H-16],rest:!roomy}
 }
 // 끝 장면에서도 재생기는 그대로 있고, 한마디 자리에 끝의 말이 온다.
 const turn=R=>end?{...R,cap:R.line,line:null}:R;
 // 영상이 주인공인 판: 재생기가 가운데에 크게, 그 아래에 한마디 한 줄.
 if(fit==='only'){
  const lh=clamp(H*.1,40,62);
  if(tall){const fh=Math.max(200,Math.min(H-lh-8,m.vertical?innerHeight*.705:W/r)),fw=Math.min(W,fh*r);return turn({film:[(W-fw)/2,0,fw,fh],line:[p,fh+4,W-2*p,lh],art:[0,0,0,0]})}
  const fh=Math.max(200,Math.min(H-lh-20,(W-2*p)/r)),fw=fh*r,y=Math.max(6,(H-fh-lh-8)/2);
  return turn({film:[(W-fw)/2,y,fw,fh],line:[(W-fw)/2,y+fh+8,fw,lh],art:[0,0,0,0]})      // 한 줄은 영상의 왼쪽 끝에 맞춘다
 }
 if(tall){
  // 러비톡은 세로 화면에서 영상을 위에, 대화를 아래에 둔다(11판). 아래 대화가 보이도록 영상 높이에서 대화 자리를 남긴다.
  const talk=id==='talk',keep=talk?Math.min(260,Math.max(150,H*.34)):0;
  // 월드컵 세로 영상 아래에 장면 이름과 대진표를 남긴다. 넓은 판은 첫 16강도 좌우로 벌어진다.
  const below=id==='cup'&&!end?clamp(H*.115,40,92)+12+(W<640?90:180):44;
  const fh=Math.max(200,talk?(m.vertical?Math.min(H-keep-20,innerHeight*.705):Math.min(W/r,H-keep-20)):(m.vertical?Math.min(H-below,innerHeight*.705):Math.min(H*.62,W/r))),fw=Math.min(W,Math.max(200,fh*r)),rest=H-fh,lh=K.quiet&&!end&&!u&&fit!=='under'?0:Math.min(rest*.5,u?96:clamp(H*.115,K.when?64:40,92));
  return turn({film:[(W-fw)/2,0,fw,fh],line:[p,fh+4,W-2*p,lh],under:u?[p,fh+4,W-2*p,lh]:null,notes:fit==='under'?[[p,fh+6,W-2*p,lh],[p,fh+6,W-2*p,lh]]:null,art:[fit==='under'?0:p,fh+lh+8,fit==='under'?W:W-2*p,rest-lh-12]})
 }
 if(m.vertical){
  const strip=fit==='under'?clamp(H*.2,96,190):0,fh=Math.max(200,H-12-strip-(strip?8:0)),fw=fh*r,when=K.when?30:0,lh=K.quiet?0:clamp(H*.2,54,150);
  if(strip){const x=(W-fw)/2;return turn({film:[x,6,fw,fh],notes:[[p,H*.1,x-p*2,fh*.7],[x+fw+p,H*.1,x-p*2,fh*.7]],art:[0,fh+12,W,H-fh-14]})}
  const left=fit==='left',x=left?W-p-fw-W*.07:p+W*.07,ax=left?p:x+fw+p*2,aw=left?x-p*3:W-ax-p;
  return turn({film:[x,6,fw,fh],when:[ax,H*.03,aw,when],line:[ax,H*.03+when,aw,lh],under:u?[ax,H-u,aw,u-8]:null,art:[ax,H*.03+when+lh+6,aw,H*.94-when-lh-6-u]})
 }
 const under=fit==='under',lh=under?0:u||clamp(H*.16,K.quiet?0:56,124),fw=Math.max(200,Math.min((H-12-(under?96:0))*r,Math.max(W*.605,Math.min(W*.62,(H-lh-20)*r)))),fh=fw/r;
 if(under){const x=(W-fw)/2;return turn({film:[x,6,fw,fh],notes:[[p,6,x-p*2,fh],[x+fw+p,6,x-p*2,fh]],art:[0,fh+12,W,H-fh-14]})}
 const rest=H-fh-10,lined=Math.min(lh,rest),y=Math.max(6,(H-fh-lined-8)/2),left=fit==='left',x=left?W-p-fw:p,ax=left?p:p*2+fw,aw=W-fw-p*3,when=K.when?32:0;
 return turn({film:[x,y,fw,fh],line:[x,y+fh+8,fw,lined],under:u?[x,y+fh+10,fw,lined-4]:null,when:[ax,H*.03,aw,when],art:[ax,H*.03+when,aw,H*.94-when]})
}
// 그림 안에서 이미 말하는 모양은 재생기 아래 한마디를 비운다.
for(const k of ['chat','paths','rings','cord','todo'])kinds[k].quiet=true;

// spec: {id, rows, custom, name, who, result, big, turns, genre, data, pick(순번), land(나라), foot: 끝 장면 아래에 비워 둘 높이, sky: 하늘을 넓게 깔 바깥 자리}
export function scene(spec){
 const s={rows:[],custom:false,name:'',who:'',result:'',big:null,turns:[],genre:'',data:null,pick(){},foot:0,solo:false,frame:null,on:-1,...spec},K=kinds[KIND[s.id]||'one'];s.onLand=s.land;
 const el=document.createElement('div');el.innerHTML='<div class="sc-sky"></div><svg class="sc-props" aria-hidden="true"></svg><div class="sc-film"></div><svg class="sc-ink" aria-hidden="true"></svg><div class="sc-prop"></div><div class="sc-side"></div><div class="sc-board"></div><div class="sc-buds"></div><div class="sc-when"></div><div class="sc-line"></div><div class="sc-under"></div><div class="sc-note"></div><div class="sc-note"></div><div class="sc-cap"></div><div class="sc-plate"></div><div class="sc-fx"></div>';
 const q=k=>el.querySelector('.sc-'+k),film=q('film'),ink=q('ink'),pr=q('props'),notes=[...el.querySelectorAll('.sc-note')],fx=q('fx');
 let at=0,end=false,hit=false,v=0,sign='',size='',prop=null,buds=[],timers=[],last=null;
 const box=(n,r)=>{n.hidden=!r||r[2]<8||r[3]<4;if(r)n.style.cssText='left:'+f(r[0])+'px;top:'+f(r[1])+'px;width:'+f(r[2])+'px;height:'+f(r[3])+'px'},later=(g,ms)=>timers.push(setTimeout(()=>el.isConnected&&g(),still()?0:ms));
 const html=(n,t='')=>{if(n.dataset.t!==t){n.dataset.t=t;n.innerHTML=t}};
 const dark=()=>K.dark&&!s.genre||['night','thriller','fantasy','music','romance'].includes(s.genre)||!s.genre&&document.documentElement.dataset.theme!=='light';
 const dress=()=>{const g=s.genre||'';el.className='sc k-'+(KIND[s.id]||'one')+' g-'+(g||'own')+(dark()?' night':document.documentElement.dataset.theme==='light'&&g!=='comedy'?' lit':'')+(s.sky?' bare':'');if(s.sky)s.sky.className='sc-skybox '+el.className;size=''};dress();
 function fill(){
  const now=s.rows.map(m=>m.momentKey+m.id).join();if(now===sign)return;sign=now;const keep=new Map(buds.map(b=>[b.dataset.k,b]));
  buds=s.rows.map((m,i)=>{const k=String(m.momentKey),b=keep.get(k)||document.createElement('button');if(!b.dataset.k){b.dataset.k=k;b.className='sc-bud away';b.innerHTML=pic(m,true)+'<b></b>'}b.dataset.bud=i;b.setAttribute('aria-label',m.note||clock(m.hit||m.start));b.lastChild.textContent=m.note||clock(m.hit||m.start);return b});q('buds').replaceChildren(...buds)
 }
 // 월드컵의 작은 두 얼굴은 그림을 옮기지 않고 누르는 자리만 벌린다.
 function cupTargets({s,x0,y0,W,H},spots){
  const [a,b]=s.live.map(i=>spots[i]);
  if(!a||!b)return;
  const vertical=Math.abs(a[1]-b[1])>Math.abs(a[0]-b[0]);
  const axis=vertical?1:0,delta=b[axis]-a[axis];
  const gap=Math.max(0,45-Math.abs(delta))/2*Math.sign(delta);
  s.live.forEach((index,j)=>{
   const [x,y]=spots[index],shift=j?gap:-gap;
   const dx=clamp(x0+x+(vertical?0:shift),22,W-22)-x0-x;
   const dy=clamp(y0+y+(vertical?shift:0),22,H-22)-y0-y;
   buds[index].style.setProperty('--cup-x',dx+'px');
   buds[index].style.setProperty('--cup-y',dy+'px');
  });
 }
 function draw(fresh=false){
  const W=el.clientWidth,H=el.clientHeight;if(!W||!H)return;fill();
  const n=s.rows.length,idx=n?clamp(end?n-1:at,0,n-1):-1,wideTalk=s.id==='talk'&&innerWidth>=601&&innerWidth<=1000&&innerHeight>innerWidth,tall=W<600||W<H*1.04||wideTalk,R=place(W,H,K,tall,end,s.rows[idx],s.foot,s.solo,s.id);
  el.classList.toggle('ended',end);el.classList.toggle('tall',tall);el.classList.toggle('empty',!n);el.classList.toggle('rest51',!!R.rest);
  if(size!==W+'x'+H){size=W+'x'+H;pr.setAttribute('viewBox','0 0 '+W+' '+H);pr.innerHTML=(props[s.genre]||props[KIND[s.id]]||(()=>''))(W,H)+(KIND[s.id]==='night'&&!s.genre?'<g class="sc-moon">'+moon(W-34,30,16)+'</g>':'')}
  box(film,R.film);box(q('line'),R.line);box(q('when'),K.when&&(R.when||R.line&&[R.line[0],R.line[1],R.line[2],26]));box(q('under'),R.under);box(q('side'),R.side);box(q('cap'),R.cap);notes.forEach((x,i)=>box(x,R.notes?.[i]));
  const [x0,y0,w,h]=R.art;ink.setAttribute('viewBox','0 0 '+W+' '+H);
  const c=last={W,H,w,h,x0,y0,n,idx,end,hit,tall,fresh,rows:s.rows,s,R},out=K.draw(c);
  ink.innerHTML='<g transform="translate('+f(x0)+' '+f(y0)+')">'+(out.ink||'')+(out.caps||'')+'</g>';
  const inkSaid=[...ink.querySelectorAll('text')].map(t=>t.textContent.trim()).filter(Boolean).join(', ');
  if(inkSaid){ink.removeAttribute('aria-hidden');ink.setAttribute('role','img');ink.setAttribute('aria-label',inkSaid)}else{ink.setAttribute('aria-hidden','true');ink.removeAttribute('role');ink.removeAttribute('aria-label')}
  if(out.over||q('over')){let v=q('over');if(!v){v=document.createElementNS('http://www.w3.org/2000/svg','svg');v.setAttribute('class','sc-over');v.setAttribute('aria-hidden','true');el.append(v)}v.setAttribute('viewBox','0 0 '+W+' '+H);v.innerHTML='<g transform="translate('+f(x0)+' '+f(y0)+')">'+(out.over||'')+'</g>'}
  box(q('board'),R.art);html(q('board'),out.board);html(q('side'),out.side);html(q('under'),out.under);out.notes?.forEach((t,i)=>html(notes[i],t));
  html(q('plate'),out.plate);q('plate').hidden=!out.plate;if(out.plate)q('plate').style.cssText='left:'+f(x0+w/2)+'px;top:'+f(y0+h-8)+'px';
  el.style.setProperty('--dawn',K.dawn?K.dawn(c):0);s.sky?.style.setProperty('--dawn',K.dawn?K.dawn(c):0);
  buds.forEach((b,i)=>{const t=out.buds[i],was=b.classList.contains('away');b.hidden=!t;b.classList.toggle('away',!t);if(!t)return;const [x,y,bw,bh,col,cls]=t;b.className='sc-bud '+(cls||'')+((end?i===s.on:i===idx)?' now':'')+(s.live&&!end&&!s.live.includes(i)?' rest':'');b.style.cssText='left:'+f(x0+x-bw/2)+'px;top:'+f(y0+y-bh/2)+'px;width:'+f(bw)+'px;height:'+f(bh)+'px;--c:'+(col==='both'?A:col);b.classList.toggle('both',col==='both');
   if(was&&fresh&&!still())b.animate([{scale:0,opacity:0},{scale:1.2,opacity:1,offset:.55},{scale:1,opacity:1}],{duration:430,delay:end?120+i*70:420,fill:'backwards',easing:'ease-out'})});
  if(s.id==='cup'&&!end&&s.live?.length===2)cupTargets(c,out.buds);
  // 얼굴 · 문
  const P=q('prop');P.hidden=!c.prop;if(c.prop){P.style.cssText='left:'+f(x0+c.prop.x)+'px;top:'+f(y0+c.prop.y)+'px;width:'+f(c.prop.w)+'px;height:'+f(c.prop.h)+'px';prop??=K.prop==='face'?LT.faceArt(P):LT.dragArt(P,{route:s.id==='men'?n:0});if(fresh||!P.dataset.on){P.dataset.on=1;c.prop.run(prop)}}
  // 한마디
  const m=s.rows[idx],own=['chat','cards','paths','rings','cord','cup','todo','night'].includes(KIND[s.id]);
  if(!end){html(q('line'),s.say!==undefined?s.say:own&&KIND[s.id]!=='night'&&KIND[s.id]!=='cards'?'':'<p'+(fresh?' class="new"':'')+'>'+esc(m?.note||'')+'</p>');if(K.when)q('when').textContent=K.when(c);fitLine()}
  else html(q('cap'),K.cap(s)?'<p'+(fresh?' class="new"':'')+'>'+esc(K.cap(s))+'</p>':'')
 }
 function fitLine(){const n=q('line'),p=n.firstElementChild;if(!p||n.hidden||p.tagName!=='P')return;p.style.fontSize='';let z=parseFloat(getComputedStyle(p).fontSize);while(z>15&&p.scrollHeight>n.clientHeight+2){z-=1.5;p.style.fontSize=z+'px'}}
 // 빛가루와 번쩍임: 재생기 바깥에서만
 function dust(b,col,n=12,far=36){if(still()||!b||b.hidden)return;const x=b.offsetLeft+b.offsetWidth/2,y=b.offsetTop+b.offsetHeight/2;for(let i=0;i<n;i++){const d=document.createElement('i'),a=i/n*TAU+Math.random()*.5,r=b.offsetWidth/2+Math.random()*far;d.style.cssText='left:'+f(x)+'px;top:'+f(y)+'px;background:'+col;fx.append(d);d.animate([{translate:'0 0',scale:1,opacity:1},{translate:f(Math.cos(a)*r)+'px '+f(Math.sin(a)*r)+'px',scale:.3,opacity:0}],{duration:620,delay:420,easing:'ease-out',fill:'backwards'}).onfinish=()=>d.remove()}}
 function flash(c){const film=s.frame||q('film');film.style.boxShadow='0 0 0 3px '+c;if(!still())film.animate([{boxShadow:'0 0 0 4px '+c+',0 0 150px 46px '+c},{boxShadow:'0 0 0 3px '+c+',0 0 46px 4px '+c+'52'},{boxShadow:'0 0 0 3px '+c}],{duration:1300,easing:'cubic-bezier(.14,.8,.24,1)'})}
 const tint=i=>({paths:i===s.rows.length-1?'#ffffff':i%2?B:A,rings:['#ff8fc0','#b08cff','#c4f23a'][i%3],baton:RELAY[i%6],choice:FEEL[i%5],chat:i%2?B:A,rays:s.rows[i]?.color||FEEL[i%5]})[KIND[s.id]];
 el.addEventListener('click',e=>{const b=e.target.closest('[data-bud]'),p=e.target.closest('[data-land]');if(p)s.onLand(p.dataset.land);else if(b)s.pick(+b.dataset.bud)});
 const eye=new ResizeObserver(()=>draw());eye.observe(el);
 const shower=()=>{if(still())return;const W=el.clientWidth,H=el.clientHeight;for(let i=0;i<40;i++){const d=document.createElement('i'),a=i*2.4,r=(.23+i%9/14)*Math.min(W,H)*.7;d.className='star';d.innerHTML='<svg viewBox="0 0 28 28">'+(KIND[s.id]==='bloom'?blossom(14,14,13,15,i):glint(14,14,11))+'</svg>';d.style.cssText='left:50%;top:45%;width:'+(9+i%6*3)+'px';fx.append(d);d.animate([{transform:'scale(.3)',opacity:0},{opacity:1,offset:.11},{transform:'translate('+f(Math.cos(a)*r)+'px,'+f(Math.sin(a)*r*.6-40)+'px) rotate('+i*34+'deg)',opacity:1,offset:.68},{transform:'translate('+f(Math.cos(a)*r*1.18)+'px,'+f(Math.sin(a)*r*.65+62)+'px) rotate('+(i*34+73)+'deg)',opacity:0}],{duration:1200+i%7*132,easing:'cubic-bezier(.12,.62,.22,1)',delay:i%6*40,fill:'both'}).onfinish=()=>d.remove()}};
 const api={el,film,spec:s,
  get at(){return at},get ended(){return end},
  // 끝 장면은 그대로 두고 지금 트는 칸만 두른다.
  lit(i){if(s.on!==i){s.on=i;if(end)draw()}},get dark(){return dark()},notes,
  // 이 순간으로: 번쩍 → 가지 → 칸 톡 → 한마디
  // 다섯 빛이 한 점으로 모인다(나도 여기)
  join(){s.joined=true;draw(true);later(()=>dust(buds.at(-1),'#ffffff',18,70),1500)},
  go(i,quick=false){const same=!end&&i===at&&last;at=clamp(i,0,s.rows.length-1);end=false;hit=false;v=0;timers.forEach(clearTimeout);timers=[];el.classList.remove('dim');draw(!quick&&!same);
   if(quick||same)return;const c=tint(at);if(c)flash(c);if(buds[at])dust(buds[at],c||'#ffe143');
   if(KIND[s.id]==='choice'&&at===2){el.classList.add('dim');const b=document.createElement('strong');b.className='sc-shout';b.textContent=T('thisIsWhereIMake');fx.replaceChildren(b);later(()=>el.classList.remove('dim'),s.custom?1800:3600);later(()=>b.remove(),s.custom?2100:4300);
    if(!s.custom){const to=s.id==='san'?2018:2013,y=document.createElement('div');y.className='sc-years';y.innerHTML=String(to).split('').map((d,k)=>{const a=+'2026'[k],turn=a===+d?0:(k===3?10:0)+(a-d+10)%10;return '<span><i style="--n:'+turn+'">'+Array.from({length:turn+1},(_,z)=>(a-z+30)%10).join('<br>')+'</i></span>'}).join('');fx.append(y);later(()=>y.remove(),4600)}}
  },
  tick(x,t){v=clamp(x,0,1);const r=el.querySelector('.sc-now'),l=el.querySelector('.sc-left'),m=s.rows[at];if(r)r.setAttribute('stroke-dasharray',v+' 1');if(l)l.setAttribute('stroke-dasharray',(1-v)+' 1');const me=el.querySelector('.sc-me');if(me&&last?.x)me.setAttribute('cx',f(last.x(t)));el.style.setProperty('--run',v.toFixed(3));
   if(!hit&&m&&t>=m.hit&&m.hit>m.start+.3&&['night','bloom'].includes(KIND[s.id])){hit=true;draw();if(at===s.rows.length-(KIND[s.id]==='bloom'?1:2)||at===s.rows.length-1)shower()}},
  // 끝 장면. 다시 열 때(quick)는 가만히 놓여 있다.
  over(quick=false){end=true;hit=false;timers.forEach(clearTimeout);el.classList.remove('dim');fx.replaceChildren();(s.frame||film).style.boxShadow='';draw(!quick);if(!quick&&['night','bloom','paths','rays'].includes(KIND[s.id]))later(shower,200)},
  // 멈춰 봐: 두 빛
  x:t=>last?.x?last.x0+last.x(t):0,get lineY(){return last?last.y0+last.h*.5:0},
  set(part){const g=part.genre!==undefined&&part.genre!==s.genre,r=part.result!==undefined&&part.result!==s.result;Object.assign(s,part);if(part.land)s.onLand=part.land;if(g)dress();if(g||r)sign='';draw()},
  draw,flash,dust:i=>dust(buds[i],tint(i)||'#ffe143'),prop:()=>prop,shower,stop(){eye.disconnect();timers.forEach(clearTimeout);prop?.destroy?.()}};
 return api
}
globalThis.Scene={scene,KIND,GENRES};
