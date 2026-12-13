// #823: independent editable scout draft. Opening, editing and closing never persist.
import {fetchVideoMetadata, fetchVimeoMetadata, fetchTiktokMetadata, tiktokSaveFields, vimeoSaveFields} from '../video-title.mjs';
import {autoTitleFor} from '../auto-title.mjs';
import {parseQuickUrl} from '../quick-add.mjs';
import {formatTimecode,fillStartFromUrl,validateMomentInput,latestMomentId,suggestMomentTitle,normalizeCustomEmotions} from '../domain.mjs';
import {memberPrefs} from '../member-session.mjs';
import {mountEmotionSelect} from '../emotion-select.mjs';
import {mountStageDateInput} from '../stage-date-input.mjs';

// #2323: 자동 제목을 저장 제한(80자) 안으로 자른다 — … 포함 80자를 넘지 않는다.
function shortenedTitle(value) {
  const text = suggestMomentTitle({mediaMetadata: {title: String(value || '')}});
  return text || String(value || '').trim().slice(0, 80);
}
import {localDateOnly} from '../local-date.mjs';
import {getScoutSuggestions,scoutTagCandidates,findScoutDuplicate,scoutKeywordsFromText,scoutDefaultTreeId,visibleScoutSuggestions} from '../scout-draft.mjs';
import {fetchScoutAiDraft,SCOUT_UNSUPPORTED_LINK_NOTICE} from '../scout-ai-draft.mjs';
import {t,LT_I18N} from '../i18n/index.mjs';
import {fetchAiAssistStatus,streamAiAssist} from '../ai-assist.mjs';
import {createScenePicks} from '../scene-picks.mjs';
import {nextDismissedTagSuggestions} from '../tag-model.mjs';

