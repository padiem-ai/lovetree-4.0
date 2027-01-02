// 찾기 화면의 말(find.js). 찾기는 여섯 말로 쓰는 곳이라 디자인 11판에서 더해진 말도 여섯 말로 둔다.
const KO={
  seek:'사람, 순간, 트리, 속마음 찾기',recent:'최근 찾은 말',wipe:'지우기',people:'사람',feel:'지금 어떤 기분이에요?',ways:'이렇게 찾아도 돼요',
  none:'내 것과 다른 러비가 공개한 것에서 찾았어요',tube:'유튜브에서 ‘{x}’ 찾기 ↗'
};
const MORE={
 en:{seek:'Search people, moments, trees, feelings',recent:'Recent searches',wipe:'Clear',people:'People',feel:'How do you feel right now?',ways:'You can also try',none:'Searched yours and what other lovees made public',tube:'Search ‘{x}’ on YouTube ↗'},
 ja:{seek:'人、瞬間、ツリー、気持ちをさがす',recent:'最近さがした言葉',wipe:'消す',people:'人',feel:'いまどんな気分？',ways:'こんなさがし方も',none:'自分のものと、ほかのラビーが公開したものからさがしました',tube:'YouTubeで「{x}」をさがす ↗'},
 es:{seek:'Busca personas, momentos, árboles, notas',recent:'Búsquedas recientes',wipe:'Borrar',people:'Personas',feel:'¿Cómo te sientes ahora?',ways:'También puedes probar',none:'Buscamos en lo tuyo y en lo que otros hicieron público',tube:'Buscar «{x}» en YouTube ↗'},
 pt:{seek:'Busque pessoas, momentos, árvores, notas',recent:'Buscas recentes',wipe:'Limpar',people:'Pessoas',feel:'Como você está agora?',ways:'Você também pode tentar',none:'Buscamos no que é seu e no que outros deixaram público',tube:'Buscar “{x}” no YouTube ↗'},
 th:{seek:'ค้นหาคน โมเมนต์ ต้นไม้ ความรู้สึก',recent:'คำที่ค้นหาล่าสุด',wipe:'ลบ',people:'คน',feel:'ตอนนี้รู้สึกอย่างไร',ways:'ลองค้นแบบนี้ก็ได้',none:'ค้นจากของฉันและที่คนอื่นเปิดเผย',tube:'ค้นหา “{x}” ใน YouTube ↗'}
};
export const keys=Object.keys(KO);
export const SW=(k,v={})=>(MORE[typeof Lang==='object'?Lang.now:'']?.[k]??KO[k]??k).replace(/\{(\w+)\}/g,(_,x)=>v[x]??'');

// 작품 찾기 길은 검색 화면을 열 때만 준비한다. 검색한 사람이 직접 열면 자료를 받는다.
import {WK} from './work51-words.js';
export function workGem(w){
 if(Lang.now!=='ko'||!/(?:^|\s)(?:ai\s*)?bl(?:$|\s|드라마)|비엘/i.test(w))return null;
 const s=LT.el('section','finds');
 s.append(LT.button('line',WK('workGem'),()=>import('/v51/moments11.js').then(m=>{if(LT.here().split('?')[0]==='/find'){m.pick('bl9');LT.go('/moments')}})));
 return s
}
