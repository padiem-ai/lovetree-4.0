// 성적표의 셈(디자인 11판 report.js · realm.js · folks.js). 성적표 · 자랑 그림 · 취향 지도 · 내 프로필 · 한 줄 알림이 함께 쓴다. 쓸 때 받는다.
//   점수는 센 것만 더한다: 멈춘 순간 1점 · 고른 느낌 2점 · 남긴 속마음 3점. 점 하나가 하트의 점 하나라서, 하트의 크기가 곧 점수다.
//   짐작하는 말은 쓰지 않는다. 다른 러비의 것은 서버가 공개한 순간만 센 수이고, 내 순간의 수는 보내지 않는다.
//   글은 한국어뿐이다. 다른 말의 화면은 전의 기록 창(journey.js)을 그대로 쓴다.
import { split } from './limo-find.mjs';
import { ymd } from './story-weave.mjs';
import { fieldFits, fieldName } from './report-fields.js';
export { ymd };
const { el, button } = LT, { mood, tints, FEELS, ETC, zero, word } = Feel51, DAY = 864e5, GREY = '#cfc6b4';
export const top9 = Feel51.top, first = Feel51.first;

// ---------- 창 ----------
export const d = el('dialog'); d.id = 'journey';      // 처음 열 때 붙인다: 셈만 쓰는 화면에 빈 창을 두지 않는다
let home = null, wake = null;
d.addEventListener('close', () => { if (d.open) return; d.replaceChildren(); const h = home, w = wake; home = wake = null; if (h) Reach.back(h, true); w?.(); });
d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); addEventListener('popstate', () => { if (d.open) d.close(); });
export const show = () => { if (d.open) return; if (!d.isConnected) document.body.append(d); home = Reach.mark(() => document.querySelector('.jnAll,#spFun11 button') || document.getElementById('meGo')); wake = Limo51.hush(); d.showModal(); };

// ---------- 글과 날 ----------
const day0 = (t) => new Date(t).setHours(0, 0, 0, 0);
export const say = (t) => { const k = Math.round((day0(Date.now()) - day0(t)) / DAY), x = new Date(t); return k === 0 ? '오늘' : k === 1 ? '어제' : (x.getFullYear() === new Date().getFullYear() ? '' : x.getFullYear() + '년 ') + (x.getMonth() + 1) + '월 ' + x.getDate() + '일'; };
export const full = (id) => (/^f:/.test(id) ? fieldName(id.slice(2)) : People.name(id)), call = (id) => (/^f:/.test(id) ? full(id) : People.name(id).split(' ').at(-1));
export const end = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1) - 44032; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };
const hit = (id, x) => (/^f:/.test(id) ? fieldOf(x.m, x.t) === id.slice(2) : Folks.hit(id, x.who)), md = (t) => { const x = new Date(t); return (x.getMonth() + 1) + '.' + x.getDate(); }, line = (m) => String(m.memo || m.note || '').replace(/\s*\n\s*/g, ' ').trim();
// 담은 날: 적어 둔 날이 먼저, 없으면 담은 때
const atOf = (m, t) => Number(m.at) || Number(m.put) || Number(t.firstSavedAt) || Date.now();