export function createScoutDraft(deps){
  const $=deps.$;
  const doc=deps.document||globalThis.document;
  const describe=deps.describe||((url)=>globalThis.LTMedia.describe(url));
  const fetchImpl=deps.fetchImpl||((...args)=>globalThis.fetch(...args));
  const fields={
    url:$('scout-url'),title:$('scout-title-input'),tags:$('scout-tags'),
    start:$('scout-start'),end:$('scout-end'),emotion:$('scout-emotion'),
    date:$('scout-date'),tree:$('scout-tree'),connect:$('scout-connect'),
    mode:$('scout-connection-mode'),note:$('scout-note'),error:$('scout-error'),
    duplicate:$('scout-duplicate'),duplicateOpen:$('scout-duplicate-open'),firstLine:$('scout-first-line'),
    assistBox:$('assist-box'),assistOpen:$('assist-open'),assistChat:$('assist-chat'),
    assistMessages:$('assist-messages'),assistWaiting:$('assist-waiting'),assistCancel:$('assist-cancel'),
    assistNotice:$('assist-notice'),assistInput:$('assist-input'),assistSend:$('assist-send'),assistApply:$('assist-apply')
  };
  // #2450 B: 입구 표기는 사전으로 둔다(도우미임이 드러나게).
  if(fields.assistOpen)fields.assistOpen.textContent=t('scout.assistOpen');
  // #2626 12: 감정 드롭메뉴는 자세한 추가와 같은 부품이다(사용자 감정은 계정 설정에 저장).
  const emotionMenu=mountEmotionSelect({
    select:fields.emotion,doc,
    emptyLabel:'고르지 않음 (저장 시 설렘)',
    getCustomEmotions:()=>{try{return memberPrefs(deps.getMember?.())?.customEmotions||[];}catch{return[];}},
    addCustomEmotion:(name)=>{
      const member=deps.getMember?.();
      if(!member?.apply)throw new Error('지금은 감정을 저장할 수 없어요.');
      const next=normalizeCustomEmotions([...(memberPrefs(member)?.customEmotions||[]),name]);
      member.apply('setPrefs',{customEmotions:next});
      if(globalThis.window?.LT41)globalThis.window.LT41.prefs=memberPrefs(member);
    },
    getValue:()=>fields.emotion.value||'',
    setValue:(value)=>{fields.emotion.value=value;},
  });
  const stageDate=mountStageDateInput(fields.date,{
    doc,getDateStyle:()=>{try{return memberPrefs(deps.getMember?.())?.dateStyle||'dot';}catch{return'dot';}},
  });
  let revision=0,metaTitle='',metaVideoId='',metaChannel='',metaCanonical='',metaThumbnail='',autoTitle='',autoTags='';
  // #2672: 제목 조회가 도는 동안에는 저장할 때 그 결과를 기다린다(붙여넣고 바로 저장해도 제목이 채워진 채 저장되게).
  let metaPending=null,metaForUrl='',metaInputTimer=null;
  function startMetaFetch(url,token){
    metaForUrl=url;
    const pending=readVideoTitle(url,token);
    metaPending=pending;
    pending.finally(()=>{ if(metaPending===pending) metaPending=null; }).catch(()=>{});
    return pending;
  }
  // #2672: 비메오·틱톡 제목을 받지 못했을 때 주소 대신 읽을 수 있는 기본 제목으로 칸을 채운다(사용자가 고칠 수 있다).
  function fillDefaultTitle(url){
    if(touched.title||fields.title.value.trim()&&fields.title.value!==autoTitle)return;
    fields.title.value=autoTitleFor(url);
    autoTitle=fields.title.value;
  }
  // #2672: 확인 창 저장은 빠른 추가와 같은 저장 칸(platform·videoId·표지)을 싣는다 — 종류를 가리지 않고 같은 모양으로.
  function scoutPlatformFields(parsed){
    if(parsed.kind==='tiktok')return tiktokSaveFields({videoId:metaVideoId,title:metaTitle,channel:metaChannel,thumbnail:metaThumbnail,canonicalUrl:metaCanonical});
    if(parsed.kind==='vimeo')return vimeoSaveFields({videoId:metaVideoId,title:metaTitle,channel:metaChannel,thumbnail:metaThumbnail});
    return parsed.videoId===metaVideoId&&metaTitle?{mediaMetadata:{title:metaTitle}}:{};
  }
  let treeChosenByUser=false,connections=[];
  // #2626 7: 쉬운 추가에서 고른 트리를 넘겨받는다 — 확인 창의 '담을 트리' 기본값은 그 트리다(버그 수정).
  let preferredTreeId='';
  // #2335: AI 초안은 사용자가 이미 고친 칸을 덮지 않는다 — 제목·태그·감정·트리를 각각 기억한다.
  let aiDraft=null,touched={title:false,tags:false,emotion:false,tree:false};
  // #2380: AI 상담 대화는 화면에서만 들고 있다 — 창을 닫으면 지운다.
  let assistHistory=[],assistProposals=null,assistController=null,assistNoteTouched=false,assistAutoMemo='';
  let aiDraftStatus='unavailable';
  let aiAutoTitle='',aiAutoTags='',aiAutoEmotion='',aiAutoTree='';

  // #1316+#2620: 긴 영상 장면 후보 — 누르면 시작 칸을 채우고 챕터면 끝 칸에 다음 챕터 시작을 넣는다(마지막 챕터는 끝 비움). 실패·빈 결과면 줄만 숨는다.
  const scenes=createScenePicks({host:$('scout-scenes'),startField:fields.start,endField:fields.end,doc,fetchImpl,onPicked:(seconds,kind)=>{renderDuplicate();flashFilled(fields.start);if(kind==='chapter')flashFilled(fields.end);}});
  function trees(){return deps.listTrees?.()||[]}
  function draft(){
    return {url:fields.url.value.trim(),title:fields.title.value.trim(),
      keywords:scoutKeywordsFromText(fields.tags.value).tags,
      startSeconds:fields.start.value.trim(),endSeconds:fields.end.value.trim(),
      emotion:fields.emotion.value,date:fields.date.value,note:fields.note.value};
  }
  // #2535 B7: 겹침 안내는 막지 않는다(설계대로) — 대신 '그대로 담으면 하나 더 생긴다'를 분명히 적고
  // 기존 순간을 여는 단추를 확인하고 저장 앞에 둔다(겹치는 순간이 없을 때는 숨긴다).
  let duplicateFound=null;
  function renderDuplicate(){
    const found=findScoutDuplicate(trees(),draft(),fields.tree.value);
    duplicateFound=found?{treeId:fields.tree.value,momentId:found.id}:null;
    fields.duplicate.hidden=!found;
    fields.duplicate.textContent=found?'이 트리에 같은 영상의 겹치는 순간이 이미 있어요. 그대로 담으면 같은 영상이 하나 더 생겨요.':'';
    if(fields.duplicateOpen)fields.duplicateOpen.hidden=!found;
  }
  const connectionId=row=>JSON.stringify([row.treeId,row.momentId]);
  // 태그 칸 높이는 줄 수에 맞춘다(최소 3줄·최대 6줄). 넘으면 칸 안에서 넘긴다.
  function fitTagsBox(){
    const lines=fields.tags.value.split('\n').length;
    fields.tags.rows=Math.min(6,Math.max(3,lines));
  }

  function paintSuggestions({keepTree=true}={}){
    fitTagsBox();
    const prior=keepTree&&treeChosenByUser?fields.tree.value:'';
    const previousConnection=fields.connect.value;
    const pinned=connections.find(entry=>connectionId(entry)===previousConnection);
    const answer=getScoutSuggestions(draft(),{trees:trees()});
    const treeOptions=answer.treeCandidates.length?answer.treeCandidates
      :[{treeId:'',name:'모아둔 순간 (새 트리)',reason:'첫 트리'}];
    fields.tree.replaceChildren(...treeOptions.map(entry=>{
      const option=doc.createElement('option');
      option.value=entry.treeId;option.textContent=entry.reason==='같은 가수'
        ?`${entry.name} · 같은 가수`:`${entry.name} · ${entry.reason}`;
      return option;
    }));
    // #2335: 미리 고른 트리는 scoutDefaultTreeId 규칙을 따른다(가장 최근에 담은 트리 우선). 사용자가 고른 트리는 유지한다.
    // #2626 7: 쉬운 추가가 넘긴 트리가 있으면 그 트리가 기본이다 — 기본값 규칙과 같은 자리라 사용자가 이 창에서
    // 직접 고른 것은 아니므로 AI 제안(applyAssist)은 여전히 바꿀 수 있고, 사용자가 고르면 그때부터 사용자가 고른 것이다.
    const preferred=preferredTreeId&&treeOptions.some(item=>item.treeId===preferredTreeId)?preferredTreeId:'';
    const defaultTreeId=scoutDefaultTreeId(draft(),{trees:trees()});
    fields.tree.value=treeOptions.some(item=>item.treeId===prior)?prior
      :(preferred||(treeOptions.some(item=>item.treeId===defaultTreeId)?defaultTreeId:treeOptions[0].treeId));

    connections=answer.connectCandidates;
    // An explicit choice survives a later title edit, provided the moment still exists.
    if(pinned&&!connections.some(entry=>connectionId(entry)===previousConnection)
      &&trees().some(tree=>tree.id===pinned.treeId&&tree.moments?.some(m=>m.id===pinned.momentId))){
      connections=[pinned,...connections].slice(0,3);
    }
    const empty=doc.createElement('option');empty.value='';empty.textContent='고르지 않음 · 최근 순간 뒤';
    fields.connect.replaceChildren(empty,...connections.map(entry=>{
      const option=doc.createElement('option');
      option.value=connectionId(entry);
      option.textContent=`${entry.title} · ${entry.reason} · ${entry.treeName}`;
      return option;
    }));
    if(connections.some(entry=>connectionId(entry)===previousConnection)){
      fields.connect.value=previousConnection;
    }
    const selected=connections.find(entry=>connectionId(entry)===fields.connect.value);
    if(selected&&selected.treeId!==fields.tree.value)fields.connect.value='';
    $('scout-connection-mode-row').hidden=!fields.connect.value;
    fields.firstLine.hidden=true;fields.firstLine.textContent=answer.firstLine||'';
    renderDuplicate();
  }

  function refreshTagsIfAutomatic(){
    if(fields.tags.value===autoTags){
      autoTags=scoutTagCandidates(fields.title.value,trees()).join('\n');
      fields.tags.value=autoTags;
    }
    paintSuggestions();
  }

  let aiWaitTimer=null, aiController=null, aiWaitStartedAt=0;
  function stopAiWaiting(){
    if(aiWaitTimer){clearInterval(aiWaitTimer);aiWaitTimer=null;}
    const waiting=$('scout-ai-waiting');if(waiting)waiting.hidden=true;
    const elapsedEl=$('scout-ai-elapsed');if(elapsedEl)elapsedEl.textContent='0초';
  }
  function startAiWaiting(){
    stopAiWaiting();
    const waiting=$('scout-ai-waiting'),elapsedEl=$('scout-ai-elapsed');
    if(!waiting)return;
    waiting.hidden=false;
    aiWaitStartedAt=Date.now();
    if(elapsedEl)elapsedEl.textContent='0초';
    aiWaitTimer=setInterval(()=>{
      const secs=Math.max(0,Math.floor((Date.now()-aiWaitStartedAt)/1000));
      if(elapsedEl)elapsedEl.textContent=secs+'초';
    },1000);
  }
  function flashFilled(el){
    if(!el)return;
    el.classList?.add('scout-ai-filled');
    setTimeout(()=>{try{el.classList?.remove('scout-ai-filled');}catch{}},3000);
  }
  // #2335: AI 초안 적용 — 사용자가 고친 칸(touched)은 덮지 않는다. 새 태그는 따로 보이고 눌러야 붙는다.
  function applyAiDraft(answer){
    aiDraft=answer;
    aiDraftStatus=answer.status||'unavailable';
    stopAiWaiting();
    const row=$('scout-ai-row'),statusEl=$('scout-ai-status'),tagsEl=$('scout-ai-tags'),emotionsEl=$('scout-ai-emotions');
    const newWrap=$('scout-new-tags-wrap'),newEl=$('scout-new-tags');
    const notice=$('scout-ai-notice');
    if(!row)return;
    if(answer.status==='unavailable'||answer.status==='timeout'){
      row.hidden=true;
      if(statusEl)statusEl.textContent='';
      if(notice){notice.hidden=false;notice.textContent='지금은 AI 초안을 만들 수 없어요. 직접 채워 주세요';}
      return;
    }
    if(answer.status==='cancelled'){
      row.hidden=true;
      if(statusEl)statusEl.textContent='';
      if(notice){notice.hidden=true;notice.textContent='';}
      return;
    }
    if(notice){notice.hidden=true;notice.textContent='';}
    row.hidden=false;
    if(statusEl)statusEl.textContent=answer.status==='partial'?'일부만 제안했어요. 직접 다듬어 담을 수 있어요.':'초안을 제안했어요. 확인해 주세요.';
    if(answer.title&&!touched.title&&(!fields.title.value.trim()||fields.title.value===autoTitle||fields.title.value===aiAutoTitle)){
      fields.title.value=answer.title.slice(0,80);aiAutoTitle=fields.title.value;autoTitle=fields.title.value;flashFilled(fields.title);
    }
    if(answer.tags?.length&&!touched.tags){
      const joined=answer.tags.join('\n');
      if(!fields.tags.value.trim()||fields.tags.value===autoTags||fields.tags.value===aiAutoTags){
        fields.tags.value=joined;aiAutoTags=joined;autoTags=joined;flashFilled(fields.tags);
      }
    }
    if(answer.emotions?.length&&!touched.emotion){
      if(!fields.emotion.value||fields.emotion.value===aiAutoEmotion){
        emotionMenu.setValue(answer.emotions[0]);aiAutoEmotion=answer.emotions[0];flashFilled(fields.emotion);
      }
    }
    if(tagsEl){
      // 제안이 없을 때는 줄 자체를 숨긴다 — 빈 줄이 높이를 차지하지 않는다.
      tagsEl.hidden=!answer.tags?.length;
      tagsEl.replaceChildren(...(answer.tags||[]).map(tag=>{
        const b=doc.createElement('button');b.type='button';b.textContent=tag;
        b.addEventListener('click',()=>{
          const lines=fields.tags.value.split('\n').map(s=>s.trim()).filter(Boolean);
          if(!lines.includes(tag)){fields.tags.value=[...lines,tag].join('\n');touched.tags=true;paintSuggestions();}
        });
        return b;
      }));
    }
    if(emotionsEl){
      emotionsEl.hidden=!answer.emotions?.length;
      emotionsEl.replaceChildren(...(answer.emotions||[]).map(emotion=>{
        const b=doc.createElement('button');b.type='button';b.textContent=emotion;
        b.addEventListener('click',()=>{emotionMenu.setValue(emotion);touched.emotion=true;aiAutoEmotion=emotion;});
        return b;
      }));
    }
    if(newWrap&&newEl){
      const newLabel=$('scout-new-tags-label');
      if(newLabel) newLabel.textContent=t('scout.newTags');
      // #823: 이미 태그 후보 칸에 들어 있는 태그는 제안에서 빼고 보여 준다.
      const list=visibleScoutSuggestions(answer.new_tag_suggestions||[],fields.tags.value);
      newWrap.hidden=!list.length;
      newEl.replaceChildren(...list.map(tag=>{
        const b=doc.createElement('button');b.type='button';b.textContent=tag;
        b.addEventListener('click',()=>{
          const current=visibleScoutSuggestions([tag],fields.tags.value);
          if(!current.length)return;
          const lines=fields.tags.value.split('\n').map(s=>s.trim()).filter(Boolean);
          fields.tags.value=[...lines,tag].join('\n');touched.tags=true;b.remove();
          if(!newEl.children.length)newWrap.hidden=true;
          paintSuggestions();
        });
        return b;
      }));
    }
    paintSuggestions();
  }

  // #823: AI 초안을 부르지 않는 링크에서는 안내 한 줄만 보인다(새 모양은 만들지 않는다).
  function showUnsupportedAiNotice(){
    const notice=$('scout-ai-notice');
    if(notice){notice.hidden=false;notice.textContent=SCOUT_UNSUPPORTED_LINK_NOTICE;}
  }
  function hideAiNotice(){
    const notice=$('scout-ai-notice');
    if(notice){notice.hidden=true;notice.textContent='';}
  }

  async function readAiDraft(url,token){
    const parsed=parseQuickUrl(url,describe);
    if(parsed.status!=='ok'||parsed.kind!=='youtube'){
      if(parsed.status==='ok')showUnsupportedAiNotice();
      return;
    }
    const allTrees=trees();
    const knownTags=[...new Set(allTrees.flatMap(t=>(t.moments||[]).flatMap(m=>Array.isArray(m.keywords)?m.keywords:[])))];
    // 트리 이름은 창구에 넣지 않는다 — 영상 제목·채널·태그 후보만 보낸다.
    try{if(aiController)aiController.abort();}catch{}
    aiController=typeof AbortController!=='undefined'?new AbortController():null;
    startAiWaiting();
    const answer=await fetchScoutAiDraft({video:{id:parsed.videoId||'',title:metaTitle||fields.title.value.trim(),channel:metaChannel},knownTags,trees:allTrees,signal:aiController?.signal||null},fetchImpl);
    stopAiWaiting();
    if(token!==revision||!$('scout-panel')?.open)return;
    applyAiDraft(answer);
  }

  async function readVideoTitle(url,token){
    const parsed=parseQuickUrl(url,describe);
    if(parsed.status!=='ok')return;
    // #2645+#2660: 비메오-틱톡도 담기 전에 서버 oEmbed 프록시로 제목을 받아 자동 제목으로 채운다(유튜브와 같은 규칙).
    // 못 받으면(비공개 포함) '직접 채워 주세요' 안내를 보인다. AI 초안은 유튜브만 부른다.
    if(parsed.kind==='vimeo'||parsed.kind==='tiktok'){
      const fetchMeta=parsed.kind==='vimeo'?()=>fetchVimeoMetadata(url,fetchImpl):()=>fetchTiktokMetadata(url,fetchImpl);
      hideAiNotice();
      let metaTimer=null;
      const metaWait=new Promise(resolve=>{metaTimer=setTimeout(()=>resolve(null),4000);});
      let meta;
      try{meta=await Promise.race([fetchMeta(),metaWait]);}
      finally{clearTimeout(metaTimer);}
      if(token!==revision||!$('scout-panel').open||fields.url.value.trim()!==url)return;
      if(!meta?.title){fillDefaultTitle(url);showUnsupportedAiNotice();return;}
      metaTitle=meta.title;metaVideoId=parsed.videoId||meta.videoId||'';metaChannel=typeof meta.channel==='string'?meta.channel:'';
      metaCanonical=typeof meta.canonicalUrl==='string'?meta.canonicalUrl:'';metaThumbnail=typeof meta.thumbnail==='string'?meta.thumbnail:'';
      if(!touched.title&&(!fields.title.value.trim()||fields.title.value===autoTitle)){
        fields.title.value=shortenedTitle(meta.title);
        autoTitle=fields.title.value;
        refreshTagsIfAutomatic();
      }
      return;
    }
    if(parsed.kind!=='youtube'||!parsed.videoId){
      showUnsupportedAiNotice();
      return;
    }
    hideAiNotice();
    let timer=null;
    const wait=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),4000);});
    let metadata;
    try{metadata=await Promise.race([fetchVideoMetadata(parsed.videoId,fetchImpl),wait]);}
    finally{clearTimeout(timer);}
    if(token!==revision||!$('scout-panel').open||fields.url.value.trim()!==url)return;
    if(!metadata?.title){showUnsupportedAiNotice();return;}
    metaTitle=metadata.title;metaVideoId=parsed.videoId;metaChannel=typeof metadata.channel==='string'?metadata.channel:'';
    if(!touched.title&&(!fields.title.value.trim()||fields.title.value===autoTitle)){
      // #2323: 자동 제목은 저장 제한(80자) 안으로 …를 붙여 자른다 — 긴 제목도 저장되게 한다.
      fields.title.value=shortenedTitle(metadata.title);
      autoTitle=fields.title.value;
      refreshTagsIfAutomatic();
    }
    void readAiDraft(url,token);
  }

  // #2380: AI에게 묻기 — 서버가 꺼져 있으면(assist_off) 입구 자체를 보이지 않는다.
  function resetAssist(){
    try{assistController?.abort();}catch{}
    assistController=null;assistHistory=[];assistProposals=null;assistNoteTouched=false;assistAutoMemo='';
    if(fields.assistMessages)fields.assistMessages.replaceChildren();
    if(fields.assistChat)fields.assistChat.hidden=true;
    if(fields.assistWaiting)fields.assistWaiting.hidden=true;
    if(fields.assistNotice){fields.assistNotice.hidden=true;fields.assistNotice.textContent='';}
    if(fields.assistApply)fields.assistApply.hidden=true;
    if(fields.assistInput)fields.assistInput.value='';
  }
  function probeAssist(){
    if(!fields.assistBox)return;
    fields.assistBox.hidden=true;
    void fetchAiAssistStatus(fetchImpl).then(state=>{
      if(state?.enabled&&$('scout-panel')?.open)fields.assistBox.hidden=false;
    }).catch(()=>{});
  }
  function appendAssistTurn(role,text){
    if(!fields.assistMessages)return null;
    const p=doc.createElement('p');
    p.className='assist-turn assist-turn-'+role;
    p.textContent=text;
    fields.assistMessages.append(p);
    try{p.scrollIntoView?.({block:'nearest'});}catch{}
    return p;
  }
  // #2380: 상담 locale은 화면 언어 순으로만 정한다 — 사전에 저장된 언어, ?lang, 문서 lang 순으로 보고 ko·en·ja·th 밖이면 보내지 않는다. 답 언어는 서버가 마지막 질문 글자와 나라 설정으로 다시 정하므로 이 값은 참고용이다.
  function assistLocale(){
    let stored='';
    try{stored=globalThis.localStorage?.getItem(LT_I18N?.STORAGE_KEY||'lt41.lang')||'';}catch{stored='';}
    let query='';
    try{query=new URLSearchParams(globalThis.location?.search||'').get('lang')||'';}catch{query='';}
    const candidates=[stored,query,doc?.documentElement?.lang];
    for(const value of candidates){
      const primary=typeof value==='string'?value.trim().toLowerCase().split(/[-_]/)[0]:'';
      if(primary==='ko'||primary==='en'||primary==='ja'||primary==='th')return primary;
    }
    return '';
  }
  function assistPayload(messages){
    const locale=assistLocale();
    const parsed=parseQuickUrl(fields.url.value,describe);
    return {
      messages,
      video:{
        url:fields.url.value.trim(),
        id:parsed.status==='ok'?parsed.videoId||'':'',
        title:metaTitle||fields.title.value.trim(),
        channel:metaChannel,
        startSeconds:fields.start.value.trim(),
        endSeconds:fields.end.value.trim()
      },
      draft:{
        title:fields.title.value.trim(),
        tags:scoutKeywordsFromText(fields.tags.value).tags,
        memo:fields.note.value,
        emotion:fields.emotion.value,
        tree_id:fields.tree.value
      },
      ...(locale?{locale}:{})
    };
  }
  function showAssistNotice(text){
    if(!fields.assistNotice)return;
    fields.assistNotice.hidden=false;
    fields.assistNotice.textContent=text;
  }
  async function askAssist(){
    const question=(fields.assistInput?.value||'').trim();
    if(!question){fields.assistInput?.focus();return;}
    try{assistController?.abort();}catch{}
    assistController=typeof AbortController!=='undefined'?new AbortController():null;
    const userTurn={role:'user',text:question};
    appendAssistTurn('user',question);
    if(fields.assistInput)fields.assistInput.value='';
    if(fields.assistWaiting)fields.assistWaiting.hidden=false;
    if(fields.assistNotice){fields.assistNotice.hidden=true;fields.assistNotice.textContent='';}
    if(fields.assistApply)fields.assistApply.hidden=true;
    assistProposals=null;
    let bubble=null;
    const answer=await streamAiAssist({
      payload:assistPayload([...assistHistory,userTurn]),
      signal:assistController?.signal||null,
      onText:(fragment)=>{
        if($('scout-panel')?.open!==true)return;
        if(!bubble)bubble=appendAssistTurn('assistant','');
        if(bubble)bubble.textContent+=fragment;
      }
    },fetchImpl);
    const wasBubble=bubble;
    if(fields.assistWaiting)fields.assistWaiting.hidden=true;
    assistController=null;
    if($('scout-panel')?.open!==true)return;
    if(answer.status==='off'){if(fields.assistBox)fields.assistBox.hidden=true;return;}
    if(answer.status==='cancelled'){if(wasBubble&&!wasBubble.textContent.trim())wasBubble.remove();return;}
    if(answer.status==='limited'){
      showAssistNotice('오늘은 여기까지예요. 내일 다시 물어봐 주세요');
      if(wasBubble&&!wasBubble.textContent.trim())wasBubble.remove();
      assistHistory=[...assistHistory,userTurn];
      return;
    }
    if(answer.status==='unavailable'||answer.status==='timeout'){
      showAssistNotice('지금은 답할 수 없어요');
      if(wasBubble&&!wasBubble.textContent.trim())wasBubble.remove();
      assistHistory=[...assistHistory,userTurn];
      return;
    }
    assistHistory=[...assistHistory,userTurn,{role:'assistant',text:answer.text||''}];
    if(answer.proposals){
      assistProposals=answer.proposals;
      if(fields.assistApply)fields.assistApply.hidden=false;
    }
  }
  // #2380: 제안 적용 — 스카우트와 같은 규칙으로 사용자가 고친 칸은 덮지 않는다. 저장은 하지 않는다.
  function applyAssist(){
    const proposal=assistProposals;
    if(!proposal)return;
    if(proposal.title&&!touched.title&&(!fields.title.value.trim()||fields.title.value===autoTitle||fields.title.value===aiAutoTitle)){
      fields.title.value=proposal.title.slice(0,80);aiAutoTitle=fields.title.value;autoTitle=fields.title.value;flashFilled(fields.title);
    }
    if(proposal.tags?.length&&!touched.tags){
      const joined=proposal.tags.join('\n');
      if(!fields.tags.value.trim()||fields.tags.value===autoTags||fields.tags.value===aiAutoTags){
        fields.tags.value=joined;aiAutoTags=joined;autoTags=joined;flashFilled(fields.tags);fitTagsBox();
      }
    }
    if(typeof proposal.memo==='string'&&proposal.memo&&!assistNoteTouched&&(!fields.note.value.trim()||fields.note.value===assistAutoMemo)){
      fields.note.value=proposal.memo;assistAutoMemo=proposal.memo;flashFilled(fields.note);
    }
    if(proposal.tree_id&&!treeChosenByUser&&!touched.tree&&[...fields.tree.options].some(option=>option.value===proposal.tree_id)){
      // paintSuggestions는 고르지 않은 트리를 기본값으로 되돌리므로 부르지 않는다 — 중복 안내만 갱신한다.
      fields.tree.value=proposal.tree_id;flashFilled(fields.tree);
    }
    renderDuplicate();
    if(fields.assistApply)fields.assistApply.hidden=true;
  }

  function open({url,titleHint='',treeId=''}={}){
    if(!deps.getMember()?.snapshot().writable||deps.getSource?.()!=='server'){
      deps.notify?.('내 기록을 편집할 수 있을 때 확인하고 담을 수 있어요.');return false;
    }
    const parsed=parseQuickUrl(url,describe);
    if(parsed.status!=='ok'){deps.notify?.('링크 형식을 먼저 확인해 주세요.');return false;}
    const token=++revision;
    metaTitle='';metaVideoId='';metaChannel='';metaCanonical='';metaThumbnail='';metaForUrl='';
    aiDraft=null;aiDraftStatus='unavailable';touched={title:false,tags:false,emotion:false,tree:false};aiAutoTitle='';aiAutoTags='';aiAutoEmotion='';aiAutoTree='';
    const aiRow=$('scout-ai-row');if(aiRow)aiRow.hidden=true;
    const aiNotice=$('scout-ai-notice');if(aiNotice){aiNotice.hidden=true;aiNotice.textContent='';}
    fields.url.value=parsed.value;fields.title.value=titleHint||'';
    autoTitle=fields.title.value;autoTags=scoutTagCandidates(autoTitle,trees()).join('\n');
    fields.tags.value=autoTags;
    const start=fillStartFromUrl(parsed.value,'');
    fields.start.value=start===null?'':formatTimecode(start);
    fields.end.value='';
    fields.emotion.value='';emotionMenu.refresh();fields.date.value=localDateOnly();stageDate.sync();
    fields.note.value='';fields.mode.value='next';
    fields.error.textContent='';fields.firstLine.hidden=true;
    const titleError=$('scout-title-error');if(titleError){titleError.hidden=true;titleError.textContent='';}
    treeChosenByUser=false;
    preferredTreeId=String(treeId||'');
    paintSuggestions({keepTree:false});
    // This is an explicit handoff of the unsaved URL, not a save/discard of a member record.
    if($('write-panel')?.open)$('write-panel').close();
    deps.panel?.('scout-panel');
    resetAssist();
    probeAssist();
    fields.title.focus();
    startMetaFetch(parsed.value,token);
    void scenes.load(parsed.value,parsed.videoId);
    return true;
  }

  async function save(event){
    event?.preventDefault?.();
    // #823: 저장하면 기다리던 초안 요청도 끊는다(늦은 답이 저장 뒤에 덮지 않는다).
    try{aiController?.abort();}catch{}
    try{assistController?.abort();}catch{}
    stopAiWaiting();
    fields.error.textContent='';
    // #2323: 직접 쓴 긴 제목은 저장 전에 제목 칸 바로 아래에서 막는다(자동 제목은 이미 80자로 잘렸다).
    {
      const titleError=$('scout-title-error');
      const t=fields.title.value.trim();
      if(t.length>80){
        const message='순간 제목을(를) 1~80자로 적어 주세요.';
        fields.error.textContent=message;
        if(titleError){titleError.hidden=false;titleError.textContent=message;}
        fields.title.focus();
        return false;
      }
      if(titleError){titleError.hidden=true;titleError.textContent='';}
    }
    const member=deps.getMember();
    if(!member?.snapshot().writable||deps.getSource?.()!=='server'){
      fields.error.textContent='내 기록을 편집할 수 있을 때 저장해 주세요.';return false;
    }
    // #2672: 제목 조회가 아직 도는 중이면 기다리고 나서 저장한다(붙여넣고 바로 눌러도 제목이 실린다).
    if(metaPending){ try{ await metaPending; }catch{} }
    const parsed=parseQuickUrl(fields.url.value,describe);
    if(parsed.status!=='ok'){fields.error.textContent='영상 링크 주소를 확인해 주세요.';fields.url.focus();return false;}
    const tags=scoutKeywordsFromText(fields.tags.value);
    if(tags.dropped.length){
      fields.error.textContent='태그는 한 줄에 하나씩, 24자 이내로 적어 주세요. 중복도 확인해 주세요.';
      fields.tags.focus();return false;
    }
    const current=member.state();
    const tree=current.trees.find(t=>t.id===fields.tree.value);
    if(fields.tree.value&&!tree){fields.error.textContent='선택한 트리를 찾을 수 없어요. 다시 골라 주세요.';return false;}
    const picked=connections.find(entry=>connectionId(entry)===fields.connect.value)||null;
    if(picked&&(!tree||picked.treeId!==tree.id||!tree.moments.some(m=>m.id===picked.momentId))){
      fields.error.textContent='이어 볼 순간을 찾을 수 없어요. 다시 골라 주세요.';return false;
    }
    const raw={
      url:parsed.value,title:fields.title.value.trim(),note:fields.note.value,
      emotion:fields.emotion.value,date:fields.date.value,
      startSeconds:fields.start.value.trim(),endSeconds:fields.end.value.trim(),
      relation:picked&&fields.mode.value==='next'?picked.reason:'',
      ...scoutPlatformFields(parsed)
    };
    // #823 후속: 초안 상태에서 사용자가 고친 칸 이름과 초안 상태 — 글 내용은 넣지 않고 이름만 기록한다.
    const editedFields=[];
    if(touched.title)editedFields.push('title');
    if(touched.tags)editedFields.push('tags');
    if(touched.emotion)editedFields.push('emotion');
    if(touched.tree===true||treeChosenByUser)editedFields.push('tree');
    const draftStatus=['ok','partial','unavailable','timeout','cancelled'].includes(aiDraftStatus)?aiDraftStatus:'unavailable';
    const draftRecord={editedFields,draftStatus};
    try {
      // Validate the complete draft before any member write.
      validateMomentInput(raw);
      const parentId=tree?(picked&&fields.mode.value==='next'?picked.momentId:latestMomentId(tree)):'';
      if(tree&&!parentId){throw new Error('이어 붙일 순간이 없는 트리예요.');}
      let result;
      deps.holdPanel?.('scout-panel',true);
      try{
        result=tree
          ?member.apply('add',raw,{treeId:tree.id,momentId:parentId},{moment:true})
          :member.apply('new',{...raw,subject:'모아둔 순간'});
        if(picked&&fields.mode.value==='related'){
          member.apply('link',{targetId:picked.momentId},{treeId:result.treeId,momentId:result.momentId},{moment:true});
        }
        // #2548: 자동으로 채운 제안 가운데 사용자가 지운 것은 이 순간에서 다시 제안하지 않게 문서에 기억한다.
        const autoSuggested=[...new Set([...(autoTags||'').split('\n'),...(aiAutoTags||'').split('\n')].map(v=>v.trim()).filter(Boolean))];
        const deletedSuggestions=nextDismissedTagSuggestions([],autoSuggested,tags.tags);
        if(tags.tags.length||deletedSuggestions.length){
          const tagResult=deps.saveTags?.({treeId:result.treeId,momentId:result.momentId,keywords:tags.tags,dismissedTagSuggestions:deletedSuggestions,quiet:true});
          if(tagResult?.ok!==true)throw new Error('순간은 담았지만 태그를 저장하지 못했어요. 해당 순간에서 다시 붙여 주세요.');
        }
      }finally{deps.holdPanel?.('scout-panel',false);}
      // #823 후속: 고친 칸 이름과 초안 상태를 순간 메타에 남긴다(본문과 별도 칸). 실패하면 무시한다.
      try{deps.recordScoutDraft?.({treeId:result.treeId,momentId:result.momentId,...draftRecord});}catch{/* 기록 실패는 저장을 막지 않는다 */}
      ++revision;
      deps.requestClose?.('scout-panel');
      deps.notify?.('확인한 내용으로 담았어요.');
      // #2324: 저장 직후 바로 다듬을 수 있게 — 방금 담은 순간의 고치기 입구를 띄운다.
      // 창이 닫힌 뒤이므로 떠 있는 안내판(#quick-saved)의 단추를 쓴다(같은 한 벌).
      const savedEl = document.querySelector('#quick-saved');
      const refineBtn = document.querySelector('#quick-saved-refine');
      if (savedEl && refineBtn && result?.treeId && result?.momentId) {
        refineBtn.hidden = false;
        refineBtn.dataset.treeId = result.treeId;
        refineBtn.dataset.momentId = result.momentId;
        const textEl = document.querySelector('#quick-saved-text');
        if (textEl) textEl.textContent = '확인한 내용으로 담았어요';
        savedEl.hidden = false;
        clearTimeout(savedEl._2324Timer);
        savedEl._2324Timer = setTimeout(() => { savedEl.hidden = true; }, 20000);
      }
      return true;
    }catch(error){
      const message=error?.message||'저장하지 못했어요. 다시 확인해 주세요.';
      fields.error.textContent=message;
      // #2323: 제목 길이 안내는 제목 칸 바로 아래에도 붙인다 — 화면 아래에만 두지 않는다.
      const titleError=$('scout-title-error');
      if(titleError&&/순간 제목/.test(message)){titleError.hidden=false;titleError.textContent=message;fields.title.focus();}
      return false;
    }
  }

  // #2672: 주소 칸은 change뿐 아니라 입력 중에도 제목을 받는다 — 붙여넣기만 하고 바로 다른 칸을 눌러도 채워진다.
  // 같은 주소로 두 번 부르지 않게 마지막으로 조회한 주소를 기억한다.
  function refreshFromUrlInput(){
    const url=fields.url.value.trim();
    if(url&&url===metaForUrl)return;
    const parsed=parseQuickUrl(url,describe);
    ++revision;metaTitle='';metaVideoId='';metaChannel='';metaCanonical='';metaThumbnail='';
    if(parsed.status==='ok'){
      if(!fields.start.value.trim()){
        const start=fillStartFromUrl(parsed.value,'');
        if(start!==null)fields.start.value=formatTimecode(start);
      }
      startMetaFetch(parsed.value,revision);
      void scenes.load(parsed.value,parsed.videoId);
    }else{
      metaForUrl='';
      hideAiNotice();
      scenes.clear();
    }
    renderDuplicate();
  }
  fields.url.addEventListener('change',refreshFromUrlInput);
  fields.url.addEventListener('input',()=>{
    clearTimeout(metaInputTimer);
    metaInputTimer=setTimeout(refreshFromUrlInput,250);
  });
  fields.title.addEventListener('input',()=>{if(fields.title.value!==autoTitle&&fields.title.value!==aiAutoTitle)touched.title=true;});
  fields.title.addEventListener('change',refreshTagsIfAutomatic);
  fields.tags.addEventListener('input',()=>{if(fields.tags.value!==autoTags&&fields.tags.value!==aiAutoTags)touched.tags=true;paintSuggestions();});
  fields.emotion.addEventListener('change',()=>{if(!emotionMenu.isAdding())touched.emotion=true;});
  fields.start.addEventListener('input',renderDuplicate);
  fields.end.addEventListener('input',renderDuplicate);
  fields.tree.addEventListener('change',()=>{
    treeChosenByUser=true;touched.tree=true;
    const selected=connections.find(entry=>connectionId(entry)===fields.connect.value);
    if(selected&&selected.treeId!==fields.tree.value)fields.connect.value='';
    $('scout-connection-mode-row').hidden=!fields.connect.value;
    renderDuplicate();
  });
  fields.connect.addEventListener('change',()=>{
    const chosen=connections.find(entry=>connectionId(entry)===fields.connect.value);
    if(chosen){fields.tree.value=chosen.treeId;treeChosenByUser=true;}
    $('scout-connection-mode-row').hidden=!chosen;
    renderDuplicate();
  });
  $('scout-form').addEventListener('submit',save);
  $('scout-cancel').addEventListener('click',()=>deps.requestClose?.('scout-panel'));
  // #2535 B7: 기존 순간 열기 — 확인 창 셋을 닫고 이미 담은 순간을 편집기로 연다(video-dup의 [그 순간 보기]와 같은 길).
  if(fields.duplicateOpen)fields.duplicateOpen.addEventListener('click',()=>{
    const target=duplicateFound;
    if(!target)return;
    deps.requestClose?.('scout-panel');
    deps.requestClose?.('write-panel');
    deps.choose?.(target.treeId,target.momentId);
    deps.openEditor?.('edit');
  });
  $('scout-ai-cancel')?.addEventListener('click',()=>{
    try{aiController?.abort();}catch{}
    aiDraftStatus='cancelled';
    stopAiWaiting();
  });
  // #2380: AI 상담 배선 — 대화는 화면에서만 들고 창을 닫으면 지운다.
  fields.note?.addEventListener('input',()=>{assistNoteTouched=true;});
  fields.assistOpen?.addEventListener('click',()=>{
    if(fields.assistChat)fields.assistChat.hidden=false;
    fields.assistInput?.focus();
  });
  fields.assistSend?.addEventListener('click',()=>{void askAssist();});
  fields.assistCancel?.addEventListener('click',()=>{try{assistController?.abort();}catch{}});
  fields.assistApply?.addEventListener('click',applyAssist);
  $('scout-panel')?.addEventListener('close',resetAssist);
  $('scout-panel')?.addEventListener('close',()=>scenes.clear());
  return {open,save};
}
