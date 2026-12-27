// 내 성적표 · 과목표 · 기록 · 최애 비교 · 취향 지도(디자인 11판 report.js). 여는 단추를 누를 때 받는다. 셈은 report-core.js 에 있다.
//   전의 기록 창(journey.js)에만 있던 것은 화면에서 뺐다. 그 파일은 한국어가 아닌 화면이 그대로 쓴다.
import { d, show, say, end, call, top9, first, own, people, data, chart, go, jrow, topOf, lastOf, days, calm, sheet, hill, Heart, LV, TABS, fields, isF, words, nm9, to9, head9, grade, rivals, oldTrees } from './report-core.js';
import { tasteMap } from './tastemap11.js';
const { el, button } = LT, { mood, tints, FEELS, ETC } = Feel51, DAY = 864e5;
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/report11.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
const brag = (what, ...x) => import('/v51/brag11.js').then(async (m) => { await m.ready; m[what](...x); }, () => LT.toast(T('listLoadFailed')));
let tab = 'report', who = '', other = '', run = 0, grow9 = null, sheet9 = null, at9 = 0;
// ---------- 작은 그림 ----------
const sect=(t,...n)=>{const s=el('section','rpSec');if(t)s.append(el('h3','',t));s.append(...n.filter(Boolean));return s};
// 느낌 띠: 이름과 번 수를 칸 안에 바로 적는다
const strip=(n,rest=0)=>{const w=el('div','rpStrip'),all=n.reduce((a,b)=>a+b,0)+(n[ETC]||0)+rest,few=[];FEELS.filter(k=>n[k]).sort((a,b)=>n[b]-n[a]).forEach(k=>{const i=el('i',''),wide=n[k]/all>.135;i.style.cssText='--c:'+tints[k]+';flex:'+n[k];if(wide)i.append(el('b','',first(k)),el('small','',n[k]+'번'));else few.push(k);w.append(i)});if(!few.length)return w;const o=el('div',''),p=el('p','rpFew');p.append(...few.map(k=>{const s=el('span','',first(k)+' '+n[k]+'번');s.style.setProperty('--c',tints[k]);return s}));o.append(w,p);return o};
const canvas=(cls,w,h)=>{const c=el('canvas',cls),r=Math.min(2,devicePixelRatio||1);c.width=w*r;c.height=h*r;c.style.aspectRatio=w+'/'+h;const g=c.getContext('2d');g.scale(r,r);return [c,g]};
const ink=a=>document.documentElement.dataset.theme==='light'?'rgba(24,25,24,'+a+')':'rgba(250,249,243,'+a+')';

