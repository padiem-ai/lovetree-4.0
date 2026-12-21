// #2932: 첫 화면 추천·제안 질문에서 모델이 도구만 고르고 글을 비워도, 문맥의 가수·태그·최근 근거로
// 화면이 짧은 추천 글을 채운다. 추천 질문 판별과 근거 모으기만 맡는다(저장·실행 없음).
import { parseTag } from '../tags.mjs';
import { getLang } from '../i18n/index.mjs';
import { isHomeScreen, isRecommendationQuestion } from './screen-context.mjs';
export { isHomeScreen, isRecommendationQuestion };

export function isHomeRecommendationQuestion(ctx, question) {
  return isHomeScreen(ctx?.current) && isRecommendationQuestion(question);
}

function uniquePush(list, value, max = 8) {
  if (typeof value !== 'string') return;
  const text = value.trim();
  if (!text || list.includes(text) || list.length >= max) return;
  list.push(text);
}

export function recommendationEvidence(ctx = {}) {
  const artists = [];
  const tags = [];
  const recent = [];
  const take = (source) => {
    if (!source || typeof source !== 'object') return;
    for (const value of Array.isArray(source.artists) ? source.artists : []) uniquePush(artists, value, 5);
    for (const value of Array.isArray(source.tags) ? source.tags : []) uniquePush(tags, value, 8);
    for (const item of Array.isArray(source.recent) ? source.recent : []) {
      if (!item || typeof item !== 'object') continue;
      if (recent.length >= 3) break;
      if (!recent.some((old) => JSON.stringify(old) === JSON.stringify(item))) recent.push(item);
    }
  };
  take(ctx?.screen_context?.recommendation);
  take(ctx?.recommendation);
  take(ctx);
  for (const tree of Array.isArray(ctx?.myTrees) ? ctx.myTrees : []) {
    take(tree?.signals);
    take(tree);
  }
  if (!artists.length && !tags.length && !recent.length && typeof ctx?.readScreen === 'function') {
    try {
      const shot = ctx.readScreen();
      for (const card of Array.isArray(shot?.cards) ? shot.cards : []) {
        if (card?.type === 'tree') take(card.signals);
      }
    } catch { /* 화면을 읽지 못하면 일반 추천 문장으로 채운다 */ }
  }
  return { artists, tags, recent };
}

const displayTag = (tag) => {
  const parsed = parseTag(tag);
  return parsed?.value || String(tag || '').trim();
};

function recentMood(recent) {
  for (const item of Array.isArray(recent) ? recent : []) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.emotion === 'string' && item.emotion.trim()) return item.emotion.trim();
    const tag = Array.isArray(item.tags) ? item.tags.find((value) => typeof value === 'string' && value.trim()) : '';
    if (tag) return displayTag(tag);
  }
  return '';
}