// ---------- 내 순간 ----------
const own=()=>{const s=new Set();return Store.trees.flatMap(t=>t.moments.filter(m=>!m.out||m.memo).map(m=>({m,t,at:atOf(m,t),who:People.wide(m,t)}))).filter(x=>{const k=x.m.id+' '+x.m.start;return !s.has(k)&&s.add(k)}).sort((a,b)=>a.at-b.at)};
const people=()=>{const n=new Map();for(const x of own())for(const p of x.who)n.set(p,(n.get(p)||0)+1);return [...n].sort((a,b)=>b[1]-a[1])};
const feelsOf=l=>{const n=zero();for(const x of l){const k=mood(x.m);if(k<5)n[k]++}return n},topOf=n=>Math.max(...n)?n.indexOf(Math.max(...n)):-1;
function data(id,from=0){
  const list=own().filter(x=>x.at>=from&&hit(id,x)),feels=feelsOf(list),by=new Map();for(const x of list){const k=ymd(x.at);by.set(k,[...(by.get(k)||[]),x])}
  const first=list[0],last=list.at(-1),days=list.length?Math.round((new Date(ymd(last.at)+'T00:00')-new Date(ymd(first.at)+'T00:00'))/DAY)+1:0,peak=[...by].sort((a,b)=>b[1].length-a[1].length)[0],skip=full(id).toLowerCase().split(' '),wn=new Map();
  for(const x of list)for(const w of new Set(split(line(x.m)).words.map(a=>a.alt[0])))if(w.length>1&&!skip.some(s=>w.includes(s)))wn.set(w,(wn.get(w)||0)+1);
  return {id,list,feels,by,first,last,days,peak,videos:new Set(list.map(x=>x.m.id)).size,memos:list.filter(x=>x.m.memo).length,words:[...wn].filter(x=>x[1]>1).sort((a,b)=>b[1]-a[1]).slice(0,5)}
}
// 날마다 본 영상: 네모 하나가 순간 하나, 색은 느낌. 두 달이 넘으면 달마다
function chart(g){
  const w=el('div','jnChart'),month=g.days>62,cols=[];
  if(month){let x=new Date(new Date(g.first.at).getFullYear(),new Date(g.first.at).getMonth(),1);const e=g.last.at;while(x<=e){const k=ymd(x).slice(0,7);cols.push([(x.getMonth()+1)+'월',g.list.filter(i=>ymd(i.at).startsWith(k))]);x=new Date(x.getFullYear(),x.getMonth()+1,1)}}
  else for(let i=0;i<g.days;i++){const t=new Date(ymd(g.first.at)+'T12:00').getTime()+i*DAY;cols.push([md(t),g.by.get(ymd(t))||[]])}
  const most=Math.max(1,...cols.map(c=>c[1].length)),h=Math.max(5,Math.min(22,130/most));w.style.setProperty('--h',h+'px');const step=Math.ceil(cols.length*40/(Math.min(innerWidth,780)-50));
  w.append(...cols.map(([t,l],i)=>{const c=el('div','jnCol'+(l.length?'':' none')),s=el('span','');if(month||most>12){const n=feelsOf(l),rest=l.length-n.reduce((a,b)=>a+b,0);c.classList.add('tower');s.style.height=(l.length?Math.max(8,l.length/most*130):0)+'px';s.append(...[...n.map((v,k)=>[v,tints[k]]),[rest,'']].filter(x=>x[0]).map(([v,cl])=>{const b=el('i','');b.style.cssText='flex:'+v+(cl?';background:'+cl:'');return b}))}else s.append(...l.map(x=>{const b=el('i','');b.style.background=mood(x.m)<5?tints[mood(x.m)]:'';return b}));c.append(el('em','',l.length?String(l.length):''),s,el('small','',i%step?'':t));c.title=t+' · '+l.length+'개';return c}));return w
}

const go=x=>{d.close();if(innerWidth<761&&Ask51.on)Ask51.close();LT.go('/tree?t='+x.t.key,{at:x.m.momentKey,play:true})};
const jrow=(x,sub='')=>{const b=button('jnRow','',()=>go(x)),i=LT.pic(el('img'),{...x.m,thumb:true}),t=el('span','');i.alt='';t.append(el('b','',line(x.m)||x.m.videoTitle||T('moments')));const k=mood(x.m),s=el('small','',[k<5?word(x.m)||first(k):'',sub].filter(Boolean).join(' · '));if(k<5)s.style.setProperty('--c',tints[k]);t.append(s);b.append(i,t);return b};

const lastOf=p=>own().filter(x=>hit(p,x)).at(-1);
// ---------- 분야: 최애가 사람이 아니어도 된다 ----------
const SET={sport:['sport'],like:['beauty','food','nature','asmr','anime','game','travel','tech','hobby'],learn:['study','money']},ORDER=['kpop','sport','beauty','food','study','money','game','travel','tech','anime','nature','asmr','hobby','drama','react','music','fun'];
const kind=f=>Object.keys(SET).find(k=>SET[k].includes(f))||'star',isF=id=>/^f:/.test(id),kids=new Set(Folks.groups.flatMap(g=>[g.id,...g.kids])),fieldOf=(m,t)=>People.wide(m,t).some(p=>kids.has(p))?'kpop':ORDER.find(f=>fieldFits(f,m,t))||'';
const WORDS={
 star:{versus:['최애 비교','둘 중 누구에게 더?'],pitch:['최애 발표회','눌러 넘기며 소개해요'],pair:['최애 조합','둘이 함께 나온 순간만 골라 엮어요'],folk:'내가 빠진 사람'},
 sport:{versus:['최애 비교','둘 중 어디에 더?'],pitch:['최애 발표회','우리 팀을 소개해요'],pair:['최애 조합','함께 나온 장면만 골라 엮어요'],folk:'내가 빠진 것'},
 like:{versus:['최애 비교','둘 중 무엇에 더?'],pitch:['최애 발표회','내 추천템을 소개해요'],pair:['최애 조합','함께 나온 것만 골라 엮어요'],folk:'내가 빠진 것'},
 learn:{versus:['둘 비교','둘 중 무엇에 더?'],pitch:['내 발표','배운 것을 넘기며 말해요'],pair:['함께 보기','두 가지가 함께 나온 것만 엮어요'],folk:'내 관심사'}};