// 자라는 하트: 처음 멈춘 날부터 오늘까지 점이 하나씩 들어온다
function grow(s){
 const W=360,H=330,[c,g]=canvas('rpHeart',W,H),day=el('p','rpWhen',''),num=el('b','',''),box=el('div','rpGrow');box.append(c,day);c.setAttribute('role','img');c.setAttribute('aria-label',s.score+'점만큼 찬 하트');
 const put=(n,done)=>{g.clearRect(0,0,W,H);Heart.draw(g,W/2,H/2-4,300,s.cols,s.next[0],{n:done?n+9:n,rim:ink(.28),soft:ink(.045)});num.textContent=Math.min(s.score,Math.round(n))+'점'};
 const play=()=>{const me=++run,t0=performance.now(),ms=Math.min(3600,1300+s.cols.length*4);if(calm()){put(s.score,1);day.textContent=say(s.first.at)+'부터 오늘까지';return}
  const tick=()=>{if(me!==run||!c.isConnected)return;const k=Math.min(1,(performance.now()-t0)/ms),n=s.score*(1-(1-k)**1.7);put(n,k>=1);const m=s.marks.find(x=>x[0]>=n)||s.marks.at(-1);day.textContent=k<1?say(m[1]):say(s.first.at)==='오늘'?'오늘 하루의 마음':say(s.first.at)+'부터 오늘까지';if(k<1)requestAnimationFrame(tick)};requestAnimationFrame(tick)};
 put(0);return {box,num,play}
}
// ---------- 성적표 ----------
function report(b,s){
 const nm=nm9(s),G=grow(s),hero=el('div','rpHero'),t=el('div','rpSum'),how=el('div','rpHow'),one=(a,n,p,c)=>{const x=el('div','');x.append(el('span','',a+' '+n+(a==='순간'?'개':'번')),el('b','',n*p+'점'));return x},acts=el('div','rpActs'),bar=el('div','rpBar'),low=LV.find(l=>l[1]===s.stage)?.[0]||0;
 how.append(one('순간',s.n,1),one('느낌',s.felt,2),one('속마음',s.memos,3));bar.style.setProperty('--w',Math.max(4,(s.score-low)/(s.next[0]-low)*100)+'%');bar.append(el('i',''));
 acts.append(button('yes','자랑하기',()=>void brag('open',s.id)),button('line','자라는 모습 다시',G.play));
 const big=el('p','rpScore');big.append(G.num);const lv=el('p','rpStage');lv.append(el('b','',s.stage),' 단계 · '+s.next[1]+'까지 '+(s.next[0]-s.score)+'점');
 t.append(el('h2','',head9(s)),el('small','rpCap','내 마음의 크기'),big,lv,bar,how,acts);hero.append(G.box,t);
 const grid=el('div','rpMarks');grid.append(...s.marksOf.map(([a,n,w])=>{const x=el('div',''),h=el('p','rpLove');h.setAttribute('aria-label','다섯 가운데 '+n);for(let i=0;i<5;i++)h.append(el('i',i<n?'on':'','♥'));x.append(el('b','',a),h,el('small','',w));return x}));
 const k=topOf(s.feels),two=el('div','rpTwo'),more9=el('section','rpSec'),many=!isF(s.id)&&!Folks.only(s.id),mates=sect(nm+' 러비들 사이에서',el('p','rpWait','다른 러비들을 세는 중')),feel=s.felt>=3&&s.felt/s.n>=.15?sect('가장 많이 느낀 마음은 '+s.top.w,strip(s.feels),s.n>s.felt?el('p','rpNote','느낌을 고른 순간 '+s.felt+'개로 셌어. 아직 안 고른 순간은 '+(s.n-s.felt)+'개야'):null):sect('어떤 마음이었어?',el('p','rpTell',s.felt?'순간 '+s.n+'개 가운데 느낌을 고른 건 '+s.felt+'개뿐이야. 더 고르면 어떤 마음이 가장 큰지 보여 줄게':'느낌을 고르면 어떤 마음이 가장 큰지 보여 줄게. 하트에도 색이 들어와'),(()=>{const by=new Map();for(const x of s.list)if(mood(x.m)>4)by.set(x.t,(by.get(x.t)||0)+1);const t=[...by].sort((a,b)=>b[1]-a[1])[0]?.[0];return t?.key?button('yes rpGo','느낌 고르기',()=>{d.close();void import('/v51/ease51.js').then(m=>m.feelAll(t))}):null})());
 const h=hill(s),right=el('div','');right.append(feel,...(h?[sect('마음이 자란 길',h)]:[]));if(innerWidth>760){two.append(...(many?[mates]:[]),right);b.append(hero,grid,two)}else b.append(hero,grid,...(h?[right.lastChild]:[]),feel,...(many?[mates,more9]:[]));grow9=G.play;requestAnimationFrame(()=>requestAnimationFrame(G.play));
 if(many)rivals(s.id).then(r=>{if(!mates.isConnected)return;mates.replaceChildren(el('h3','',nm+' 러비들 사이에서'),...board(r,s,nm));if(innerWidth<=760){const v=mates.querySelector('.rpVs');if(v)more9.append(el('h3','','나와 다른 러비'),v,...mates.querySelectorAll('.rpSame,.rpNote'))}sheet9?.lay(true)}).catch(()=>{})
}
// 시상대와 두 줄 막대: 나와 다른 러비의 평균
function board(r,s,nm){
 if(!r)return [el('p','rpTell','지금은 불러오지 못했어. 잠시 뒤에 다시 열어 줘')];
 if(!r.rows)return [el('p','rpTell',(r.others?'공개한 트리가 있는 다른 '+nm+' 러비가 아직 한 명이야. ':'공개한 트리가 있는 다른 '+nm+' 러비가 아직 없어. ')+'둘이 더 모이면 여기에 순위가 열려')];
 const L=r.rows.n,all=L.length+1,at=L.filter(n=>n>s.n).length+1,up=Math.min(...L.filter(n=>n>s.n)),pod=el('div','rpPod'),out=[el('p','rpTell',at===1?all+'명 가운데 내가 가장 많이 담았어!':all+'명 가운데 '+at+'등. '+(up-s.n+1)+'개 더 담으면 '+(at-1)+'등이야')];
 // 시상대: 앞의 셋. 이름은 공개한 트리의 주인이다
 const me={who:'나',me:true,face:Store.me?.characterId||Brand.now,n:s.n},top=[...r.top.map(p=>({who:p.handle,n:p.n})),me].sort((a,b)=>b.n-a.n||(a.me?-1:b.me?1:0)).slice(0,3);
 for(const i of [1,0,2]){const x=top[i];if(!x)continue;const p=el(x.me?'div':'button','rpP r'+(i+1)+(x.me?' me':''));if(!x.me){p.type='button';p.onclick=()=>{d.close();LT.go('/lovee?n='+encodeURIComponent(x.who))}}const im=el('img','');im.src=LT.lemon(x.me?x.face:Brand.ids[[...x.who].reduce((a,c)=>a+c.charCodeAt(0),0)%Brand.ids.length]);im.alt='';p.append(im,el('b','',x.who),el('small','',x.n+'개'),el('i','',(i+1)+'등'));pod.append(p)}out.push(pod);
 const avg=l=>Math.round(l.reduce((a,x)=>a+x,0)/l.length),rows=el('div','rpVs');for(const [k,name,u,mine] of [['n','담은 순간','개',s.n],['days','빠진 지','일',s.since]]){const a=mine,b=avg(r.rows[k]),m=Math.max(a,b,1),x=el('div','rpV'),l=(t,v,c)=>{const y=el('p',c),i=el('i','');i.style.setProperty('--w',Math.max(v?3:0,v/m*100)+'%');const q=el('span','rpTrack');q.append(i);y.append(el('span','',t),q,el('b','',v+u));return y};x.append(el('h4','',name),l('나',a,'me'),l('다른 러비',b,''));rows.append(x)}out.push(rows);
 out.push(el('p','rpNote','막대의 다른 러비는 '+L.length+'명의 평균이야. 공개한 순간만 세었어'));return out
}
// ---------- 기록 ----------
function log(b,s){
 const nm=nm9(s);b.append(el('p','jnTell',end(nm,'을','를')+' 담은 '+s.active+'일의 기록이야. 사진을 누르면 그 순간이 나와.'),chart(s));
 // 한 달 넘게 안 열어 본 트리
 const old=oldTrees();if(old.length){const w=el('div','rpOld');w.append(...old.map(({t,m})=>{const x=button('','',()=>{d.close();LT.go('/tree?t='+t.key,{at:m.momentKey,play:true})}),i=LT.pic(el('img'),{...m,thumb:true}),q=el('span','');i.alt='';q.append(el('b','',t.name),el('small','',say(Math.max(...t.moments.map(y=>y.at||0)))+'에 마지막으로 담았어'));x.append(i,q);return x}));b.append(sect('오랜만에 볼까?',w))}
 if(s.gone)b.append(el('p','rpNote','지금은 볼 수 없는 영상이 '+s.gone+'개 있어. 비공개로 바뀌었거나 지워진 거야. 속마음과 기록은 그대로 있어'));
 const box=el('div','rpLog'),ds=[...s.by].reverse();let shown=0;const more=button('jnMore','더 보기',()=>fill());
 function fill(){box.append(...ds.slice(shown,shown+20).map(([day,l])=>{const t=new Date(day+'T12:00').getTime(),no=days(s.first.at,t),w=el('section','rpDay'),h=el('div','rpDayTop'),row=el('div','rpPics'),said=l.filter(x=>x.m.memo),full=el('div','rpFull'),b2=button('rpOpen',said.length?'속마음 '+said.length+'개 펼치기':'자세히',()=>{const on=full.childElementCount;full.replaceChildren(...(on?[]:(said.length?said:l.slice(0,30)).map(x=>jrow(x))));b2.textContent=on?(said.length?'속마음 '+said.length+'개 펼치기':'자세히'):'접기';sheet9?.lay(true,w)});h.append(el('b','',say(t)),el('small','',(no===1?'처음 멈춘 날':no+'일째')+' · '+l.length+'개'),b2);row.append(...l.slice(0,24).map(x=>{const p=button('','',()=>go(x),x.m.memo||x.m.note||x.m.videoTitle||'순간'),i=LT.pic(el('img'),{...x.m,thumb:true});i.alt='';i.loading='lazy';p.append(i);if(mood(x.m)<5)p.style.setProperty('--c',tints[mood(x.m)]);return p}),...(l.length>24?[el('span','rpPlus','+'+(l.length-24))]:[]));w.append(h,row,full);return w}));shown+=20;more.hidden=shown>=ds.length}
 fill();while(shown<Math.min(ds.length,160))fill();b.append(box,more)
}
// ---------- 최애 비교 ----------
function versus(b,s,ps){
 const rest=ps.filter(p=>p[0]!==s.id);if(!rest.length){b.append(el('p','rpTell','비교하려면 좋아하는 것이 둘은 있어야 해. 순간에 누구인지, 무엇인지 적으면 여기에 나와'));return}
 if(!rest.some(p=>p[0]===other))other=rest[0][0];const o=sheet(other),pick=faces(rest,other,p=>{other=p;draw()}),duo=el('div','rpDuo'),m=Math.max(s.score,o.score),half=(x,c)=>{const w=el('div',c),[cv,g]=canvas('',240,220);Heart.draw(g,120,108,200,x.cols,m*1.04);w.append(cv,el('b','',x.name),el('strong','',x.score+'점'),el('small','',x.stage+' 단계'));return w};duo.append(half(s,'a'),el('i','rpX','vs'),half(o,'b'));
 const week=x=>x.list.filter(y=>Date.now()-y.at<7*DAY).length,a=week(s),c=week(o),win=s.score===o.score?'두 마음의 크기가 똑같아!':to9(s.score>o.score?s:o)+' 더 크게 빠졌네!',rows=el('div','rpTug'),tug=[['담은 순간',s.n,o.n,'개'],['최근 7일',a,c,'번'],['빠진 지',s.since,o.since,'일'],['고른 느낌',s.felt,o.felt,'번'],['적은 속마음',s.memos,o.memos,'개']].filter(r=>r[1]||r[2]),acts=el('div','rpActs rpMid');acts.append(button('yes','자랑하기',()=>void brag('versus',s,o,win,tug)));
 for(const [name,x,y,u] of tug){const r=el('div',''),t=el('span','rpRope'),i=el('i','a'),j=el('i','b');i.style.flex=x||.02;j.style.flex=y||.02;t.append(i,j);r.append(el('b',x>=y?'win':'',x+u),el('small','',name),el('b',y>=x?'win':'',y+u),t);rows.append(r)}
 const ka=topOf(s.feels),kc=topOf(o.feels),f=[];if(ka>=0&&kc>=0&&s.felt>2&&o.felt>2)f.push(sect(ka===kc?'둘 다 '+first(ka)+'에서 가장 많이 멈췄어':end(nm9(s),'은','는')+' '+first(ka)+', '+end(nm9(o),'은','는')+' '+first(kc),el('p','rpNote',s.name),strip(s.feels),el('p','rpNote',o.name),strip(o.feels)));
 b.append(el('p','rpNote',end(nm9(s),'과','와')+' 비교할 것'),pick,el('p','rpWin',win),duo,acts,rows,...f)
}
// ---------- 과목표: 내가 좋아하는 것 전부가 한 장에. 한 사람만 좋아하지 않아도 성적표가 생긴다 ----------
function subjects(b){
 const l=[...fields(),...people().filter(p=>p[1]>2)].slice(0,8).map(([id])=>sheet(id)).filter(Boolean);
 if(!l.length){b.append(el('p','rpTell','한 분야의 순간이 셋은 모여야 과목이 돼. 더 담으면 여기에 나와'));return}
 const box=el('div','rpSubs');box.append(...l.map(s=>{const x=button('rpSub','',()=>{who=s.id;tab='report';draw()}),h=el('span','rpLove'),n=grade(s.score),k=topOf(s.feels),t=el('span','');h.setAttribute('aria-label','다섯 가운데 '+n);for(let i=0;i<5;i++)h.append(el('i',i<n?'on':'','♥'));t.append(el('b','',s.name),el('small','',['순간 '+s.n,k>=0?first(k)+'이 가장 많음'.replace('이 가장',end(first(k),'이','가').slice(-1)+' 가장'):'',s.since+'일째'].filter(Boolean).join(' · ')));x.append(t,h);if(k>=0)x.style.setProperty('--c',tints[k]);return x}));
 const acts=el('div','rpActs');acts.append(button('yes','자랑하기',()=>void brag('subjects',l)));b.append(el('p','rpTell','내가 좋아하는 것이 과목이야. 누르면 그 과목의 성적표가 나와'),box,acts)
}

