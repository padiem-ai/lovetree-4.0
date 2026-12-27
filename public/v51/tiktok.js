'use strict';
// #791 5.1 의 틱톡. 주소 · 명령 · 신호는 4.1 과 같은 한 벌(/v41/tiktok-player.mjs)이 알고, 여기서는 공용 재생기(/v5/player.js)가 유튜브와 같은 말로 부르게 잇는다.
// 화면은 확정 디자인(v7.12 tiktok.js)의 gate() · open() · blocked() 와 같다(#3213).
//   틱톡 재생기는 사람이 ▶ 를 눌렀을 때만 부른다. 누르기 전에는 그림과 ▶ 만 있고 틱톡에는 아무것도 보내지 않는다. 저절로 이어 보기로 넘어와도 같다.
//   막히면 그 자리에 [틱톡에서 보기 ↗] 를 둔다. 재생기가 뜨면 그 위에는 아무것도 없다.
//   공식 재생기는 200×200 보다 작게 두지 않는다. 모양 안의 자리가 그보다 작으면 트리 화면이 가운데 작은 창에서 튼다.
const TikTok51=(()=>{
 const FULL=/^\d{19}$/,PATH=/\/video\/(\d{19})(?:[/?#]|$)/,LEAST=200,READY_MS=15000,STUCK_MS=6000;
 let lib=null;
 const load=()=>lib??=import('/v41/tiktok-player.mjs').catch(e=>{lib=null;throw e});
 const is=m=>m?.kind==='tiktok';
 // 영상 번호는 19자리라 숫자로 바꾸면 끝이 달라진다. 언제나 글자로 다룬다.
 const idOf=m=>FULL.test(String(m?.videoId||''))?String(m.videoId):PATH.exec(String(m?.url||''))?.[1]||'';
 // 모양 안의 자리는 모양이 보이는 칸보다 크면 잘리므로 맞지 않는 것으로 본다.
 // 비어 있을 때 접히는 자리(영상 벽)는 그 바깥 칸으로 잰다.
 function fits(slot,m){const at=slot.offsetWidth?slot:slot.parentElement||slot,w=at.offsetWidth,h=at.offsetHeight,room=slot.getRootNode().host;return is(m)&&w>=LEAST&&h>=LEAST&&!(room&&(w>room.clientWidth||h>room.clientHeight))}
 const linkOf=m=>/^https:\/\//.test(m.openUrl||m.url||'')?m.openUrl||m.url:'https://www.tiktok.com/share/video/'+idOf(m);
 // direct: 담기 창. 주소를 붙인 사람이 장면을 고르려는 것이라 바로 튼다. 막히면 그 창이 알린다.
 function make(slot,m,on){
   const start=Math.max(0,Number(m.start)||0),at=Math.floor(start),when=Math.floor(at/60)+':'+String(at%60).padStart(2,'0');
   let frame=null,talk=null,gone=false,live=false,waiting=false,muted=!!on.quiet,vol=100,want=on.paused!==true,ready=false,landed=!(start>0),tries=0,asked=0,hold=null,held=0,late=0,stuck=0,prev=0,ran=0,id=idOf(m);
   const box=document.createElement('div');box.className='ttBox';box.style.cssText='position:relative;width:100%;height:100%;background:#000;overflow:hidden';slot.replaceChildren(box);
   const clock=()=>performance.now(),stop=()=>{live=false;ready=false;clearTimeout(late);clearTimeout(stuck);talk?.destroy();talk=null;frame=null};
   const hush=()=>{if(ready)talk.send(muted||vol===0?'mute':'unMute')};
   const seek=t=>{hold=t;held=clock();asked=clock();talk?.seekTo(t)};
   function gate(){
     stop();waiting=true;
     const img=LT.pic(document.createElement('img'),m,true),go=document.createElement('button'),say=document.createElement('span');
     img.alt='';img.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:.92';
     go.type='button';go.className='ttGo';go.textContent='▶';go.setAttribute('aria-label',T('tt_play'));go.onclick=e=>{e.stopPropagation();press()};
     go.style.cssText='position:absolute;left:50%;top:50%;translate:-50% -50%;display:grid;place-items:center;width:76px;height:76px;border-radius:50%;border:0;background:#fe2c55;color:#fff;font-size:30px;cursor:pointer;box-shadow:0 8px 24px #0006;pointer-events:auto';go.onpointerdown=e=>e.stopPropagation();      // 모양 안의 자리는 누름을 받지 않으므로 단추만 받게 한다
     say.textContent=T('tt_gate',{t:when});say.style.cssText='position:absolute;left:50%;bottom:14px;translate:-50% 0;padding:5px 11px;border-radius:14px;background:#000a;color:#fff;font-size:13px;white-space:nowrap';
     box.replaceChildren(img,go,say)
   }
   // 막혔을 때: 저절로 다음으로 넘어가지 않고 그 자리에서 알린다
   function blocked(){
     if(gone)return;stop();waiting=false;if(on.direct){on.error('tiktok-blocked');return}
     const w=document.createElement('div'),b=document.createElement('b'),s=document.createElement('span'),a=document.createElement('a');
     w.style.cssText='position:absolute;inset:0;display:grid;place-content:center;gap:12px;padding:18px;text-align:center;color:#fff;background:#111';
     b.style.cssText='font-size:16px;line-height:1.5;white-space:pre-line';b.textContent=T('tt_blocked');s.style.cssText='font-size:13px;opacity:.75';s.textContent=T('tt_from',{t:when});
     a.className='ttSee';a.href=linkOf(m);a.target='_blank';a.rel='noopener noreferrer';a.textContent=T('tt_see')+' ↗';
     a.style.cssText='position:relative;justify-self:center;padding:10px 18px;border-radius:22px;background:#fe2c55;color:#fff;font-weight:700;text-decoration:none;pointer-events:auto';a.onpointerdown=e=>e.stopPropagation();
     const pad=document.createElement('i');pad.style.cssText='position:absolute;inset:-4px';a.append(pad);      // 보이는 크기는 그대로 두고 누름 칸만 44 이상으로 넓힌다
     w.append(b,s,a);box.replaceChildren(w);on.state({data:2})
   }
   function press(){if(!waiting||gone)return false;if(on.press?.())return true;void open();return true}
   function time(now){
     if(talk.state()===1&&now>prev&&now-prev<3)ran=clock();prev=now;      // 정말 나아가고 있다
     if(hold!==null&&(Math.abs(now-hold)<3||clock()-held>1500))hold=null;
     if(landed)return;
     // 막 시작한 재생기가 옮기라는 말을 놓치고 처음부터 틀면 정한 초로 다시 옮긴다.
     if(now>=start-1.5)landed=true;else if(talk.state()===1&&tries<3&&clock()-asked>700){tries++;seek(start)}
   }
   function soft(code){
     if(code===3002){muted=true;hush();on.blocked?.();talk.play();return}      // 소리 있는 저절로 재생이 막히면 소리 없이 다시
     if(code!==2005)return;
     // 횟수가 넘쳤다는 알림은 대개 재생을 막지 않는다. 알림 뒤로 한 번도 나아가지 않았을 때만 막힌 것으로 본다.
     clearTimeout(stuck);const from=clock();
     stuck=setTimeout(()=>{const s=talk?.state();if(gone||!live||!want||ran>from||s===0||s===2&&ran)return;blocked()},STUCK_MS)
   }
   // 누른 뒤: 그때 틱톡 재생기를 부른다
   async function open(){
     const had=box.contains(document.activeElement)||box.contains(box.getRootNode().activeElement);
     waiting=false;live=true;want=on.paused!==true;ready=false;landed=!(start>0);tries=0;prev=0;ran=0;
     box.replaceChildren();if(had)slot.focus?.({preventScroll:true});on.state({data:-1});
     const mine=late=setTimeout(blocked,READY_MS);
     try{
       const player=await load();
       if(!id&&!gone)id=(await player.fetchTiktokVideo(m.url))?.videoId||'';      // 짧은 주소로만 남은 순간
       if(gone||!live||late!==mine)return;
       const src=player.tiktokEmbedUrl(id);if(!src){blocked();return}
       frame=document.createElement('iframe');frame.className='tikFrame';
       frame.src=src+'?autoplay='+(want?1:0)+'&loop=0&rel=0&music_info=0&description=0&native_context_menu=0&closed_caption=0&fullscreen_button=0&controls=1&progress_bar=1&play_button=1&volume_control=1&timestamp=1';      // 디자인 tiktok.js 의 url() 과 같은 설정frame.title='TikTok';
       frame.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';
       frame.style.cssText='position:absolute;inset:0;width:100%;height:100%;min-width:200px;min-height:200px;border:0;display:block;background:#000';
       talk=player.bindTiktokFrame(frame,{start,onTime:time,onSoftError:soft,onError:code=>{if(gone)return;if(code===2001)blocked();else on.error(on.direct?'tiktok-gone':code||5)},onState:s=>{if(s===1)want=true;on.state({data:s})},
         onReady(){if(ready)return;ready=true;clearTimeout(late);asked=clock();if(start>0){hold=start;held=clock()}hush();if(want)talk.play();else{talk.seekTo(start);talk.pause()}}});
       box.replaceChildren(frame)
     }catch{blocked()}
   }
   // 재생기 자리는 바로 준비된 것으로 알린다(누르기 전에는 멈춤 상태다).
   if(on.direct)void open();else gate();
   queueMicrotask(()=>{if(!gone)on.ready()});
   return {
     holds:x=>live&&is(x)&&!!id&&idOf(x)===id,press,get waiting(){return waiting},isMuted(){return muted},
     getPlayerState:()=>live?talk?talk.state():-1:2,getCurrentTime:()=>live?hold??(talk?talk.currentTime():0):0,getDuration:()=>talk?talk.duration():0,getIframe:()=>frame,
     playVideo(){want=true;talk?.play()},pauseVideo(){want=false;talk?.pause()},
     seekTo(t){if(!live)return;landed=true;seek(Math.max(0,Number(t)||0))},
     loadVideoById({startSeconds=0}={}){if(!live)return;landed=true;want=true;seek(Math.max(0,Number(startSeconds)||0));talk?.play()},
     // 소리는 켜고 끄기만 있다. 크기는 0 이면 끄고 그 밖에는 켠다.
     mute(){muted=true;hush()},unMute(){muted=false;hush()},setVolume(v){vol=v;hush()},
     destroy(){gone=true;stop();box.remove()}
   }
 }
 makePlayer.engines.tiktok={fits:(slot,m)=>is(m),make};
 // ---------- 담기 ----------
 const HOSTS=/^(?:www\.|m\.)?tiktok\.com$/,SHORT=/^v[mt]\.tiktok\.com$/;
 // 화면에서 쓰는 11자 번호. 영상 번호(짧은 주소면 그 주소)에서 만들어 같은 영상이면 늘 같다. 저장되는 번호는 videoId 다.
 const face=s=>{let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return 'n'+(h>>>0).toString(36).padStart(10,'0').slice(-10)};
 function parse(raw){
   try{
     const s=String(raw||'').trim(),u=new URL(s.includes('://')?s:'https://'+s);
     if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return;
     if(SHORT.test(u.hostname)&&u.pathname.length>1){const url='https://'+u.hostname+u.pathname;return {kind:'tiktok',id:face(url),videoId:'',url,start:0,timed:false,vertical:true}}
     const videoId=HOSTS.test(u.hostname)?PATH.exec(u.pathname)?.[1]:'';if(!videoId)return;
     const who=/^\/(@[\w.]{1,64})\//.exec(u.pathname)?.[1]||'@x';
     return {kind:'tiktok',id:face(videoId),videoId,url:'https://www.tiktok.com/'+who+'/video/'+videoId,start:0,timed:false,vertical:true}
   }catch{}
 }
 // 영상 정보는 4.1 과 같은 길(/api/tiktok/oembed)로 받는다. 못 받으면 meta 가 null 이고, status 와 wait 로 까닭을 가른다.
 async function ask(url){
   let status=0,wait=0;
   const [title,thumb]=await Promise.all([import('/v41/video-title.mjs'),import('/v41/public-thumbnail.mjs')]);
   const meta=await title.fetchTiktokMetadata(url,async(...a)=>{const r=await fetch(...a);status=r.status;wait=Number(r.headers.get('retry-after'))||0;return r});
   return {status,wait,meta:meta&&{videoId:meta.videoId,url:meta.canonicalUrl||'',media:{title:meta.title,channel:meta.channel,thumbnail:thumb.safeTiktokThumbnail(meta.thumbnail)||''}}}
 }
 const dress=(film,meta)=>meta?Object.assign(film,{videoId:meta.videoId,id:face(meta.videoId),url:meta.url||film.url,media:meta.media,poster:meta.media.thumbnail}):film;
 // 순간에 함께 남기는 칸. 저장 모양은 server-api.js 의 toV41 이 4.1 과 똑같이 만든다.
 const fields=f=>is(f)?{kind:'tiktok',platform:'tiktok',videoId:f.videoId,url:f.url,openUrl:f.url,site:'TikTok',poster:f.poster||'',media:f.media||{}}:{};
 const same=(a,b)=>is(a)&&is(b)?!!idOf(a)&&idOf(a)===idOf(b):!is(a)&&!is(b)&&a?.id===b?.id;
 // ---------- 그림 ----------
 // 틱톡 그림 주소는 시간이 지나면 끊긴다. 끊긴 것만 하나씩 차례로 다시 묻고, 받은 주소는 이 화면에서만 쓴다. 손님이거나 횟수에 걸리면 대신할 그림으로 둔다.
 const found=new Map();let line=Promise.resolve(),rest=0;
 function thumb(m){
   const url=/^https:\/\//.test(m?.url||'')?m.url:'',key=idOf(m)||url;if(!key||!url)return Promise.resolve('');
   if(!found.has(key)){
     const job=line.then(async()=>{
       if(!Store.nick||Date.now()<rest)return null;
       const got=await ask(url);if(got.status===429||got.status===401)rest=Date.now()+Math.max(60,got.wait)*1000;
       return got.meta?.media.thumbnail||''
     }).catch(()=>'').then(v=>{if(v===null)found.delete(key);return v||''});
     line=job;found.set(key,job)
   }
   return found.get(key)
 }
 function mend(img,m,fallback){
   const was=img.src;img.onerror=null;img.src=fallback;const now=img.src;
   void thumb(m).then(u=>{if(!u||u===was||img.src!==now)return;img.onerror=()=>{img.onerror=null;img.src=fallback};img.src=u})
 }
 globalThis.mendTik=img=>mend(img,{kind:'tiktok',videoId:img.dataset.tik,url:img.dataset.url},img.dataset.fb);      // 모양 안의 그림(kit.js)
 // 새 글은 한국어에만 있다. 다른 말에서는 앞서 쓰던 글을 그대로 둔다.
 const say=(key,old)=>LANG[key]?T(key):T(old);
 // 디자인의 글(v7.12). 다른 말에서는 앞서 쓰던 글을 그대로 둔다.
 // 휴대폰에서는 끌어다 놓을 수 없으니 [링크 붙여넣기] 만 둔다.
 const paste=()=>T(matchMedia('(pointer:coarse),(max-width:760px)').matches?'tt_pasteShort':'tt_paste');
 function label(i){if(!LANG.tt_paste||!i||i.placeholder!==T('pasteAYoutubeLink'))return;i.placeholder=paste();i.ariaLabel=T('tt_link');delete i.dataset.tp;delete i.dataset.tl}
 for(const i of [$('address'),...document.querySelectorAll('form.paste input')])label(i);
 return {is,idOf,fits,make,label,parse,ask,dress,fields,same,thumb,mend,say}
})();