let seen=null,sum=null;
// 분야마다 담은 순간 수
function count(){const l=own();if(seen===Store.trees&&sum?.n===l.length)return sum.m;const m=new Map();for(const x of l){const f=fieldOf(x.m,x.t);if(f)m.set(f,(m.get(f)||0)+1)}seen=Store.trees;sum={n:l.length,m};return m}
const fields=(least=3)=>[...count()].filter(x=>x[1]>=least).sort((a,b)=>b[1]-a[1]).map(([f,n])=>['f:'+f,n]);
function main(){const n={star:0,sport:0,like:0,learn:0};for(const [f,c] of count())n[kind(f)]+=c;const [k,c]=Object.entries(n).sort((a,b)=>b[1]-a[1])[0];return c>4&&k!=='star'&&c>n.star?k:'star'}
const words=()=>WORDS[Lang.now==='ko'||!Lang.now?main():'star'];
// 이 성적표는 어느 분야인가: 분야 성적표면 그 분야, 사람이면 그 사람의 순간이 가장 많은 분야
function fieldFor(s){if(isF(s.id))return s.id.slice(2);const n=new Map();for(const x of s.list){const f=fieldOf(x.m,x.t);if(f)n.set(f,(n.get(f)||0)+1)}return [...n].sort((a,b)=>b[1]-a[1])[0]?.[0]||'kpop'}
// 사람이 아닌 것: 분야 이름, 그리고 내가 직접 적은 이름 가운데 물건 · 과목
const thing=s=>isF(s.id)||/^u:/.test(s.id)&&['like','learn'].includes(kind(fieldFor(s)));
const nm9=s=>thing(s)?s.name:end(s.name,'이',''),to9=s=>thing(s)?s.name+'에':end(s.name,'이에게','에게');
function head9(s,span='all'){
 const study=kind(fieldFor(s))==='learn',y=new Date().getFullYear();
 if(span==='today')return study?'오늘 '+s.name+' '+s.n+'개 담았어요':'오늘, '+to9(s)+' '+s.n+'번 멈췄어요';
 if(span==='year')return study?y+'년, '+s.name+' '+s.active+'일을 이어 왔어요':y+'년, '+to9(s)+' '+s.n+'번 멈췄어요';
 return study?s.name+' '+s.since+'일째 이어 가는 중':to9(s)+' 빠진 지 '+s.since+'일째'
}
const said=(s,r,title=false)=>s.list.filter(x=>r.test([x.m.memo,x.m.note,title?x.m.videoTitle:''].join(' '))).length;
// 세 칸. 마지막 칸은 센 것이 있을 때만 그 분야의 말로, 없으면 고른 느낌
async function cells(s){
 const f=fieldFor(s),a=['담은 순간',s.n],b=['적은 속마음',s.memos],c=['고른 느낌',s.felt];if(kind(f)==='learn')return [['담은 순간',s.n],['이어 온 날',s.active],['배운 한 줄',s.memos]];
 let last=null;
 if(f==='kpop'){try{const d=await nearData(),name=full(s.id),n=d.tickets.filter(t=>(t.stub?.last||t.stub?.at||0)>=(s.from||0)&&(isF(s.id)||name.includes(t.who)||t.who.includes(name))).length;last=['끊은 티켓',n]}catch{}}
 else if(f==='sport')last=['역전 순간',said(s,/역전|끝내기|버저비터|극장골|결승골|buzzer|comeback/i,true)];
 else if(f==='food')last=['먹어 봤어요',said(s,/먹어 ?봤|가 ?봤|만들어 ?봤|끓여 ?봤|구워 ?봤/)];
 else if(f==='beauty')last=['따라 해 봤어요',said(s,/(따라|해|발라|써|입어) ?봤|따라 ?해/)];
 else if(f==='travel')last=['가 봤어요',said(s,/가 ?봤|다녀왔/)];
 else if(['hobby','game','tech'].includes(f))last=['해 봤어요',said(s,/(해|만들어|써) ?봤/)];
 return [a,b,last&&last[1]?last:c]
}
const hearts=s=>Math.max(1,Math.round(s.marksOf.reduce((a,x)=>a+x[1],0)/s.marksOf.length)),line9=n=>'♥'.repeat(n)+'♡'.repeat(5-n);
// 과목의 하트: 점수로. 새싹 하나 · 잎 둘 · 꽃 셋 · 열매 넷 · 숲 다섯
const grade=score=>[1,30,90,300,900].filter(k=>score>=k).length;
// ---------- 하트 ----------
const Heart=(()=>{
// 하트 곡선을 각도마다의 길이로 바꿔 둔다. 점은 가운데부터 채워지므로 몇 개를 넣어도 늘 하트 모양이다
const R=new Float32Array(720);for(let k=0;k<7200;k++){const t=k/7200*Math.PI*2,x=16*Math.sin(t)**3,y=-(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t)),a=(Math.atan2(y,x)/(Math.PI*2)*720+720)%720|0;R[a]=Math.max(R[a],Math.hypot(x,y))}for(let i=0;i<720;i++)if(!R[i])R[i]=R[(i+719)%720];
const level=(x,y)=>Math.hypot(x,y)/R[(Math.atan2(y,x)/(Math.PI*2)*720+720)%720|0],kept=new Map();
// m 점이 꽉 찬 하트 하나가 되는 자리들(가로 ±16)
function spots(m){m=Math.max(12,Math.round(m));if(kept.has(m))return kept.get(m);const a=Math.sqrt(565.5*2/(Math.sqrt(3)*m)),h=a*Math.sqrt(3)/2,l=[];for(let r=0,y=-20;y<20;y+=h,r++)for(let x=-19+(r%2)*a/2;x<19;x+=a){const s=level(x,y);if(s<1.6)l.push([x,y,s])}l.sort((p,q)=>p[2]-q[2]);const o={a,l};if(kept.size>12)kept.clear();kept.set(m,o);return o}
const line=(g,k)=>{g.beginPath();for(let i=0;i<=120;i++){const t=i/120*Math.PI*2,x=16*Math.sin(t)**3*k,y=-(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))*k;i?g.lineTo(x,y):g.moveTo(x,y)}g.closePath()};
// cols: 점마다의 색, full: 꽉 찼을 때의 점수, n: 지금 몇 점까지 보일지, rim: 테두리 색
function draw(g,cx,cy,size,cols,full,{n=cols.length,rim='',soft=''}={}){const u=size/34,{a,l}=spots(full),r=a*.43;g.save();g.translate(cx,cy+size*.045);g.scale(u,u);if(soft||rim){line(g,1.06);if(soft){g.fillStyle=soft;g.fill()}if(rim){g.strokeStyle=rim;g.lineWidth=2/u;g.setLineDash([5/u,6/u]);g.stroke();g.setLineDash([])}}const top=Math.min(n,cols.length,l.length);for(let i=0;i<top;i++){const age=n-i,p=l[i],k=age<9?Math.max(0,Math.sin(Math.min(1,age/9)*Math.PI*.62)*1.12):1;g.fillStyle=cols[i];g.beginPath();g.arc(p[0],p[1],r*k,0,7);g.fill()}g.restore()}
return {draw}
})();
// ---------- 점수 ----------
const LV=[[0,'씨앗'],[30,'새싹'],[100,'잎'],[300,'꽃'],[800,'열매'],[2000,'숲'],[5000,'큰 숲'],[12000,'온 산'],[30000,'우주']],TABS=[['report','성적표'],['subjects','과목표'],['log','기록'],['versus','최애 비교'],['taste','취향 지도']];
const days=(a,b)=>Math.round((new Date(ymd(b)+'T12:00')-new Date(ymd(a)+'T12:00'))/DAY)+1,calm=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
// ---------- 셈 ----------
const worth=m=>1+(mood(m)<5?2:0)+(m.memo?3:0);
function sheet(id,from=0){
 const g=data(id,from);if(!g.list.length)return null;const felt=g.list.filter(x=>mood(x.m)<5).length,memos=g.memos,n=g.list.length,score=g.list.reduce((a,x)=>a+worth(x.m),0),since=days(g.first.at,Date.now()),i=LV.findLastIndex(l=>score>=l[0]),next=LV[i+1]||[score*2,'더 큰 우주'],cols=[],marks=[];
 for(const x of g.list){const k=mood(x.m),c=k<5?tints[k]:GREY;for(let j=worth(x.m);j;j--)cols.push(c);marks.push([cols.length,x.at])}
 const active=g.by.size,best=g.peak[1].length,top=top9(g.list.map(x=>x.m)),kinds=Math.min(5,new Set(g.list.filter(x=>mood(x.m)<5).map(x=>word(x.m)||mood(x.m))).size),step=(v,l)=>l.filter(k=>v>=k).length;
 return {...g,n,from,gone:g.list.filter(x=>x.m.out).length,bulk:n>30&&best/n>.5,felt,memos,score,since,stage:LV[i][1],next,cols,marks,active,best,kinds,top,name:call(id),
  marksOf:[['꾸준함',Math.max(1,Math.min(5,Math.ceil(active/since*5))),since>1?since+'일 가운데 '+active+'일 담았어':'오늘 처음 담았어'],['몰입',step(best,[1,3,6,12,25]),best>1?'하루에 '+best+'개를 담은 날이 있어':'하루에 하나씩 담았어'],['감정',kinds,kinds?(kinds>4?'다섯 가지가 넘는':kinds+'가지')+' 마음을 느꼈어':'아직 느낌을 안 골랐어'],['표현',step(memos/n,[.001,.05,.15,.3,.5]),memos?'순간 '+n+'개 가운데 '+memos+'개에 속마음을 남겼어':'아직 속마음을 안 남겼어']]}
}

