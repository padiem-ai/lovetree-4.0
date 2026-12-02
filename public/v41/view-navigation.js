// Reuse Track32's cover transition, then read through the single Track59 reader.
(() => {
 const c=parent.LT41;
 const describe=value=>globalThis.LTMedia?.describe(value)||{kind:value?'link':'none',privateFile:false,loadUrl:''};
 const auto=()=>{const ctx=globalThis.LTMedia?.currentContext?.()||{source:c?.source||'',owned:false};return globalThis.LTMedia?.autoLoadMedia?.(ctx.source,ctx.owned)===true;};
 const ytThumb=(raw,media)=>{if(!auto()||media.kind!=='youtube')return '';const list=globalThis.LTMedia?.youtubeCandidates?.(media.videoId,globalThis.LTMedia?.verticalVideo?.(raw?.url||'',raw?.mediaMetadata),raw?.mediaMetadata)||[];return list[0]||media.loadUrl||'';};
  // #1871: 지금 트리의 원본 순간은 id로 한 번 모아 두고 찾는다(순간마다 목록을 훑으면 순간 수의 제곱이 든다).
 // 첫 열기 미리보기의 겉만 있는 트리는 실제 순간 수(momentCount)와 표식(previewStub)을 함께 넘긴다.
 LTDEMO.refreshLibrary=()=>{const rawById=new Map((c?.tree?.moments||[]).map(item=>[item.id,item]));LTDEMO.library=(c?.trees||[c.tree]).map(t=>({id:t.id,title:t.title,subject:t.subject,coverMomentId:t.coverMomentId||'',coverDesign:t.coverDesign||'',coverMode:t.coverMode||'',inbox:t.inbox===true,...(t.previewStub?{previewStub:true,momentCount:t.momentCount}:{}),moments:t.id===c.tree.id?LTDEMO.moments.map(moment=>{const raw=rawById.get(moment.id),media=describe(raw?.url||''),yt=ytThumb(raw,media),photo=media.kind==='photo'&&media.privateFile?media.loadUrl:'';return {...moment,mediaMetadata:raw?.mediaMetadata||moment.mediaMetadata||null,image:photo||moment.image||yt,youtubeThumb:!!(!photo&&!moment.image&&yt)};}):t.moments.map(m=>{const media=describe(m.url||''),yt=ytThumb(m,media),photo=media.kind==='photo'&&media.privateFile?media.loadUrl:'';return {id:m.id,title:m.title,memo:m.note,emotion:m.emotion,date:m.date,mediaMetadata:m.mediaMetadata||null,externalUrl:m.url||'',type:media.kind==='photo'?'photo':media.kind==='video'||media.kind==='youtube'?'video':m.url?'link':'memo',image:photo||yt,youtubeThumb:!!(!photo&&yt)};})}));};
 {const clock=globalThis.performance,libraryStart=clock?clock.now():0;LTDEMO.refreshLibrary();try{clock?.measure('lt41:view-model',{start:libraryStart,end:clock.now()});}catch{}}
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
  if(shelf){
   // 261118 대표 지적 4: 트리 0개일 때만 보이는 소개 문의 보조 문·단추 말. 트리가 있으면 이 소개 문은 숨겨진다(shelf.js).
   const p=document.querySelector('.hero-copy>p:not(.eyebrow)');if(p)p.textContent='책을 누르면 읽던 순간부터 책이 열려요.';
   const jump=document.getElementById('shelfJump');if(jump)jump.textContent='책 열기';
  }else{
   const name=document.querySelector('.topbar .brand span');if(name)name.textContent=c?.tree.title||'책';
   const index=document.getElementById('archiveBtn');if(index)index.textContent='목차';
   const title=document.querySelector('#archivePanel h2');if(title)title.textContent='순간 목차';
   // #1758: '이어진 순간' 별도 창·단추가 없어졌다. 합친 목차 창(#archivePanel)을 연다.
  }
 };
 if(document.readyState==='loading')addEventListener('DOMContentLoaded',apply,{once:true});else apply();
})();
