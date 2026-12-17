// #2824 D: 설정 '내 프로필' — 사람 페이지(@아이디)와 둘러보기 사람 카드에 보이는 한마디(60자)와 대표 트리를 고른다.
// 서버 길: GET·PUT /api/community/me/profile. 모양 검사(줄바꿈·주소·이메일·전화번호)와 대표 트리 자격(내 트리·공개·소개 켬·둘러보기에 나옴)은
// 서버가 다시 한다 — 화면은 글자 수만 미리 세고, 서버가 준 오류 코드를 사전 문구로 바꾼다.
// 로그아웃 상태에서는 칸을 숨긴다. 설정 창이 열려 있으면 토스트가 숨겨지므로, 저장 결과는 칸 안의 한 줄(role=status)로 알린다.
// 프로필 탭은 큰 화면에서 이미 창 높이를 거의 다 쓴다. 다른 탭과 같은 비율(#987 큰 화면 비율)을 지키려고, 칸은 접힌 채로 두고
// 공개 아이디 저장 단추 옆 '내 프로필' 단추(aria-expanded)로 연다. 단추가 없는 옛 화면에서는 칸을 바로 보인다.
import {createCommunityApi} from '../community-api.mjs';
import {t,onLangChange} from '../i18n/index.mjs';

export const PEOPLE_PROFILE_BIO_MAX=60;
const bioLength=text=>[...String(text||'')].length;

/** 서버 오류 코드 → 사전 키. 모르는 코드는 일반 실패 문구. */
export function peopleProfileErrorKey(answer){
 const code=String(answer?.code||'');
 if(answer?.status===401)return 'settings.peopleProfileNeedLogin';
 if(answer?.status===429||code==='rate_limited')return 'settings.peopleProfileTooFast';
 const known={
  profile_bio_too_long:'settings.peopleProfileBioTooLong',
  profile_bio_newline:'settings.peopleProfileBioNewline',
  profile_bio_contact:'settings.peopleProfileBioContact',
  profile_bio_invalid:'settings.peopleProfileBioInvalid',
  profile_tree_not_public:'settings.peopleProfileTreeNotPublic',
  profile_tree_invalid:'settings.peopleProfileTreeNotPublic',
  member_write_restricted:'settings.peopleProfileRestricted',
  profile_unavailable:'settings.peopleProfileUnavailable'
 };
 return known[code]||'settings.peopleProfileSaveFailed';
}

