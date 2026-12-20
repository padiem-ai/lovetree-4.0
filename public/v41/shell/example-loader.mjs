// 예시 기록의 지연 불러오기.
import { getLang, t } from '../i18n/index.mjs';

// #2805: 예시 자료(example.mjs)는 우리가 넣은 데모 글이라 화면 언어가 en이면 영어 값(titleEn·whyNextEn·memoEn)을,
// ja면 일본어 값(titleJa·whyNextJa·memoJa)을 쓴다(없으면 영어, 그다음 한국어).
// 회원 기록에는 이런 칸이 없으므로 회원이 쓴 제목·메모는 옮기지 않는다. 원본 모듈 값은 건드리지 않고 새 객체로 만든다.
function localizedDemo(tree){
  const lang=getLang();
  if(!tree||lang==='ko')return tree;
  const ja=lang==='ja';
  const pick=(j,e,k)=>ja?(j||e||k):(e||k);
  const momentOf=m=>({...m,title:pick(m.titleJa,m.titleEn,m.title),memo:m.memo?pick(m.memoJa,m.memoEn,m.memo):m.memo,whyNext:pick(m.whyNextJa,m.whyNextEn,m.whyNext),emotion:m.emotion?t(m.emotion):m.emotion});
  const demoData=tree.demoData?{...tree.demoData,title:pick(tree.demoData.titleJa,tree.demoData.titleEn,tree.demoData.title),moments:(tree.demoData.moments||[]).map(momentOf)}:tree.demoData;
  return {
    ...tree,
    title:pick(tree.titleJa,tree.titleEn,tree.title),
    moments:(tree.moments||[]).map(m=>({...momentOf(m),note:pick(m.noteJa,m.noteEn,m.note)})),
    edges:(tree.edges||[]).map(e=>({...e,reason:pick(e.reasonJa,e.reasonEn,e.reason)})),
    demoData
  };
}

export function createExampleLoader(ctx){
  let exampleTree, examplePromise, exampleInitializing;
  function loadExampleTree(){if(!examplePromise)examplePromise=import('../example.mjs').then(mod=>{exampleTree=localizedDemo(mod.exampleTree);return exampleTree});return examplePromise;}
  Object.defineProperties(ctx,{
    exampleTree:{get:()=>exampleTree,set:value=>{exampleTree=value;}},
    exampleInitializing:{get:()=>exampleInitializing,set:value=>{exampleInitializing=value;}},
    loadExampleTree:{value:loadExampleTree}
  });
  return {mount(){
    // #1026 E: 예시 데이터(1MB)는 정적으로 부르지 않는다 — 로그인 사용자의 화면 로딩을 막지 않게
    // 예시가 실제로 필요한 순간에만 동적으로 부른다(로그아웃 첫 화면, 예시 카드 열기, 예시 둘러보기).
    exampleTree=null,examplePromise=null,exampleInitializing=false;
  }};
}
