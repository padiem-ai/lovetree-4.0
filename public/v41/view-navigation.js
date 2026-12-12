// Reuse Track32's cover transition, then read through the single Track59 reader.
(() => {
 const c=parent.LT41;
 const describe=value=>globalThis.LTMedia?.describe(value)||{kind:value?'link':'none',privateFile:false,loadUrl:''};
 const auto=()=>{const ctx=globalThis.LTMedia?.currentContext?.()||{source:c?.source||'',owned:false};return globalThis.LTMedia?.autoLoadMedia?.(ctx.source,ctx.owned)===true;};
 const ytThumb=(raw,media,autoNow)=>{if(!autoNow||media.kind!=='youtube')return '';const list=globalThis.LTMedia?.youtubeCandidates?.(media.videoId,globalThis.LTMedia?.verticalVideo?.(raw?.url||'',raw?.mediaMetadata),raw?.mediaMetadata)||[];return list[0]||media.loadUrl||'';};
 const buildLibrary=()=>{const autoNow=auto();return (c?.trees||[c.tree]).map(t=>{const rawById=t.id===c.tree.id?new Map(t.moments.map(item=>[item.id,item])):null;return ({id:t.id,title:t.title,subject:t.subject,coverMomentId:t.coverMomentId||'',coverDesign:t.coverDesign||'',coverMode:t.coverMode||'',coverScene:t.coverScene||0,inbox:t.inbox===true,...(t.previewStub?{previewStub:true,momentCount:t.momentCount,lastDate:t.lastDate||''}:{}),moments:t.id===c.tree.id?LTDEMO.moments.map(moment=>{const raw=rawById.get(moment.id),media=describe(raw?.url||''),yt=ytThumb(raw,media,autoNow),photo=media.kind==='photo'&&media.privateFile?media.loadUrl:'';return {...moment,mediaMetadata:raw?.mediaMetadata||moment.mediaMetadata||null,image:photo||moment.image||yt,youtubeThumb:!!(!photo&&!moment.image&&yt)};}):t.moments.map(m=>{const media=describe(m.url||''),yt=ytThumb(m,media,autoNow),photo=media.kind==='photo'&&media.privateFile?media.loadUrl:'';return {id:m.id,title:m.title,memo:m.note,emotion:m.emotion,date:m.date,mediaMetadata:m.mediaMetadata||null,externalUrl:m.url||'',type:media.kind==='photo'?'photo':media.kind==='video'||media.kind==='youtube'?'video':m.url?'link':'memo',image:photo||yt,youtubeThumb:!!(!photo&&yt)};})});});};
 // #1871: 트리 목록(LTDEMO.library)은 책장·트리 메뉴·다른 트리 보기에서만 읽는다. 읽는 순간에 한 번 만들고(순간 3000개에서 첫 그림 앞의 20ms 남짓),
 // refreshLibrary()는 다음에 읽을 때 새로 만들게 비운다. 읽는 쪽에서 보면 값은 전과 같다.
 let libraryCache=null;
 Object.defineProperty(LTDEMO,'library',{configurable:true,enumerable:true,get:()=>libraryCache??(libraryCache=buildLibrary()),set:value=>{libraryCache=value;}});
 LTDEMO.refreshLibrary=()=>{libraryCache=null;};
 LTDEMO.openBook=(id,treeId=c.tree.id)=>{
  if(!LTDEMO.library.some(t=>t.id===treeId&&t.moments.some(m=>m.id===id)))return;
  globalThis.LT41_postViewMessage({type:globalThis.LT41_MSG.openBook,treeId,id});
 };
 const apply=()=>{
  const shelf=location.pathname.includes('track32-bookshelf');
  const style=document.createElement('style');
  style.textContent=shelf?'.app>.topbar{display:none}.app>main{padding-top:18px}':
   '.topbar .ui-btn,#archiveClose{min-height:44px;min-width:44px}.archive-panel,.detail{transition-property:transform}.archive-panel:not(.open),.detail:not(.open){visibility:hidden;pointer-events:none}.topbar .brand strong,.topbar .brand .crumb{display:none}.topbar .brand span{max-width:32vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}@media(max-width:820px){.topbar .brand{display:none}.topbar .tools{width:100%;justify-content:flex-end}}';
  document.head.append(style);
  const tr=(key,fallback)=>globalThis.LT41_I18N?.t?.(key)??fallback;
  if(shelf){
   // 261118 대표 지적 4: 트리 0개일 때만 보이는 소개 문의 보조 문·단추 말. 트리가 있으면 이 소개 문은 숨겨진다(shelf.js).
   const p=document.querySelector('.hero-copy>p:not(.eyebrow)');if(p)p.textContent=tr('shelf.heroOpenHint','책을 누르면 읽던 순간부터 책이 열려요.');
   const jump=document.getElementById('shelfJump');if(jump)jump.textContent=tr('shelf.heroOpenButton','책 열기');
  }else{
   const name=document.querySelector('.topbar .brand span');if(name)name.textContent=c?.tree.title||tr('header.book','책');
   const index=document.getElementById('archiveBtn');if(index)index.textContent=tr('book.toc','목차');
   const title=document.querySelector('#archivePanel h2');if(title)title.textContent=tr('book.momentToc','순간 목차');
   // #1758: '이어진 순간' 별도 창·단추가 없어졌다. 합친 목차 창(#archivePanel)을 연다.
  }
 };
 if(document.readyState==='loading')addEventListener('DOMContentLoaded',apply,{once:true});else apply();
})();