// 쌓인 점수의 길
function hill(s,pt='점',now='오늘',at=say){
 if(s.since<3||s.active<2)return null;const W=460,H=170,pts=[],sum=new Map();for(const x of s.list){const k=days(s.first.at,x.at)-1;sum.set(k,(sum.get(k)||0)+worth(x.m))}let v=0;for(let i=0;i<s.since;i++){v+=sum.get(i)||0;pts.push(v)}
 const X=i=>14+i/(s.since-1)*(W-28),Y=q=>H-26-q/s.score*(H-62),ns='http://www.w3.org/2000/svg',v2=document.createElementNS(ns,'svg'),path=pts.map((q,i)=>(i?'L':'M')+X(i).toFixed(1)+' '+Y(q).toFixed(1)).join(''),big=[...sum].sort((a,b)=>b[1]-a[1])[0],mid=big[0]>0&&big[0]<s.since-1&&X(big[0])>90&&X(big[0])<W-150?big[0]:-1;
 v2.setAttribute('viewBox','0 0 '+W+' '+H);v2.setAttribute('class','rpHill');v2.setAttribute('role','img');v2.setAttribute('aria-label','처음 0점에서 오늘 '+s.score+'점까지');
 v2.innerHTML='<path class="a" d="'+path+'L'+X(s.since-1)+' '+(H-26)+'L'+X(0)+' '+(H-26)+'Z"/><path class="l" pathLength="1" d="'+path+'"/><circle cx="'+X(s.since-1)+'" cy="'+Y(s.score)+'" r="7"/><text class="v" x="'+(X(s.since-1)-2)+'" y="'+(Y(s.score)-15)+'" text-anchor="end">'+s.score+pt+'</text><text x="'+X(0)+'" y="'+(H-6)+'">'+at(s.first.at)+'</text><text x="'+X(s.since-1)+'" y="'+(H-6)+'" text-anchor="end">'+now+'</text>'+(mid>0?'<text x="'+X(mid)+'" y="'+(H-6)+'" text-anchor="middle">'+at(s.first.at+mid*DAY)+' +'+big[1]+pt+'</text>':'');return v2
}

