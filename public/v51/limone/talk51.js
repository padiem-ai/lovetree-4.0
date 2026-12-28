// 러비톡의 첫 화면(디자인 11판 talk.js). 왼쪽은 두 친구가 장면으로 주고받는 시연, 오른쪽은 누구 이야기로 시작할지 고르기. 누를 때만 받는다.
//   시연은 우리 캐릭터 로지와 팡이다(진짜 사람이 쓴 것처럼 보이지 않게). 고른 뒤에는 이미 있는 방(arcade.js 의 two)이 그대로 열린다. 손님은 예시 판으로 한다.
import {PACKS,WHO} from './packs-index.mjs';
import {flat} from './packs.js';
import {esc} from '/v5/limone/views/kit.js';
import {lemon} from './pals51.js';
import {sheet} from '/v5/limone/shapes.js';
const css=await sheet('/v51/limone/talk51.css');
const FUN=['이 표정 뭐야 ㅋㅋ','여기서 빵 터짐','나 이거 열 번 봄 ㅋㅋ'],WOW=['이거 봤어?','난 여기서 멈췄어','이건 꼭 봐야 해'];
// 한 놀이에 같은 사람의 편이 둘이면 뒤의 것(디자인과 같은 차례)
const last=g=>new Map(PACKS.filter(p=>p.g===g).map(p=>[p.by,p.p])),IN=Object.fromEntries(['laugh','past','stop','first','yeo'].map(g=>[g,last(g)]));
// 한 그룹에서 여섯 장면: 무대 셋과 웃긴 장면 셋을 번갈아(모두 이미 확인한 놀이 자료의 영상)
export function scenes(w){
 const rows=g=>IN[g].has(w)?Packs51.rows(IN[g].get(w)):[],seen=new Set(),take=(l,n)=>l.filter(m=>!seen.has(m.id)&&seen.add(m.id)).slice(0,n),a=take([...rows('past'),...rows('stop'),...rows('first'),...rows('yeo')],3),b=take(rows('laugh'),3),o=[];
 for(let i=0;i<3;i++){if(a[i])o.push([a[i],WOW[i]]);if(b[i])o.push([b[i],FUN[i]])}
 return o.map(([m,note])=>({id:m.id,start:m.start,hit:m.hit,end:m.end,...(m.still?{still:m.still}:{}),note,shape:m.shape||'하트',memo:'',whole:false,out:false,vertical:false,videoTitle:m.videoTitle||'',momentKey:newKey()}))
}
let $photo=null;
export function lobby(kit){
 $photo=kit.photo;
 const {$,$$}=kit,G=Object.entries(WHO).filter(([k,w])=>!w.of&&scenes(k).length>=4),card=([k,w])=>'<button type="button" class="pk" data-k="'+k+'"><span class="pkPic">'+$photo(scenes(k)[0])+'</span><b>'+esc(w.n)+'</b></button>';
 kit.pop('<div class="findBox pkBox tkBox"><div class="fbTop"><span class="friend">'+lemon(5)+'</span><h2 id="dialogTitle">러비톡</h2></div><p>글 대신 영상 장면으로 주고받는 톡이에요</p><div class="tkMain"><div class="tkLeft"><div class="tkPhone" aria-hidden="true"><div class="tkWho"><span>'+lemon(1)+'로지</span><span>팡이'+lemon(3)+'</span></div><div class="tkList"></div><div class="tkPicks"></div><div class="tkTree"></div></div><ol class="tkSteps"><li><i>1</i>장면을 하나 골라 친구에게 보내요</li><li><i>2</i>친구도 장면으로 답장해요</li><li><i>3</i>여섯 번 주고받으면 둘의 트리가 돼요</li></ol></div><div class="tkRight"><h3>누구 이야기로 시작할까요?</h3><input type="search" class="pkSeek" placeholder="이름으로 찾기" aria-label="이름으로 찾기"><div class="pkGrid">'+G.map(card).join('')+'<button type="button" class="pk pkMine"><span class="pkPic"><i>+</i></span><b>내 영상으로</b></button></div></div></div></div>','round finding packs plain712');
 const root=$('.tkBox').getRootNode();if(!root.adoptedStyleSheets.includes(css))root.adoptedStyleSheets=[...root.adoptedStyleSheets,css];
 $('.pkSeek').oninput=e=>{const v=flat(e.target.value);for(const b of $$('[data-k]'))b.hidden=!!v&&!flat(WHO[b.dataset.k].n).includes(v)};
 for(const b of $$('[data-k]'))b.onclick=()=>Arcade.open('talk',{own:{moments:scenes(b.dataset.k),play:{who:b.dataset.k}}});
 $('.pkMine').onclick=()=>Arcade.make('talk');
 const svt=scenes('svt');show($,svt.length>=6?svt:scenes(G[0][0]))
}
// ---------- 시연: 골라서 보내고, 답장이 오고, 여섯 번이면 트리가 된다. 창이 닫히면 멈춘다 ----------
function show($,ms){
 const box=$('.tkPhone'),list=box.querySelector('.tkList'),picks=box.querySelector('.tkPicks'),tree=box.querySelector('.tkTree'),steps=[...box.parentElement.querySelectorAll('.tkSteps li')],calm=matchMedia('(prefers-reduced-motion:reduce)').matches,C=['#ff8fb1','#ffb35c'],SAY=['이 무대 봤어?','같은 사람들 맞아? ㅋㅋ','난 여기서 멈췄어','나는 여기 ㅋㅋ','이것도 꼭 봐','아 오늘 잠 다 잤다'];
 const live=()=>box.isConnected,nap=async t=>{await new Promise(r=>setTimeout(r,t));while(live()&&document.hidden)await new Promise(r=>setTimeout(r,300))},step=n=>steps.forEach((l,i)=>l.classList.toggle('on',i===n)),clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
 const say=(i,go=true)=>{const m=ms[i],me=i%2,p=document.createElement('div');p.className='tkSay'+(me?' me':'');p.style.setProperty('--c',C[me]);p.innerHTML=$photo(m)+'<p><small>'+clock(m.hit)+'</small>'+esc(SAY[i])+'</p>';list.append(p);while(list.children.length>4)list.firstChild.remove();if(go&&!calm)p.animate([{transform:'translateY(46px) scale(.7)',opacity:0},{transform:'none',opacity:1}],{duration:420,easing:'cubic-bezier(.2,1.3,.4,1)'})};
 const grown=()=>{const at=[[22,68],[78,60],[24,40],[76,33],[34,14],[66,10]];tree.innerHTML='<svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke-linecap="round">'+at.map(([x,y],i)=>'<path d="M50 92C50 '+(y+8)+' '+(50+(x-50)*.4)+' '+y+' '+x+' '+y+'" stroke="'+C[i%2]+'" stroke-width="3" vector-effect="non-scaling-stroke"/>').join('')+'</svg>'+at.map((_,i)=>$photo(ms[i])).join('')+'<b>둘의 트리가 됐어요</b>';[...tree.querySelectorAll('.frame')].forEach((f,i)=>{f.style.cssText='left:'+at[i][0]+'%;top:'+at[i][1]+'%;--c:'+C[i%2];if(!calm)f.animate([{scale:0},{scale:1.15,offset:.6},{scale:1}],{duration:480,delay:i*110,fill:'backwards',easing:'ease-out'})});box.classList.add('done')};
 (async()=>{if(calm){for(let i=2;i<6;i++)say(i,false);steps.forEach(l=>l.classList.add('on'));return}
  while(live()){box.classList.remove('done');list.replaceChildren();
   for(let i=0;i<6&&live();i++){step(i%2);const three=[ms[i],ms[(i+2)%6],ms[(i+4)%6]],k=[0,2,1][i%3];[three[0],three[k]]=[three[k],three[0]];picks.style.setProperty('--c',C[i%2]);picks.innerHTML=three.map(m=>$photo(m)).join('');await nap(i<2?1000:650);if(!live())return;picks.querySelectorAll('.frame')[k]?.classList.add('on');await nap(i<2?620:420);if(!live())return;say(i);picks.innerHTML='<em>'+(i<5?(i%2?'로지':'팡이')+'가 고르고 있어요':'')+'</em>';await nap(i<2?1300:900)}
   if(!live())return;step(2);grown();await nap(4600)}
 })()
}
