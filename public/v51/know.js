'use strict';
// 누구야 · 뭐야: 미리 모아 둔 자료(know/ 폴더)로만 바로 답한다. 밖에 묻지 않고, 없으면 없다고 말한다. 처음 물을 때 받는다.
//   자주 묻는 말은 갈래로 나누어 가진 자료로 답한다(영상 · 노래 · 사람). 새 물음을 AI 에 묻는 길과 러비들이 멈춘 초는 아직 없다.
//   어디에서 왔는지 늘 적는다. 영상 위에는 얹지 않는다.
window.Know=(()=>{
 const WIKI='https://ko.wikipedia.org/',flat=s=>String(s||'').replace(/\s+/g,'').toLowerCase(),bare=t=>String(t).replace(/\s*\([^)]*\)$/,'');
 const el=(t,c,s)=>{const x=document.createElement(t);if(c)x.className=c;if(s)x.textContent=s;return x};
 let book=null;const box={},load=u=>fetch(u).then(r=>r.ok?r.json():null).catch(()=>null);
 const who=()=>book||(book=load('/v51/know/who.json').then(j=>{if(!j)book=null;return j||{}}));
 const shard=id=>{let n=0;for(const c of id)n=(n*31+c.charCodeAt(0))%64;return n};
 // 영상 하나: {s 설명, t 유튜브 제목, c 올린 곳, w [나오는 사람]}
 async function video(id){if(!/^[\w-]{11}$/.test(id||''))return null;const k=shard(id);box[k]||(box[k]=load('/v51/know/v'+k+'.json').then(j=>{if(!j)delete box[k];return j||{}}));return (await box[k])[id]||null}
 // 사람 하나. team 이 있으면 그 팀의 그 사람만. 팀이 없으면 한 사람뿐일 때만(동명이인을 섞지 않는다)
 async function person(name,team){const b=await who(),n=flat(name),t=flat(team),A=b.alias||{},P=b.p||{},key=A[t+'|'+n]||A[(t&&t!==n?t:'')+'|'+n]||(t&&t!==n?'':A['|'+n]);return key?{key,...P[key]}:null}
 async function find(name,team){const a=await person(name,team);return a?.s?{...a,from:a.from||'us'}:null}
 // 백과로 가는 길. 문서 이름을 알면 그 문서로, 모르면 찾기 화면으로 간다. 동명이인이 많아 팀 이름과 함께 찾는다
 const wikis=(name,team,sport,w)=>{const q=(team&&team!==name&&!sport?team+' ':'')+name;return [['위키백과',WIKI+(w?'wiki/'+encodeURIComponent(w.replace(/ /g,'_')):'w/index.php?search='+encodeURIComponent(q))],['나무위키','https://namu.wiki/Search?q='+encodeURIComponent(q)]]};
 const SRC={us:'러브트리가 모아 둔 정보예요',web:'기사와 백과에서 찾아 쓴 소개예요. 날짜는 자료마다 조금 다를 수 있어요',wiki:'출처: 위키백과 글을 줄였어요 (CC BY-SA 4.0). 최근 소식은 늦을 수 있어요'};
 const link=(t,u)=>{const a=el('a','knL',t);a.target='_blank';a.rel='noopener noreferrer';a.href=u;return a},tube=q=>'https://www.youtube.com/results?search_query='+encodeURIComponent(q);
 // 봇과 주고받는 말: 내 물음은 오른쪽, 봇의 답은 얼굴 옆 말풍선에
 //   o = {id, t 초, name 못 찾을 때 물어볼 말, who:[{n,team,sport}], first:이름}. 답은 {text, src, acts:[[글,주소|함수]]}
 // 꽂힌 곳 줄: 초를 누르면 그 장면으로, + 를 누르면 그 말과 함께 내 트리에
 const spotList=(l,o)=>{const u=el('div','knSpots'),f=o.f||{};for(const s of l){const r=el('div','knSpot'),g=el('button','go',mmss(s.t)),t=el('span','',s.own);g.type='button';g.ariaLabel=mmss(s.t)+' 장면 보기';g.onclick=()=>f.go?f.go(s.t):window.open('https://www.youtube.com/watch?v='+o.id+'&t='+Math.floor(s.t)+'s','_blank','noopener');r.append(g,t);if(f.keep){const k=el('button','keep','+');k.type='button';k.ariaLabel=mmss(s.t)+' 장면 담기';k.title='담기';k.onclick=async()=>{k.disabled=true;const ok=await f.keep(s.t).catch(()=>false);k.textContent=ok?'✓':'+';k.disabled=!!ok;k.ariaLabel=ok?'담았어요':'다시 담기'};r.append(k)}u.append(r)}return u};
 const still=matchMedia('(prefers-reduced-motion: reduce)').matches,nap=ms=>new Promise(r=>setTimeout(r,ms)),iga=n=>{const c=n.charCodeAt(n.length-1)-44032;return n+(c>=0&&c<11172&&c%28?'이':'')};
 // 같은 장면을 다른 자리에서 이어 볼 때: 앞에서 한 말을 되풀이하지 않고, 이 자리에서 볼 것과 새로 나온 사람만 이어서 말한다
 let last9={g:'',who:new Set()};
 async function what(o){
  const si=o.f?.key&&!o.f.sport?(await song9())[o.f.key]:null;if(si&&o.q9===si.q)return {text:songSay(si),src:SRC.web,links:[['유튜브에서 보기','https://www.youtube.com/watch?v='+o.id]]};      // 노래 물음에는 노래 이야기로
  const v=await video(o.id),more9=!!(o.follow&&(v?.b||v?.v)&&v.g&&v.g===last9.g);if(!o.follow||v?.g!==last9.g)last9={g:v?.g||'',who:new Set()};let text=more9?(v.b||v.v):v?.a||v?.s||'이 영상의 설명은 아직 없어요.';
  const l=[...(o.who||[])];for(const [n,team,sport] of v?.w||[])if(!l.some(x=>flat(x.n)===flat(n)))l.push({n,team,sport:!!sport});
  const me9=v?.p?l.findIndex(x=>flat(x.n)===flat(v.p)||flat(v.p).startsWith(flat(x.n))||flat(v.p).endsWith(flat(x.n))):-1;if(me9>0)l.unshift(...l.splice(me9,1));else if(v?.p&&me9<0)l.unshift({n:v.p,team:'',sport:true});const only9=!!v?.a&&l.length>0;      // 지금 보는 눈의 사람 하나만 소개한다
  // all: 누구인지까지 한 번에. 모아 둔 사람만, 지금 보는 사람부터 셋
  const told=[];if(o.all)for(const x of l){if(told.length>(only9?0:2))break;if(more9&&last9.who.has(x.n))continue;if(told.length&&l.some(z=>told.includes(z.n)&&z.team===x.n)){told.push(x.n);continue}const a=await person(x.n,x.team);if(!a?.s)continue;told.push(x.n);text+='\n**'+(a.n||x.n)+'**'+(a.y?' · '+a.y:'')+'\n'+a.s}
  for(const n of told)last9.who.add(n);const f9=told.length&&l.find(x=>x.n===told[0]);const more=f9?wikis(bare(f9.n),f9.team||'',!!f9.sport,(await person(f9.n,f9.team))?.w||''):null;
  return {told,more,text,src:[v?.c&&'올린 곳: '+v.c,v?.t&&'원래 제목: '+v.t].filter(Boolean).join('\n'),who:l,links:o.id&&!/^tt/.test(o.id)?[['유튜브에서 보기','https://www.youtube.com/watch?v='+o.id+(o.t?'&t='+Math.floor(o.t)+'s':'')]]:[]}}
 async function whoIs(x){const r=await find(x.n,x.team),nm=bare(r?.n||x.n),q=(x.team&&x.team!==x.n&&!x.sport&&!flat(nm).startsWith(flat(x.team))?x.team+' ':'')+nm,wk=wikis(bare(x.n),x.team||'',!!x.sport,r?.w||'');
  return {text:r?.s?'**'+(r.n||x.n)+'**'+(r.y?' · '+r.y:'')+'\n'+r.s:iga(x.n)+' 누군지는 아직 못 찾았어요.',src:r?.s?SRC[r.from]||SRC.us:'',links:[...wk,['유튜브에서 더',tube(q)]]}}
 // 자주 묻는 말: 갈래마다 가진 자료로 바로 답한다. 자료가 없으면 null.
 //   o.f = {key,song,where,day,by,len,seats,sport,scene,more:[[글,주소]],go(노래 초),keep(노래 초)}
 const mmss=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
 const KIND=[
  ['no',/사귀|열애|여친|남친|여자 ?친구|남자 ?친구|이혼|결혼|집 ?주소|어디 ?살|전화 ?번호|연락처|몸무게|성형/],
  ['words',/가사|번역|해석|무슨 ?말|뭐라(고|는)|무슨 ?뜻|자막/],
  ['hook',/꽂|하이라이트|명장면|킬링|(어디|언제|몇 ?초|몇 ?분|어느 ?부분).{0,10}(좋|재밌|재미|볼 ?만|멋|웃|반하|심쿵|숨|최고|유명|봐야|보면)|(제일|가장).{0,8}(좋|재밌|재미|멋|웃|유명|볼 ?만)/],
  ['len',/몇 ?분(짜리|이야|이에요|이나|\?|$)|길이|얼마나 ?(길|걸)/],
  ['more',/비슷|또 ?(있|없|보)|다른 ?(영상|거|것|무대|직캠|경기|장면)|더 ?(있|없|보여|볼)/],
  ['dance',/안무 ?이름|(무슨|이) ?춤|춤 ?(이름|제목)|챌린지|포인트 ?안무/],
  ['song',/(무슨|이|뭔) ?(노래|곡)|(노래|곡) ?(제목|이름)|제목이? ?뭐/],
  ['by',/누가 ?(찍|올)|어디(서|에) ?(올|찍)|올린|채널|출처|유튜브/],
  ['when',/언제|며칠|몇 ?년|날짜|어디서|어디야|어디에요|어디예요|장소|무슨 ?방송|어느 ?(방송|공연장|나라)/],
  ['cast',/누가 ?(나와|나오|있)|누구 ?누구|몇 ?명|멤버/],
  ['what',/^(이거|이 ?영상|이 ?장면|이게|여기)?\s*(은|는|이|가)?\s*(뭐|무슨|어떤)|설명|왜 ?유명|왜 ?난리|뭔데|무슨 ?(장면|상황|영상|일)/]];
 const sort9=q=>{for(const [k,r] of KIND)if(r.test(q))return k;return ''};
 let songs=null;const song9=()=>songs||(songs=load('/v51/know/song.json').then(j=>j||{})),songSay=x=>[x.s,x.w,x.y&&(x.b?x.y+'에 나온 노래예요. 실린 앨범은 '+x.b+'.':x.y+'에 나온 노래예요.')].filter(Boolean).join('\n');
 // 어디가 좋은지 말할 거리가 있는가. 없으면 그 물음을 권하지 않는다
 const spot9=async o=>!!o.f&&(o.f.scene!=null||!o.f.sport&&!!(await song9())[o.f.key]?.w||!!(await stops(o)).length);
 // 러비들이 멈춘 초: 같은 공연을 찍은 영상들에서 많이 멈춘 자리 셋. 몇 초인지와 몇 명인지만 온다. 서버가 없거나 답이 없으면 빈 채로 둔다
 const stopped=new Map();function stops(o){const q=(o.f?.own?.length?o.f.own:[[o.id,0]]).slice(0,60).map(([v,gap])=>v+':'+Math.round(gap*1000)/1000).join();if(!stopped.has(q)){const p=fetch('/api/v5/stops?videos='+encodeURIComponent(q),{credentials:'same-origin'}).then(r=>r.ok&&(r.headers.get('content-type')||'').includes('json')?r.json():null).then(v=>v?.on===true&&Array.isArray(v.spots)?v.spots:[]).catch(()=>[]);stopped.set(q,p);setTimeout(()=>stopped.delete(q),60000)}return stopped.get(q)}
 async function ready(kind,o){const f=o.f||{},v=await video(o.id),yt=t=>'https://www.youtube.com/watch?v='+o.id+(t?'&t='+Math.max(0,Math.floor(t))+'s':''),day=f.day&&!f.sport?f.day.replace(/^(\d+)\.0?(\d+)\.0?(\d+)$/,'$1년 $2월 $3일'):'';
  if(kind==='no')return {text:'사생활은 찾아 주지 않아요. 무대와 장면 이야기를 물어봐 주세요.',links:[]};
  if(kind==='words')return {text:'가사와 말은 여기에 옮겨 적지 않아요. 유튜브에서 열면 자막(CC)을 켜고 우리말로 바꿔 볼 수 있는 영상이 많아요.',links:[['유튜브에서 자막으로 보기',yt(0)]]};
  if(kind==='hook'){const [l,sg]=await Promise.all([stops(o),song9()]),w=f.key&&!f.sport?sg[f.key]?.w||'':'',spots=[...(f.scene!=null?[{t:f.scene,own:'이 장면이 시작되는 곳'}]:[]),...l.map(x=>({t:Math.max(0,x.at),own:x.n+'명이 멈췄어요'}))];if(l.length)return {text:'러비들이 멈춘 곳이에요. 누르면 그 장면으로 가요.',spots,links:[]};return spots.length||w?{text:[w,spots.length&&'여기부터 보면 돼요.'].filter(Boolean).join('\n'),spots,links:[]}:null}
  if(kind==='len')return f.len?{text:(m=>(m>59?Math.floor(m/60)+'분 ':'')+(m%60?m%60+'초':''))(Math.round(f.len)).trim()+'짜리 영상이에요.',links:[]}:null;
  if(kind==='more')return f.more?.length?{text:'이어서 볼 만한 것이에요.',links:f.more}:null;
  const si=f.key&&!f.sport?(await song9())[f.key]:null;
  if(kind==='song')return f.song&&!f.sport?{text:'노래는 **'+f.song+'**'+(si?'\n'+songSay(si):f.who?'\n'+f.who+'의 무대예요.':''),src:si?SRC.web:'',links:[]}:null;
  if(kind==='dance')return si?.d?{text:'이 노래의 춤은 **'+si.d+'**'+((si.d.charCodeAt(si.d.length-1)-44032)%28%8?'으로':'로')+' 불려요.'+(si.w?'\n'+si.w:''),src:SRC.web,links:[]}:si?.w?{text:si.w,src:SRC.web,links:[]}:null;
  if(kind==='by'){const c=v?.c||f.by;return c?{text:'유튜브 채널 **'+c+'**에서 올린 영상이에요.',links:[['유튜브에서 보기',yt(0)]]}:null}
  if(kind==='when')return day||f.where&&!f.sport?{text:[day&&day+'에 한 무대예요.',f.where&&'곳: '+f.where,si?.y&&'노래는 '+si.y+'에 나왔어요.'].filter(Boolean).join('\n'),links:[]}:null;
  if(kind==='cast'){const n=[...new Set([...(f.seats||[]),...(v?.w||[]).map(x=>x[0])])].filter(x=>!/^전체|방송|무대/.test(x));return n.length?{text:f.sport?n.join(', ')+'. 이 장면에 나와요.':'한 사람씩 따로 볼 수 있어요: '+n.join(', ')+' ('+n.length+'명)',links:[]}:null}
  return null}
 const none=()=>({text:'이 물음의 답은 아직 없어요.',links:[]});
 let turn=0;function panel(host,o){
  const w=el('div','know'),log=el('div','knLog'),form=el('form','knForm'),inp=el('input',''),go=el('button','','↑');w.append(log,form);form.append(inp,go);go.type='submit';go.ariaLabel='보내기';inp.type='text';inp.maxLength=60;inp.placeholder=inp.ariaLabel='무엇이든 물어보세요';inp.autocomplete='off';host.replaceChildren(w);log.setAttribute('aria-live','polite');
  const people=[...(o.who||[])],asked=new Set(),low=()=>{for(let p=w.parentElement,k=0;p&&k<5;p=p.parentElement,k++)if(p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(getComputedStyle(p).overflowY)){p.scrollTop=p.scrollHeight;break}window.dispatchEvent(new Event('resize'))};
  const fill=(node,t)=>{node.replaceChildren();for(const raw of t.split('\n')){const p=el('p','');for(const x of raw.split(/(\*\*[^*]+\*\*)/))p.append(/^\*\*/.test(x)&&x.length>4?el('b','',x.slice(2,-2)):x);node.append(p)}};
  async function say(q,job){const my=++turn;log.querySelectorAll('.knAsk').forEach(x=>x.remove());log.append(el('p','knMe',q));
   const row=el('div','knBot'),face=el('img',''),box9=el('div',''),name=el('small','knName','레미 · AI'),b=el('div','knSay wait'),src=el('small','knS'),f=el('div','knF');face.src='/v5/lemon/wave.png';face.alt='';b.append(el('i',''),el('i',''),el('i',''));box9.append(name,b,src,f);row.append(face,box9);log.append(row);low();
   const [r]=await Promise.all([job(),nap(still||o.all&&my===1?0:420)]);if(!w.isConnected)return;b.classList.remove('wait');
   if(!still&&!(o.all&&my===1)){const n=Math.max(2,Math.ceil(r.text.length/34));for(let i=n;i<r.text.length;i+=n){fill(b,r.text.slice(0,i).replace(/\*\*[^*]*$/,x=>x.slice(2)));if(my===turn)low();await nap(22);if(!w.isConnected)return}}
   fill(b,r.text);if(r.spots?.length)src.before(spotList(r.spots,o));src.textContent=r.src||'';for(const [t,u] of r.links||[])f.append(link(t,u));for(const [t,u] of r.more||[])f.append(link(t,u));for(const n of r.told||[])asked.add(n);for(const x of r.who||[])if(!people.some(p=>flat(p.n)===flat(x.n)))people.push(x);
   const spot=!asked.has('hook9')&&await spot9(o),left=people.filter(x=>!asked.has(x.n)).slice(0,o.f?4:6),more9=!!o.f?.more?.length&&!asked.has('more9');if(my!==turn||!w.isConnected)return;if(left.length||o.id&&!asked.has('')||spot||more9){const a=el('div','knAsk');if(o.id&&!asked.has('')){const c=el('button','','이거 뭐야?');c.type='button';c.onclick=askWhat;a.append(c)}if(spot){const c=el('button','','어디가 제일 좋아?');c.type='button';c.onclick=()=>askKind('hook','어디가 제일 좋아?');a.append(c)}if(more9){const c=el('button','','비슷한 거 더 있어?');c.type='button';c.onclick=()=>askKind('more','비슷한 거 더 있어?');a.append(c)}for(const x of left){const c=el('button','',iga(x.n)+' 누구야?');c.type='button';c.onclick=()=>askWho(x);a.append(c)}if(a.childElementCount)log.append(a)}low()}
  const askWhat=()=>{asked.add('');const q9=o.q||'이거 뭐야?';o.q='';o.q9=q9;return say(q9,()=>what(o))},askKind=(k,q)=>{asked.add(k+'9');return say(q,async()=>await ready(k,o)||none())},askWho=x=>{asked.add(x.n);return say(iga(x.n)+' 누구야?',()=>whoIs(x))};
  form.onsubmit=async e=>{e.preventDefault();const q=inp.value.trim();if(!q)return;inp.value='';const kd=o.id?sort9(q):'';if(kd==='what'){o.q=q;return askWhat()}if(kd)return askKind(kd,q);
   let n=q.replace(/\s*(누구|누군지|뭐|소개|프로필|알려).*$/,'').replace(/[?!.~"“”]/g,'').trim();const kn=await names();if(!kn.has(flat(n)))n=n.replace(/(이는|은|는|이|가|의)$/,(x,at)=>n.length-x.length>1?'':x);
   const known=people.some(p=>flat(p.n)===flat(n))||kn.has(flat(n));if(!known&&o.id&&!/누구|누군|프로필|소개/.test(q)&&(q.length>9||/[?？]$/.test(q)))return say(q,async()=>none());
   const x=people.find(p=>flat(p.n)===flat(n))||{n,team:'',sport:!!o.who?.some(p=>p.sport)};asked.add(x.n);say(q,()=>whoIs(x))};
  inp.addEventListener('keydown',e=>e.stopPropagation());
  const f=people.find(x=>x.n===o.first);if(f)askWho(f);else if(o.id)askWhat();else if(people[0])askWho(people[0]);return w}
 // 이름 끝의 조사를 뗄 때 다치지 않게: 아는 이름 모두("카와이" 를 "카와" 로 읽지 않는다)
 let set9=null;async function names(){if(set9)return set9;const b=await who();const l=new Set();for(const k in b.alias||{})l.add(k.split('|')[1]);for(const k in b.p||{})l.add(flat(b.p[k].n));return set9=l}
 // 가운데 창으로 열기(트리 · 순간 · 체험). 열려 있는 동안 영상은 멈춘다(재생기를 가리지 않게)
 let d=null;function open(o){if(!d){d=el('dialog','');d.id='knowBox';document.body.append(d);d.addEventListener('click',e=>{if(e.target===d)d.close()});d.addEventListener('close',()=>{const f=d.back;d.back=null;f?.()})}
  const x=el('button','knX','✕'),h=el('div','');x.type='button';x.ariaLabel='닫기';x.onclick=()=>d.close();d.replaceChildren(x,h);panel(h,o);d.back=o.back||null;o.hold?.();if(!d.open)d.showModal();return d}
 return {ready,sort9,video,person,find,wikis,panel,open,what,whoIs,names,SRC,shard}
})();