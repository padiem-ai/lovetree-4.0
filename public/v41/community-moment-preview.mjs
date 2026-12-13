import {el} from './community-moment-dom.mjs';
import {t} from './i18n/index.mjs';
import {youtubeStageThumbUrl} from './youtube-id.mjs';
import {playableMomentVideoId,momentFeedKey,stillMomentPresentation} from './community-moments-media.mjs';
export {WIDE_PREVIEW_COUNT,momentThumbnails};

const WIDE_PREVIEW_COUNT=3;
// #1858: 1440 이상에서는 오른쪽에 다음 순간 네 장, 왼쪽에 이어진 공개 트리. 1360~1439 는 지금까지의 작은 상자 그대로다.
const SIDE_PREVIEW_COUNT=4;
const momentThumbnails=(item,videoId=playableMomentVideoId(item))=>{
 const {thumbnail}=videoId?item:stillMomentPresentation(item);
 return [...new Set([thumbnail,videoId&&youtubeStageThumbUrl(videoId,'hqdefault'),videoId&&youtubeStageThumbUrl(videoId,'mqdefault')].filter(Boolean))];
};

export function createMomentPreviews(stage,previewCard){
 const widePreviews=globalThis.matchMedia?.('(min-width:1360px)');
 const sidePreviews=globalThis.matchMedia?.('(min-width:1440px)');
 const previewCount=()=>sidePreviews?.matches?SIDE_PREVIEW_COUNT:WIDE_PREVIEW_COUNT;
 function previewColumn(side,label){
  const column=el('section','moments-preview moments-preview-'+side);
  column.setAttribute('aria-label',label);
  const heading=el('div','moments-preview-heading');
  const title=el('h2','',label),note=el('small','moments-preview-note');
  heading.append(title,note);
  const list=el('div','moments-preview-list');
  const toggle=el('button','moments-preview-toggle');toggle.type='button';
  const key='lt41.momentPane.'+side;
  let collapsed=false;try{collapsed=localStorage.getItem(key)==='1';}catch{}
  const paint=()=>{
   column.classList.toggle('is-collapsed',collapsed);
   stage.classList.toggle('moments-pane-'+side+'-collapsed',collapsed);
   toggle.setAttribute('aria-expanded',String(!collapsed));
   toggle.setAttribute('aria-label',t('explore.pane'+(side==='previous'?'Left':'Right')+(collapsed?'Open':'Close')));
   toggle.textContent=collapsed?(side==='previous'?'▶':'◀'):(side==='previous'?'◀':'▶');
  };
  toggle.onclick=()=>{collapsed=!collapsed;try{localStorage.setItem(key,collapsed?'1':'0');}catch{}paint();};
  column.addEventListener('click',event=>{if(sidePreviews?.matches&&collapsed&&!toggle.contains(event.target))toggle.click();});
  heading.append(toggle);column.append(heading,list);stage.append(column);paint();
  return {column,heading,title,note,list};
 }
 const previousPreview=previewColumn('previous',t('explore.prevMomentAria'));
 const nextPreview=previewColumn('next',t('explore.nextMomentAria'));
 // 1440 이상은 머리말이 달라진다(왼쪽은 이어진 공개 트리). 너비가 바뀌어도 맞게 다시 쓴다.
 function paintPreviewHeadings(){
  const side=!!sidePreviews?.matches;
  const text=side?{previous:[t('explore.sidePrevTitle'),t('explore.sidePrevNote')],next:[t('explore.nextMomentAria'),'']}:{previous:[t('explore.prevMomentAria'),''],next:[t('explore.nextMomentAria'),'']};
  for(const [name,preview] of [['previous',previousPreview],['next',nextPreview]]){
   preview.title.textContent=text[name][0];preview.column.setAttribute('aria-label',text[name][0]);preview.note.textContent=text[name][1];
  }
 }
 function paintPreviewList(list,rows,emptyText,fallback){
  const active=list.contains(document.activeElement)?document.activeElement:null;
  const previous=new Map([...list.children].map(node=>[node.dataset.momentKey,node]));
  // #2627: 같은 영상이어도 순간마다 카드가 따로여야 한다 — 같은 키를 두 번 재사용하지 않는다.
  const used=new Set();
  const buttons=rows.map(item=>{const key=momentFeedKey(item);if(used.has(key))return previewCard(item);used.add(key);return previous.get(key)||previewCard(item);});
  if(buttons.length&&buttons.length===list.children.length&&buttons.every((button,i)=>button===list.children[i]))return;
  list.replaceChildren(...(buttons.length?buttons:emptyText?[el('p','moments-preview-empty',emptyText)]:[]));
  if(active)(buttons.find(button=>button===active)||buttons[0]||fallback).focus({preventScroll:true});
 }
 return {widePreviews,sidePreviews,previewCount,previousPreview,nextPreview,paintPreviewHeadings,paintPreviewList};
}