export function recommendationText(evidence = {}, locale = 'ko') {
  const artists = (Array.isArray(evidence.artists) ? evidence.artists : []).filter((value) => typeof value === 'string' && value.trim());
  const tags = (Array.isArray(evidence.tags) ? evidence.tags : []).map(displayTag).filter(Boolean);
  const mood = recentMood(evidence.recent);
  const artistsText = artists.slice(0, 2).join(', ');
  const tagsText = [...new Set(tags)].slice(0, 2).join(', ');
  if (locale === 'en') {
    if (artistsText && tagsText) return `Try adding another stage by ${artistsText}. A moment related to your ${tagsText} tag or a recent ${mood || 'favorite'} mood would also fit.`;
    if (artistsText) return `Try adding another stage by ${artistsText}, or a clip with a similar recent mood.`;
    if (tagsText) return `A moment related to your ${tagsText} tag would fit your trees well.`;
    if (mood) return `Try adding another moment with the recent ${mood} mood you enjoyed.`;
    return 'Try adding another fancam of a stage you love or a video you recently enjoyed.';
  }
  if (locale === 'ja') {
    if (artistsText && tagsText) return `${artistsText}の別のステージを追加してみてください。マイツリーに多い${tagsText}タグや、最近追加した${mood || '好きな'}雰囲気の瞬間もよく合います。`;
    if (artistsText) return `${artistsText}の別のステージや、最近見た動画を追加してみてください。`;
    if (tagsText) return `マイツリーに多い${tagsText}タグにつながるステージを追加してみてください。`;
    if (mood) return `最近追加した${mood}の雰囲気に似たステージを追加してみてください。`;
    return '最近好きだったステージの別のファンカムや、新しく見た動画を追加してみてください。';
  }
  if (locale === 'es') {
    if (artistsText && tagsText) return `Prueba a añadir otra actuación de ${artistsText}. Un momento con tu etiqueta ${tagsText} o con el ánimo ${mood || 'favorito'} que añadiste hace poco también encaja muy bien.`;
    if (artistsText) return `Prueba a añadir otra actuación de ${artistsText}, o un clip con un ánimo parecido al de hace poco.`;
    if (tagsText) return `Un momento con tu etiqueta ${tagsText} quedaría muy bien en tu árbol.`;
    if (mood) return `Prueba a añadir otro momento con el ánimo ${mood} que disfrutaste hace poco.`;
    return 'Prueba a añadir otro fancam de una actuación que te guste o un video que viste hace poco.';
  }
  if (locale === 'pt') {
    if (artistsText && tagsText) return `Experimente adicionar outra apresentação de ${artistsText}. Um momento com a sua tag ${tagsText} ou com o clima ${mood || 'favorito'} que você adicionou por último também combina muito.`;
    if (artistsText) return `Experimente adicionar outra apresentação de ${artistsText}, ou um clipe com um clima parecido com o de antes.`;
    if (tagsText) return `Um momento com a sua tag ${tagsText} cairia muito bem na sua árvore.`;
    if (mood) return `Experimente adicionar outro momento com o clima ${mood} que você curtiu por último.`;
    return 'Experimente adicionar outro fancam de uma apresentação que você ama ou um vídeo que viu por último.';
  }
  if (locale === 'th') {
    if (artistsText && tagsText) return `ลองเพิ่มอีกเวทีของ ${artistsText} ดูสิ โมเมนต์ที่ติดแท็ก ${tagsText} หรืออารมณ์ ${mood || 'ที่ชอบ'} ที่เพิ่งเพิ่มไว้ก็เข้ากันมาก`;
    if (artistsText) return `ลองเพิ่มอีกเวทีของ ${artistsText} หรือคลิปที่มีอารมณ์คล้ายกับที่เพิ่งดูไป`;
    if (tagsText) return `ลองเพิ่มโมเมนต์ที่ติดแท็ก ${tagsText} จะเข้ากับทรีของคุณมาก`;
    if (mood) return `ลองเพิ่มอีกโมเมนต์ในอารมณ์ ${mood} ที่คุณชอบไปก่อนหน้านี้`;
    return 'ลองเพิ่มแฟนแคมจากเวทีที่คุณชอบ หรือวิดีโอที่เพิ่งดูไปอีกสักอัน';
  }
  if (artistsText && tagsText) return `${artistsText}의 다른 무대를 담아 보세요. 내 트리에 많은 ${tagsText} 태그나 최근 담은 ${mood || '좋아하는'} 분위기의 순간도 잘 어울려요.`;
  if (artistsText) return `${artistsText}의 다른 무대나 최근에 본 영상을 담아 보세요.`;
  if (tagsText) return `내 트리에 많은 ${tagsText} 태그와 이어지는 무대를 담아 보세요.`;
  if (mood) return `최근 담은 ${mood} 분위기의 순간처럼 비슷한 결의 무대를 담아 보세요.`;
  return '최근 좋아한 무대의 다른 직캠이나 새로 본 영상을 담아 보세요.';
}

export function recommendationTextForContext(ctx, locale = null) {
  const ctxLang = ['en', 'ja', 'es', 'pt', 'th'].includes(ctx?.locale) ? ctx.locale : getLang();
  const lang = locale || ctxLang;
  return recommendationText(recommendationEvidence(ctx), lang === 'ja' ? 'ja' : lang === 'en' ? 'en' : lang === 'es' ? 'es' : lang === 'pt' ? 'pt' : lang === 'th' ? 'th' : 'ko');
}