// ---------- 다른 러비: 서버가 공개한 순간만 센 수 ----------
export const rivals = (id) => (isF(id) || Folks.only(id) ? Promise.resolve(null) : Pool.fans(id));
// 자랑 그림에 넣을 순위. 셋이 넘게 모였을 때만
const ranks = new Map();
export async function rank(id, n) { if (!ranks.has(id)) ranks.set(id, rivals(id).catch(() => null)); const r = await ranks.get(id), l = r?.rows?.n; return l && l.length > 1 ? { at: l.filter((x) => x > n).length + 1, of: l.length + 1 } : null; }
// 한 달 넘게 안 연 트리
export function oldTrees() {
  const seen = new Map(Recent.list().map((r) => [r.k, r.when || 0])), old = Date.now() - 30 * DAY;
  return Store.trees.filter((t) => t.key && t.moments.some((m) => !m.out) && Math.max(...t.moments.map((m) => atOf(m, t))) < old && (seen.get('t=' + t.key) || 0) < old).map((t) => ({ t, m: t.moments.find((m) => !m.out) })).sort((a, b) => (seen.get('t=' + a.t.key) || 0) - (seen.get('t=' + b.t.key) || 0)).slice(0, 8);
}
const nearData = async () => (await import('/v51/nearlog.js')).data();
export { own, people, data, chart, go, jrow, topOf, lastOf, days, calm, worth, sheet, hill, Heart, LV, TABS, fields, fieldOf, fieldFor, kind, isF, words, main, nm9, to9, head9, cells, hearts, line9, grade };
