'use strict';
// 5.1 의 담기 창(겉). 본문(compose-view.js)과 모양(compose.css)은 창을 처음 열 때 받는다. 여기에는 다른 화면이 함께 쓰는 주소 읽기와, 끌어다 놓기만 둔다.
// 5 의 담기 창은 그대로 두고 여기서 갈라진다. 구간 막대(range.js) · 재생기(deck.js)는 5 와 같은 파일을 쓴다.
const noFeel=5,capFeelOf=m=>Feel51.mood(m);      // range.js 가 찾는 이름
let draft=null;                   // range.js 가 찾는 이름: 지금 고르는 것
function parseTime(txt){
 const s=txt.trim();
 if(!/^(?:\d+:){0,2}\d+(?:\.\d+)?$/.test(s))return NaN;
 return +s.split(':').reduce((a,t)=>60*a+Number(t),0).toFixed(2)
}
function parseVideo(raw){
 try{
   const s=raw.trim();
   if(validId(s))return {id:s,start:0,timed:false,vertical:false};
   const u=new URL(s.includes('://')?s:'https://'+s);
   const h=u.hostname.replace(/^(www|m|music)\./,''),parts=u.pathname.split('/');
   if(!['https:','http:'].includes(u.protocol)||!['youtube.com','youtu.be','youtube-nocookie.com'].includes(h))return;
   const id=h==='youtu.be'?parts[1]:['shorts','live','embed'].includes(parts[1])?parts[2]:u.searchParams.get('v');
   if(!validId(id))return;
   const time=u.searchParams.get('t')||u.searchParams.get('start')||'';
   const unit=time.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
   const start=time?unit?3600*(+unit[1]||0)+60*(+unit[2]||0)+(+unit[3]||0):parseTime(time):0;
   return {id,start:clamp(start||0,0,359990),timed:!!time&&Number.isFinite(start),vertical:parts[1]==='shorts'}
 }catch{}
}
const Composer=(()=>{
 let view=null,job=null,want=null;
 const any=raw=>parseVideo(raw)||(typeof TikTok51==='object'&&!(view?.on&&view.give)?TikTok51.parse(raw):undefined);      // 놀이에 넣을 순간은 유튜브만 받는다
 const get=()=>job??=Promise.all([import('/v51/compose-view.js'),PlaylistImport.load?.().catch(()=>{})]).then(async([m])=>{await m.ready;return view=m.view()}).catch(e=>{job=null;throw e});
 // tree 를 주면 그 트리에, 주지 않으면 내 트리(들어오지 않았으면 초안)에 담는다. one 을 주면 순간 하나만 돌려준다(놀이).
 // 창이 열린 뒤에 끝나는 약속을 돌려준다(이어서 주소를 넣는 곳이 기다린다).
 function open(o={}){
   if(view){view.open(o);return Promise.resolve(true)}
   want=o;return get().then(()=>{if(want!==o)return false;want=null;view.open(o);return true},()=>{if(want!==o)return;want=null;LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>open(o)]);return false})
 }
 // 62-5. 그림 자체와 그림에 걸린 주소가 함께 오기도 한다. 받은 문서는 그리지 않고 주소만 읽는다.
 function dropped(d){
   const uri=d.getData('text/uri-list').split(/[\r\n]+/).map(s=>s.trim()).find(s=>s&&!s.startsWith('#'));
   const text=d.getData('text/plain').trim();
   const html=d.getData('text/html');
   const href=html.match(/<a\b[^>]*?\shref\s*=\s*["']?(https?:\/\/[^"'\s<>]+)/i)?.[1].replace(/&amp;/gi,'&');
   const links=[uri,text,href].filter(s=>s&&!/[\s<>"']/.test(s)&&s.includes('/'));
   const video=links.find(any);
   if(video)return video;
   // 링크 없이 유튜브의 영상 그림만 넘어온 경우도 받는다.
   const pic=html.match(/<img\b[^>]*?\ssrc\s*=\s*["']?(?:https?:)?\/\/i\d?\.ytimg\.com\/vi(?:_webp)?\/([\w-]{11})\//i);
   if(!href&&pic)return 'https://youtu.be/'+pic[1];
   return href||links.find(s=>/^https?:\/\//i.test(s))
 }
 // 놀이에서 [내가 쓰기]로 연 담기 창은 그 자리에서만 받는다. 구간이나 글을 고치던 중이면 건드리지 않는다.
 function busyDrop(){
   if(view?.busy())return true;
   if(globalThis.Arcade?.on&&!(view?.on&&view.give))return true;
   if(typeof Planting==='object'&&Planting.on)return true;
   return [...document.querySelectorAll('dialog[open],[role="dialog"]:not(#composer):not([hidden])')].some(Reach.seen)
 }
 // 재생기 위에는 안내 판을 띄우지 않는다. 놓는 것은 된다.
 const playersOn=()=>[document,...[...document.querySelectorAll('.limeBox,#arcade')].map(b=>b.shadowRoot)].filter(Boolean).some(r=>[...r.querySelectorAll('iframe')].some(f=>{const b=f.getBoundingClientRect();return b.width>40&&b.height>40&&b.bottom>0&&b.top<innerHeight&&getComputedStyle(f).visibility!=='hidden'}));
 const dropOff=()=>document.documentElement.classList.remove('ltDrop');
 const writing=e=>e.composedPath().some(el=>el.matches?.('input:not(#address),textarea')||el.isContentEditable);
 const hasFile=d=>d.types.includes('Files');
 let inside=false;
 function endDrag(){
   inside=false;
   dropOff()
 }
 document.body.dataset.drop=T('dropHere');
 document.addEventListener('dragstart',e=>{inside=!e.defaultPrevented});
 document.addEventListener('dragend',endDrag,true);
 document.addEventListener('dragover',e=>{
   const d=e.dataTransfer;
   if(!d||inside||e.defaultPrevented)return dropOff();
   if(hasFile(d)){
     e.preventDefault();
     return dropOff()
   }
   if(writing(e)||busyDrop())return dropOff();
   if(!d.types.some(t=>t==='text/uri-list'||t==='text/html')){
     // 글만 끌면 놓기 전까지 내용이 비어 있다. 주소인지 그때 판단하되 영상 안내는 띄우지 않는다.
     if(d.types.includes('text/plain')&&e.target!==$('address')&&(!d.getData('text/plain')||dropped(d)))e.preventDefault();
     return dropOff()
   }
   e.preventDefault();
   document.documentElement.classList.toggle('ltDrop',!playersOn())
 });
 document.addEventListener('dragleave',e=>{if(!e.relatedTarget)dropOff()});
 document.addEventListener('pointermove',endDrag,{passive:true});
 document.addEventListener('drop',e=>{
   const d=e.dataTransfer,local=inside;
   endDrag();
   if(!d||local||e.defaultPrevented)return;
   if(hasFile(d))return e.preventDefault();
   if(writing(e))return;
   const url=dropped(d);
   if(!url&&e.target===$('address'))return;
   e.preventDefault();      // 지원하지 않는 링크도 이 화면을 떠나지 않는다.
   if(!url||busyDrop())return;
   if(want)return void get().then(()=>setTimeout(()=>view.on&&view.take(url)));      // 창이 열리는 사이에 놓았다: 연 다음 그 창이 받는다
   if(!view?.on)return open({url});      // 트리에서도 기본 담기. [이 트리에 담기]로 이미 연 창은 그 트리를 유지한다.
   view.take(url)
 });

 
 return {open,shut(){want=null;view?.shut()},step:()=>view?.step()||false,ready:get,get on(){return !!want||!!view?.on},get saving(){return !!view?.saving}}
})();
