'use strict';
// #791 5.1 의 틱톡 재생기. 주소 · 명령 · 신호는 4.1 과 같은 한 벌(/v41/tiktok-player.mjs)이 알고, 여기서는 공용 재생기(/v5/player.js)가 유튜브와 같은 말로 부르게 잇는다.
//   사람이 ▶ 를 누르거나 이어 보는 중에만 부른다. 미리 준비하지 않으므로 그 전에는 틱톡에 아무것도 묻지 않는다.
//   공식 재생기는 200×200 보다 작게 두지 않는다. 자리가 그보다 작으면 그림과 원본 링크로 둔다.
//   그 위에는 아무것도 올리지 않는다.
const TikTok51=(()=>{
 const FULL=/^\d{19}$/,PATH=/\/video\/(\d{19})(?:[/?#]|$)/,LEAST=200,READY_MS=15000,STUCK_MS=6000;
 let lib=null;
 const load=()=>lib??=import('/v41/tiktok-player.mjs').catch(e=>{lib=null;throw e});
 const is=m=>m?.kind==='tiktok';
 // 영상 번호는 19자리라 숫자로 바꾸면 끝이 달라진다. 언제나 글자로 다룬다.
 const idOf=m=>FULL.test(String(m?.videoId||''))?String(m.videoId):PATH.exec(String(m?.url||''))?.[1]||'';
 // 모양 안의 자리는 모양이 보이는 칸보다 크면 잘리므로 맞지 않는 것으로 본다.
 function fits(slot,m){const w=slot.offsetWidth,h=slot.offsetHeight,room=slot.getRootNode().host;return is(m)&&w>=LEAST&&h>=LEAST&&!(room&&(w>room.clientWidth||h>room.clientHeight))}
 function make(slot,m,on){
   const start=Math.max(0,Number(m.start)||0);
   let frame=null,talk=null,gone=false,muted=!!on.quiet,vol=100,want=true,ready=false,landed=!(start>0),tries=0,asked=0,hold=null,held=0,late=0,stuck=0,prev=0,ran=0,id=idOf(m);
   const clock=()=>performance.now();
   const lost=code=>{if(!gone)on.error(code)};
   const hush=()=>{if(ready)talk.send(muted||vol===0?'mute':'unMute')};
   const seek=t=>{hold=t;held=clock();asked=clock();talk?.seekTo(t)};
   function time(now){
     if(talk.state()===1&&now>prev&&now-prev<3)ran=clock();prev=now;      // 정말 나아가고 있다
     if(hold!==null&&(Math.abs(now-hold)<3||clock()-held>1500))hold=null;
     if(landed)return;
     // 막 시작한 재생기가 옮기라는 말을 놓치고 처음부터 틀면 정한 초로 다시 옮긴다.
     if(now>=start-1.5)landed=true;else if(talk.state()===1&&tries<3&&clock()-asked>700){tries++;seek(start)}
   }
   // 횟수가 넘쳤다는 알림(2005)은 대개 재생을 막지 않는다. 알림 뒤로 한 번도 나아가지 않았을 때만 멈춘 것으로 본다.
   function soft(){
     clearTimeout(stuck);const from=clock();
     stuck=setTimeout(()=>{const s=talk?.state();if(gone||!want||ran>from||s===0||s===2&&ran)return;lost('tiktok-busy')},STUCK_MS)
   }
   (async()=>{
     const player=await load();
     if(!id&&!gone)id=(await player.fetchTiktokVideo(m.url))?.videoId||'';      // 짧은 주소로만 남은 순간
     if(gone)return;
     const src=player.tiktokEmbedUrl(id);if(!src){lost('tiktok');return}
     frame=document.createElement('iframe');frame.className='tikFrame';frame.src=src;frame.title=T('tt_frame');
     frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';
     talk=player.bindTiktokFrame(frame,{start,onTime:time,onSoftError:soft,onError:()=>lost('tiktok'),onState:s=>{if(s===1)want=true;on.state({data:s})},
       onReady(){if(ready)return;ready=true;clearTimeout(late);asked=clock();if(start>0){hold=start;held=clock()}hush();if(want)talk.play();on.ready()}});
     slot.replaceChildren(frame);late=setTimeout(()=>lost('tiktok-slow'),READY_MS)
   })().catch(()=>lost('tiktok-slow'));
   Volume.only(true);
   return {
     holds:x=>is(x)&&!!id&&idOf(x)===id,
     getPlayerState:()=>talk?talk.state():-1,getCurrentTime:()=>hold??(talk?talk.currentTime():0),getDuration:()=>talk?talk.duration():0,getIframe:()=>frame,
     playVideo(){want=true;talk?.play()},pauseVideo(){want=false;talk?.pause()},
     seekTo(t){landed=true;seek(Math.max(0,Number(t)||0))},
     loadVideoById({startSeconds=0}={}){landed=true;want=true;seek(Math.max(0,Number(startSeconds)||0));talk?.play()},
     // 소리는 켜고 끄기만 있다. 크기는 0 이면 끄고 그 밖에는 켠다.
     mute(){muted=true;hush()},unMute(){muted=false;hush()},setVolume(v){vol=v;hush()},
     destroy(){gone=true;clearTimeout(late);clearTimeout(stuck);talk?.destroy();frame?.remove();talk=frame=null;Volume.only(false)}
   }
 }
 makePlayer.engines.tiktok={fits,make};
 // 틀지 못한 까닭. busy 와 slow 는 지금만 그런 것이라 그 순간을 없는 영상으로 표시하지 않는다.
 const why=code=>T(code==='tiktok-busy'?'tt_busy':code==='tiktok-slow'?'tt_slow':'tt_cant'),passing=code=>code==='tiktok-busy'||code==='tiktok-slow',mine=code=>/^tiktok/.test(String(code));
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
 if(LANG.tt_paste)for(const i of [$('address'),...document.querySelectorAll('form.paste input')]){if(i&&i.placeholder===T('pasteAYoutubeLink')){i.placeholder=T('tt_paste');i.ariaLabel=T('tt_paste');delete i.dataset.tp;delete i.dataset.tl}}
 return {is,idOf,fits,why,passing,mine,make,parse,ask,dress,fields,same,thumb,mend,say}
})();