// ---------- 틀 ----------
const faces=(ps,on,f)=>{const w=el('div','rpFaces');w.append(...ps.slice(0,24).map(([p,n])=>{const g=lastOf(p),b=button('','',()=>f(p)),i=g?LT.pic(el('img'),{...g.m,thumb:true}):el('i','');if(g)i.alt='';b.append(i,el('b','',call(p)),el('small','',String(n)));b.setAttribute('aria-pressed',p===on);return b}));return w};
// 한 화면에 다 담고, 넘치면 다음 장으로 넘긴다. 스크롤은 없다(한 덩이가 화면보다 크면 그 장만 밀어 본다)
function pager(b,foot){
 const parts=()=>[...b.children].flatMap(x=>x.matches('.rpLog,.rpSubs')?[...x.children].map(y=>{y.dataset.from=x.className;return y}):[x]).filter(x=>!x.matches('.jnMore')),all=parts(),room=el('div','rpRoom'),dots=el('nav','mnDots'),prev=button('mnPrev','‹ 앞으로',()=>at9?go(at9-1,-1):d.close()),next=button('mnNext','다음 ›',()=>go(at9+1,1));let pages=[];b.replaceChildren(room);foot.replaceChildren(prev,dots,next);
 const go=(i,k=0)=>{at9=Math.max(0,Math.min(pages.length-1,i));pages.forEach((p,j)=>{p.hidden=j!==at9});room.scrollTop=0;if(k&&!calm())pages[at9].animate([{opacity:0,translate:k*30+'px 0'},{opacity:1,translate:'0 0'}],{duration:230,easing:'ease-out'});dots.replaceChildren(...(pages.length>1&&pages.length<13?pages.map((_,j)=>{const x=button('','',()=>go(j,j>at9?1:-1),(j+1)+'번째 장');x.setAttribute('aria-pressed',String(j===at9));return x}):pages.length>1?[el('b','rpCount',(at9+1)+' / '+pages.length)]:[]));next.style.visibility=at9<pages.length-1?'':'hidden';if(at9===0&&k)grow9?.()};
 const lay=(stay,spot,tight)=>{if(!tight)foot.hidden=true;const H=room.clientHeight;if(!H)return;const held=room.contains(document.activeElement)?document.activeElement:null;room.style.setProperty('--rh',H+'px');const one=el('div','rpPg');one.append(...all);room.replaceChildren(one);const L=all.map(x=>{const s=getComputedStyle(x);return[x,x.offsetHeight+Math.max(0,parseFloat(s.marginTop)||0)+Math.max(0,parseFloat(s.marginBottom)||0)]});pages=[];let cur=null,left=0;for(const [x,h] of L){if(!cur||h>left||x.matches('.rpTwo')){cur=el('div','rpPg');pages.push(cur);left=H}cur.append(x);left-=h}if(pages.length>1&&!tight){foot.hidden=false;return lay(stay,spot,true)}room.replaceChildren(...pages);const on=spot?pages.findIndex(p=>p.contains(spot)):-1;go(on>=0?on:stay?at9:0);if(held?.isConnected)held.focus({preventScroll:true})};
 sheet9={lay};requestAnimationFrame(()=>{if(sheet9?.lay===lay)lay()});return sheet9
}
addEventListener('resize',()=>{if(d.open&&sheet9&&d.querySelector('.rpRoom'))sheet9.lay(true)});
function draw(){
 ++run;grow9=null;const ps=isF(who)?fields():people(),s=sheet(who);if(!s)return;const head=el('header','rpHead'),seg=el('div','rpTabs'),b=el('div','jnBody rpBody');seg.append(...TABS.map(([k,t])=>{const x=button('',k==='versus'?words().versus[0]:t,()=>{tab=k;draw()});x.setAttribute('aria-pressed',k===tab);return x}));head.append(seg,button('mnX','✕',()=>d.close(),T('close')));
 const f=faces(ps.some(p=>p[0]===who)?ps:[[who,s.n],...ps],who,p=>{who=p;storeLocal('reportWho',p);draw()});({report,subjects,log,versus,taste:tasteMap})[tab](b,s,ps);const foot=el('footer','mnFoot rpFoot'),top=ps.length>1&&!['taste','subjects'].includes(tab)?[f]:[],x=d.querySelector('.rpFaces')?.scrollLeft||0;d.replaceChildren(head,...top,b,foot);{const o=seg.querySelector('[aria-pressed=true]');seg.scrollLeft=o.offsetLeft-seg.clientWidth/2}pager(b,foot);const now=top[0]?.querySelector('[aria-pressed=true]');if(now){const w=now.parentNode;w.scrollLeft=x;if(now.offsetLeft<w.scrollLeft||now.offsetLeft+now.offsetWidth>w.scrollLeft+w.clientWidth)w.scrollLeft=now.offsetLeft-20}
}
export function open(id='',t='report'){
 if(!Store.nick){LT.login('들어오면 내 성적표를 볼 수 있어요');return}const fs=fields(),ps=people().length?people():fs;if(id&&!data(id).list.length){LT.toast(end(call(id),'이','')+'의 순간이 아직 없어요');return}
 if(!id&&!ps.length){LT.toast('순간을 담고 누구인지 적으면 성적표가 생겨요');return}const was=readLocal('reportWho');who=id||(ps.some(p=>p[0]===was)?was:ps[0][0]);tab=TABS.some(x=>x[0]===t)?t:'report';LT.quiet?.();draw();show();d.querySelector('.rpTabs [aria-pressed=true]')?.focus({preventScroll:true})
}

export { sheet };
