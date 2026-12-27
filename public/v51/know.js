'use strict';
// 누구야 · 뭐야: 미리 모아 둔 자료(know/ 폴더)로만 바로 답한다. 밖에 묻지 않고, 없으면 없다고 말한다. 처음 물을 때 받는다.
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
 const SRC={us:'러브트리가 모아 둔 정보예요',wiki:'출처: 위키백과 글을 줄였어요 (CC BY-SA 4.0). 최근 소식은 늦을 수 있어요'};
 const link=(t,u)=>{const a=el('a','knL',t);a.target='_blank';a.rel='noopener noreferrer';a.href=u;return a},tube=q=>'https://www.youtube.com/results?search_query='+encodeURIComponent(q);
 //   o = {id, t 초, name 못 찾을 때 물어볼 말, who:[{n,team,sport}], first:이름}. 답은 {text, src, acts:[[글,주소|함수]]}
 const still=matchMedia('(prefers-reduced-motion: reduce)').matches,nap=ms=>new Promise(r=>setTimeout(r,ms)),iga=n=>{const c=n.charCodeAt(n.length-1)-44032;return n+(c>=0&&c<11172&&c%28?'이':'')};
 async function what(o){const v=await video(o.id),text=v?.s||'이 영상의 설명은 아직 없어요.';
  const l=[...(o.who||[])];for(const [n,team,sport] of v?.w||[])if(!l.some(x=>flat(x.n)===flat(n)))l.push({n,team,sport:!!sport});
  return {text,src:[v?.c&&'올린 곳: '+v.c,v?.t&&'원래 제목: '+v.t].filter(Boolean).join('\n'),who:l,links:o.id&&!/^tt/.test(o.id)?[['유튜브에서 보기','https://www.youtube.com/watch?v='+o.id+(o.t?'&t='+Math.floor(o.t)+'s':'')]]:[]}}
 async function whoIs(x){const r=await find(x.n,x.team),q=(x.team&&x.team!==x.n&&!x.sport?x.team+' ':'')+bare(r?.n||x.n);
  return {text:r?.s?'**'+(r.n||x.n)+'**'+(r.y?' · '+r.y:'')+'\n'+r.s:iga(x.n)+' 누군지는 아직 못 찾았어요.',src:r?.s?SRC[r.from]||SRC.us:'',links:[...(r?.w?[['위키백과',WIKI+'wiki/'+encodeURIComponent(r.w.replace(/ /g,'_'))]]:[]),['나무위키','https://namu.wiki/Go?q='+encodeURIComponent(bare(r?.w||r?.n||x.n))],['유튜브에서 더',tube(q)]]}}
 let turn=0;function panel(host,o){
  const w=el('div','know'),log=el('div','knLog'),form=el('form','knForm'),inp=el('input',''),go=el('button','','↑');w.append(log,form);form.append(inp,go);go.type='submit';go.ariaLabel='보내기';inp.type='text';inp.maxLength=60;inp.placeholder=inp.ariaLabel='궁금한 사람 이름을 적어 보세요';inp.autocomplete='off';host.replaceChildren(w);log.setAttribute('aria-live','polite');
  const people=[...(o.who||[])],asked=new Set(),low=()=>{for(let p=w.parentElement,k=0;p&&k<5;p=p.parentElement,k++)if(p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(getComputedStyle(p).overflowY)){p.scrollTop=p.scrollHeight;break}window.dispatchEvent(new Event('resize'))};
  const fill=(node,t)=>{node.replaceChildren();for(const raw of t.split('\n')){const p=el('p','');for(const x of raw.split(/(\*\*[^*]+\*\*)/))p.append(/^\*\*/.test(x)&&x.length>4?el('b','',x.slice(2,-2)):x);node.append(p)}};
  async function say(q,job){const my=++turn;log.querySelectorAll('.knAsk').forEach(x=>x.remove());log.append(el('p','knMe',q));
   const row=el('div','knBot'),face=el('img',''),box9=el('div',''),name=el('small','knName','레미 · AI'),b=el('div','knSay wait'),src=el('small','knS'),f=el('div','knF');face.src='/v5/lemon/wave.png';face.alt='';b.append(el('i',''),el('i',''),el('i',''));box9.append(name,b,src,f);row.append(face,box9);log.append(row);low();
   const [r]=await Promise.all([job(),nap(still?0:420)]);if(!w.isConnected)return;b.classList.remove('wait');
   if(!still){const n=Math.max(2,Math.ceil(r.text.length/34));for(let i=n;i<r.text.length;i+=n){fill(b,r.text.slice(0,i).replace(/\*\*[^*]*$/,x=>x.slice(2)));if(my===turn)low();await nap(22);if(!w.isConnected)return}}
   fill(b,r.text);src.textContent=r.src||'';for(const [t,u] of r.links||[])f.append(link(t,u));for(const x of r.who||[])if(!people.some(p=>flat(p.n)===flat(x.n)))people.push(x);
   const left=people.filter(x=>!asked.has(x.n)).slice(0,6);if(left.length||o.id&&!asked.has('')){const a=el('div','knAsk');if(o.id&&!asked.has('')){const c=el('button','','이거 뭐야?');c.type='button';c.onclick=askWhat;a.append(c)}for(const x of left){const c=el('button','',iga(x.n)+' 누구야?');c.type='button';c.onclick=()=>askWho(x);a.append(c)}log.append(a)}low()}
  const askWhat=()=>{asked.add('');return say('이거 뭐야?',()=>what(o))},askWho=x=>{asked.add(x.n);return say(iga(x.n)+' 누구야?',()=>whoIs(x))};
  form.onsubmit=async e=>{e.preventDefault();const q=inp.value.trim();if(!q)return;inp.value='';if(/^(이거|이 ?영상|이게|여기)?\s*(뭐|무슨|어떤)/.test(q)&&o.id)return askWhat();
   let n=q.replace(/\s*(누구|누군지|뭐|소개|프로필|알려).*$/,'').replace(/[?!.~"“”]/g,'').trim();const kn=await names();if(!kn.has(flat(n)))n=n.replace(/(이는|은|는|이|가|의)$/,(x,at)=>n.length-x.length>1?'':x);
   const x=people.find(p=>flat(p.n)===flat(n))||{n,team:'',sport:!!o.who?.some(p=>p.sport)};asked.add(x.n);say(q,()=>whoIs(x))};
  inp.addEventListener('keydown',e=>e.stopPropagation());
  const f=people.find(x=>x.n===o.first);if(f)askWho(f);else if(o.id)askWhat();else if(people[0])askWho(people[0]);return w}
 // 이름 끝의 조사를 뗄 때 다치지 않게: 아는 이름 모두("카와이" 를 "카와" 로 읽지 않는다)
 let set9=null;async function names(){if(set9)return set9;const b=await who();const l=new Set();for(const k in b.alias||{})l.add(k.split('|')[1]);for(const k in b.p||{})l.add(flat(b.p[k].n));return set9=l}
 // 가운데 창으로 열기(트리 · 순간 · 체험). 열려 있는 동안 영상은 멈춘다(재생기를 가리지 않게)
 let d=null;function open(o){if(!d){d=el('dialog','');d.id='knowBox';document.body.append(d);d.addEventListener('click',e=>{if(e.target===d)d.close()});d.addEventListener('close',()=>{const f=d.back;d.back=null;f?.()})}
  const x=el('button','knX','✕'),h=el('div','');x.type='button';x.ariaLabel='닫기';x.onclick=()=>d.close();d.replaceChildren(x,h);panel(h,o);d.back=o.back||null;o.hold?.();if(!d.open)d.showModal();return d}
 return {video,person,find,panel,open,what,whoIs,names,SRC,shard}
})();