export function mountPeopleProfileSettings({$,api=createCommunityApi({})}={}){
 const section=()=>$('account-settings-people-profile');
 const toggle=()=>$('people-profile-toggle');
 let available=false;
 let open=false;
 let toggleBound=false;
 let profile=null;
 let state='loading';
 let busy=false;
 let built=false;
 // 저장하는 동안·실패한 뒤에 다시 그려도 사용자가 고른 대표 트리를 지킨다(null이면 서버 값).
 let pendingTree=null;
 const nodes={};
 const make=(tag,props={})=>Object.assign(document.createElement(tag),props);

 function build(){
  const box=section();
  if(!box||built)return !!box;
  built=true;
  nodes.note=make('p',{className:'panel-note'});
  nodes.loading=make('p',{className:'panel-note'});
  nodes.form=make('form',{id:'people-profile-form',noValidate:true});
  // 한마디 줄
  const bioRow=make('div',{className:'settings-row'});bioRow.setAttribute('role','group');bioRow.setAttribute('aria-labelledby','people-profile-bio-label');
  nodes.bioLabel=make('label',{className:'settings-label',id:'people-profile-bio-label',htmlFor:'people-profile-bio'});
  nodes.bio=make('input',{id:'people-profile-bio',maxLength:PEOPLE_PROFILE_BIO_MAX,autocomplete:'off',spellcheck:false});
  nodes.bio.setAttribute('aria-describedby','people-profile-bio-rule people-profile-bio-count');
  bioRow.append(nodes.bioLabel,nodes.bio);
  nodes.count=make('p',{className:'panel-note settings-people-profile-count',id:'people-profile-bio-count'});
  nodes.count.setAttribute('aria-live','polite');
  nodes.rule=make('p',{className:'panel-note',id:'people-profile-bio-rule'});
  nodes.hidden=make('p',{className:'panel-note settings-people-profile-warn',id:'people-profile-bio-hidden',hidden:true});
  // 대표 트리 줄
  const treeRow=make('div',{className:'settings-row'});treeRow.setAttribute('role','group');treeRow.setAttribute('aria-labelledby','people-profile-tree-label');
  nodes.treeLabel=make('label',{className:'settings-label',id:'people-profile-tree-label',htmlFor:'people-profile-tree'});
  nodes.tree=make('select',{id:'people-profile-tree'});
  nodes.tree.setAttribute('aria-describedby','people-profile-tree-note');
  treeRow.append(nodes.treeLabel,nodes.tree);
  nodes.treeNote=make('p',{className:'panel-note',id:'people-profile-tree-note'});
  nodes.error=make('p',{id:'people-profile-error',className:'settings-people-profile-error'});nodes.error.setAttribute('role','alert');
  nodes.status=make('p',{id:'people-profile-status',className:'panel-note'});nodes.status.setAttribute('role','status');
  const actions=make('div',{className:'button-row'});
  nodes.save=make('button',{type:'submit',className:'primary',id:'people-profile-save'});
  actions.append(nodes.save);
  nodes.form.append(bioRow,nodes.count,nodes.rule,nodes.hidden,treeRow,nodes.treeNote,nodes.error,actions,nodes.status);
  box.append(nodes.note,nodes.loading,nodes.form);
  nodes.bio.addEventListener('input',()=>{paintCount();nodes.error.textContent='';nodes.status.textContent='';});
  nodes.tree.addEventListener('change',()=>{nodes.error.textContent='';nodes.status.textContent='';paintTreeNote();});
  nodes.form.addEventListener('submit',event=>{event.preventDefault();void save();});
  return true;
 }
 function paintOpen(){
  const box=section(),button=toggle();
  if(button){button.hidden=!available;button.setAttribute('aria-expanded',String(available&&open));}
  if(box)box.hidden=!(available&&(open||!button));
 }
 function bindToggle(){
  const button=toggle();
  if(!button||toggleBound)return;
  toggleBound=true;
  button.addEventListener('click',()=>{
   open=!open;paintOpen();
   if(open)section()?.scrollIntoView?.({block:'nearest'});
  });
 }
 function setSection(shown){available=!!shown;bindToggle();paintOpen();}
 function paintCount(){
  const used=bioLength(nodes.bio.value.trim());
  nodes.count.textContent=t('settings.peopleProfileBioCount',{count:used,max:PEOPLE_PROFILE_BIO_MAX});
  nodes.count.classList.toggle('is-over',used>PEOPLE_PROFILE_BIO_MAX);
 }
 function choices(){return Array.isArray(profile?.choices)?profile.choices.filter(row=>row&&typeof row.treeId==='string'):[];}
 function paintTreeNote(){
  const list=choices();
  const picked=nodes.tree.value;
  let key='settings.peopleProfileTreeNote';
  if(!list.length)key='settings.peopleProfileTreeNone';
  else if(!picked&&profile?.representativeTreeId&&!profile.representativeActive)key='settings.peopleProfileTreeInactive';
  nodes.treeNote.textContent=t(key);
 }
 function paintTrees(){
  const list=choices();
  const keep=pendingTree!==null?pendingTree:(profile?.representativeActive?profile.representativeTreeId:'');
  const auto=make('option',{value:'',textContent:t('settings.peopleProfileTreeAuto')});
  nodes.tree.replaceChildren(auto,...list.map(row=>make('option',{value:row.treeId,textContent:String(row.title||'').trim()||t('person.treeUntitled')})));
  nodes.tree.value=list.some(row=>row.treeId===keep)?keep:'';
  nodes.tree.disabled=busy||!list.length;
  paintTreeNote();
 }
 function paintText(){
  nodes.note.textContent=t('settings.peopleProfileNote');
  nodes.bioLabel.textContent=t('settings.peopleProfileBio');
  nodes.bio.placeholder=t('settings.peopleProfileBioPlaceholder');
  nodes.rule.textContent=t('settings.peopleProfileBioRule',{max:PEOPLE_PROFILE_BIO_MAX});
  nodes.hidden.textContent=t('settings.peopleProfileBioHidden');
  nodes.treeLabel.textContent=t('settings.peopleProfileTree');
  nodes.save.textContent=t('settings.peopleProfileSave');
  const title=section()?.querySelector('h3');if(title)title.textContent=t('settings.peopleProfileTitle');
 }
 function paint(){
  if(!build())return;
  paintText();
  nodes.loading.hidden=state==='ready';
  nodes.form.hidden=state!=='ready';
  nodes.loading.textContent=state==='fail'?t('settings.peopleProfileLoadFailed'):t('settings.loading');
  if(state!=='ready')return;
  nodes.hidden.hidden=!profile?.bioHidden;
  nodes.bio.disabled=busy;
  nodes.save.disabled=busy;
  if(busy)nodes.save.setAttribute('aria-busy','true');else nodes.save.removeAttribute('aria-busy');
  paintCount();
  paintTrees();
 }
 function fill(next){
  profile=next&&typeof next==='object'?next:{};
  if(nodes.bio)nodes.bio.value=typeof profile.bio==='string'?profile.bio:'';
 }
 async function save(){
  if(busy||state!=='ready')return;
  const bio=nodes.bio.value.trim();
  nodes.error.textContent='';nodes.status.textContent='';
  if(bioLength(bio)>PEOPLE_PROFILE_BIO_MAX){nodes.error.textContent=t('settings.peopleProfileBioTooLong');nodes.bio.focus();return;}
  const treeId=nodes.tree.value;
  pendingTree=treeId;
  busy=true;paint();
  const answer=await api.saveMyProfile({bio:bio||null,representativeTreeId:treeId||null});
  busy=false;
  if(!answer?.ok){
   paint();
   pendingTree=null;
   const key=peopleProfileErrorKey(answer);
   nodes.error.textContent=t(key);
   if(key.startsWith('settings.peopleProfileBio'))nodes.bio.focus();
   return;
  }
  pendingTree=null;
  fill(answer.profile);
  paint();
  nodes.status.textContent=t('settings.peopleProfileSaved');
 }
 async function load(){
  // 로그아웃 상태면 요청하지 않고 칸을 숨긴다.
  if(document.body?.dataset?.member!=='in'){setSection(false);state='login';return;}
  if(!build())return;
  // 설정을 열 때마다 접힌 채로 시작한다.
  open=false;
  setSection(true);
  state='loading';busy=false;pendingTree=null;paint();
  nodes.error.textContent='';nodes.status.textContent='';
  const answer=await api.myProfile();
  if(!answer?.ok){
   if(answer?.status===401){setSection(false);state='login';return;}
   state='fail';paint();return;
  }
  fill(answer.profile);
  state='ready';paint();
 }
 // 설정을 열 때 reload()로 읽는다(시작할 때마다 요청하지 않는다).
 try{onLangChange(()=>{if(built)paint();});}catch{}
 return {reload:load};
}
