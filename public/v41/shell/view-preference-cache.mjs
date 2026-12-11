// #1696: 계정 설정이 정본, 기기 저장은 첫 화면 로딩 전에만 쓰는 캐시다.
// 날짜, 첫 화면 카드(출처·가운데 선택), 보드 판 테마의 저장 경로를 한 곳으로 모은다.
import {normalizeDateStyle,normalizeHomeMoment,normalizeHomeCards,normalizeBoardTheme,normalizeTranslationLang,HOME_CARD_MODES,BOARD_THEMES,DEFAULT_HOME_CARDS} from '../domain.mjs';

const keys=Object.freeze({
  dateStyle:'lt41.dateStyle',
  homeMoment:'lt41.homeMoment',
  homeCards:'lt41.homeCards',
  boardTheme:'lt41.boardTheme',
  translationLang:'lt41.translationLang'
});

const normalize=(name,value,owned=false)=>{
  if(name==='dateStyle')return normalizeDateStyle(value);
  if(name==='homeMoment')return normalizeHomeMoment(value);
  if(name==='homeCards')return normalizeHomeCards(value,owned?DEFAULT_HOME_CARDS:'example');
  if(name==='boardTheme')return normalizeBoardTheme(value);
  if(name==='translationLang')return normalizeTranslationLang(value);
  throw Error('알 수 없는 화면 설정이에요.');
};

export function readViewCache(storage,name,{owned=false}={}){
  const key=keys[name];
  if(!key)throw Error('알 수 없는 화면 설정이에요.');
  let raw=null;
  try{raw=storage?.getItem?.(key)}catch{}
  if(name==='homeMoment'){
    try{return normalize(name,raw?JSON.parse(raw):null,owned)}catch{return normalize(name,null,owned)}
  }
  return normalize(name,raw,owned);
}

// 계정이 확인된 경우에는 로컬 캐시가 설정값을 덮어쓰지 않는다.
// 계정 값이 아직 없는 옛 사용자는 캐시를 임시로 읽고, 최초 로그인 때 계정으로 옮긴다.
export function readViewPreference(member,storage,name){
  const owned=member?.snapshot?.().owned===true;
  if(owned){
    // #1871: 설정만 읽을 때는 문서 전체를 복제하지 않는다.
    const prefs=typeof member.prefs==='function'?member.prefs():member.state?.()?.prefs;
    if(prefs && Object.hasOwn(prefs,name))return normalize(name,prefs[name],true);
  }
  return readViewCache(storage,name,{owned});
}

export function writeViewCache(storage,name,value){
  const key=keys[name];
  if(!key)throw Error('알 수 없는 화면 설정이에요.');
  const next=normalize(name,value,true);
  try{
    if(name==='boardTheme'&&next==='auto')storage?.removeItem?.(key);
    else if(name==='translationLang'&&!next)storage?.removeItem?.(key);
    else storage?.setItem?.(key,name==='homeMoment'?JSON.stringify(next):next);
  }catch{}
  return next;
}

export function writeViewPreference(member,storage,name,value){
  const next=normalize(name,value,member?.snapshot?.().owned===true);
  // apply가 실패하면 기기 캐시도 성공한 것처럼 바꾸지 않는다.
  if(member?.snapshot?.().owned===true)member.apply('setPrefs',{[name]:next});
  writeViewCache(storage,name,next);
  return next;
}

export function mirrorAccountViewPreferences(storage,prefs){
  if(!prefs||typeof prefs!=='object')return;
  // 날짜와 가운데 순간은 오래전부터 계정 normalizePrefs의 정식 필드.
  for(const name of ['dateStyle','homeMoment'])writeViewCache(storage,name,prefs[name]);
  // 예전 계정에 없던 두 필드는 처음 로그인 때 기기 선택을 계정에 옮긴다.
  // 서버가 값을 확정하기 전에는 그 캐시를 덮어쓰지 않는다.
  for(const name of ['homeCards','boardTheme','translationLang'])
    if(Object.hasOwn(prefs,name))writeViewCache(storage,name,prefs[name]);
}

export function legacyViewPreferences(prefs,storage){
  const patch={};
  if(!prefs||typeof prefs!=='object')return patch;
  for(const name of ['homeCards','boardTheme','translationLang']){
    if(Object.hasOwn(prefs,name))continue;
    // 기기에 명시된 선택만 계정으로 옮긴다. 기본값을 새 저장하면 첫 화면이 불필요하게 다시 그려진다.
    let saved=null;
    try{saved=storage?.getItem?.(keys[name]);}catch{}
    if(name==='homeCards'&&HOME_CARD_MODES.includes(saved))patch[name]=saved;
    if(name==='boardTheme'&&BOARD_THEMES.includes(saved))patch[name]=saved;
    if(name==='translationLang'){const lang=normalizeTranslationLang(saved);if(lang)patch[name]=lang;}
  }
  return patch;
}
