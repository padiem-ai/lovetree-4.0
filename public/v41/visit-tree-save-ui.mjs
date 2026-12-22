import {createShareApi} from './share-api.mjs';
import {youtubeIdFrom} from './youtube-id.mjs';
import {loginUrlWithTheme, readTheme} from './header-state.mjs';

const SHARE_ID=/^[A-Za-z0-9_-]{20,64}$/;
const CHUNK=30;
const el=(tag,cls='',text='')=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text)node.textContent=text;
  return node;
};
const say=(key,ko,vars)=>{
  try{
    const api=globalThis.LT41_I18N;
    const v=api?.t?.(key,vars);
    if(typeof v==='string'&&v&&v!==key)return v;
  }catch{}
  let text=ko;
  if(vars)for(const [name,val] of Object.entries(vars))text=text.split('{'+name+'}').join(String(val??''));
  return text;
};
const newOption=(label,value)=>{const node=el('option','',label);node.value=value;return node;};
const activeShare=()=>{
  const state=globalThis.LT41;
  if(!state?.visitReadOnly)return '';
  return SHARE_ID.test(state.shareId||'') ? state.shareId : '';
};
const requestKey=()=> 'visit-tree-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
export const duplicateKeyOf=moment=>{
  const youtube=youtubeIdFrom(moment.url||'',{allowThumbnail:false});
  return youtube
    ? JSON.stringify(['youtube',youtube,moment.startSeconds||0,moment.endSeconds||0])
    : moment.url||'';
};

