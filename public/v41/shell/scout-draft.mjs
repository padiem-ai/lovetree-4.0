// #823: independent editable scout draft. Opening, editing and closing never persist.
import {fetchVideoMetadata} from '../video-title.mjs';
import {parseQuickUrl} from '../quick-add.mjs';
import {formatTimecode,fillStartFromUrl,validateMomentInput,latestMomentId} from '../domain.mjs';
import {localDateOnly} from '../local-date.mjs';
import {getScoutSuggestions,scoutTagCandidates,findScoutDuplicate,scoutKeywordsFromText} from '../scout-draft.mjs';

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
    duplicate:$('scout-duplicate'),firstLine:$('scout-first-line')
  };
  let revision=0,metaTitle='',metaVideoId='',autoTitle='',autoTags='';
  let treeChosenByUser=false,connections=[];

  function trees(){return deps.listTrees?.()||[]}
  function draft(){
    return {url:fields.url.value.trim(),title:fields.title.value.trim(),
      keywords:scoutKeywordsFromText(fields.tags.value).tags,
      startSeconds:fields.start.value.trim(),endSeconds:fields.end.value.trim(),
      emotion:fields.emotion.value,date:fields.date.value,note:fields.note.value};
  }
  function renderDuplicate(){
    const found=findScoutDuplicate(trees(),draft(),fields.tree.value);
    fields.duplicate.hidden=!found;
    fields.duplicate.textContent=found?'이 트리에 같은 영상의 겹치는 순간이 이미 있어요. 내용을 확인하고 담아 주세요.':'';
  }
  const connectionId=row=>JSON.stringify([row.treeId,row.momentId]);
  function paintSuggestions({keepTree=true}={}){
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
    fields.tree.value=treeOptions.some(item=>item.treeId===prior)?prior:treeOptions[0].treeId;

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

  async function readVideoTitle(url,token){
    const parsed=parseQuickUrl(url,describe);
    if(parsed.status!=='ok'||parsed.kind!=='youtube'||!parsed.videoId)return;
    let timer=null;
    const wait=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),4000);});
    let metadata;
    try{metadata=await Promise.race([fetchVideoMetadata(parsed.videoId,fetchImpl),wait]);}
    finally{clearTimeout(timer);}
    if(token!==revision||!$('scout-panel').open||fields.url.value.trim()!==url||!metadata?.title)return;
    metaTitle=metadata.title;metaVideoId=parsed.videoId;
    if(!fields.title.value.trim()||fields.title.value===autoTitle){
      fields.title.value=metadata.title;
      autoTitle=metadata.title;
      refreshTagsIfAutomatic();
    }
  }

  function open({url,titleHint=''}={}){
    if(!deps.getMember()?.snapshot().writable||deps.getSource?.()!=='server'){
      deps.notify?.('내 기록을 편집할 수 있을 때 초안을 열 수 있어요.');return false;
    }
    const parsed=parseQuickUrl(url,describe);
    if(parsed.status!=='ok'){deps.notify?.('링크 형식을 먼저 확인해 주세요.');return false;}
    const token=++revision;
    metaTitle='';metaVideoId='';
    fields.url.value=parsed.value;fields.title.value=titleHint||'';
    autoTitle=fields.title.value;autoTags=scoutTagCandidates(autoTitle,trees()).join('\n');
    fields.tags.value=autoTags;
    const start=fillStartFromUrl(parsed.value,'');
    fields.start.value=start===null?'':formatTimecode(start);
    fields.end.value='';
    fields.emotion.value='';fields.date.value=localDateOnly();
    fields.note.value='';fields.mode.value='next';
    fields.error.textContent='';fields.firstLine.hidden=true;
    treeChosenByUser=false;
    paintSuggestions({keepTree:false});
    // This is an explicit handoff of the unsaved URL, not a save/discard of a member record.
    if($('write-panel')?.open)$('write-panel').close();
    deps.panel?.('scout-panel');
    fields.title.focus();
    void readVideoTitle(parsed.value,token);
    return true;
  }

  function save(event){
    event?.preventDefault?.();
    fields.error.textContent='';
    const member=deps.getMember();
    if(!member?.snapshot().writable||deps.getSource?.()!=='server'){
      fields.error.textContent='내 기록을 편집할 수 있을 때 저장해 주세요.';return false;
    }
    const parsed=parseQuickUrl(fields.url.value,describe);
    if(parsed.status!=='ok'){fields.error.textContent='영상 링크 주소를 확인해 주세요.';fields.url.focus();return false;}
    const tags=scoutKeywordsFromText(fields.tags.value);
    if(tags.dropped.length){
      fields.error.textContent='꼬리표는 한 줄에 하나씩, 24자 이내로 적어 주세요. 중복도 확인해 주세요.';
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
      ...(parsed.videoId===metaVideoId&&metaTitle?{mediaMetadata:{title:metaTitle}}:{})
    };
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
        if(tags.tags.length){
          const tagResult=deps.saveTags?.({treeId:result.treeId,momentId:result.momentId,keywords:tags.tags,quiet:true});
          if(tagResult?.ok!==true)throw new Error('순간은 담았지만 꼬리표를 저장하지 못했어요. 해당 순간에서 다시 붙여 주세요.');
        }
      }finally{deps.holdPanel?.('scout-panel',false);}
      ++revision;
      deps.requestClose?.('scout-panel');
      deps.notify?.('초안을 확인한 내용으로 담았어요.');
      return true;
    }catch(error){
      fields.error.textContent=error?.message||'저장하지 못했어요. 다시 확인해 주세요.';
      return false;
    }
  }

  fields.url.addEventListener('change',()=>{
    const url=fields.url.value.trim();
    const parsed=parseQuickUrl(url,describe);
    ++revision;metaTitle='';metaVideoId='';
    if(parsed.status==='ok'){
      if(!fields.start.value.trim()){
        const start=fillStartFromUrl(parsed.value,'');
        if(start!==null)fields.start.value=formatTimecode(start);
      }
      void readVideoTitle(parsed.value,revision);
    }
    renderDuplicate();
  });
  fields.title.addEventListener('change',refreshTagsIfAutomatic);
  fields.tags.addEventListener('input',()=>paintSuggestions());
  fields.start.addEventListener('input',renderDuplicate);
  fields.end.addEventListener('input',renderDuplicate);
  fields.tree.addEventListener('change',()=>{
    treeChosenByUser=true;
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
  return {open,save};
}
