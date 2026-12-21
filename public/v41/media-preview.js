// 미디어 규칙은 정본 public/v41/media-rules.js 한 벌을 쓴다(#1924 표 55). 재생기 동작만 담는다.
(() => {
/* #1924 표 55: 링크 해석·표시 규칙은 정본 public/v41/media-rules.js 한 벌이다.
   이 파일은 그 규칙을 받아 쓰는 재생기 동작만 담는다(규칙 사본을 다시 두지 않는다). */
const MEDIA_RULES = globalThis.LTMediaRules;
if (!MEDIA_RULES) throw new Error('media-rules.js를 media-preview.js보다 먼저 불러와야 합니다.');
const { formatStart, parseMomentLink: parseMomentLinkOnce } = MEDIA_RULES;

/* #792: 기억할 구간의 표·재생 주소. 구간 규칙의 정본은 public/v41/domain.mjs·src/moment-range.js 쪽이고
   여기서는 그 자리 재생용 주소만 만든다. */
function formatRange(start, end) {
  const from = formatStart(start);
  if (!from) return '';
  const to = (Number.isFinite(Number(end)) && Number(end) > Number(start)) ? formatStart(end) : '';
  return to ? `${from}–${to}` : mt('media.rangeFrom', '{from}부터', { from });
}
// #791: 틱톡 Embed Player의 주소·명령·신호는 모듈 한 벌(tiktok-player.mjs)이 안다. 재생을 누를 때만 불러온다(쇼츠와 같은 방식).
let tiktokModule=null;
async function tiktokPlayer(){
 if(!tiktokModule)tiktokModule=await import('/v41/tiktok-player.mjs');
 return tiktokModule;
}
// #791 2단계: 비메오 공식 재생기의 주소·명령·신호는 모듈 한 벌(vimeo-player.mjs)이 안다. 재생을 누를 때만 불러온다.
let vimeoModule=null;
async function vimeoPlayer(){
 if(!vimeoModule)vimeoModule=await import('/v41/vimeo-player.mjs');
 return vimeoModule;
}
function rangeEmbedUrl(videoId, start, end, lang = '') {
  const id = String(videoId ?? '').trim();
  const s = Number(start);
  if (!id || !Number.isSafeInteger(s) || s < 0) return '';
  const params = [`start=${s}`];
  if (Number.isSafeInteger(end) && end > s) params.push(`end=${end}`);
  params.push('autoplay=1', 'rel=0');
  // #2548: 크게 보기 재생기 글자는 화면 언어를 따른다(hl).
  if (lang === 'ko' || lang === 'en' || lang === 'ja' || lang === 'es' || lang === 'pt' || lang === 'th') params.push(`hl=${lang}`);
  return `https://www.youtube.com/embed/${encodeURIComponent(id)}?${params.join('&')}`;
}
// #2548: 화면 언어(ko/en)만 재생기에 넘긴다 — 사전이 없으면 빈 값(옛 주소 그대로).
function embedLang() {
  try { const l = globalThis.LT41_I18N?.getLang?.(); return (l === 'ko' || l === 'en' || l === 'ja' || l === 'es' || l === 'pt' || l === 'th') ? l : ''; } catch { return ''; }
}
// 화면 글은 사전(media.*)을 따른다. 사전이 아직 없을 때(시험·이른 호출)는 한국어 문구 그대로 물러난다.
function mt(key, ko, params) {
  try {
    const api = globalThis.LT41_I18N || (typeof window !== 'undefined' ? window.parent?.LT41_I18N : null);
    const v = api?.t?.(key, params);
    if (typeof v === 'string' && v && v !== key) return v;
  } catch {}
  let s = ko;
  if (params) for (const [k, val] of Object.entries(params)) s = s.split('{' + k + '}').join(String(val ?? ''));
  return s;
}
function kindLinkLabel(m) {
  if (m.kind === 'youtube') return m.startSeconds ? mt('media.youtubeLinkStart', 'YouTube 링크 · 시작 {time}', { time: formatStart(m.startSeconds) }) : mt('media.youtubeLink', 'YouTube 링크');
  if (m.kind === 'tiktok') return mt('media.tiktokLink', 'TikTok 링크');
  if (m.kind === 'vimeo') return m.startSeconds ? mt('media.vimeoLinkStart', 'Vimeo 링크 · 시작 {time}', { time: formatStart(m.startSeconds) }) : mt('media.vimeoLink', 'Vimeo 링크');
  return m.label || '';
}

// #1871: 화면은 같은 주소 글자를 한 번만 풀어 돌려 쓴다. 규칙 본문은 정본 그대로다.
const parsedLinks = new Map();
function parseMomentLink(value = '') {
  const key = String(value ?? '');
  const hit = parsedLinks.get(key);
  if (hit) return hit;
  const parsed = parseMomentLinkOnce(key);
  if (parsedLinks.size >= 12000) parsedLinks.clear();
  parsedLinks.set(key, parsed);
  return parsed;
}

// Recognize only our two public aliases, then fetch private files on this origin.
function privateAssetName(value,currentOrigin=globalThis.location?.origin){
 try{
  if(!currentOrigin)return null;
  const u=new URL(value,currentOrigin),aliases=['https://lovetree-4-0.pages.dev','https://lovetree.padiem.net'];
  if(u.username||u.password||u.search||u.hash)return null;
  if(u.origin!==currentOrigin&&!(aliases.includes(currentOrigin)&&aliases.includes(u.origin)))return null;
  return /^\/api\/media\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(?:png|jpg|gif|webp|mp4|webm))$/.exec(u.pathname)?.[1]||null;
 }catch{return null;}
}
// #1060: ytimg 주소 글자는 정본(youtube-id.mjs) 한 벌에서만 만든다. 클래식 스크립트라
// 모듈이 등록한 globalThis.LTYouTubeId 로 단계(크기·세로)만 넘겨 부른다.
// #393: 세로(쇼츠)는 원본 비율(oardefault·잘림 없음), 가로는 hqdefault.
// oardefault 가 없는 영상(일반 가로 등)은 부르는 쪽에서 hqdefault 로 물러난다.
function stageThumb(videoId, stage) {
  const api = globalThis.LTYouTubeId || globalThis.LTThumbFallback;
  return api && typeof api.youtubeStageThumbUrl === 'function' ? api.youtubeStageThumbUrl(videoId, stage) : '';
}
function youtubeThumbUrl(videoId, vertical = false) {
  return stageThumb(videoId, vertical ? 'oardefault' : 'hqdefault');
}
function safeSavedYoutubeThumb(value) {
  const raw = String(value ?? '').trim();
  if (!raw || raw.length > 2048) return '';
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && /(?:^|\.)ytimg\.com$/i.test(u.hostname) ? u.href : '';
  } catch { return ''; }
}
function youtubeCandidates(videoId, vertical = false, mediaMetadata = null, preferWide = false) {
  const savedRaw = safeSavedYoutubeThumb(mediaMetadata?.thumbnail || mediaMetadata?.thumbnailUrl);
  // 가로 영상에 저장된 oardefault는 없는 주소라 404가 남는다 — hqdefault로 바꾼다(공용 후보와 같은 규칙).
  const savedId = videoId || (savedRaw.match(/\/vi\/([A-Za-z0-9_-]{11})\//)?.[1] || '');
  const saved = savedRaw && savedId && !vertical && /\/oardefault\.(?:jpg|webp)(?:[?#]|$)/i.test(savedRaw)
    ? stageThumb(savedId, 'hqdefault')
    : savedRaw;
  const list = [];
  if (videoId && vertical) list.push(youtubeThumbUrl(videoId, true));
  if (videoId && !vertical && preferWide) {
    for (const stage of ['maxresdefault', 'sddefault', 'mqdefault']) list.push(stageThumb(videoId, stage));
  }
  if (saved) list.push(saved);
  if (videoId) {
    list.push(youtubeThumbUrl(videoId, false));
    list.push(stageThumb(videoId, 'mqdefault'));
  }
  return [...new Set(list.filter(Boolean))];
}
// Member media is URL-derived. No request is made until an explicit load action.
// #1871: YouTube가 아닌 주소(사진·영상 파일·일반 링크)의 풀이도 같은 주소 글자면 같은 결과다 — 한 번만 풀고 복사해서 돌려준다.
// (YouTube는 썸네일 주소를 만드는 모듈이 늦게 올 수 있어 매번 새로 붙인다.)
const describedPlain = new WeakMap();
function describe(value=''){
 const link=parseMomentLink(value);
 if(!link.openUrl)return {...link,kind:link.kind==='none'?'none':'invalid'};
 if(link.kind==='youtube')return {...link,loadUrl:youtubeThumbUrl(link.videoId,link.vertical),loadLabel:mt('media.loadThumbnail', '영상 썸네일 불러오기')};
 if(link.kind==='tiktok')return {...link,loadUrl:'',loadLabel:mt('media.openTikTok', 'TikTok에서 열기')};
 // #791 2단계: 비메오는 번호를 주소에서 얻고 가로 영상이다 — 썸네일은 저장본(oEmbed)에서만 온다(번호로 주소 못 만듦).
 if(link.kind==='vimeo')return {...link,loadUrl:'',loadLabel:mt('media.openVimeo', 'Vimeo에서 열기')};
 const known=describedPlain.get(link);
 if(known)return {...known};
 const made=describePlain(link);
 describedPlain.set(link,made);
 return {...made};
}
function describePlain(link){
 const u=new URL(link.openUrl);let path=u.pathname;try{path=decodeURIComponent(path)}catch(e){globalThis.LT41Report?.report(e,'미디어 링크 주소 해석')}
 const kind=/\.(?:png|jpe?g|webp|avif|gif)$/i.test(path)?'photo':/\.(?:mp4|webm|ogv)$/i.test(path)?'video':'link';
 const privateFile=!!privateAssetName(u.href);
 if(privateFile)u.href=globalThis.location.origin+u.pathname;
 return {...link,kind,privateFile,loadUrl:kind==='link'?'':u.href,loadLabel:kind==='photo'?mt('media.loadPhoto', '사진 불러오기'):mt('media.loadVideo', '영상 불러오기'),label:kind==='photo'?mt('media.photoLink', '사진 링크'):kind==='video'?mt('media.videoLink', '영상 링크'):link.label};
}
// #327 1부(대표 결정 2026-11-09): 화면 판정은 이 한 함수. 내 기록(서버 기록·로그인 소유자)만
// YouTube 썸네일을 처음부터 보여 준다. 공유·예시·파일 기록은 눌렀을 때만 요청한다(기존 규칙).
function autoLoadMedia(source, owned) {
  return source === 'server' && owned === true;
}
// markup 을 그리는 문서의 기록 상태를 읽는다. 셸 문서는 window.LT41·body 데이터 속성을 쓰고,
// 화면 문서(iframe)는 parent 의 같은 값을 읽는다. 아무 근거도 없으면(시험·파일 기록) 누를 때만.
function mediaContext() {
  try {
    const shell = window.LT41 ? window : (window.parent && window.parent.LT41 ? window.parent : null);
    // 기록 상태 데이터 속성은 셸 문서에 있다. 화면 문서(iframe)는 셸 것을 읽는다.
    const body = (shell && shell.document && shell.document.body) || (typeof document !== 'undefined' && document.body) || null;
    const source = (shell && shell.LT41 && typeof shell.LT41.source === 'string' && shell.LT41.source) || (body && body.dataset.recordSource) || '';
    // #1871: 첫 열기 미리보기는 서버가 주인을 확인하고 내준 기록이다(셸이 ownerVerified 표지를 단다). 확인이 끝나기 전에도
    // 내 기록처럼 썸네일을 처음부터 그려, 전체 문서가 온 뒤 카드 크기가 바뀌어 자리가 움직이지 않게 한다.
    // 기기 저장본으로 먼저 그릴 때는 이 표지가 없어 예전 규칙(서버 확인 뒤에만)이 그대로다.
    const verified = !!(shell && shell.LT41 && shell.LT41.ownerVerified === true);
    const owned = source === 'server' && (verified || !!(body && body.dataset.member === 'in'));
    return { source, owned };
  } catch { return { source: '', owned: false }; }
}
// A-15: 글자 막기 정본(html-escape.js) 한 벌. 호출 시점에 정본을 본다 — 트리 프레임은 html-escape.js가 이 파일보다 늦게 와서 로드 때 붙잡으면 undefined가 된다.
function esc(v){const f=globalThis.LTEscapeHtml;if(typeof f==='function')return f(v);return String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));}
// #393: 세로 영상 판정 한 벌 — /shorts/ 주소 또는 영상 정보의 가로세로(세로가 더 길면 세로).
// #584: 주소·정보만으로 못 정하면 썸네일 실측으로 보강한다(oardefault 가로세로).
//   oEmbed의 가로세로는 watch 주소 기준 항상 200×113(가로)이라 신호로 못 쓴다(2026-11-14 실측).
//   oardefault는 세로 영상에만 있고(가로는 404) 세로는 높이가 더 크다 — Image 요소의
//   naturalWidth/naturalHeight 읽기는 CORS 없이도 가능하다(픽셀 읽기와 달리 오염되지 않음).
const verticalProbed = new Map();
const verticalPending = new Map();
function verticalFromProbe(data) {
  const w = Number(data?.width), h = Number(data?.height);
  return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 && h > w;
}
function probeVertical(url) {
  const m = describe(url);
  if (m.kind !== 'youtube') return Promise.resolve(false);
  const id = m.videoId;
  if (verticalProbed.has(id)) return Promise.resolve(verticalProbed.get(id));
  if (verticalPending.has(id)) return verticalPending.get(id);
  const probeByImage = () => new Promise((resolve) => {
    if (typeof Image === 'undefined') return resolve(false);
    const img = new Image();
    img.onload = () => resolve(verticalFromProbe({ width: img.naturalWidth, height: img.naturalHeight }));
    img.onerror = () => resolve(false);
    img.src = stageThumb(id, 'oardefault');
  });
  // 실측은 서버가 대신 한다 — 가로 영상의 oardefault 404가 화면 콘솔에 남지 않는다.
  // 서버를 부르지 못하면 옛 Image 실측으로 물러난다(그때만 404가 남을 수 있다).
  const p = (async () => {
    try {
      if (typeof fetch !== 'function') return await probeByImage();
      const res = await fetch('/api/public/youtube-thumb/' + encodeURIComponent(id));
      if (!res.ok) return await probeByImage();
      const data = await res.json().catch(() => null);
      if (!data || typeof data !== 'object') return await probeByImage();
      return verticalFromProbe(data);
    } catch { return probeByImage(); }
  })();
  verticalPending.set(id, p);
  return p.then((v) => { verticalProbed.set(id, v); verticalPending.delete(id); return v; });
}
// #584: 이미 그린 재생 칸을 세로 판정 결과로 올려 고친다. 책 화면이 넘긴 뒤에 부른다.
function upgradeVerticals(root = (typeof document !== 'undefined' ? document : null)) {
  if (!root?.querySelectorAll) return;
  for (const el of root.querySelectorAll('.yt-play[data-yt-play]:not([data-yt-probed])')) {
    el.dataset.ytProbed = '1';
    if (el.dataset.ytVertical === '1') continue;
    const id = el.dataset.ytPlay;
    void probeVertical('https://www.youtube.com/watch?v=' + id).then((v) => {
      if (!el.isConnected) return;
      // #1038: 실측이 세로를 확인하면 기존 미디어 정보 저장 경로로 한 번 부른다(열 때마다 실측하지 않게).
      // 다른 제목·채널 값은 그대로 합쳐 보낸다 — 저장값 하나가 나머지를 지우지 않게.
      if (v) {
        const momentId = el.closest('[data-moment]')?.dataset.moment;
        const moment = momentId && typeof window !== 'undefined' ? window.LTDEMO?.moments?.find(m => m.id === momentId) : null;
        if (moment?.url && window.parent !== window) {
          try { window.parent.postMessage({ type: globalThis.LT41_MSG.mediaMetadata, momentId, url: moment.url, mediaMetadata: { ...(moment.mediaMetadata || {}), vertical: v } }, location.origin); } catch {}
        }
      }
      if (!v) return;
      // #1030: 같은 영상이 펼침면 양쪽에 있으면 실측 결과를 한 쪽만 적용하지 않는다.
      // 주소 형태가 달라 한 쪽만 판정 전 상태로 남는 일이 없게 같은 videoId의 칸을 함께 올린다.
      const targets = [...root.querySelectorAll('.yt-play[data-yt-play="' + id + '"]')];
      for (const target of targets) {
        target.classList.add('is-vertical');
        target.dataset.ytVertical = '1';
        const img = target.querySelector('img');
        const thumbs = globalThis.LTThumbFallback;
        const candidates = youtubeCandidates(id, true, null);
        if (img && /(?:hq|mq)default\.jpg/.test(img.getAttribute('src') || '')) {
          thumbs?.setThumbnailCandidates(img, candidates, {video:true,vertical:true});
        } else if (!img && thumbs) {
          // #635 PR C: 썸네일이 몇 번 실패해 내려가기 틀(제목 글 카드)로 정해진 뒤에 실측이 세로를 밝히는 경우 —
          // 실측은 oardefault를 실제로 불러 온 뒤의 답이라 그림이 있다는 뜻이다. 칸을 원래 모양(그림+재생 글자)으로 되돌린다.
          const card = target.querySelector('.lt-fallback-card');
          if (card) {
            const start = Number(target.dataset.ytStart || 0);
            const restored = document.createElement('img');
            restored.alt = '';
            restored.referrerPolicy = 'no-referrer';
            restored.loading = 'lazy';
            restored.decoding = 'async';
            const label = document.createElement('span');
            label.className = 'yt-play-label';
            label.textContent = start > 0 ? mt('media.playStartLabel', '▶ 재생 · 시작 {time}', { time: formatStart(start) }) : mt('media.playLabel', '▶ 재생');
            card.replaceWith(restored);
            target.querySelector('.lt-video-thumb-fallback')?.remove();
            target.append(label);
            thumbs.setThumbnailCandidates(restored, candidates, {video:true,vertical:true});
          }
        }
      }
      if (typeof window !== 'undefined' && window.__TRACK59__?.rejudgeOverflow) window.__TRACK59__.rejudgeOverflow();
    });
  }
}
function verticalVideo(url, mediaMetadata = null) {
  const m = describe(url);
  if (m.kind === 'tiktok') return true;
 if (m.kind !== 'youtube') return false;
  // #1038: 저장된 실측값이 주소·썸네일 판정보다 먼저다(저장값이 있으면 실측을 다시 하지 않는다).
  if (typeof mediaMetadata?.vertical === 'boolean') return mediaMetadata.vertical;
  const metaVertical = Number(mediaMetadata?.width) > 0 && Number(mediaMetadata?.height) > Number(mediaMetadata?.width);
  // #584: 썸네일 실측으로 세로가 밝혀진 영상도 세로로 답한다(크게 보기·그 자리 재생이 같은 판정을 쓰게).
  if (verticalProbed.get(m.videoId) === true) return true;
  return !!(m.vertical || metaVertical);
}
function markup(url,title='',mediaMetadata=null,momentId='',context=null,momentMeta=null,opts=null){
 const m=describe(url);
 if(m.kind==='none')return '';
 if(m.kind==='invalid')return '<p class="lt-media-error">' + esc(mt('media.invalidLink', '링크를 열 수 없어요. 원본 주소를 확인해 주세요.')) + '</p>';
 // #632: 내 기록(auto) YouTube 카드만 사라짐 감지를 청한다. 표시는 data-lt-auto 로만 남기고
 // 실제 요청은 화면에 보일 때(IntersectionObserver) 한다 — 공유·예시는 #327 '누르기 전 외부 요청 0'을 그대로 유지.
 // #601: 보드 카드의 큰 썸네일 한 장 — 크게 보기·안내 글·원본 링크·두 번째 제목은 상세가 맡는다.
 const compact=!!opts?.compact;
 
  const canLoad=!!m.loadUrl&&(new URL(m.loadUrl).protocol==='https:'||m.privateFile);
 const ctx=context||mediaContext();
 const ownedServer=autoLoadMedia(ctx.source,ctx.owned);
 // #1259: 공개 보드의 표지만 책과 같은 유튜브 후보를 표시한다. 외부 사진과 예시·파일 기록은 기존 동의 규칙을 유지한다.
 const visitorCover=ctx.source==='share'&&opts?.visitorYoutubeCover===true;
 const auto=canLoad&&m.kind==='youtube'&&(ownedServer||visitorCover);
 const vertical=verticalVideo(url,mediaMetadata);
 const caption=(opts?.bookPage?[mediaMetadata?.channel,mediaMetadata?.source]:[mediaMetadata?.title,mediaMetadata?.channel,mediaMetadata?.source]).filter(value=>typeof value==='string'&&value.trim()).join(' · ');
 const cached=(caption&&!compact)?'<p class="lt-media-title">'+esc(caption)+'</p>':'';
 const fb=globalThis.LTThumbFallback||null;
 const momentRecord={id:momentId,title,url,mediaMetadata,...(momentMeta||{})};
 const candidates=auto?youtubeCandidates(m.videoId,vertical,mediaMetadata):[];
 const previewSrc=candidates[0]||(vertical?youtubeThumbUrl(m.videoId,true):m.loadUrl);
 const previewFallback=auto
  ?(fb
    ?fb.thumbFallbackAttrs(momentRecord,{candidates,vertical,writable:ownedServer&&!globalThis.LTDEMO?.readOnly,videoUnavailable:true,variant:'media',momentId,treeId:momentMeta?.treeId||''})
    :' data-lt-candidates="'+esc(JSON.stringify(candidates))+'" data-lt-cand-index="0" data-lt-fallback-mode="card"')
  :'';
 const linkCard=(ownedServer&&m.kind==='link'&&fb)
  ?fb.fallbackCardMarkup(momentRecord,{writable:!globalThis.LTDEMO?.readOnly,videoUnavailable:false,variant:'media',momentId,treeId:momentMeta?.treeId||''})
  :'';
 // #791: 저장된 틱톡 썸네일(oEmbed). 내 기록·공개 감상처럼 그림을 먼저 보이는 화면에서만 그리고, 그림이 깨지면 공용 대체 카드로 내려간다.
 // 세로 영상이라 9:16 칸에 담고(쇼츠와 같은 틀), 흐림 배경은 쓰지 않는다. 재생기는 재생을 누를 때만 부른다.
 const tiktokThumb=(m.kind==='tiktok'&&ownedServer&&fb&&typeof fb.safeTiktokThumbnail==='function')?fb.safeTiktokThumbnail(mediaMetadata?.thumbnail||mediaMetadata?.thumbnailUrl):'';
 const tiktokCard=tiktokThumb
  ?'<figure class="lt-yt-preview lt-tiktok-preview" data-lt-thumb-host><img src="'+esc(tiktokThumb)+'" alt="'+esc(title||mt('media.tiktokThumbAlt', 'TikTok 영상 썸네일'))+'"'+fb.thumbFallbackAttrs(momentRecord,{candidates:[tiktokThumb],vertical:true,writable:ownedServer&&!globalThis.LTDEMO?.readOnly,videoUnavailable:false,variant:'media',momentId,treeId:momentMeta?.treeId||''})+' referrerpolicy="no-referrer" loading="lazy" decoding="async"></figure>'+cached
  :'';
 // #791 2단계: 저장된 비메오 썸네일(oEmbed). 공용 thumbnailCandidates처럼 공개 감상에서도 그림을 보이고,
 // 가로 영상이라 유튜브 가로 칸(lt-yt-preview)과 같은 모양으로 그린다.
 const vimeoThumb=(m.kind==='vimeo'&&fb&&typeof fb.safeVimeoThumbnail==='function')?fb.safeVimeoThumbnail(mediaMetadata?.thumbnail||mediaMetadata?.thumbnailUrl):'';
 const vimeoCard=vimeoThumb
  ?'<figure class="lt-yt-preview" data-lt-thumb-host><img src="'+esc(vimeoThumb)+'" alt="'+esc(title||mt('media.vimeoThumbAlt', 'Vimeo 영상 썸네일'))+'"'+fb.thumbFallbackAttrs(momentRecord,{candidates:[vimeoThumb],vertical:false,writable:ownedServer&&!globalThis.LTDEMO?.readOnly,videoUnavailable:false,variant:'media',momentId,treeId:momentMeta?.treeId||''})+' referrerpolicy="no-referrer" loading="lazy" decoding="async"></figure>'+cached
  :'';
 const body=auto
  // #1635: 썸네일에는 그림만 둔다. 재생 동작은 아래 공통 조작 줄이 맡는다.
  ?'<figure class="lt-yt-preview" data-lt-thumb-host><img src="'+esc(previewSrc)+'" alt="'+esc(title||mt('media.youtubeThumbAlt', 'YouTube 영상 썸네일'))+'"'+previewFallback+' referrerpolicy="no-referrer" loading="lazy" decoding="async">'+'</figure>'+cached
  :(tiktokCard?tiktokCard:vimeoCard?vimeoCard:linkCard?linkCard:(canLoad?'<button type="button" data-lt-load>'+esc(m.loadLabel)+'</button>':'<span>'+esc(kindLinkLabel(m))+'</span>')+cached);
 // 비메오는 재생 단추가 있으면 '원본 사이트에서…' 문장을 두지 않는다(재생 실패 때만 onError가 안내한다).
 const vimeoPlayable=m.kind==='vimeo'&&(!compact||!!vimeoThumb);
 const status=compact?'':(vimeoPlayable?'':(m.privateFile?mt('media.privateStatus', '내 계정에 보관한 파일입니다. 불러오기를 눌러 확인하세요.'):(auto?mt('media.statusInPlace', '재생을 누르면 여기서 바로 재생해요.'):(canLoad?mt('media.statusLoadExternal', '불러오기를 누르면 원본 사이트에 연결됩니다.'):mt('media.statusOriginalSite', '원본 사이트에서 확인할 수 있어요.')))));
 // #393 2: 크게 보기 — 영상을 어두운 깔개 위 화면 가운데 크게 연다(바깥 클릭·Esc로 복귀).
 const playLabel='<button type="button" class="lt-yt-play" data-lt-play aria-label="' + esc(mt('media.playAria', '바로 재생')) + '"><span aria-hidden="true">▶</span> ' + esc(mt('tree.path.play', '재생')) + '</button>';
 const play=auto?playLabel:((m.kind==='tiktok'&&(!compact||tiktokThumb))||vimeoPlayable?playLabel:'');
  const expand=!compact&&(canLoad&&(m.kind==='youtube'||m.kind==='video')||m.kind==='tiktok'||m.kind==='vimeo')?'<button type="button" data-lt-expand>' + esc(mt('board.openLarge', '크게 보기')) + '</button>':'';
 const originAction=m.kind==='youtube'?mt('media.openYouTube', 'YouTube에서 열기'):m.kind==='tiktok'?mt('media.openTikTok', 'TikTok에서 열기'):m.kind==='vimeo'?mt('media.openVimeo', 'Vimeo에서 열기'):mt('tree.panel.source', '원본 링크 열기');
 const originLink=compact?'':'<a href="'+esc(m.openUrl)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">'+esc(originAction+((m.kind==='youtube'||m.kind==='tiktok'||m.kind==='vimeo')&&m.startSeconds?' · '+mt('media.startAt', '시작 {time}', { time: formatStart(m.startSeconds) }):''))+' ↗</a>';
  const toolbar=(play||expand||(opts?.bookPage&&originLink))?'<div class="lt-media-toolbar">'+play+expand+(opts?.bookPage?originLink:'')+'</div>':'';
 // #792: 기억할 구간 표 — 순간의 시작·끝(저장 값)이 있을 때만 작은 한 줄을 보인다. 재생은 그 구간만(data-lt-end).
 const rangeText=((m.kind==='youtube'||m.kind==='tiktok'||m.kind==='vimeo')&&momentMeta)?formatRange(momentMeta.startSeconds,momentMeta.endSeconds):'';
 const rangeLine=rangeText?'<div class="lt-media-range"><span class="lt-media-range-mark" aria-hidden="true">' + esc(mt('media.memoryRange', '기억할 구간')) + '</span><strong>'+esc(rangeText)+'</strong></div>':'';
 let html = '<div class="lt-media" data-lt-url="'+esc(url)+'" data-lt-title="'+esc(title)+'"'+(momentId?' data-lt-moment-id="'+esc(momentId)+'"':'')+(m.kind==='youtube'?' data-lt-youtube="1"':'')+(m.kind==='tiktok'?' data-lt-tiktok="1"':'')+(m.kind==='vimeo'?' data-lt-vimeo="1"':'')+(auto&&ownedServer?' data-lt-auto="1"':'')+(vertical?' data-lt-vertical="1"':'')+(momentMeta&&Number(momentMeta.endSeconds)>0?' data-lt-end="'+Number(momentMeta.endSeconds)+'"':'')+(momentMeta&&Number(momentMeta.startSeconds)>0?' data-lt-start="'+Number(momentMeta.startSeconds)+'"':'')+'>'+'<div class="lt-media-body">'+body+'</div>'+toolbar+rangeLine+(compact?'':opts?.bookPage?(status?'<p class="lt-media-status" role="status">'+status+'</p>':''):'<p class="lt-media-status" role="status">'+status+'</p>'+originLink)+'</div>';
 if(m.privateFile)html=html.replace(/<a href=[\s\S]*?<\/a>/,'');
 return html;
}
// 그 자리 재생: embed 주소는 book-usability.mjs 의 embedUrl 한 벌에서 만든다(누른 뒤에만 불린다).
// 주소를 못 만들면(모듈 실패·모양이 다름) 원본 링크 안내로 물러난다.
async function resolveTiktokId(root,m){
 // #791: 짧은 주소(vm·vt)는 번호가 없어 서버 oEmbed로 얻는다. 긴 주소·정식 주소로 저장한 순간은 번호를 바로 쓴다.
 if(m.videoId)return m.videoId;
 try{const found=await (await tiktokPlayer()).fetchTiktokVideo(root.dataset.ltUrl);return found?found.videoId:'';}catch{return ''}
}
async function playInPlace(root){
 const m=describe(root.dataset.ltUrl);
 if(m.kind!=='youtube'&&m.kind!=='tiktok'&&m.kind!=='vimeo'||root.dataset.ltPlaying||root.dataset.ltVanished==='1')return;
 const inlineOnly=root.hasAttribute('data-lt-inline-only');
 try{root._ltMarkerCleanup?.()}catch{}
 root._ltMarkerCleanup=null;
 root.querySelectorAll(':scope > .lt-moment-markers').forEach(node=>node.remove());
 root.dataset.ltPlaying='1';
 const body=root.querySelector('.lt-media-body'),status=root.querySelector('.lt-media-status');
 // #792: 기억할 구간 — 순간의 시작·끝(카드가 들고 있는 저장 값)이 있으면 그 구간만 재생한다.
 // '처음부터 보기'를 누른 뒤엔 시작 시점도 없이 처음부터. 끝이 없으면 시작 시점부터.
 const fromStart=root.dataset.ltFromStart==='1';
 const end=Number(root.dataset.ltEnd||0);
 const start=Number(root.dataset.ltStart||m.startSeconds||0);
 const rangeUsed=!fromStart&&end>start;
 let embed=null;
 // #791: 틱톡은 짧은 주소면 서버 oEmbed로 번호를 얻고, 긴 주소는 바로 쓴다.
 const tiktokId=m.kind==='tiktok'?await resolveTiktokId(root,m):'';
 // #2814: 원본을 전체로 재생할 때(!rangeUsed)만 재생바 아래 줄에 이 영상의 순간 구간을 붙인다.
 let markerMod=null,markerSegments=[];
 if(!rangeUsed){
  try{markerMod=await import('/v41/moment-markers.mjs');markerSegments=markerMod.segmentsForViewer({url:root.dataset.ltUrl||m.openUrl||'',videoId:m.kind==='tiktok'?tiktokId:m.videoId,platform:m.kind},window);}catch{markerMod=null;markerSegments=[];}
 }
 try{
  if(m.kind==='tiktok'){embed=(await tiktokPlayer()).tiktokEmbedUrl(tiktokId);}
  else if(m.kind==='vimeo'){embed=(await vimeoPlayer()).vimeoEmbedUrl(m.videoId,{autoplay:true});}
  else{
   const {embedUrl}=await import('/v41/book-usability.mjs');
   embed=rangeUsed&&!inlineOnly?rangeEmbedUrl(m.videoId,start,end,embedLang()):embedUrl(m.videoId,fromStart?0:start,embedLang());
   if(embed&&inlineOnly&&rangeUsed&&Number.isSafeInteger(end))embed+='&end='+end;
  }
 }catch(e){globalThis.LT41Report?.report(e,'미디어 임베드 준비')}
 if(!embed){delete root.dataset.ltPlaying;root.dataset.ltTiktokPlaying='';delete root.dataset.ltVimeoPlaying;if(status)status.textContent=mt('media.playFail', '바로 재생할 수 없어요. 아래 원본 링크에서 열어 주세요.');return;}
 // #792 2단계: 추가·고치기 창의 미리보기만 IFrame API로 재생 위치를 읽는다. 다른 화면은 지금 그대로다.
 const segmentEditor=!!root.closest('#moment-form');
 if(segmentEditor&&m.kind==='youtube')embed+=(embed.includes('?')?'&':'?')+'enablejsapi=1&origin='+encodeURIComponent(location.origin);
 else if(m.kind==='youtube'&&markerSegments.length)embed+=(embed.includes('?')?'&':'?')+'enablejsapi=1&origin='+encodeURIComponent(location.origin);
 if(!root.isConnected){delete root.dataset.ltPlaying;delete root.dataset.ltTiktokPlaying;delete root.dataset.ltVimeoPlaying;return;}
 const frame=document.createElement('iframe');
 frame.className='lt-yt-frame';frame.src=embed;frame.title=root.dataset.ltTitle||(m.kind==='tiktok'?mt('media.tiktokTitle', 'TikTok 영상'):m.kind==='vimeo'?mt('media.vimeoTitle', 'Vimeo 영상'):mt('media.youtubeTitle', 'YouTube 영상'));
 frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;
 // #584: no-referrer 는 YouTube 플레이어 구성 오류(오류 153)를 낸다(2026-11-14 실측).
 // strict-origin-when-cross-origin 으로 같은 영상이 그 자리에서 재생된다.
 frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
 // #791: 틱톡 구간 — 준비 신호에 시작 위치로 옮기고, 끝 시각에서 멈춘다. 오류면 원본 링크로 물러난다.
 let markerBar=null;
 const tiktokSession=m.kind==='tiktok'?(await tiktokPlayer()).bindTiktokFrame(frame,{start:fromStart?0:start,end:fromStart?0:end,onTime:now=>{if(markerBar&&Number.isFinite(Number(now)))markerBar.setCurrentTime(Number(now))},onError:()=>{
  if(!root.isConnected)return;
  delete root.dataset.ltTiktokPlaying;
  frame.remove();
  if(status)status.textContent=mt('media.playFailHere', '여기에서 재생할 수 없어요. 아래 원본 링크에서 열어 주세요.');
  const link=document.createElement('a');link.href=m.openUrl||root.dataset.ltUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent=mt('media.openTikTok', 'TikTok에서 열기');body.append(link);
 }}):null;
 const unbindTiktok=tiktokSession?()=>tiktokSession.destroy():null;
 if(unbindTiktok){
  frame.addEventListener('load',()=>{if(start>0&&!fromStart)tiktokSession.seekTo(start);},{once:true});
  const originalRemove=frame.remove.bind(frame);
  frame.remove=()=>{unbindTiktok();originalRemove();};
 }
 // #791 2단계: 비메오 구간 — 준비 신호에 시작 위치로 옮기고, 끝 시각에서 멈춘다(유튜브·틱톡과 같은 규칙). 오류면 원본 링크로 물러난다.
 const vimeoSession=m.kind==='vimeo'?(await vimeoPlayer()).bindVimeoFrame(frame,{startSeconds:fromStart?0:start,endSeconds:fromStart?0:end,autoplay:true,onTime:now=>{if(markerBar&&Number.isFinite(Number(now)))markerBar.setCurrentTime(Number(now))},onError:()=>{
  if(!root.isConnected)return;
  delete root.dataset.ltVimeoPlaying;
  frame.remove();
  if(status)status.textContent=mt('media.playFailHere', '여기에서 재생할 수 없어요. 아래 원본 링크에서 열어 주세요.');
  const link=document.createElement('a');link.href=m.openUrl||root.dataset.ltUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent=mt('media.openVimeo', 'Vimeo에서 열기');body.append(link);
 }}):null;
 const unbindVimeo=vimeoSession?()=>vimeoSession.destroy():null;
 if(unbindVimeo){
  const originalRemove=frame.remove.bind(frame);
  frame.remove=()=>{unbindVimeo();originalRemove();};
 }
 // #833: 쇼츠는 재생 중 YouTube가 전체 화면 단추를 숨기므로 칸 모서리 단추로 크게 본다(안 되면 덮는 창).
 let expandCell=null;
 if(inlineOnly){body.replaceChildren(frame);}
 else{
  try{const {mountExpandControls}=await import('/v41/yt-expand.mjs');expandCell=mountExpandControls(body,{url:m.openUrl||root.dataset.ltUrl,openUrl:m.openUrl||root.dataset.ltUrl,vertical:root.hasAttribute('data-lt-vertical'),lightbox:(u,t,v)=>openLightbox(u,t,v),showOpen:m.kind!=='tiktok'&&m.kind!=='vimeo'});expandCell.stage.append(frame);}
  catch{body.replaceChildren(frame);}
 }
 // #2814: 재생바 아래 줄의 순간 위치 — 영상 위가 아니라 몸통 바로 아래(재생기 아래 줄)에 둔다.
 if(markerSegments.length&&markerMod){
  const markerHost=document.createElement('div');markerHost.className='lt-moment-markers';markerHost.dataset.ltMarkers='1';body.after(markerHost);
  let bridge=null;
  const seek=segment=>{
   if(markerBar)markerBar.setCurrentTime(segment.start);
   if(m.kind==='youtube')bridge?.seekAndPlay(segment.start);
   else if(m.kind==='tiktok'){tiktokSession?.seekTo(segment.start);tiktokSession?.play();}
   else if(m.kind==='vimeo'){vimeoSession?.seekTo(segment.start);vimeoSession?.play();}
  };
  markerBar=markerMod.createMomentMarkerBar(markerHost,{segments:markerSegments,onSeek:seek,currentTime:start});
  if(m.kind==='youtube')bridge=markerMod.youtubeMarkerBridge(frame,{origin:new URL(embed).origin,onTime:t=>markerBar?.setCurrentTime(t),win:window});
  const cleanup=()=>{bridge?.cleanup();markerBar?.destroy();markerHost.remove();};
  root._ltMarkerCleanup=cleanup;
  const previousRemove=frame.remove.bind(frame);
  frame.remove=()=>{cleanup();previousRemove();};
 }
 if(segmentEditor)root.dispatchEvent(new CustomEvent('lt41:media-playing',{bubbles:true,detail:{frame,videoId:m.videoId,start}}));
 if(rangeUsed&&!fromStart){const again=document.createElement('button');again.type='button';again.className='lt-from-start';again.dataset.ltFromStart='';again.textContent=mt('media.playFromStart', '처음부터 보기');(expandCell?expandCell.row:body).append(again);}
 // #791: 재생 줄(.lt-media-toolbar)과 재생 아래 줄(.yt-video-row)에 같은 단추가 두 벌로 남지 않게 재생 뒤에는 재생 줄을 숨긴다.
 if(m.kind==='tiktok')root.dataset.ltTiktokPlaying='1';
 if(m.kind==='vimeo')root.dataset.ltVimeoPlaying='1';
 delete root.dataset.ltPlaying;
 delete root.dataset.ltFromStart;
 if(status)status.textContent=mt('media.playingWithLink', '재생 중이에요. 아래 원본 링크로도 열 수 있어요.');
}
async function youtubeMeta(root,m,onUnavailable){
 // 제목·채널은 서버 oEmbed 프록시에서만 받는다. YouTube가 없는 영상을 가리켜도
 // 썸네일 호스트가 기본 이미지를 200으로 줄 수 있으므로 oEmbed의 404도 실패로 표시한다.
 if(typeof fetch!=='function')return;
 if(root.querySelector('.lt-media-title'))return;
 try{
  const answer=await fetch('/api/youtube/oembed?v='+encodeURIComponent(m.videoId),{headers:{accept:'application/json'}});
  if(answer.status===404){if(root.isConnected)onUnavailable?.();return;}
  if(!answer.ok)throw Error('unavailable');
  const data=await answer.json(),title=typeof data.title==='string'?data.title.trim():'',channel=typeof data.authorName==='string'?data.authorName.trim():'',thumbnail=safeSavedYoutubeThumb(data.thumbnailUrl);
  const bookFace=!!root.closest?.('.page-content,.mobile-content,.flip-face');
  const bits=bookFace?[channel].filter(Boolean):[title,channel].filter(Boolean);
  if(!bits.length||!root.isConnected)return;
  const body=root.querySelector('.lt-media-body');if(!body)return;
  const source=new URL(root.dataset.ltUrl).hostname,caption=document.createElement('p');caption.className='lt-media-title';caption.textContent=[...bits,source].join(' · ');body.append(caption);
  const momentId=root.dataset.ltMomentId;
  if(momentId&&window.parent!==window)window.parent.postMessage({type:globalThis.LT41_MSG.mediaMetadata,momentId,url:root.dataset.ltUrl,mediaMetadata:{title,channel,source,...(thumbnail?{thumbnail}:{})}},location.origin);
 }catch{}
}
async function load(root){
 const m=describe(root.dataset.ltUrl),body=root.querySelector('.lt-media-body'),status=root.querySelector('.lt-media-status');
 // #983: compact 카드에는 상태 글이 없다. 요소가 있을 때만 글자를 쓴다(다른 화면의 상태 글자는 그대로).
 const setStatus=(text)=>{if(status)status.textContent=text;};
 if(!m.loadUrl||(new URL(m.loadUrl).protocol!=='https:'&&!m.privateFile)||root.dataset.ltLoading)return;
 root.dataset.ltLoading='1';
 const cachedCaption=body.querySelector('.lt-media-title')?.cloneNode(true)||null;
 const element=document.createElement(m.kind==='video'?'video':'img');
 setStatus(mt('media.loading', '불러오는 중이에요…'));
  const failed=()=>{delete root.dataset.ltLoading;body.replaceChildren();if(cachedCaption)body.append(cachedCaption);const fallback=document.createElement('p');fallback.className='lt-media-fallback';fallback.textContent=mt('media.openFailKind', '{kind}을(를) 여기서 열지 못했어요.', { kind: m.kind==='youtube'?mt('media.youtubeTitle', 'YouTube 영상'):m.kind==='video'?mt('media.kindVideo', '영상'):m.kind==='photo'?mt('media.kindPhoto', '사진'):mt('media.kindLink', '링크') });body.append(fallback);const retry=document.createElement('button');retry.type='button';retry.dataset.ltLoad='';retry.textContent=mt('media.retryLoad', '다시 불러오기');body.append(retry);setStatus(mt('media.loadFailStatus', '불러오지 못했어요. 아래 원본 링크에서 확인하거나 다시 시도해 주세요.')); };
  // #429: YouTube 썸네일은 후보 순서(oardefault/hqdefault → mqdefault)로 내려가고, 회색(120×90)도 실패로 본다.
  const vertical=root.dataset.ltVertical==='1';
 const loadCandidates=m.kind==='youtube'?youtubeCandidates(m.videoId,vertical,null,true):[];
 const thumbnail=m.kind==='youtube'?(globalThis.LTThumbFallback||await import('/v41/thumb-fallback.mjs')):null;
  if(!thumbnail)element.addEventListener('error',failed);
  if(m.kind==='video'){element.className='lt-user-video';element.controls=true;element.preload='metadata';element.playsInline=true;element.autoplay=root.hasAttribute('data-lt-inline-only');element.addEventListener('stalled',()=>{if(!element.readyState)setStatus(mt('media.videoBuffering', '영상 데이터를 받는 중이에요. 원본 링크에서도 확인할 수 있어요.'));},{once:true});element.addEventListener('loadedmetadata',()=>{setStatus(mt('media.videoReady', '영상이 준비됐어요. 재생을 눌러 보세요.'));if(element.videoWidth>0&&element.videoHeight>element.videoWidth)root.dataset.ltVertical='1';else delete root.dataset.ltVertical;},{once:true});element.addEventListener('playing',()=>setStatus(mt('media.playing', '재생 중이에요.')),{once:true});element.addEventListener('canplay',()=>{if(!element.paused)setStatus(mt('media.playing', '재생 중이에요.'));},{once:true});}
  else{element.alt=root.dataset.ltTitle||mt('media.recordedPhotoAlt', '기록한 사진');element.referrerPolicy='no-referrer';element.addEventListener('load',()=>{if(m.kind==='youtube'&&element.naturalWidth===120&&element.naturalHeight===90){advanceOrFail();return;}setStatus(m.kind==='youtube'?mt('media.thumbLoaded', '썸네일을 불러왔어요. 영상은 YouTube에서 열어 보세요.'):mt('media.photoLoaded', '사진을 불러왔어요.'));if(m.kind==='youtube')void youtubeMeta(root,m,failed);});}
 let src=loadCandidates[0]||m.loadUrl;
 if(m.privateFile){
  const token={};
  privateLoads.set(root,token);
  const current=()=>root.isConnected&&privateLoads.get(root)===token;
  try{
   const {createWorkspaceApi}=await import('/v41/api.mjs');
   const answer=await createWorkspaceApi().fetchMedia(new URL(m.loadUrl).pathname.slice(11));
   if(!current())return;
   if(!answer.ok)throw Error('unavailable');
   src=URL.createObjectURL(answer.blob);
   ownedUrls.set(element,src);
  }catch{
   if(current()){failed();setStatus(mt('media.fileMissingLogin', '파일이 없거나 로그인 확인이 필요해요. 내 기록을 다시 불러온 뒤 시도해 주세요.'));}
   return;
  }
 }
 delete root.dataset.ltLoading;
 if(thumbnail){
  const figure=document.createElement('figure');
  figure.className='lt-yt-preview';

  figure.append(element);
  body.replaceChildren(figure);
 }else body.replaceChildren(element);
 if(cachedCaption)body.append(cachedCaption);
 if(thumbnail){
  thumbnail.setThumbnailCandidates(element,loadCandidates,{video:true,vertical,onResult:({status})=>{
   if(!element.isConnected)return;
   if(status==='fallback'){
    setStatus(mt('media.thumbFailStatus', '썸네일을 불러오지 못했어요. 원본 링크에서 확인해 주세요.'));
    return;
   }
   setStatus(mt('media.thumbLoaded', '썸네일을 불러왔어요. 영상은 YouTube에서 열어 보세요.'));
   void youtubeMeta(root,m,failed);
  }});
 }else element.src=src;
}
const ownedUrls=new Map();
// Only refresh previews which already requested this private asset in this document.
const privateLoads=new WeakMap();
function refreshPrivateAsset(name,restored){
 if(!restored&&lightbox?.dataset.ltPrivateAsset===name)closeLightbox();
 for(const root of document.querySelectorAll('.lt-media[data-lt-url]')){
  if(!privateLoads.has(root)||privateAssetName(root.dataset.ltUrl)!==name)continue;
  privateLoads.set(root,null);
  delete root.dataset.ltLoading;
  if(restored){void load(root);continue;}
  const body=root.querySelector('.lt-media-body');
  if(!body)continue;
  const notice=document.createElement('p');
  notice.className='lt-media-fallback';
  notice.textContent=mt('trash.mediaDeleted', '최근 삭제로 옮긴 파일이에요.');
  body.replaceChildren(notice);
  const status=root.querySelector('.lt-media-status');
  if(status)status.textContent='';
 }
}
// #393 2: 크게 보기 — 지금 문서(책·보드 등)를 어둡게 깔고 영상을 화면 가운데 크게 연다.
// 세로 영상은 화면 높이 가득, 가로는 폭 가득. 바깥 클릭·Esc·닫기 단추로 복귀하고,
// 닫으면 iframe/video 를 치워 재생도 멈춘다. 유튜브 자체 전체 화면은 iframe allowFullscreen 그대로.
let lightbox=null,lightboxOpener=null,lightboxBlob=null,lightboxErrorListener=null,lightboxStep=null,lightboxPlayerCleanup=null,lightboxMarkerCleanup=null,lightboxMarkerBar=null,lightboxNoteBox=null;
function closeLightbox(replacing=false){
 if(!lightbox)return;
 const node=lightbox;lightbox=null;
 document.removeEventListener('keydown',lightboxKey,true);
 lightboxStep=null;
 lightboxMarkerCleanup?.();lightboxMarkerCleanup=null;lightboxMarkerBar=null;lightboxNoteBox=null;
 lightboxPlayerCleanup?.();lightboxPlayerCleanup=null;
 if(lightboxErrorListener){window.removeEventListener('message',lightboxErrorListener);lightboxErrorListener=null}
 if(lightboxBlob){URL.revokeObjectURL(lightboxBlob);lightboxBlob=null}
 node.remove();
 const opener=lightboxOpener;lightboxOpener=null;
 const restore=document.dispatchEvent(new CustomEvent('lt-media-lightbox-close',{cancelable:true,detail:{replacing:replacing===true}}));
 if(restore&&replacing!==true&&opener?.isConnected)try{opener.focus({preventScroll:true})}catch{}
}
function lightboxKey(e){
 if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeLightbox();return}
 if(lightboxStep&&['ArrowLeft','ArrowRight'].includes(e.key)&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.target?.closest?.('input,textarea,select,[contenteditable=true]')){
  e.preventDefault();e.stopImmediatePropagation();lightboxStep(e.key==='ArrowLeft'?-1:1);
 }
}
function paintSequenceDetails(overlay,m,details){
 const {sequence}=details,kicker=overlay.querySelector('.lt-lightbox-kicker'),meta=overlay.querySelector('.lt-lightbox-meta'),title=overlay.querySelector('.lt-lightbox-title');
 kicker.hidden=false;kicker.textContent=(sequence.index+1)+' / '+sequence.items.length;kicker.setAttribute('aria-live','polite');
 const line=document.createElement('div');line.className='lt-lightbox-summary';
 const mood=document.createElement('span');mood.className='lt-lightbox-mood';
 if(details.emotion){const dot=document.createElement('span');dot.className='lt-lightbox-emotion-dot';dot.setAttribute('aria-hidden','true');mood.append(dot,document.createTextNode(mt(details.emotion,details.emotion)));}
 const date=document.createElement('time');date.textContent=details.date||'';
 line.append(title,mood,date);
 const source=document.createElement('div');source.className='lt-lightbox-source';
 const provenance=document.createElement('span');provenance.textContent=details.source?mt('media.sourceLabel', '출처: {source}', { source: details.source }):'';source.append(provenance);
 const original=describe(details.url||'');
 if(original.openUrl&&!original.privateFile){
  const link=document.createElement('a');link.href=original.openUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent=mt('media.viewOriginal', '원본 보기 ↗');source.append(link);
 }
 meta.replaceChildren(line,source);meta.hidden=false;
 if(!['youtube','video'].includes(m.kind)){
  const extra=[(details.keywords||[]).length?mt('media.tagsLabel', '태그: {tags}', { tags: details.keywords.map(tag=>'#'+tag).join(' ') }):'',details.memo?mt('media.memoLabel', '마음 한마디: {memo}', { memo: details.memo }):''].filter(Boolean);
  if(extra.length){const p=document.createElement('p');p.className='lt-lightbox-extra';p.textContent=extra.join(' · ');meta.append(p);}
 }
 for(const [cls,key,ko,glyph] of [['prev','media.prevMoment','이전 순간','‹'],['next','media.nextMoment','다음 순간','›']]){
  const label=mt(key, ko);
  const button=document.createElement('button');button.type='button';button.className='lt-lightbox-nav lt-lightbox-'+cls;button.setAttribute('aria-label',label);button.title=label;button.textContent=glyph;button.disabled=true;overlay.querySelector('.lt-lightbox-stage-wrap').append(button);
 }
}

// #2814: 같은 영상의 순간이 화면 문맥에 하나라도 있으면 유튜브 IFrame API를 켠다(없으면 재생 주소를 바꾸지 않는다).
function hasViewerMomentsForVideo(url,m){
 try{
  const demo=globalThis.LTDEMO||null,shell=globalThis.LT41||null;
  const moments=Array.isArray(demo?.moments)?demo.moments:(Array.isArray(shell?.tree?.moments)?shell.tree.moments:[]);
  if(!moments.length)return false;
  const yt=globalThis.LTYouTubeId?.youtubeIdFrom;
  if(typeof yt!=='function')return true;
  const id=yt(url||'',{allowThumbnail:false})||String(m?.videoId||'');
  if(!id)return true;
  return moments.some(moment=>yt(moment?.url||moment?.externalUrl||'',{allowThumbnail:false})===id);
 }catch{return false}
}
// #2815: 원본 전체 재생 중 지금 재생 시점이 담은 순간 구간에 들어가면 그 순간의 마음 한마디를 쪽지로 보여 준다.
const NOTE_BOX_SHAPES=['postit','lined','letter'];
const NOTE_BOX_SHAPE_LABELS={postit:['noteBox.shape.postit','포스트잇'],lined:['noteBox.shape.lined','줄 메모장'],letter:['noteBox.shape.letter','편지지']};
const NOTE_BOX_DEFAULT_SHAPE='lined';
const NOTE_BOX_SHAPE_KEY='lt41.noteBox.shape';
const NOTE_BOX_OFF_KEY='lt41.noteBox.off';
function noteBoxI18n(){try{return globalThis.LT41_I18N||window.parent?.LT41_I18N||null}catch{return null}}
function readNoteBoxSettings(){
 const settings={shape:NOTE_BOX_DEFAULT_SHAPE,off:false};
 try{const store=globalThis.localStorage||null;if(!store)return settings;const shape=store.getItem(NOTE_BOX_SHAPE_KEY);if(NOTE_BOX_SHAPES.includes(shape))settings.shape=shape;settings.off=store.getItem(NOTE_BOX_OFF_KEY)==='1';}catch{}
 return settings;
}
function writeNoteBoxSetting(key,value){
 try{const store=globalThis.localStorage||null;if(!store)return;if(value===null)store.removeItem(key);else store.setItem(key,value);}catch{}
}
function createLightboxNoteBox(overlay,mod,segments){
 const doc=overlay.ownerDocument||document;
 const saved=readNoteBoxSettings();
 const state={shape:saved.shape,off:saved.off,folded:false,expanded:false,menuOpen:false,time:null,active:null,activeKey:''};
 let panel=null,reopen=null,foldOff=null,textEl=null,moreEl=null,resizeAttached=false,langUnsub=null,destroyed=false;
 const L=(key,ko)=>mt(key,ko);
 const shapeLabel=id=>{const v=NOTE_BOX_SHAPE_LABELS[id]||NOTE_BOX_SHAPE_LABELS[NOTE_BOX_DEFAULT_SHAPE];return L(v[0],v[1]);};
 const segmentKey=seg=>seg?[seg.id,seg.start,seg.end,seg.title,seg.note,seg.emotion].join('\u0001'):'';
 const subtitleOf=seg=>{const raw=String(seg?.emotion??'').trim();return raw?mt(raw,raw):'';};
 function measureMore(){
  if(!textEl||!moreEl)return;
  if(state.expanded){moreEl.hidden=false;return;}
  moreEl.hidden=!(textEl.scrollHeight>textEl.clientHeight+1);
 }
 function attachResize(){if(resizeAttached)return;try{globalThis.addEventListener?.('resize',measureMore);resizeAttached=true}catch{}}
 function detachResize(){if(!resizeAttached)return;try{globalThis.removeEventListener?.('resize',measureMore);resizeAttached=false}catch{}}
 function dropPanel(){
  detachResize();
  if(panel){panel.remove();panel=null;textEl=null;moreEl=null;}
 }
 function ensureReopen(){
  if(reopen)return reopen;
  reopen=doc.createElement('button');
  reopen.type='button';reopen.className='lt-note-reopen';reopen.dataset.ltNoteReopen='1';reopen.hidden=true;
  reopen.addEventListener('click',()=>{
   if(destroyed)return;
   if(state.off){state.off=false;writeNoteBoxSetting(NOTE_BOX_OFF_KEY,null);render();panel?.querySelector('.lt-note-fold')?.focus?.({preventScroll:true});return;}
   state.folded=false;state.menuOpen=false;render();panel?.querySelector('.lt-note-fold')?.focus?.({preventScroll:true});
  });
  overlay.append(reopen);
  // #3039 3): 접은 상태에서도 끄기 단추에 닿을 수 있게 펼치기 옆에 끄기를 둔다.
  foldOff=doc.createElement('button');
  foldOff.type='button';foldOff.className='lt-note-fold-off';foldOff.dataset.ltNoteFoldOff='1';foldOff.hidden=true;
  foldOff.addEventListener('click',()=>{
   if(destroyed)return;
   state.off=true;state.menuOpen=false;writeNoteBoxSetting(NOTE_BOX_OFF_KEY,'1');
   render();
   try{reopen?.focus({preventScroll:true})}catch{}
  });
  overlay.append(foldOff);
  return reopen;
 }
 function buildPanel(){
  const aside=doc.createElement('aside');
  aside.className='lt-note-box';aside.dataset.ltNote='1';aside.dataset.shape=state.shape;
  aside.setAttribute('role','note');aside.setAttribute('aria-label',L('noteBox.aria','재생 중인 순간의 쪽지'));
  const head=doc.createElement('div');head.className='lt-note-head';
  const label=doc.createElement('span');label.className='lt-note-label';label.textContent=L('noteBox.label','쪽지');
  const actions=doc.createElement('div');actions.className='lt-note-actions';
  const shapeBtn=doc.createElement('button');shapeBtn.type='button';shapeBtn.className='lt-note-shape-btn';
  shapeBtn.setAttribute('aria-haspopup','true');shapeBtn.setAttribute('aria-expanded',String(state.menuOpen));shapeBtn.setAttribute('aria-label',L('noteBox.shapeAria','쪽지 모양 바꾸기'));
  shapeBtn.textContent=L('noteBox.changeShape','모양 바꾸기');
  const foldBtn=doc.createElement('button');foldBtn.type='button';foldBtn.className='lt-note-fold';foldBtn.setAttribute('aria-label',L('noteBox.foldAria','쪽지 접기'));foldBtn.textContent=L('noteBox.fold','접기');
  const offBtn=doc.createElement('button');offBtn.type='button';offBtn.className='lt-note-off';offBtn.setAttribute('aria-label',L('noteBox.offAria','쪽지 끄기'));offBtn.textContent=L('noteBox.off','끄기');
  actions.append(shapeBtn,foldBtn,offBtn);head.append(label,actions);
  const shapes=doc.createElement('div');shapes.className='lt-note-shapes';shapes.setAttribute('role','group');shapes.setAttribute('aria-label',L('noteBox.shapesAria','쪽지 모양 고르기'));shapes.hidden=!state.menuOpen;
  for(const id of NOTE_BOX_SHAPES){
   const button=doc.createElement('button');button.type='button';button.className='lt-note-shape';button.dataset.noteShape=id;
   button.textContent=shapeLabel(id);button.setAttribute('aria-pressed',String(state.shape===id));
   button.addEventListener('click',()=>{
    if(destroyed)return;
    state.shape=id;writeNoteBoxSetting(NOTE_BOX_SHAPE_KEY,id);state.menuOpen=false;
    if(panel){panel.dataset.shape=id;shapes.hidden=true;shapeBtn.setAttribute('aria-expanded','false');for(const node of panel.querySelectorAll('.lt-note-shape'))node.setAttribute('aria-pressed',String(node.dataset.noteShape===id));}
    shapeBtn.focus?.({preventScroll:true});
   });
   shapes.append(button);
  }
  const body=doc.createElement('div');body.className='lt-note-body';
  const seg=state.active;
  const emotion=subtitleOf(seg);
  if(emotion){
   const p=doc.createElement('p');p.className='lt-note-emotion';
   const dot=doc.createElement('span');dot.className='lt-note-emotion-dot';dot.setAttribute('aria-hidden','true');
   const text=doc.createElement('span');text.className='lt-note-emotion-text';text.textContent=emotion;
   p.append(dot,text);body.append(p);
  }
  const title=doc.createElement('h3');title.className='lt-note-title';title.textContent=String(seg?.title??'').trim()||L('markers.untitled','제목 없는 순간');body.append(title);
  const noteText=String(seg?.note??'').trim();
  if(noteText){
   const p=doc.createElement('p');p.className='lt-note-text'+(state.expanded?' is-expanded':'');p.textContent=noteText;
   const foot=doc.createElement('div');foot.className='lt-note-foot';
   const more=doc.createElement('button');more.type='button';more.className='lt-note-more';more.hidden=true;
   more.setAttribute('aria-expanded',String(state.expanded));more.textContent=state.expanded?L('noteBox.less','줄이기'):L('noteBox.more','펼치기');
   more.addEventListener('click',()=>{
    if(destroyed)return;
    state.expanded=!state.expanded;
    p.classList.toggle('is-expanded',state.expanded);
    more.setAttribute('aria-expanded',String(state.expanded));more.textContent=state.expanded?L('noteBox.less','줄이기'):L('noteBox.more','펼치기');
    measureMore();
   });
   foot.append(more);body.append(p,foot);textEl=p;moreEl=more;
  }
  aside.append(head,shapes,body);
  shapeBtn.addEventListener('click',()=>{if(destroyed)return;state.menuOpen=!state.menuOpen;shapes.hidden=!state.menuOpen;shapeBtn.setAttribute('aria-expanded',String(state.menuOpen));});
  foldBtn.addEventListener('click',()=>{
   if(destroyed)return;
   state.folded=true;state.menuOpen=false;
   const hadFocus=!!panel?.contains(doc.activeElement);
   render();
   if(hadFocus)try{reopen?.focus({preventScroll:true})}catch{}
  });
  offBtn.addEventListener('click',()=>{
   if(destroyed)return;
   state.off=true;state.menuOpen=false;writeNoteBoxSetting(NOTE_BOX_OFF_KEY,'1');
   const hadFocus=!!panel?.contains(doc.activeElement);
   render();
   if(hadFocus)try{reopen?.focus({preventScroll:true})}catch{}
  });
  overlay.append(aside);panel=aside;
  attachResize();measureMore();
 }
 function render(){
  if(destroyed)return;
  const button=ensureReopen();
  const active=state.active;
  const setFoldOff=(show)=>{if(!foldOff)return;foldOff.hidden=!show;if(show){foldOff.textContent=L('noteBox.off','끄기');foldOff.setAttribute('aria-label',L('noteBox.offAria','쪽지 끄기'));foldOff.dataset.ltNoteAction='off';}};
  if(!active){dropPanel();button.hidden=true;setFoldOff(false);overlay.classList.remove('has-note','has-note-folded');return;}
  if(state.off){
   dropPanel();button.hidden=false;button.textContent=L('noteBox.on','켜기');button.setAttribute('aria-label',L('noteBox.onAria','쪽지 켜기'));button.dataset.ltNoteAction='on';setFoldOff(false);
   overlay.classList.remove('has-note');overlay.classList.add('has-note-folded');return;
  }
  if(state.folded){
   dropPanel();button.hidden=false;button.textContent=L('noteBox.unfold','펼치기');button.setAttribute('aria-label',L('noteBox.unfoldAria','쪽지 펼치기'));button.dataset.ltNoteAction='unfold';setFoldOff(true);
   overlay.classList.remove('has-note');overlay.classList.add('has-note-folded');return;
  }
  button.hidden=true;setFoldOff(false);
  overlay.classList.remove('has-note-folded');overlay.classList.add('has-note');
  if(!panel)buildPanel();
 }
 function subscribeLang(){
  if(langUnsub)return;
  const core=noteBoxI18n();
  if(core&&typeof core.onLangChange==='function')try{langUnsub=core.onLangChange(()=>{if(destroyed)return;if(panel){dropPanel();render();}else render();});}catch{langUnsub=null;}
 }
 function setTime(seconds){
  if(destroyed)return;
  const next=Number(seconds);
  state.time=Number.isFinite(next)&&next>=0?next:null;
  const seg=state.time===null?null:(typeof mod?.activeSegmentAt==='function'?mod.activeSegmentAt(segments,state.time):null);
  const key=segmentKey(seg);
  if(key===state.activeKey)return;
  state.active=seg;state.activeKey=key;state.expanded=false;state.menuOpen=false;
  dropPanel();
  if(seg){subscribeLang();render();}
  else render();
 }
 function destroy(){
  if(destroyed)return;
  destroyed=true;
  try{langUnsub?.()}catch{}
  langUnsub=null;
  dropPanel();
  try{reopen?.remove()}catch{}
  reopen=null;
  overlay.classList.remove('has-note','has-note-folded');
 }
 return {setTime,destroy};
}
function setLightboxMarkerTime(seconds){
 const time=Number(seconds);
 if(!Number.isFinite(time)||time<0)return;
 if(lightboxMarkerBar)lightboxMarkerBar.setCurrentTime(time);
 if(lightboxNoteBox)lightboxNoteBox.setTime(time);
}
// #2814: 크게 보기(원본 전체 재생)에서도 재생바 아래 줄에 이 영상의 순간 구간을 둔다. #2815: 같은 재생 시점으로 쪽지를 맞춘다.
function attachLightboxMarkers(overlay,stage,markerLoading,player){
 if(!markerLoading)return;
 void markerLoading.then(loaded=>{
  if(!loaded||lightbox!==overlay||!overlay.isConnected)return;
  if(player?.frame && !player.frame.isConnected)return;
  if(player?.video && !player.video.isConnected)return;
  const {mod,segments}=loaded;
  if(!segments?.length)return;
  const anchor=overlay.querySelector('.lt-lightbox-stage-wrap')||stage;
  if(!anchor?.isConnected)return;
  const host=document.createElement('div');host.className='lt-moment-markers';host.dataset.ltMarkers='1';
  anchor.after(host);overlay.classList.add('has-markers');
  let bridge=null,bar=null;
  const seek=segment=>{
   if(bridge)bridge.seekAndPlay(segment.start);
   else if(player?.session){player.session.seekTo(segment.start);player.session.play?.();}
   setLightboxMarkerTime(segment.start);
  };
  bar=mod.createMomentMarkerBar(host,{segments,onSeek:seek,currentTime:0});
  const noteBox=createLightboxNoteBox(overlay,mod,segments);
  lightboxNoteBox=noteBox;
  if(player?.kind==='youtube')bridge=mod.youtubeMarkerBridge(player.frame,{origin:player.origin,onTime:setLightboxMarkerTime,win:window});
  else if(player?.kind==='video')bridge=mod.videoMarkerBridge(player.video,{onTime:setLightboxMarkerTime,win:window});
  lightboxMarkerBar=bar;
  lightboxMarkerCleanup=()=>{bridge?.cleanup();bar?.destroy();noteBox.destroy();host.remove();overlay.classList.remove('has-markers','has-note','has-note-folded');if(lightboxMarkerBar===bar)lightboxMarkerBar=null;if(lightboxNoteBox===noteBox)lightboxNoteBox=null;};
 });
}

async function openLightbox(url,title='',verticalHint=null,details=null,thumbnailHint=''){
 const m=describe(url||'');
 if(!['youtube','tiktok','vimeo','video','photo'].includes(m.kind)&&!details)return;
 const opener=lightbox?lightboxOpener:document.activeElement;
 closeLightbox(true);
 lightboxOpener=opener;
 // #2814: 원본 전체 재생 화면에서만(틱톡·비메오 구간 재생은 제외) 구간 계산을 불러 둔다.
 let markerLoading=null;
 if(['youtube','video','tiktok','vimeo'].includes(m.kind)){
  const startSec=Number(details?.startSeconds??m.startSeconds??0),endSec=Number(details?.endSeconds??0);
  const rangeLimited=(m.kind==='tiktok'||m.kind==='vimeo')&&endSec>startSec;
  if(!rangeLimited)markerLoading=import('/v41/moment-markers.mjs').then(mod=>({mod,segments:mod.segmentsForViewer({url,videoId:m.videoId,platform:m.kind},window)})).catch(()=>null);
 }
 const vertical=verticalHint===null?!!m.vertical:!!verticalHint;
 const overlay=document.createElement('div');
 const sequence=details?.sequence;
 overlay.className='lt-lightbox'+(vertical?' lt-lightbox-vertical':'')+(sequence?' lt-lightbox-sequence':'');
 if(m.privateFile)overlay.dataset.ltPrivateAsset=privateAssetName(url);
 overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label',details?mt('media.lightboxMomentAria', '순간 크게 보기'):mt('board.watchVideoLarge', '영상 크게 보기'));
 overlay.innerHTML=(sequence?'<div class="lt-lightbox-stage-wrap"><div class="lt-lightbox-stage"></div></div>':'<div class="lt-lightbox-stage"></div>')+'<button type="button" class="lt-lightbox-close" aria-label="' + esc(mt('media.lightboxCloseAria', '크게 보기 닫기 (Esc)')) + '" title="' + esc(mt('media.closeEscTitle', '닫기 (Esc)')) + '">×</button><p class="lt-lightbox-kicker" hidden></p><p class="lt-lightbox-title"></p>'+(sequence?'<div class="lt-lightbox-meta" hidden></div>':'<p class="lt-lightbox-meta" hidden></p>')+'';
 overlay.querySelector('.lt-lightbox-title').textContent=title||kindLinkLabel(m)||'';
 const kicker=overlay.querySelector('.lt-lightbox-kicker');kicker.hidden=!details;if(details)kicker.textContent=mt('media.lightboxMomentAria', '순간 크게 보기');
 const stage=overlay.querySelector('.lt-lightbox-stage'),meta=overlay.querySelector('.lt-lightbox-meta');
 if(sequence){
  paintSequenceDetails(overlay,m,details);
 }else if(details){
  const rows=[details.head,details.source?mt('media.sourceLabel', '출처: {source}', { source: details.source }):'',details.url?mt('media.addressLabel', '주소: {url}', { url: details.url }):'',(details.keywords||[]).length?mt('media.tagsLabel', '태그: {tags}', { tags: (details.keywords||[]).map(tag=>'#'+tag).join(' ') }):'',details.memo?mt('media.memoLabel', '마음 한마디: {memo}', { memo: details.memo }):''].filter(Boolean);
  meta.textContent=rows.join('\n');meta.hidden=!rows.length;
 }
 document.body.append(overlay);
 lightbox=overlay;
 document.dispatchEvent(new CustomEvent('lt-media-lightbox-open',{detail:{opener}}));
 document.addEventListener('keydown',lightboxKey,true);
 overlay.addEventListener('click',e=>{if(e.target===overlay)closeLightbox()});
 overlay.querySelector('.lt-lightbox-close').addEventListener('click',closeLightbox);
 overlay.querySelector('.lt-lightbox-close').focus();
 const alive=()=>lightbox===overlay;
 if(sequence){
  const {stepPlayable}=await import('/v41/playback-core.mjs');
  if(!alive())return;
  const move=delta=>stepPlayable(sequence.items,sequence.index,delta);
  lightboxStep=delta=>{if(!alive())return;const next=move(delta);if(next>=0)sequence.open(sequence.items[next].id);};
  for(const [selector,delta] of [['.lt-lightbox-prev',-1],['.lt-lightbox-next',1]]){
   const button=overlay.querySelector(selector);button.disabled=move(delta)<0;button.addEventListener('click',()=>lightboxStep?.(delta));
  }
 }
 if(m.kind==='tiktok'){
  // #791: 빛상자도 틱톡 Embed Player로 연다. 구간은 상세 정보(details)나 주소의 시작 위치를 쓴다.
  const tiktokId=await resolveTiktokId({dataset:{ltUrl:url}},m);
  if(!alive())return;
  const tiktok=await tiktokPlayer();
  if(!alive())return;
  const embed=tiktok.tiktokEmbedUrl(tiktokId);
  if(!embed){stage.innerHTML='<p class="lt-lightbox-note">' + esc(mt('media.playFailShort', '바로 재생할 수 없어요. 원본 링크에서 열어 주세요.')) + '</p>';return}
  const frame=document.createElement('iframe');
  frame.className='lt-lightbox-media';frame.src=embed;frame.title=title||mt('media.tiktokTitle', 'TikTok 영상');
  frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;
  frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
  stage.replaceChildren(frame);
  const lightboxStart=Number(details?.startSeconds??m.startSeconds??0);
  const lightboxEnd=Number(details?.endSeconds??0);
  const failTiktok=()=>{
   if(!alive()||!frame.isConnected)return;
   lightboxMarkerCleanup?.();lightboxMarkerCleanup=null;
   const note=document.createElement('p');note.className='lt-lightbox-note';
   note.setAttribute('role','status');
   note.textContent=mt('media.cantPlayHere', '여기에서 재생할 수 없는 영상입니다.');
   const link=document.createElement('a');link.href=m.openUrl||url;
   link.target='_blank';link.rel='noopener noreferrer';
   link.textContent=mt('media.watchTikTok', 'TikTok에서 보기');
   stage.replaceChildren(note,link);
  };
  const tiktokSession=tiktok.bindTiktokFrame(frame,{start:lightboxStart,end:lightboxEnd,onTime:now=>setLightboxMarkerTime(now),onError:failTiktok});
  const previousCleanup=lightboxPlayerCleanup;
  lightboxPlayerCleanup=()=>{tiktokSession.destroy();previousCleanup?.();};
  attachLightboxMarkers(overlay,stage,markerLoading,{kind:'session',session:tiktokSession,frame});
 }else if(m.kind==='vimeo'){
  // #791 2단계: 빛상자도 비메오 공식 재생기로 연다. 구간은 상세 정보(details)나 주소의 시작 위치를 쓴다.
  const vimeo=await vimeoPlayer();
  if(!alive())return;
  const embed=vimeo.vimeoEmbedUrl(m.videoId,{autoplay:true});
  if(!embed){stage.innerHTML='<p class="lt-lightbox-note">' + esc(mt('media.playFailShort', '바로 재생할 수 없어요. 원본 링크에서 열어 주세요.')) + '</p>';return}
  const frame=document.createElement('iframe');
  frame.className='lt-lightbox-media';frame.src=embed;frame.title=title||mt('media.vimeoTitle', 'Vimeo 영상');
  frame.allow='autoplay; fullscreen; picture-in-picture; encrypted-media';frame.allowFullscreen=true;
  frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
  stage.replaceChildren(frame);
  const lightboxStart=Number(details?.startSeconds??m.startSeconds??0);
  const lightboxEnd=Number(details?.endSeconds??0);
  const savedThumb=globalThis.LTThumbFallback?.safeVimeoThumbnail?.(thumbnailHint||details?.thumbnail||details?.mediaMetadata?.thumbnail||details?.mediaMetadata?.thumbnailUrl)||'';
  const failVimeo=()=>{
   if(!alive()||!frame.isConnected)return;
   lightboxMarkerCleanup?.();lightboxMarkerCleanup=null;
   const note=document.createElement('p');note.className='lt-lightbox-note';
   note.setAttribute('role','status');
   note.textContent=mt('media.cantPlayHere', '여기에서 재생할 수 없는 영상입니다.');
   const link=document.createElement('a');link.href=m.openUrl||url;
   link.target='_blank';link.rel='noopener noreferrer';
   link.textContent=mt('media.watchVimeo', 'Vimeo에서 보기');
   if(savedThumb){
    const panel=document.createElement('div');panel.className='lt-lightbox-fallback';
    const poster=document.createElement('img');poster.className='lt-lightbox-poster';poster.src=savedThumb;poster.alt=title||mt('media.vimeoThumbAlt', 'Vimeo 영상 썸네일');poster.referrerPolicy='no-referrer';
    const message=document.createElement('div');message.className='lt-lightbox-fallback-note';message.append(note,link);
    panel.append(poster,message);stage.replaceChildren(panel);
   }else stage.replaceChildren(note,link);
  };
  const vimeoSession=vimeo.bindVimeoFrame(frame,{startSeconds:lightboxStart,endSeconds:lightboxEnd,autoplay:true,onTime:now=>setLightboxMarkerTime(now),onError:failVimeo});
  const previousCleanup=lightboxPlayerCleanup;
  lightboxPlayerCleanup=()=>{vimeoSession.destroy();previousCleanup?.();};
  attachLightboxMarkers(overlay,stage,markerLoading,{kind:'session',session:vimeoSession,frame});
 }else if(m.kind==='youtube'){
  let embed=null;
  try{const usability=await import('/v41/book-usability.mjs');embed=usability.embedUrl(m.videoId,m.startSeconds,embedLang())}catch(e){globalThis.LT41Report?.report(e,'미디어 임베드 준비')}
  if(!alive())return;
  if(!embed){stage.innerHTML='<p class="lt-lightbox-note">' + esc(mt('media.playFailShort', '바로 재생할 수 없어요. 원본 링크에서 열어 주세요.')) + '</p>';return}
  const frame=document.createElement('iframe');
  if(hasViewerMomentsForVideo(url,m))embed+='&enablejsapi=1&origin='+encodeURIComponent(location.origin);
  if(sequence)frame.id='lt-lightbox-youtube';
  frame.className='lt-lightbox-media';frame.src=embed;frame.title=title||mt('media.youtubeTitle', 'YouTube 영상');
  frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;
  // #584: 그 자리 재생과 같은 이유(오류 153)로 no-referrer 를 쓰지 않는다.
  frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
  // #2077: 종료 상태를 명시적으로 구독한다(#1847).
  let subscribe=()=>{},stopListening=()=>{};
  if(sequence){
   const origin=new URL(embed).origin;let timer=0,tries=0;
   stopListening=()=>{clearInterval(timer);timer=0;frame.removeEventListener('load',subscribe);};
   subscribe=()=>{if(!alive()||!frame.isConnected||tries++>=32){stopListening();return;}
    frame.contentWindow?.postMessage(JSON.stringify({event:'listening',id:frame.id,channel:'widget'}),origin);
    frame.contentWindow?.postMessage(JSON.stringify({event:'command',func:'addEventListener',args:['onStateChange']}),origin);
   };
   frame.addEventListener('load',subscribe);timer=setInterval(subscribe,250);lightboxPlayerCleanup=stopListening;
  }
  stage.replaceChildren(frame);
  attachLightboxMarkers(overlay,stage,markerLoading,{kind:'youtube',frame,origin:new URL(embed).origin});
  // YouTube IFrame API 오류 101/150(임베드 거절)·153(플레이어 구성 실패) 등에서는
  // 재생할 수 없는 iframe을 걷고 원본 영상으로 이동할 수 있게 합니다.
  const failEmbed=()=>{
   if(!alive()||!frame.isConnected)return;
   lightboxMarkerCleanup?.();lightboxMarkerCleanup=null;
   const note=document.createElement('p');note.className='lt-lightbox-note';
   note.setAttribute('role','status');
   note.textContent=mt('media.cantPlayHere', '여기에서 재생할 수 없는 영상입니다.');
   const link=document.createElement('a');link.href=m.openUrl||url;
   link.target='_blank';link.rel='noopener noreferrer';
   link.textContent=mt('media.watchYouTube', 'YouTube에서 보기');
   stopListening();stage.replaceChildren(...(sequence&&meta.querySelector('a')?[note]:[note,link]));
  };
  lightboxErrorListener=event=>{
   if(!alive()||event.source!==frame.contentWindow||
      !['https://www.youtube.com','https://www.youtube-nocookie.com'].includes(event.origin))return;
   let data=event.data;
   if(typeof data==='string'){try{data=JSON.parse(data)}catch{return}}
   if(!frame.isConnected)return;
   if(sequence&&data?.event==='onReady')subscribe();
   if(sequence&&data?.event==='onStateChange'){stopListening();if(Number(data.info)===0)lightboxStep?.(1);}
   if(data?.event==='onError'&&[2,5,100,101,150,153].includes(Number(data.info)))failEmbed();
  };
  window.addEventListener('message',lightboxErrorListener);
  // 임베드 금지·삭제·비공개는 기존 상태 API의 확인된 응답으로 판단합니다.
  // 상태를 알 수 없으면 네트워크 일시 오류로 보고 플레이어를 임의로 제거하지 않습니다.
  void loadVideoStatusModule().then(mod=>mod?.fetchVideoStatus?.(m.videoId))
   .then(status=>{if(['noembed','gone','private'].includes(status))failEmbed()}).catch(()=>{});
 }else if(m.kind==='video'){
  let src=m.loadUrl;
  if(m.privateFile){
   try{const {createWorkspaceApi}=await import('/v41/api.mjs');const answer=await createWorkspaceApi().fetchMedia(new URL(m.loadUrl).pathname.slice(11));if(!answer.ok)throw Error('unavailable');if(!alive())return;src=URL.createObjectURL(answer.blob);lightboxBlob=src}
   catch{if(alive())stage.innerHTML='<p class="lt-lightbox-note">' + esc(mt('media.fileLoadFail', '파일을 불러오지 못했어요. 로그인 확인 후 다시 시도해 주세요.')) + '</p>';return}
  }
  if(!alive())return;
  const video=document.createElement('video');
  video.className='lt-lightbox-media';video.controls=true;video.autoplay=true;video.playsInline=true;
  // 영상 정보의 가로세로: 세로면 틀도 세로로 바꾼다.
  video.addEventListener('loadedmetadata',()=>{if(!alive())return;overlay.classList.toggle('lt-lightbox-vertical',video.videoWidth>0&&video.videoHeight>video.videoWidth)},{once:true});
  if(sequence)video.addEventListener('ended',()=>{if(alive())lightboxStep?.(1);});
  video.src=src;stage.replaceChildren(video);
  attachLightboxMarkers(overlay,stage,markerLoading,{kind:'video',video});
 }else if(m.kind==='photo'){
  let src=m.loadUrl;
  if(m.privateFile){
   try{const {createWorkspaceApi}=await import('/v41/api.mjs');const answer=await createWorkspaceApi().fetchMedia(new URL(m.loadUrl).pathname.slice(11));if(!answer.ok)throw Error('unavailable');if(!alive())return;src=URL.createObjectURL(answer.blob);lightboxBlob=src}
   catch{if(alive())stage.innerHTML='<p class="lt-lightbox-note">' + esc(mt('media.fileLoadFail', '파일을 불러오지 못했어요. 로그인 확인 후 다시 시도해 주세요.')) + '</p>';return}
  }
  if(!alive())return;
  const status=document.createElement('p');
  status.className='lt-media-status';status.setAttribute('role','status');
  const retry=document.createElement('button');retry.type='button';retry.textContent=mt('media.retryLoad', '다시 불러오기');retry.hidden=true;
  const image=document.createElement('img');image.className='lt-lightbox-media lt-lightbox-photo';image.alt=title||mt('media.lightboxPhotoAlt', '기록의 사진');
  const loadPhoto=()=>{
   if(!alive())return;
   status.textContent=mt('media.photoLoading', '사진을 불러오는 중이에요.');retry.hidden=true;image.hidden=false;
   image.removeAttribute('src');image.src=src;
  };
  image.addEventListener('load',()=>{if(alive()){status.textContent=mt('media.photoLoaded', '사진을 불러왔어요.');retry.hidden=true;}});
  image.addEventListener('error',()=>{if(alive()){image.hidden=true;status.textContent=mt('media.photoLoadFail', '사진을 불러오지 못했어요. 다시 시도해 주세요.');retry.hidden=false;}});
  retry.addEventListener('click',loadPhoto);
  stage.replaceChildren(image,retry,status);loadPhoto();
 }else{
  const note=document.createElement('p');note.className='lt-lightbox-note';note.textContent=details?.memo?`“${details.memo}”`:details?.head||'';
  stage.replaceChildren(note);
  const openUrl=sequence?describe(details?.url||m.openUrl||'').openUrl:details?.url||m.openUrl;
  if(openUrl&&!(sequence&&meta.querySelector('a'))){const link=document.createElement('a');link.href=openUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent=mt('tree.panel.source', '원본 링크 열기') + ' ↗';stage.append(link)}
 }
}
// #632: 사라진 영상 감지·표시 — 내 기록(auto) YouTube 카드만, 보이는 카드만 검사하고 결과는 하루 기억한다.
// 신호 두 개를 짝으로 쓴다: ① 썸네일 내려가기 카드(삭제·비공개는 i.ytimg.com 그림도 함께 사라진다 — 실측 404)
// ② oEmbed 프록시(#344) — #666부터 유튜브 응답 코드가 그대로 온다.
//   200 ok(영상 있음) · 404·400 gone(없는 영상 — 삭제와 같이 표시) · 403 private(비공개 — 사라진 영상으로 표시)
//   401 noembed(임베드 금지 — 사라진 영상으로 표시하지 않고 '유튜브에서 보기' 안내)
//   5xx·응답 없음 unknown(사라졌다고 말하지 않는다) · 그 밖 held(보류)
// 썸네일이 살아 있는 카드는 영상이 있는 것이므로 묻지 않는다(임베드 금지를 사라진 영상으로 세지 않게,
// 정상 카드마다 요청을 보내지 않게). 썸네일이 실패한 카드만 프록시에 물어 보고, gone·private(하루 기억)과
// held(기억하지 않음 — 다음 화면에 다시 판정)일 때 '사라진 영상'으로 정한다. 401은 사라진 영상이 아니라
// '유튜브에서 보기' 안내만 붙이고 기억하지 않는다(나중에 임베드가 풀릴 수 있다). 403도 기억하지 않는다 —
// 비공개는 나중에 공개로 바뀔 수 있다. ok면 썸네일만 잠깐 실패한 것이므로 기존 안내('영상을 볼 수 없어요')를
// 그대로 두고, unknown이면 검사 표시를 지워 연결이 돌아오면(online) 다시 묻는다.
const vanishedText=()=>mt('media.vanishedText', '영상이 삭제되었거나 비공개예요');
const vanishedBadge=()=>mt('media.vanishedBadge', '사라진 영상');
const noembedText=()=>mt('media.noembedText', '이 영상은 여기서 볼 수 없어요. 유튜브에서 볼 수 있어요.');
const noembedLabel=()=>mt('media.noembedLabel', '유튜브에서 보기');
const VANISHED_CONCURRENCY=3;
const vanishedQueue=new Set();
let vanishedInFlight=0,vanishedIo=null,vanishedWatchTimer=0;
let videoStatusLoader=null; // 시험이 끼워 넣는 판정 모듈 — 평소에는 video-status.mjs를 동적으로 불러 온다.
function loadVideoStatusModule(){
 if(videoStatusLoader)return Promise.resolve(videoStatusLoader()).catch(()=>null);
 return import('/v41/video-status.mjs').catch(()=>null);
}
function localStore(){try{return globalThis.localStorage||null}catch{return null}}
// 썸네일 내려가기가 실패로 끝난 카드 — 썸네일이 살아 있으면 영상이 있는 것이므로 묻지 않는다.
function thumbFailed(root){
 return !!(root.querySelector && root.querySelector('[data-lt-fallback],.lt-fallback-notice'));
}
function applyVanished(root, doc = (typeof document !== 'undefined' ? document : null)){
 if(!root||!root.querySelectorAll||!doc||root.dataset.ltVanished==='1')return;
 root.dataset.ltVanished='1';
 root.classList.add('lt-media-vanished');
 // 재생·크게 보기·기존 안내는 치우고, 보관된 제목·채널(그림·글 카드)은 그대로 둔다.
 for(const el of root.querySelectorAll('.lt-media-toolbar,[data-lt-play],.lt-media-status,.lt-fallback-notice,.lt-media-noembed-note'))el.remove();
 const note=doc.createElement('p');
 note.className='lt-media-vanished-note';
 note.setAttribute('role','status');
 const badge=doc.createElement('strong');
 badge.className='lt-media-vanished-badge';
 badge.textContent=vanishedBadge();
 note.append(badge,doc.createTextNode(' '+vanishedText()));
 const host=root.querySelector('.lt-media-body')||root;
 host.after(note);
}
// 401(임베드 금지): 영상은 멀짓하므로 '사라진 영상'으로 표시하지 않는다 — 대신 '유튜브에서 보기' 안내를 붙인다.
// 제목·그림·도구줄은 그대로 두고 기존 안내만 치운다(재생 창은 유튜브가 거절한다).
function applyNoEmbed(root, doc = (typeof document !== 'undefined' ? document : null)){
 if(!root||!root.querySelectorAll||!doc||root.dataset.ltNoembed==='1')return;
 const m=describe(root.dataset.ltUrl||'');
 if(m.kind!=='youtube'||!m.videoId)return;
 root.dataset.ltNoembed='1';
 root.classList.add('lt-media-noembed');
 for(const el of root.querySelectorAll('.lt-media-status,.lt-media-vanished-note'))el.remove();
 const note=doc.createElement('p');
 note.className='lt-media-noembed-note';
 note.setAttribute('role','status');
 const link=doc.createElement('a');
 link.className='lt-media-noembed-link';
 link.href='https://www.youtube.com/watch?v='+encodeURIComponent(m.videoId);
 link.target='_blank';
 link.rel='noopener noreferrer';
 link.textContent=noembedLabel();
 note.append(doc.createTextNode(noembedText()+' '),link);
 const host=root.querySelector('.lt-media-body')||root;
 host.after(note);
}
function scheduleVanishedCheck(root){
 if(!root||root.dataset?.ltAuto!=='1'||root.dataset.ltVanishedChecked==='1')return;
 // 썸네일이 아직 실패하지 않은 카드는 표시를 남기지 않고 나중에 다시 본다(지금 검사해도 '영상 있음'이 된다).
 if(!thumbFailed(root))return;
 root.dataset.ltVanishedChecked='1';
 vanishedQueue.add(root);
 void runVanishedQueue();
}
function runVanishedQueue(){
 while(vanishedInFlight<VANISHED_CONCURRENCY&&vanishedQueue.size){
  const root=vanishedQueue.values().next().value;
  vanishedQueue.delete(root);
  if(!root.isConnected)continue;
  vanishedInFlight+=1;
  checkVanished(root).catch(()=>{}).finally(()=>{vanishedInFlight=Math.max(0,vanishedInFlight-1);void runVanishedQueue();});
 }
}
async function checkVanished(root, hooks = null){
 // hooks는 시험이 끼우는 자리(doc·store)다 — 평소에는 이 문서의 document·localStorage를 쓴다.
 const m=describe(root?.dataset?.ltUrl||'');
 if(m.kind!=='youtube'||!m.videoId||!root.isConnected)return;
 if(!thumbFailed(root))return;
 const mod=await loadVideoStatusModule();
 if(!mod||!root.isConnected)return;
 const store=(hooks&&hooks.store)||localStore();
 let status=mod.readVideoStatusCache?mod.readVideoStatusCache(store,m.videoId):null;
 if(!status){
  status=await mod.fetchVideoStatus(m.videoId);
  // 확정 판정(ok·gone)만 기억한다 — held·unknown은 다음에 다시 묻는다.
  if((status==='ok'||status==='gone')&&root.isConnected)mod.writeVideoStatusCache?.(store,m.videoId,status);
 }
 // gone(삭제·없는 영상)·private(비공개)·held(보류 — 썸네일 실패가 짝 신호)는 '사라진 영상'으로 표시하고,
 // noembed(임베드 금지)는 '유튜브에서 보기' 안내만, ok는 그대로 둔다.
 // unknown(응답 없음 — 지하철·기내 모드 같은 끊김이나 유튜브 5xx)은 표시하지 않고 검사 표시를 지워
 // 다음에 화면에 보일 때(online 포함) 다시 묻는다.
 // hooks.doc는 undefined를 지나야 기본 문서(document)에 닿는다 — null을 넘기지 않게 한다.
 if(status==='gone'||status==='private'||status==='held'){
  if(root.isConnected)applyVanished(root,hooks?hooks.doc:undefined);
 }else if(status==='noembed'){
  if(root.isConnected)applyNoEmbed(root,hooks?hooks.doc:undefined);
 }else if(status==='unknown'&&root.isConnected){
  delete root.dataset.ltVanishedChecked;
 }
}
function watchVanished(){
 // 이미 '사라진 영상'으로 정해진 칸에 썸네일 내려가기가 나중에 글 카드를 놓으면 기존 안내가 따로 붙는다 — 겹침을 치운다.
 for(const el of document.querySelectorAll('.lt-media-vanished .lt-fallback-notice'))el.remove();
 // 검사 상대는 썸네일이 실패한 카드뿐이다 — 정상 카드는 요청도 관찰도 하지 않는다.
 const pending=[];
 for(const el of document.querySelectorAll('.lt-media[data-lt-auto="1"]:not([data-lt-vanished-checked])')){
  if(thumbFailed(el))pending.push(el);
 }
 if(!pending.length)return;
 if(typeof IntersectionObserver!=='function'){ // 보이는 판정을 못 하면(오래된 브라우저) 문서의 카드를 한 번 검사한다.
  for(const el of pending)scheduleVanishedCheck(el);
  return;
 }
 if(!vanishedIo){
  vanishedIo=new IntersectionObserver(entries=>{
   for(const entry of entries){
    if(!entry.isIntersecting)continue;
    vanishedIo.unobserve(entry.target);
    scheduleVanishedCheck(entry.target);
   }
  },{rootMargin:'160px 0px 160px 0px'});
 }
 for(const el of pending)vanishedIo.observe(el);
}
function queueWatchVanished(){ // 끌기·넘기기 동안 몰리는 바뀜마다 일을 하지 않게 조금 뒤에 한 번만 본다.
 if(vanishedWatchTimer)return;
 vanishedWatchTimer=setTimeout(()=>{vanishedWatchTimer=0;watchVanished();},300);
}
window.LTMedia={describe,markup,privateAssetName,refreshPrivateAsset,autoLoadMedia,currentContext:mediaContext,youtubeThumbUrl,youtubeCandidates,verticalVideo,probeVertical,upgradeVerticals,openLightbox,closeLightbox,applyVanished,applyNoEmbed,scheduleVanishedCheck,checkVanished,watchVanished,setVideoStatusLoader(fn){videoStatusLoader=typeof fn==='function'?fn:null;}};
if(typeof document!=='undefined'){
 const cleanup=()=>{for(const [node,url] of ownedUrls)if(!node.isConnected){URL.revokeObjectURL(url);ownedUrls.delete(node);}};
 new MutationObserver(()=>{cleanup();queueWatchVanished();}).observe(document.documentElement,{childList:true,subtree:true});
 addEventListener('pagehide',()=>{for(const url of ownedUrls.values())URL.revokeObjectURL(url);ownedUrls.clear();});
 // 끊겼던 연결이 돌아오면 unknown으로 되돌려 둔 카드를 다시 묻는다.
 addEventListener('online',queueWatchVanished);
 watchVanished();
 // #601: 보드 카드의 그림은 카드를 끄는 자리다 — 카드 안에서는 이 막음을 풀어 준다(다른 화면은 그대로).
 document.addEventListener('pointerdown',e=>{if(e.target.closest?.('.lt-media')&&!e.target.closest?.('.card'))e.stopPropagation();},true);
 document.addEventListener('click',e=>{if(e.target.closest?.('[data-lt-title-edit]'))return;const root=e.target.closest?.('.lt-media');if(!root)return;e.stopImmediatePropagation();if(e.target.closest('[data-lt-expand]')){e.preventDefault();const thumbnail=root.querySelector('.lt-yt-preview img');void openLightbox(root.dataset.ltUrl,root.dataset.ltTitle,root.hasAttribute('data-lt-vertical')?true:null,null,thumbnail?.currentSrc||thumbnail?.src||'');return;}if(e.target.closest('[data-lt-from-start]')){e.preventDefault();delete root.dataset.ltEnd;root.dataset.ltFromStart='1';void playInPlace(root);return;}if(e.target.closest('[data-lt-play]')){e.preventDefault();void playInPlace(root);return;}if(e.target.closest('[data-lt-load]')){e.preventDefault();load(root);}},true);
}
})();