export function mountVisitTreeSave() {
  if(typeof document==='undefined'||document.getElementById('visit-tree-save-actions'))return;
  const header=document.querySelector('.app-header .header-actions');
  if(!header)return;
  const api=createShareApi();
  const actions=el('span','visit-tree-save-actions');
  actions.id='visit-tree-save-actions';actions.hidden=true;
  const copyTree=el('button','visit-tree-save-button',say('visit.saveTree','트리째 담기'));
  copyTree.type='button';copyTree.dataset.communityAction='visit-tree-save';
  const copyMoment=el('button','visit-tree-save-button',say('visit.saveMoment','순간 하나 담기'));
  copyMoment.type='button';copyMoment.dataset.communityAction='visit-moment-save';
  actions.append(copyTree,copyMoment);
  // #2243: 휴대폰 세로(stage-insets가 data-book-fab를 단다)에서는 우하단 '담기' 단추 하나가 위 두 단추의
  // 메뉴를 연다. 다른 화면에서는 CSS가 단추를 숨긴다. 단추는 메뉴 밖 형제 요소라 메뉴 단추 수는 그대로다.
  const fab=el('button','visit-tree-save-fab',say('visit.save','담기'));
  fab.type='button';fab.setAttribute('aria-label',say('visit.save','담기'));fab.setAttribute('aria-haspopup','true');fab.setAttribute('aria-expanded','false');
  header.insertBefore(actions,header.querySelector('.account-slot'));
  header.insertBefore(fab,header.querySelector('.account-slot'));
  const setMenu=open=>{actions.toggleAttribute('data-open',open);fab.setAttribute('aria-expanded',String(open));};
  fab.onclick=()=>setMenu(!actions.hasAttribute('data-open'));
  copyTree.addEventListener('click',()=>setMenu(false));
  copyMoment.addEventListener('click',()=>setMenu(false));
  // 책은 iframe 안에서 눌리므로 iframe 문서에도 같은 바깥 누름·Esc 처리를 건다.
  const outsidePress=e=>{
    if(actions.hasAttribute('data-open')&&e.target!==fab&&!actions.contains(e.target))setMenu(false);
  };
  const escapeKey=e=>{
    if(e.key==='Escape'&&actions.hasAttribute('data-open')){setMenu(false);fab.focus();}
  };
  document.addEventListener('pointerdown',outsidePress,true);
  document.addEventListener('keydown',escapeKey,true);
  const boundFrameDocuments=new WeakSet();
  const bindFrame=frame=>{
    try{
      const doc=frame.contentDocument,win=frame.contentWindow;
      if(!doc||!win||boundFrameDocuments.has(doc))return;
      boundFrameDocuments.add(doc);
      win.addEventListener('pointerdown',outsidePress,true);
      doc.addEventListener('keydown',escapeKey,true);
    }catch{}
  };
  for(const frame of document.querySelectorAll('iframe')){
    frame.addEventListener('load',()=>bindFrame(frame),true);
    bindFrame(frame);
  }

  const dialog=el('dialog','visit-tree-save-dialog');
  dialog.id='visit-tree-save-dialog';
  dialog.setAttribute('aria-labelledby','visit-tree-save-heading');
  const heading=el('h2','',say('visit.saveTree','트리째 담기'));heading.id='visit-tree-save-heading';
  const close=el('button','visit-tree-save-close',say('visit.close','닫기'));close.type='button';close.setAttribute('aria-label',say('visit.closeAria','담기 창 닫기'));
  close.onclick=()=>dialog.close();
  const head=el('header','visit-tree-save-head');head.append(heading,close);
  const message=el('p','visit-tree-save-status');message.setAttribute('role','status');
  const body=el('div','visit-tree-save-body');
  const footer=el('div','visit-tree-save-footer');
  const save=el('button','visit-tree-save-submit',say('visit.save','담기'));
  save.type='button';save.disabled=true;
  footer.append(save);
  dialog.append(head,message,body,footer);
  document.body.append(dialog);
  let active=0;
  const status=(text='')=>{message.textContent=text;message.hidden=!text;};
  const sync=()=>{actions.hidden=!globalThis.LT41_VISIT_READ_ONLY;};
  window.addEventListener('lt41-visit-storage-mode',sync);
  window.addEventListener('hashchange',sync);
  sync();
  const addRow=(label,control)=>{
    const row=el('label','visit-tree-save-row');row.append(el('span','',label),control);return row;
  };
  const report=(text,href='')=>{
    save.disabled=true;
    body.replaceChildren();
    status(text);
    if(href){
      const a=el('a','visit-tree-save-open',say('visit.openShelf','내 서재에서 보기'));
      a.href=href;
      body.append(a);
      a.focus();
    }
  };
  const showLogin=()=>{
    report(say('visit.loginRequired','담으려면 로그인이 필요합니다.'));
    const link=el('a','visit-tree-save-open',say('visit.login','로그인'));
    // #3073: 방문 화면의 로그인 링크도 테마·지금 화면 언어를 달고 공용 로그인으로 간다.
    link.href=loginUrlWithTheme('/auth/login?next='+encodeURIComponent(location.pathname+location.search+location.hash),readTheme(globalThis.localStorage));
    body.append(link);
  };

  async function open(mode) {
    const shareId=activeShare();
    if(!shareId)return;
    const current=++active;
    heading.textContent=mode==='tree'?say('visit.saveTree','트리째 담기'):say('visit.saveMoment','순간 하나 담기');
    body.replaceChildren();status(say('visit.loading','공개 기록과 내 서재를 불러오는 중입니다.'));
    save.disabled=true;
    dialog.showModal();
    const [source,target]=await Promise.all([api.read(shareId),api.readSaveTargets()]);
    if(current!==active||!dialog.open)return;
    if(!source?.ok||!source.tree?.moments?.length){report(source?.message||say('visit.openFailed','공개 기록을 열 수 없습니다.'));return;}
    if(!target?.ok){if(target?.status===401)showLogin();else report(target?.message||say('visit.shelfFailed','내 서재를 불러올 수 없습니다.'));return;}
    const currentMoment=globalThis.LT41?.momentId;
    const moments=mode==='moment' && currentMoment
      ? [...source.tree.moments.filter(m=>m.id===currentMoment),...source.tree.moments.filter(m=>m.id!==currentMoment)]
      : source.tree.moments;
    const targetTree=el('select','visit-tree-save-select');
    if(mode==='tree')targetTree.append(newOption(say('visit.newTreeOption','새 트리로 만들기 ({title})',{title:source.tree.title||say('visit.publicTree','공개 트리')}),''));
    for(const t of target.trees||[])targetTree.append(newOption(t.title||say('visit.myTree','내 트리'),t.id));
    if(mode==='moment' && !(target.trees||[]).length){report(say('visit.needTargetTree','순간을 담을 내 트리를 먼저 만들어 주세요.'));return;}

    const duplicate=el('input','visit-tree-save-duplicate');
    duplicate.type='checkbox';
    const chronological=el('input','visit-tree-save-chronological');
    chronological.type='checkbox';
    const options=el('div','visit-tree-save-options');
    options.append(addRow(say('visit.target','담을 곳'),targetTree),addRow(say('visit.allowDuplicate','이미 있는 영상도 담기'),duplicate));
    if(mode==='tree')options.append(addRow(say('visit.chronological','날짜순으로 펼쳐서 담기'),chronological));
    body.append(options);

    const candidates=el('div','visit-tree-save-list');
    candidates.setAttribute('role','group');
    candidates.setAttribute('aria-label',say('visit.pickMomentsAria','담을 순간 선택'));
    body.append(candidates);
    const selected=new Set(moments.map(m=>m.id));
    let visible=0,targetMoments=[];
    const difference=el('p','visit-tree-save-difference');body.append(difference);
    const more=el('button','visit-tree-save-more',say('visit.more','더 보기'));more.type='button';
    body.append(more);

    const targetCache=new Map();
    const collectDuplicate=async ()=>{
      if(!targetTree.value){targetMoments=[];updateDuplicate();return;}
      const treeId=targetTree.value;
      if(!targetCache.has(treeId))targetCache.set(treeId,api.readSaveTargetsTree(treeId));
      const answer=await targetCache.get(treeId);
      if(current!==active||!dialog.open||targetTree.value!==treeId)return;
      targetMoments=answer?.ok ? (answer.tree?.moments||[]) : [];
      updateDuplicate();
    };
    const updateDuplicate=()=>{
      const owned=new Set(targetMoments.map(duplicateKeyOf).filter(Boolean));
      for(const label of candidates.querySelectorAll('[data-source-moment-id]')){
        const original=moments.find(m=>m.id===label.dataset.sourceMomentId);
        const found=original&&owned.has(duplicateKeyOf(original));
        const badge=label.querySelector('.visit-tree-save-present');
        badge.hidden=!found;
      }
      difference.textContent=say('visit.selection','선택 {selected}개 / 공개 순간 {total}개',{selected:selected.size,total:moments.length});
    };
    const addBatch=()=>{
      const end=Math.min(moments.length,visible+CHUNK);
      for(let i=visible;i<end;i++){
        const m=moments[i];
        const label=el('label','visit-tree-save-moment');
        label.dataset.sourceMomentId=m.id;
        const input=el('input');input.type=mode==='moment'?'radio':'checkbox';
        input.name='visit-tree-save-moment';input.value=m.id;
        input.checked=mode==='tree'||m.id===(globalThis.LT41?.momentId||moments[0]?.id);
        if(mode==='moment'){if(input.checked)selected.clear();else input.checked=false;}
        input.addEventListener('change',()=>{
          if(mode==='moment'){selected.clear();if(input.checked)selected.add(m.id);}
          else if(input.checked)selected.add(m.id);else selected.delete(m.id);
          difference.textContent=say('visit.selection','선택 {selected}개 / 공개 순간 {total}개',{selected:selected.size,total:moments.length});
          save.disabled=!selected.size;
        });
        const title=el('span','visit-tree-save-moment-name',m.title||m.date||say('visit.momentFallback','순간'));
        const badge=el('small','visit-tree-save-present',say('visit.alreadyPresent','이미 있음'));badge.hidden=true;
        label.append(input,title,badge);candidates.append(label);
        if(mode==='moment'&&input.checked)selected.add(m.id);
      }
      visible=end;
      more.hidden=visible===moments.length;
      updateDuplicate();
      save.disabled=!selected.size;
    };
    if(mode==='moment')selected.clear();
    more.onclick=addBatch;
    targetTree.onchange=()=>{status('');void collectDuplicate();};
    addBatch();
    await collectDuplicate();
    status(say('visit.untickHint','원하지 않는 순간은 체크를 해제하세요.'));
    save.onclick=async ()=>{
      if(!selected.size)return;
      save.disabled=true;status(say('visit.saving','담는 중입니다. 화면을 닫지 마세요.'));
      const base={treeId:targetTree.value||undefined,expectedSubject:target.subject,expectedRevision:target.revision};
      const key=requestKey();
      const reply=mode==='tree'
        ? await api.saveVisitTree(shareId,{...base,momentIds:[...selected],allowDuplicate:duplicate.checked,order:chronological.checked?'date':'original'},key)
        : await api.saveVisitMoment(shareId,[...selected][0],{...base,allowDuplicate:duplicate.checked},key);
      if(current!==active||!dialog.open)return;
      if(reply?.ok){
        const count=mode==='tree'?reply.copied||0:1;
        report(count?say('visit.savedReport','{count}개 담았습니다.',{count}):say('visit.alreadySaved','이미 있는 순간이어서 추가하지 않았습니다.'),'/v41/#my/shelf');
        return;
      }
      if(reply?.status===401){showLogin();return;}
      if(reply?.code==='revision_conflict'){
        status(say('visit.revisionConflict','다른 화면에서 내 서재가 바뀌었습니다. 창을 닫고 다시 열어 주세요.'));
      }else status(reply?.message||say('visit.saveFailed','담지 못했습니다. 다시 시도해 주세요.'));
      save.disabled=false;
    };
  }
  dialog.addEventListener('close',()=>{
    active+=1;save.onclick=null;
    // #2243: 휴대폰 세로 단추로 연 창을 닫으면 초점을 그 단추로 돌려준다(메뉴 단추는 이미 숨었다).
    if(fab.getClientRects().length)fab.focus();
  });
  copyTree.onclick=()=>void open('tree');
  copyMoment.onclick=()=>void open('moment');
}
