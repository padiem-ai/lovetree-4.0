import { MSG } from '../../public/v41/frame-messages.mjs';
import {homeTitleDecision} from '../../public/v41/home-title-state.mjs';
import {homeCenterState} from '../../public/v41/header-state.mjs';
import {fetchVideoStatus} from '../../public/v41/video-status.mjs';
import {t,getLang} from '../../public/v41/i18n/index.mjs';
import originalCSS from './orbit-source.css?inline';
import stateNoticeCSS from '../../public/v41/state-notice.css?inline';
import {failedText,STATE_TEXT,paintStateNotice} from '../../public/v41/state-notice.mjs';
import {embedUrl} from '../../public/v41/book-usability.mjs';
import {loadYouTubeIframeApi} from '../../public/v41/segment-capture.mjs';
import {displayMoment,dateStyleFromFrame} from '../../public/v41/moment-display.mjs';
import {formatRange} from '../../public/v41/domain.mjs';
import {filterMomentEntries, momentHeadTitle, orderedTrees} from '../../v41/moment-list.js';
import {tagFacets, filterMomentsByTags} from '../../public/v41/tag-filter.mjs';
import {fallbackCardMarkup, thumbFallbackAttrs, needsFallbackCard, mountThumbFallback, VIDEO_UNAVAILABLE_TEXT, isVerticalMoment, youtubeIdFrom, thumbnailCandidates} from '../../public/v41/thumb-fallback.mjs';
import samples from './orbit-samples.json';
import compactOrbitImages from './orbit-compact.json';
import {paintCardBitmap,cardPose,hitPose,hitProjective,sortPaintOrder} from './orbit-canvas.js';
import {createOrbitGL} from './orbit-webgl.js';
import {orbitHintSeen,rememberOrbitHint} from './orbit-hint-memory.js';
import {escape as esc, orbitRecords, resume, remember} from './memory.js';
import {mediaLinkView} from '../media.js';
import {createView} from './lifecycle.js';
import {safeZoneOf, zoneOverlapArea} from '../../public/v41/orbit-safe-zone.mjs';
import '../../public/v41/toast-timer.js';

// #2801: 데모 자료(orbit-samples.json)는 우리가 넣은 글이라 화면 언어에 맞춰 제목·한마디를 옮긴다.
// #790: ja는 일본어 값(titleJa·whyNextJa·memoJa), 없으면 영어, 그다음 한국어를 쓴다.
// 회원 순간에는 titleEn 같은 칸이 없으므로 회원이 쓴 제목·글은 옮기지 않는다.
const demoPick = (ja, en, ko) => getLang() === 'ja' ? (ja || en || ko) : getLang() === 'en' ? (en || ko) : ko;
const demoTitle = c => demoPick(c?.titleJa, c?.titleEn, c?.title);
const demoNote = c => demoPick(c?.memoJa || c?.whyNextJa, c?.memoEn || c?.whyNextEn, c?.memo || c?.whyNext);
const demoWhy = c => demoPick(c?.whyNextJa, c?.whyNextEn, c?.whyNext);
export const ORBIT_EXAMPLE = {
  id: 'orbit-example', title: t('home.demoTitle'), subject: t('home.demoSubject'), updatedAt: '2026-01-01',
  moments: samples.map((c,i) => ({id:c.id, title:demoTitle(c), titleEn:c.titleEn||'', note:demoNote(c), emotion:c.emotion, date:c.date.replaceAll('.','-'), parentId:i?samples[i-1].id:null, relation:i?demoWhy(samples[i-1]):'', image:c.image, poster:c.type==='video', nextIds:[c.next,c.branch].filter(Boolean), createdAt:`2026-01-01T00:00:${String(i).padStart(2,'0')}Z`}))
};
// #535: 카드끼리 겹침 줄이기 — 안쪽·바깥 링 반지름 간격을 조금 벌려 이웃 링 카드가 같은 자리에 몰리지 않게 한다.
// 좁은 화면(w<=650)은 원래 반지름을 그대로 쓴다: 화면이 좁으면 벌린 반지름이 오히려 카드를 안전 구역 밖으로 밀어 숨긴다.
const rings={main:{rx:700,ry:330,zAmp:420,zBase:0,speed:1,band:0},inner:{rx:530,ry:250,zAmp:330,zBase:0,speed:1,band:0},outer:{rx:900,ry:420,zAmp:520,zBase:0,speed:1,band:0},upper:{rx:610,ry:290,zAmp:460,zBase:0,speed:1,band:0},lower:{rx:760,ry:350,zAmp:470,zBase:0,speed:1,band:0}};
const ringsNarrow={main:{rx:700,ry:330,zAmp:420,zBase:0,speed:1,band:0},inner:{rx:520,ry:260,zAmp:330,zBase:0,speed:1,band:0},outer:{rx:900,ry:430,zAmp:520,zBase:0,speed:1,band:0},upper:{rx:610,ry:290,zAmp:460,zBase:0,speed:1,band:0},lower:{rx:760,ry:350,zAmp:470,zBase:0,speed:1,band:0}};
const ringsCompact=Object.fromEntries(Object.entries(rings).map(([name,ring])=>[name,{...ring,rx:ring.rx*.48,ry:ring.ry*.48,zAmp:ring.zAmp*.55}]));
const orbitRings=(w,h)=>h<=500?ringsCompact:w<=650?ringsNarrow:rings;
let extraCSS=`:host{display:block;height:100dvh;min-height:0;font-family:var(--ui,system-ui,sans-serif)}.app{height:100%;font-family:var(--ui,system-ui,sans-serif)}.card{text-align:left;padding:0;border:1px solid rgba(255,234,183,.30);--lt-orbit-shadow:0 24px 60px rgba(0,0,0,.38)}.card:after{content:'';position:absolute;inset:2px;border:1px solid rgba(255,234,183,.28);border-radius:inherit;pointer-events:none;transition:border-color .2s,box-shadow .2s}.card .surface{transition:transform .25s ease}/* #586: 끄는 동안(data-lt-busy)은 hover 모양을 바꾸지 않는다 — 카드 위를 지나치며 테두리·번짐·그림자가 계속
   바뀌어 다시 계산·다시 칠하는 일이 끌기를 버겁게 했다. 손을 떼면 원래 hover 모양으로 돌아온다. */
:host(:not([data-lt-busy])) .card:hover,:host(:not([data-lt-busy])) .card:focus-visible{z-index:3000!important;border-color:#ffe6a6}:host(:not([data-lt-busy])) .card:hover:after,:host(:not([data-lt-busy])) .card:focus-visible:after{border-color:#fff0c7;box-shadow:inset 0 0 18px rgba(255,221,150,.28)}:host(:not([data-lt-busy])) .card:hover .surface,:host(:not([data-lt-busy])) .card:focus-visible .surface{transform:scale(1.035)}:host(:not([data-lt-busy])) .card:hover img,:host(:not([data-lt-busy])) .card:focus-visible img{filter:saturate(.9) brightness(1.06)}@media(prefers-reduced-motion:reduce){.card,.card img,.card .caption,.card:after,.card .surface,.center,.focusLayer,.connectionPeek,.menuPanel,.drawer,.focusInfo,.closeFocus,.mediaViewer,.localNotice,.previewPlaying img,.mediaVisual.previewPlaying img{animation:none;transition:none}}.card.mine{border-width:3px;border-color:var(--lt-gold-deep);--lt-orbit-shadow:0 24px 60px rgba(0,0,0,.38),0 0 0 1px var(--lt-gold-line),0 0 20px var(--lt-gold-glow)}.card.mine:after{border-color:var(--lt-gold-line)}:host([data-lt-theme=garden]) .card.mine{border-color:var(--lt-rose);--lt-orbit-shadow:var(--lt-garden-shadow),0 0 0 1px var(--lt-gold-line),0 0 20px var(--lt-gold-glow)}:host([data-lt-theme=garden]) .recent-card{border-color:var(--lt-rose)}.card:focus-visible,button:focus-visible,a:focus-visible{outline:3px solid #e8b8c9;outline-offset:5px}.topbar{z-index:70;gap:16px}.topbar button{pointer-events:auto}.top-actions{display:flex;gap:20px;align-items:center}.center{pointer-events:none;max-width:90vw}.center .actions{pointer-events:none}.center .actions button{pointer-events:auto}.center h1{font-size:clamp(30px,4vw,54px)}.center p{line-height:1.8}.actions{flex-wrap:wrap}.subtleBtn{min-height:46px}.card.clash{visibility:hidden}.primary-cta{background:#eee7e0;color:#28212b;border-color:#eee7e0}.primary-cta:hover{background:#eee7e0;border-color:#eee7e0}:host([data-lt-theme=garden]) .center .primary-cta{background:#eee7e0;color:#28212b;border-color:#eee7e0}:host([data-lt-theme=garden]) .center .primary-cta:hover{background:#eee7e0;border-color:#eee7e0}.hint{pointer-events:none}.caption{pointer-events:none}.card .memoText{overflow:hidden;display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow-wrap:anywhere}.orbit-dialog{border:1px solid #564957;color:#eee7e9;background:#151118;border-radius:22px;width:min(900px,94vw);max-height:88dvh;padding:0;overflow:auto}.orbit-dialog::backdrop{background:#030307d9;backdrop-filter:blur(12px)}.detail-grid{display:grid;grid-template-columns:1fr 1fr;gap:30px;padding:42px}.detail-image{width:100%;height:390px;object-fit:contain;background:#08070a;border-radius:12px}.detail-image--vertical{display:block;width:auto;max-width:100%;aspect-ratio:9/16;margin:0 auto}.detail-paper{min-height:280px;background:#eae2d3;color:#4d3a40;padding:35px;font:24px/1.7 Georgia,serif;white-space:pre-wrap;overflow-wrap:anywhere;border-radius:8px;transform:rotate(-2deg)}.detail-copy h2{font-size:30px;line-height:1.3;overflow-wrap:anywhere}.detail-copy p{font-size:15px;line-height:1.9;white-space:pre-wrap;overflow-wrap:anywhere;color:#c8beca}.detail-copy small{color:#bd9cad}.detail-buttons{display:flex;flex-wrap:wrap;gap:9px;margin-top:20px}.detail-buttons button,.detail-buttons a,.close{padding:10px 14px;border:1px solid #615364;background:#302537;border-radius:99px;color:#eee3eb;text-decoration:none;cursor:pointer;min-height:44px}.media-unrecognized{display:block;margin-top:20px;padding:10px 14px;border:1px solid #615364;border-radius:10px;background:#241d2a;color:#c8beca;font-size:13px;line-height:1.8;overflow-wrap:anywhere}.close{position:absolute;right:12px;top:10px;z-index:7}.index-list{padding:56px 35px 35px;display:grid;gap:8px}.index-list h2{margin:8px 0 20px}.index-list button{text-align:left;border:1px solid #514454;background:#221b27;color:#eee5ed;padding:14px;border-radius:10px;cursor:pointer}.index-list small{display:block;color:#b9a4be;margin-top:6px}.center-scrim{position:absolute;z-index:10;left:50%;top:50%;width:min(820px,96vw);height:min(560px,74dvh);transform:translate(-50%,-50%);pointer-events:none;background:radial-gradient(ellipse 62% 58% at 50% 49%,rgba(3,3,8,.9) 0%,rgba(3,3,8,.78) 40%,rgba(3,3,8,.42) 68%,rgba(3,3,8,0) 100%)}.center{z-index:22}.center .center-note{margin:15px 0 0;font-size:13px;letter-spacing:0;line-height:1.7;color:#d4cee0}.menuBtn{pointer-events:auto;min-height:44px;padding:10px 15px;border:1px solid rgba(255,255,255,.22);border-radius:999px;background:rgba(9,8,14,.62);color:#ece7f1;font-size:11px;letter-spacing:.06em;backdrop-filter:blur(8px)}.menuBtn:hover{border-color:rgba(255,255,255,.44);background:rgba(255,255,255,.09)}.hint{font-size:13px;letter-spacing:.04em;color:#9c97a6}@media(max-width:650px){.center-scrim{width:min(560px,104vw);height:min(430px,56dvh);background:radial-gradient(ellipse 64% 58% at 50% 47%,rgba(3,3,8,.93) 0%,rgba(3,3,8,.84) 40%,rgba(3,3,8,.46) 70%,rgba(3,3,8,0) 100%)}.center .center-note{font-size:10px}.topbar{padding:14px 18px}.brand{font-size:9px;letter-spacing:.12em}.top-actions{gap:12px}.detail-grid{grid-template-columns:1fr;padding:48px 22px 24px;gap:14px}.detail-image{height:220px}.detail-paper{min-height:150px;padding:20px;font-size:20px}.detail-copy h2{font-size:24px}.center h1{font-size:30px}.hint{font-size:13px;bottom:18px;right:80px}/* 이슈 458: 셸 ＋ 단추(오른쪽 아래 56px) 자리를 비워 둔다 */.actions{gap:8px}.subtleBtn{padding:10px 12px;font-size:12px}.detail-copy p{font-size:14px}}@media(max-width:768px){.brand{font-size:12px}.menuBtn{font-size:14px}.subtleBtn{font-size:14px}.hint{font-size:14px}.center .center-note{font-size:14px}.eyebrow{font-size:12px}.focusActions button,.focusActions a{font-size:14px}.focusInfo .kicker{font-size:12px}.meta{font-size:14px}.why b{font-size:14px}.panelHead strong{font-size:14px}.media-unrecognized{font-size:14px}.card.video .playGlyph{font-size:12px}.card.video .duration{font-size:12px}.card.link .surface:after{font-size:12px}.card.memo .memoKicker{font-size:12px}.card.memo .memoFoot{font-size:12px}.card .caption{font-size:12px}.firstMark{font-size:12px}.index-list small{font-size:14px}}.index-filters{display:flex;flex-wrap:wrap;gap:8px;margin:-6px 0 20px}.indexFilter{padding:7px 14px;border:1px solid #514454;border-radius:999px;background:#221b27;color:#cfc3d6;font:inherit;font-size:13px;cursor:pointer;min-height:36px}.indexFilter.active{border-color:#e8b8c9;color:#fff;background:#3a2c40}.indexFilter:focus-visible{outline:3px solid #e8b8c9;outline-offset:2px}.index-empty{color:#b9a4be;font-size:14px;line-height:1.7;margin:6px 0 0}.indexTagTitle{margin:18px 0 0;font-size:12px;color:#bd9cad}.index-tag-filter{display:grid;gap:10px;margin:-6px 0 20px;padding:14px;border:1px solid #3a2c40;border-radius:12px;background:#1b1520}.indexTagPickedRow{display:flex;flex-wrap:wrap;gap:8px}.lt-tree-dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--lt-tree-dot,#8a7f8f);flex:0 0 auto}.lt-tree-tag{display:inline-flex;align-items:center;gap:5px}.indexFilter{display:inline-flex;align-items:center;gap:6px}.indexTagPicked{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;border:1px solid #e8b8c9;border-radius:999px;background:#3a2c40;color:#fff;font:inherit;font-size:13px;cursor:pointer}.indexTagKind{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.indexTagKindName{min-width:52px;color:#bd9cad;font-size:12px}.indexTagChips{display:flex;flex-wrap:wrap;gap:8px}.indexTagChip{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;border:1px solid #514454;border-radius:999px;background:#221b27;color:#cfc3d6;font:inherit;font-size:13px;cursor:pointer}.indexTagChip.active{border-color:#e8b8c9;color:#fff;background:#3a2c40}.indexTagMore{display:inline-flex;align-items:center;min-height:44px;padding:0 10px;border:0;background:none;color:#bd9cad;font:inherit;font-size:13px;cursor:pointer;text-decoration:underline}.indexTagChip:focus-visible,.indexTagMore:focus-visible,.indexTagPicked:focus-visible{outline:3px solid #e8b8c9;outline-offset:2px}.detail-grid{position:relative}.detail-nav{position:absolute;top:50%;transform:translateY(-50%);z-index:6;min-width:44px;min-height:44px;padding:8px 13px;border:1px solid #615364;border-radius:999px;background:#302537;color:#eee3eb;font:inherit;font-size:15px;cursor:pointer}.detail-nav--prev{left:10px}.detail-nav--next{right:10px}.detail-nav:disabled{opacity:.35;cursor:default}.detail-nav:focus-visible{outline:3px solid #e8b8c9;outline-offset:2px}.detail-nav-note{position:absolute;top:12px;left:50%;transform:translateX(-50%);z-index:6;margin:0;color:#bd9cad;font-size:12px}:host([data-lt-busy]) .card{will-change:transform;--lt-orbit-busy-shadow:0 14px 34px rgba(0,0,0,.34)}:host([data-lt-busy]) .card.mine{--lt-orbit-busy-shadow:0 14px 34px rgba(0,0,0,.34),0 0 0 1px var(--lt-gold-line),0 0 12px var(--lt-gold-glow)}:host([data-lt-busy]) .card:after{box-shadow:none}:host([data-lt-busy]) .recent-card:hover,:host([data-lt-busy]) .recent-card:focus-within{border-color:var(--lt-gold-deep);box-shadow:0 24px 60px rgba(0,0,0,.38),0 0 0 1px var(--lt-gold-line),0 0 22px var(--lt-gold-glow);outline:none}:host([data-lt-theme=garden]) .recent-card:hover,:host([data-lt-theme=garden]) .recent-card:focus-within{border-color:var(--lt-rose)}:host([data-lt-busy]) .recent-card:hover:after,:host([data-lt-busy]) .recent-card:focus-within:after{border-color:var(--lt-gold-line)}
/* 옮기기·칩 순서(2026-11-17): 고르기 칸·행별 옮기기·대상 메뉴·안내 줄·끌기 표시. 색은 이 찾의 기존 값(#514454·#e8b8c9 계열)을 쓴다. */
.index-head-tools{display:inline-flex;gap:8px;margin-left:12px;vertical-align:middle}
.indexPickToggle,.indexMovePicked{min-height:36px;padding:7px 14px;border-radius:999px;border:1px solid #514454;background:#221b27;color:#cfc3d6;font:inherit;font-size:13px;cursor:pointer}
.indexMovePicked{background:#e8b8c9;border-color:#e8b8c9;color:#221b27;font-weight:700}
.indexPickToggle[aria-pressed="true"],.indexMovePicked{border-color:#e8b8c9;color:#fff;background:#3a2c40}
.index-row-line{display:flex;gap:8px;align-items:stretch}
.indexPick{flex:0 0 auto;width:44px;min-height:44px;border:1px solid #514454;border-radius:10px;background:#221b27;color:#eee5ed;font:inherit;font-size:16px;cursor:pointer}
.indexPick[aria-pressed="true"]{border-color:#e8b8c9;background:#3a2c40;color:#fff}
.index-row-line>[data-lt-moment-row]{flex:1 1 auto}
.indexMoveOne,.indexMoveCancel{align-self:center;min-height:44px;padding:8px 12px;border:1px solid #514454;border-radius:999px;background:#221b27;color:#cfc3d6;font:inherit;font-size:13px;cursor:pointer}
.indexMoveTarget{display:inline-flex;align-items:center;gap:6px;width:100%;min-height:44px;padding:10px 12px;border:1px solid #514454;border-radius:10px;background:#221b27;color:#eee5ed;font:inherit;font-size:13px;cursor:pointer;text-align:left}
.indexMoveTarget:hover{border-color:#e8b8c9}
.index-move-feedback{display:flex;gap:10px;align-items:center;justify-content:space-between;margin:0 0 14px;padding:12px 14px;border:1px solid #615364;border-radius:10px;background:#241d2a;color:#eee7e9;font-size:13px}
.index-move-undo{min-height:44px;padding:8px 14px;border:1px solid #e8b8c9;border-radius:999px;background:#3a2c40;color:#fff;font:inherit;font-size:13px;cursor:pointer}
.index-move-menu{display:grid;gap:8px;margin:14px 0 0;padding:14px;border:1px solid #3a2c40;border-radius:12px;background:#1b1520}
.indexFilter.drop-ok{border-color:#e8b8c9;color:#fff;background:#3a2c40;box-shadow:0 0 0 2px #e8b8c9}
.index-list .indexFilter{touch-action:none}
.orbit-dialog.lt-dragging{cursor:grabbing}
.orbit-dialog.lt-dragging [data-lt-moment-row]{pointer-events:none;opacity:.7}.index-empty{color:#b9a4be;font-size:14px;line-height:1.7;margin:6px 0 0}.indexTagTitle{margin:18px 0 0;font-size:12px;color:#bd9cad}.index-tag-filter{display:grid;gap:10px;margin:-6px 0 20px;padding:14px;border:1px solid #3a2c40;border-radius:12px;background:#1b1520}.indexTagPickedRow{display:flex;flex-wrap:wrap;gap:8px}.indexTagPicked{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;border:1px solid #e8b8c9;border-radius:999px;background:#3a2c40;color:#fff;font:inherit;font-size:13px;cursor:pointer}.indexTagKind{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.indexTagKindName{min-width:52px;color:#bd9cad;font-size:12px}.indexTagChips{display:flex;flex-wrap:wrap;gap:8px}.indexTagChip{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;border:1px solid #514454;border-radius:999px;background:#221b27;color:#cfc3d6;font:inherit;font-size:13px;cursor:pointer}.indexTagChip.active{border-color:#e8b8c9;color:#fff;background:#3a2c40}.indexTagMore{display:inline-flex;align-items:center;min-height:44px;padding:0 10px;border:0;background:none;color:#bd9cad;font:inherit;font-size:13px;cursor:pointer;text-decoration:underline}.indexTagChip:focus-visible,.indexTagMore:focus-visible,.indexTagPicked:focus-visible{outline:3px solid #e8b8c9;outline-offset:2px}.detail-grid{position:relative}.detail-nav{position:absolute;top:50%;transform:translateY(-50%);z-index:6;min-width:44px;min-height:44px;padding:8px 13px;border:1px solid #615364;border-radius:999px;background:#302537;color:#eee3eb;font:inherit;font-size:15px;cursor:pointer}.detail-nav--prev{left:10px}.detail-nav--next{right:10px}.detail-nav:disabled{opacity:.35;cursor:default}.detail-nav:focus-visible{outline:3px solid #e8b8c9;outline-offset:2px}.detail-nav-note{position:absolute;top:12px;left:50%;transform:translateX(-50%);z-index:6;margin:0;color:#bd9cad;font-size:12px}:host([data-lt-busy]) .card{will-change:transform;--lt-orbit-busy-shadow:0 14px 34px rgba(0,0,0,.34)}:host([data-lt-busy]) .card.mine{--lt-orbit-busy-shadow:0 14px 34px rgba(0,0,0,.34),0 0 0 1px var(--lt-gold-line),0 0 12px var(--lt-gold-glow)}:host([data-lt-busy]) .card:after{box-shadow:none}:host([data-lt-busy]) .recent-card:hover,:host([data-lt-busy]) .recent-card:focus-within{border-color:var(--lt-gold-deep);box-shadow:0 24px 60px rgba(0,0,0,.38),0 0 0 1px var(--lt-gold-line),0 0 22px var(--lt-gold-glow);outline:none}:host([data-lt-theme=garden]) .recent-card:hover,:host([data-lt-theme=garden]) .recent-card:focus-within{border-color:var(--lt-rose)}:host([data-lt-busy]) .recent-card:hover:after,:host([data-lt-busy]) .recent-card:focus-within:after{border-color:var(--lt-gold-line)}`;

/* #2630 나의 순간 목록 정리: 모든 줄 같은 높이·제목 한 줄, 카드 안 작은 원형 체크와 고른 카드 테두리,
   칩 줄은 한 줄 가로 스크롤(넘칠 때 양끝 흐림·화살표), 고르기 도구는 칩 줄 아래 목록 바로 위. */
extraCSS+=`
.index-list{--index-row-h:76px}
.index-list>[data-lt-moment-row],.index-row-line>[data-lt-moment-row]{height:var(--index-row-h);box-sizing:border-box;overflow:hidden}
.index-row-line{height:var(--index-row-h)}
.index-row-title{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.index-list.is-picking [data-lt-moment-row]{padding-left:54px}
.index-list [data-lt-moment-row][data-picked="1"]{border-color:#e8b8c9;box-shadow:inset 0 0 0 1px #e8b8c9}
:host([data-lt-theme=garden]) .index-list [data-lt-moment-row][data-picked="1"]{border-color:var(--lt-rose);box-shadow:inset 0 0 0 1px var(--lt-rose)}
.index-row-line{position:relative}
.index-row-line .indexPick{position:absolute;left:2px;top:50%;transform:translateY(-50%);z-index:4;width:44px;height:44px;min-height:44px;padding:0;border:0;border-radius:50%;background:transparent;color:#eee5ed;font-size:0;display:grid;place-items:center;cursor:pointer}
.index-row-line .indexPick:before{content:'';width:22px;height:22px;box-sizing:border-box;border:2px solid #b9a4be;border-radius:50%;background:rgba(5,4,10,.42);display:grid;place-items:center;font-size:13px;line-height:1;color:#fff}
.index-row-line .indexPick[aria-pressed="true"]{background:transparent}
.index-row-line .indexPick[aria-pressed="true"]:before{content:'✓';border-color:#e8b8c9;background:#3a2c40}
:host([data-lt-theme=garden]) .index-row-line .indexPick{color:var(--lt-ink)}
:host([data-lt-theme=garden]) .index-row-line .indexPick:before{border-color:color-mix(in srgb,var(--lt-ink,#403536) 45%,transparent);background:color-mix(in srgb,var(--lt-paper,#f7f0e8) 65%,transparent);color:var(--lt-ink,#403536)}
:host([data-lt-theme=garden]) .index-row-line .indexPick[aria-pressed="true"]:before{border-color:var(--lt-rose);background:color-mix(in srgb,var(--lt-rose) 30%,var(--lt-paper,#f7f0e8))}
.indexPick:focus-visible{outline:3px solid #e8b8c9;outline-offset:2px}
.indexMoveOne{flex:0 0 auto;white-space:nowrap;min-width:72px}
.index-list.is-picking .indexMoveOne{display:none}
.index-pick-tools{display:flex;gap:8px;align-items:center;margin:14px 0 0;padding-top:10px;border-top:1px solid #514454}
.index-pick-tools .indexPickToggle,.index-pick-tools .indexMovePicked{min-height:44px;border-radius:999px}
.index-filters{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
.index-filters::-webkit-scrollbar{display:none}
.index-filters-wrap{display:flex;align-items:center;gap:4px;min-width:0}
.index-filters-wrap .index-filters{flex:1 1 auto;min-width:0;margin-top:0}
.index-filters-wrap.is-overflow .index-filters{-webkit-mask-image:linear-gradient(90deg,transparent,#000 22px,#000 calc(100% - 22px),transparent);mask-image:linear-gradient(90deg,transparent,#000 22px,#000 calc(100% - 22px),transparent);padding-left:10px;padding-right:10px;box-sizing:border-box}
.index-filters-wrap:not(.is-overflow) .index-filters{padding-left:0;padding-right:0}
.index-filter-arrow{flex:0 0 auto;width:32px;min-height:44px;padding:0;border:1px solid #514454;border-radius:999px;background:#221b27;color:#cfc3d6;font:inherit;font-size:18px;line-height:1;cursor:pointer}
.index-filter-arrow[hidden]{display:none}
.index-filter-arrow:focus-visible{outline:3px solid #e8b8c9;outline-offset:2px}
:host([data-lt-theme=garden]) .index-filter-arrow{background:var(--lt-paper,#f7f0e8);border-color:color-mix(in srgb,var(--lt-ink,#403536) 34%,transparent);color:var(--lt-ink,#403536)}
.indexFilter{white-space:nowrap}
:host([data-lt-theme=garden]) .index-move-menu{background:var(--lt-paper,#fffdf8);border-color:color-mix(in srgb,var(--lt-ink,#403536) 28%,transparent);color:var(--lt-ink,#403536)}
:host([data-lt-theme=garden]) .index-move-menu .indexMoveTarget,:host([data-lt-theme=garden]) .index-move-menu .indexMoveCancel{background:var(--lt-paper,#fffdf8);border-color:color-mix(in srgb,var(--lt-ink,#403536) 34%,transparent);color:var(--lt-ink,#403536)}
:host([data-lt-theme=garden]) .index-move-menu .indexMoveTarget:hover{border-color:var(--lt-rose)}
:host([data-lt-theme=garden]) .index-move-menu .indexTagTitle,:host([data-lt-theme=garden]) .index-move-menu .index-empty{color:var(--lt-ink,#403536)}
`;
// #1084: 순간 목록·궤도 상세에서도 가로 썸네일 속 회색 여백 대신 화면 전체를 흐린 썸네일로 채운다.
extraCSS += `
.index-row-thumb.is-vertical{position:relative;isolation:isolate}
.detail-vertical-stage{position:relative;width:max-content;max-width:100%;margin:0 auto;overflow:hidden;border-radius:12px;isolation:isolate}
.detail-vertical-stage .detail-image--vertical{position:relative;display:block;width:calc(390px*9/16);max-width:100%;height:390px;aspect-ratio:9/16;margin:0}
@media(max-width:650px){.detail-vertical-stage .detail-image--vertical{width:calc(220px*9/16);height:220px}}
`;
// #1887: 휴대폰 순간 목록 — 위 빈 띠를 없애고 제목·칩 줄을 위에 붙인다. 칩은 한 줄 가로 스크롤,
// 제목은 두 줄까지(넘치면 말줄임), 고르기는 카드 안 작은 원형 체크와 아래 띠로 옮긴다. 넓은 화면은 손대지 않는다.
extraCSS += `
.index-sticky{display:contents}
.index-pick-bar{display:none}
.index-row-title{display:inline}
.orbit-dialog[open]:has(.index-list){display:flex;flex-direction:column;max-height:88dvh}
.index-list{box-sizing:border-box;flex:1 1 auto;min-height:0;max-height:none;overflow:auto;grid-template-columns:minmax(0,1fr);align-content:start;align-items:start}
.index-list [data-lt-moment-row]{min-width:0}
@media(max-width:650px){
.index-list{--index-row-h:68px;padding:0 14px 92px;gap:8px;min-width:0;min-inline-size:0;max-inline-size:none;justify-self:stretch}
.index-sticky{position:sticky;top:0;z-index:6;display:grid;grid-template-columns:minmax(0,1fr) 44px;align-items:start;gap:8px;align-self:start;padding:6px 0;background:#151118;box-shadow:0 10px 18px -14px #000000a6}
:host([data-lt-theme=garden]) .index-sticky{background:var(--lt-paper,#f7f0e8)}
.orbit-dialog:not(#guidePanel) .index-sticky .close{position:static;grid-column:2;grid-row:1;justify-self:end}
:host([data-lt-theme=garden]) .orbit-dialog:not(#guidePanel):not(:has(.detail-image--vertical)) .close{background:var(--lt-paper,#f7f0e8);border-color:color-mix(in srgb,var(--lt-ink,#403536) 34%,transparent);color:var(--lt-ink,#403536)}
.index-sticky>h2{grid-column:1;grid-row:1}
.index-sticky>.index-filters,.index-sticky>.index-filters-wrap{grid-column:1/-1;grid-row:2}
.index-sticky>.index-pick-tools{grid-column:1/-1;grid-row:3;margin-top:12px}
.index-list h2{display:flex;align-items:center;gap:8px;min-height:44px;margin:0;padding:0 0 4px;font-size:20px;line-height:1.3;overflow-wrap:anywhere}
.index-list .index-filters{display:flex;flex-wrap:nowrap;gap:8px;margin:0;overflow-x:auto;overscroll-behavior-inline:contain;scrollbar-width:none;min-width:0}
.index-list .index-filters::-webkit-scrollbar{display:none}
.index-list .indexFilter{flex:0 0 auto;min-height:44px}
.index-row-line{position:relative;display:block;min-width:0}
.index-row-line>[data-lt-moment-row]{width:100%;min-width:0;display:flex;gap:10px;align-items:center;padding:10px 12px}
.index-list.is-picking [data-lt-moment-row]{padding-left:54px}
.index-row-line>[data-lt-moment-row]>.index-row-thumb{width:44px;height:44px;flex:0 0 44px}
.index-row-body{flex:1 1 auto;min-width:0;display:block}
.index-row-title{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.index-row-body>small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.index-list .indexPick{position:absolute;left:2px;top:50%;transform:translateY(-50%);z-index:4;display:grid;place-items:center;width:44px;height:44px;min-height:44px;padding:0;border:0;border-radius:50%;background:transparent;box-shadow:none;color:inherit;font-size:0}
.index-list .indexPick:before{content:'';width:22px;height:22px;box-sizing:border-box;border:2px solid color-mix(in srgb,currentColor 55%,transparent);border-radius:50%;background:color-mix(in srgb,#05040a 42%,transparent);display:grid;place-items:center;font-size:14px;line-height:1;color:currentColor}
.index-list .indexPick[aria-pressed="true"]{background:transparent;border:0}
.index-list .indexPick[aria-pressed="true"]:before{content:'✓';border-color:currentColor;background:color-mix(in srgb,currentColor 26%,transparent)}
.indexMoveOne,.index-head-tools .indexMovePicked{display:none}
.index-pick-bar{position:fixed;left:0;right:0;bottom:0;z-index:8;display:flex;align-items:center;gap:10px;padding:10px 14px calc(10px + env(safe-area-inset-bottom));border-top:1px solid color-mix(in srgb,currentColor 22%,transparent);background:#151118;color:inherit}
:host([data-lt-theme=garden]) .index-pick-bar{background:var(--lt-paper,#f7f0e8)}
.index-pick-bar span{flex:1 1 auto;font-size:14px;color:inherit}
.index-pick-bar button{min-height:44px;padding:0 16px;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 34%,transparent);background:color-mix(in srgb,currentColor 10%,transparent);color:inherit;font:inherit;font-size:14px;cursor:pointer}
.index-pick-bar button.primary{border-color:var(--lt-primary,#e8b8c9);background:var(--lt-primary,#3a2c40);color:var(--lt-primary-ink,#fff)}
.index-pick-bar button:disabled{opacity:.5}
}
`;
extraCSS += '@media(min-width:651px){.detail-grid{padding-left:64px;padding-right:64px}}@media(max-width:650px){.detail-grid{padding-top:60px}.detail-nav{top:6px;transform:none}.detail-nav--prev{left:12px}.detail-nav--next{left:64px;right:auto}.detail-nav-note{top:20px}}';
extraCSS += `
.orbit-dialog[open]:has(.index-list){overflow:hidden}
.orbit-dialog[open]:has(.detail-scroll){display:flex;flex-direction:column;max-height:88dvh;overflow:hidden}
.detail-head{position:relative;z-index:10;display:flex;align-items:center;gap:8px;flex:0 0 54px;height:54px;box-sizing:border-box;padding:0 64px 0 12px;background:#151118}
:host([data-lt-theme=garden]) .detail-head{background:var(--lt-paper,#fffdf8)}
.detail-head .detail-nav{position:static;top:auto;left:auto;right:auto;transform:none;flex:none}
.detail-head .detail-nav-note{top:50%;left:50%;transform:translate(-50%,-50%)}
.detail-scroll{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain}
.detail-scroll .detail-grid{padding-top:0}
@media(min-width:651px){
.index-list{padding:0 35px 35px}
.index-sticky{position:sticky;top:0;z-index:6;display:block;margin:0 -35px;padding:56px 35px 0;background:#151118;box-shadow:0 10px 18px -14px #000000a6}
:host([data-lt-theme=garden]) .index-sticky{background:var(--lt-paper,#f7f0e8)}
}
@media(max-width:650px){
.detail-head{flex-basis:52px;height:52px}
.detail-scroll .detail-grid{padding-top:16px}
.orbit-dialog:not(#guidePanel)[open]:has(.detail-scroll){height:100dvh;max-height:100dvh}
}`;
// #2631 순간 자세히 판 새 디자인: 위 줄(← N/전체 →·트리·감정·날짜 칩), 영상 높이와 같은 오른쪽 칸,
// 제목 두 줄 고정, 마음 한마디가 남는 자리를 채우고, 아래 앞뒤 순간 줄. 색은 앱 토큰(--lt-*)만 쓴다.
extraCSS+=`
.orbit-dialog[open]:has(.detail-scroll){width:min(1180px,96vw)}
.detail-head{gap:10px;padding-right:64px}
.detail-pos{flex:none;font-size:13px;font-variant-numeric:tabular-nums;color:var(--lt-muted,#9b98a6);white-space:nowrap}
.detail-head-chips{display:flex;align-items:center;gap:8px;min-width:0;overflow:hidden;padding-top:2px}
.detail-chip{flex:0 1 auto;min-width:0;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:6px 11px;border:1px solid var(--lt-line,#615364);border-radius:999px;font-size:12px;line-height:1.3;color:inherit;background:color-mix(in srgb,currentColor 7%,transparent)}
.detail-chip--tree{border-color:var(--lt-gold-line,var(--lt-gold,#e8c98a));color:var(--lt-gold,#e8c98a);font-weight:700}
.detail-chip--date{color:var(--lt-muted,#9b98a6)}
.detail-grid--2631{align-items:stretch}
.detail-stage{position:relative;height:390px;overflow:hidden;border-radius:12px;background:#08070a}
.detail-stage img.detail-image{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.detail-stage .detail-paper{position:absolute;inset:0;overflow:auto}
.detail-frame{position:absolute;inset:0;width:100%;height:100%;border:0;background:#000}
.detail-stage--vertical{width:max-content;max-width:100%;margin:0 auto;aspect-ratio:9/16}
.detail-segbar{position:absolute;left:12px;right:12px;bottom:52px;height:6px;border-radius:999px;background:rgba(255,255,255,.28);pointer-events:none}
.detail-seg{position:absolute;top:0;bottom:0;border-radius:999px;background:var(--lt-gold,#e8c98a);opacity:.9}
.detail-seg-fill{position:absolute;top:0;bottom:0;border-radius:999px;background:var(--lt-gold,#e8c98a)}
:host([data-lt-theme=garden]) .detail-segbar{background:rgba(64,53,54,.22)}
.detail-copy{display:flex;flex-direction:column;min-height:0}
.detail-copy .detail-title{margin:0 0 8px;font-size:26px;line-height:1.4;min-height:calc(2.8em + 4px);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.detail-notezone{flex:1 1 auto;min-height:110px;display:flex;flex-direction:column;gap:8px}
.detail-note-text{margin:0;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px;line-height:1.8;color:var(--lt-pearl,#c8beca)}
:host([data-lt-theme=garden]) .detail-note-text{color:var(--lt-ink,#403536)}
.detail-note-box{flex:1 1 auto;min-height:110px;display:flex;flex-direction:column;padding:14px 16px;border:1px solid var(--lt-line,#615364);border-radius:12px;background:color-mix(in srgb,currentColor 6%,transparent);cursor:text}
.detail-note-box:focus-visible{outline:3px solid var(--lt-gold,#e8c98a);outline-offset:2px}
.detail-note-box .detail-note-text{flex:1 1 auto}
.detail-note-box .detail-note-input{border:0;background:transparent;padding:2px 0}
.detail-note-box .detail-note-input:focus-visible{outline:none}
.detail-relation{font-size:13px}
.detail-note-edit{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:8px}
.detail-note-label{font-size:12px;font-weight:700;color:var(--lt-muted,#9b98a6)}
.detail-note-input{flex:1 1 auto;min-height:92px;resize:none;padding:12px;border:1px solid var(--lt-line,#615364);border-radius:12px;background:color-mix(in srgb,currentColor 6%,transparent);color:inherit;font:inherit;font-size:15px;line-height:1.6}
.detail-note-input:focus-visible{outline:3px solid var(--lt-gold,#e8c98a);outline-offset:2px}
.detail-note-actions{display:flex;align-items:center;gap:10px}
.detail-note-status{flex:1 1 auto;font-size:12px;color:var(--lt-muted,#9b98a6)}
.detail-note-save{min-height:44px;padding:0 20px;border:1px solid var(--lt-gold-line,var(--lt-gold,#e8c98a));border-radius:999px;background:color-mix(in srgb,var(--lt-gold,#e8c98a) 18%,transparent);color:inherit;font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.detail-note-save:focus-visible{outline:3px solid var(--lt-gold,#e8c98a);outline-offset:2px}
.detail-note-save:disabled{opacity:.55;cursor:default}
.detail-note-saved{display:block;margin-top:6px;font-size:12px;color:var(--lt-gold,#e8c98a)}
.detail-tags{display:block;margin-top:10px}
.detail-range{margin-top:6px}
.detail-buttons{margin-top:auto;padding-top:16px}
.detail-buttons .detail-primary{background:var(--lt-gold,#e8c98a);border-color:transparent;color:#2a1e08;font-weight:800}
:host([data-lt-theme=garden]) .detail-buttons .detail-primary{background:var(--lt-gold,#98505e);color:var(--lt-paper,#fffdf8)}
.detail-buttons .detail-primary:focus-visible{outline:3px solid var(--lt-gold,#e8c98a);outline-offset:2px}
.detail-more-wrap{position:relative}
.detail-more-menu{position:absolute;right:0;bottom:calc(100% + 8px);z-index:30;display:flex;flex-direction:column;min-width:210px;padding:6px;border:1px solid var(--lt-line,#615364);border-radius:14px;background:#221b27;box-shadow:0 18px 40px rgba(0,0,0,.45)}
.detail-more-menu[hidden]{display:none}
.detail-more-menu>button,.detail-more-targets>button{display:flex;align-items:center;width:100%;min-height:44px;padding:0 12px;border:0;border-radius:9px;background:none;color:inherit;font:inherit;font-size:14px;text-align:left;cursor:pointer}
.detail-more-menu>button:hover,.detail-more-targets>button:hover{background:color-mix(in srgb,currentColor 10%,transparent)}
.detail-more-targets{display:flex;flex-direction:column;border-top:1px solid var(--lt-line,#615364);margin-top:6px;padding-top:6px}
.detail-more-empty{display:block;padding:10px 12px;font-size:13px;color:var(--lt-muted,#9b98a6)}
:host([data-lt-theme=garden]) .detail-more-menu{background:var(--lt-paper,#fffdf8);color:var(--lt-ink,#403536)}
.detail-strip{min-width:0;padding:4px 42px 30px}
.detail-strip h4{margin:0 0 10px;font-size:13px;color:var(--lt-muted,#9b98a6)}
.detail-strip-row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
.detail-strip-row--scroll{display:flex;min-width:0;overflow-x:auto;padding-bottom:6px;scrollbar-width:thin}
.detail-strip-cell{display:flex;flex-direction:column;gap:6px;min-width:0;min-height:44px;overflow:hidden;padding:8px;border:1px solid var(--lt-line,#615364);border-radius:12px;background:#221b27;color:inherit;font:inherit;text-align:left;cursor:pointer}
.detail-strip-row--scroll .detail-strip-cell{flex:0 0 136px;width:136px}
.detail-strip-cell.is-current{border-color:var(--lt-gold,#e8c98a);box-shadow:0 0 0 1px var(--lt-gold,#e8c98a),0 0 14px var(--lt-gold-glow,transparent)}
.detail-strip-cell:focus-visible{outline:3px solid var(--lt-gold,#e8c98a);outline-offset:2px}
.detail-strip-thumb{display:block;height:52px;border-radius:8px;overflow:hidden;background:#08070a}
.detail-strip-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.detail-strip-initial{display:grid;place-items:center;height:52px;border-radius:8px;background:color-mix(in srgb,var(--lt-gold,#e8c98a) 16%,transparent);font-size:20px;font-weight:800;color:var(--lt-gold,#e8c98a)}
.detail-strip-title{display:block;font-size:12px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.detail-chip--date{flex-shrink:4}
.detail-chip--tree{flex-shrink:1}
:host([data-lt-theme=garden]) .detail-strip-cell{background:var(--lt-paper,#fffdf8);color:var(--lt-ink,#403536)}
@media(max-width:650px){
.detail-stage{height:220px}
.detail-stage--vertical{height:220px}
.detail-strip{padding:4px 18px 24px}
.detail-copy .detail-title{font-size:22px}
.detail-head{flex:0 0 auto;flex-wrap:wrap;height:auto;min-height:52px;padding-top:8px;padding-bottom:8px}
.detail-head-chips{flex:1 1 100%;order:5}
.detail-chip--tree{max-width:60vw}
}`;
// #426: 최근 순간 카드 — 궤도의 금빛 내 카드(.card.mine)와 같은 결(테두리·이중선·금빛 번짐). 390에서는 폭=화면-32px, 세로 썸네일 높이 제한.
// 261118 대표 지적 1번(이슈 #884): 카드 층 아래 경계를 둔 것이 바닥에 빈 회색 띠를 만들었다 —
// .world 를 다시 바닥까지 이어 붙이고(링크 줄은 셸이 위에 그리므로 그대로 보인다), 잘림도 거둔다.
extraCSS+=`.center-note{display:flex;flex-wrap:wrap;justify-content:center;align-items:baseline;gap:2px 10px}.center-note[data-off]{display:none}.center-hint{color:var(--lt-muted,#9b98a6)}@media(max-width:650px){.center p.note-with-hint{font-size:12px;line-height:1.5;margin-top:8px}}/* #635 PR C: '드래그 · 금테 카드를 눌러 감상' 안내를 단추 묶음 바로 아래(안내 줄 옆)로 올린다 — 화면 아래 고정 링크 줄과 겹치지 않게. */`;
/* 261117 대표 검수: 마우스로 열었으면 닫기 단추의 초점 테두리를 그리지 않는다(#795 계정 메뉴와 같은 방식) — 키보드로 열었으면 보인다. */
extraCSS+=`dialog[data-lt-opened-by=mouse] .close:focus-visible,dialog[data-lt-opened-by=mouse] .close:focus{outline:0;box-shadow:none}`;
extraCSS+=`.recent-card{pointer-events:auto;position:relative;display:block;width:min(430px,86vw);margin:24px auto 0;padding:0;text-align:left;border:3px solid var(--lt-gold-deep);border-radius:16px;background:rgba(10,9,14,.82);box-shadow:0 24px 60px rgba(0,0,0,.38),0 0 0 1px var(--lt-gold-line),0 0 22px var(--lt-gold-glow);cursor:pointer;overflow:hidden;font:inherit;color:inherit}.recent-media[data-recent-state=loading] .recent-thumb,.recent-media[data-recent-state=loading]::before,.recent-media[data-recent-state=failed] .recent-thumb,.recent-media[data-recent-state=failed]::before{opacity:0}.recent-media[data-recent-video] .recent-thumb,.recent-media[data-recent-video]::before{transition:opacity .2s ease}.recent-media[data-recent-video]+.recent-meta{box-sizing:border-box;height:82px}.recent-media[data-recent-video]+.recent-meta small{line-height:16px}.recent-media[data-recent-state=loading]:after{content:'';position:absolute;inset:0;background:linear-gradient(110deg,transparent 25%,color-mix(in srgb,var(--lt-muted) 12%,transparent) 50%,transparent 75%);background-size:200% 100%;animation:recent-shimmer 1.8s ease-in-out infinite;pointer-events:none}@keyframes recent-shimmer{from{background-position:200% 0}to{background-position:-200% 0}}.recent-media[data-recent-state=loading] .recent-play,.recent-media[data-recent-state=failed] .recent-play,.recent-media[data-recent-playback=unavailable] .recent-play,.recent-video-status{display:none}.recent-media[data-recent-state=failed] .recent-video-status{position:absolute;inset:0;display:grid;place-items:center;padding:16px;text-align:center;font-size:14px;line-height:1.5;color:var(--lt-muted)}@media(prefers-reduced-motion:reduce){.recent-media[data-recent-state=loading]:after{animation:none}.recent-media[data-recent-video] .recent-thumb,.recent-media[data-recent-video]::before{transition:none}}.recent-card:after{content:'';position:absolute;inset:2px;border:1px solid var(--lt-gold-line);border-radius:inherit;pointer-events:none}.recent-card:has(.recent-media:hover){border-color:var(--lt-gold);box-shadow:0 24px 60px color-mix(in srgb,var(--lt-stage) 55%,transparent),0 0 0 1px var(--lt-gold-line),0 0 20px var(--lt-gold-glow);outline:none}.recent-card:has(.recent-media:hover):after{border-color:var(--lt-gold-line)}.recent-open{position:absolute;inset:0;z-index:0;width:100%;height:100%;margin:0;border:0;padding:0;background:transparent;cursor:pointer;font:inherit}.recent-media{position:relative;z-index:1;display:block;width:100%;aspect-ratio:16/9;background:#0b0a10;overflow:hidden}.recent-media.vertical{width:100%;aspect-ratio:16/9;margin:0}.recent-media img{width:100%;height:100%;object-fit:cover;display:block}.recent-media .recent-thumb[hidden],.recent-media:has(.recent-frame) .lt-video-thumb-foreground{display:none}.recent-play{position:absolute;inset:0;width:100%;min-height:44px;min-width:44px;border:0;padding:0;background:transparent;cursor:pointer;display:grid;place-items:center}.recent-play>span{display:grid;place-items:center;min-width:52px;min-height:52px;border-radius:50%;background:#1a1620d9;color:#fff;border:1px solid rgba(255,255,255,.4);font-size:20px;line-height:1}.recent-frame{position:absolute;inset:0;width:100%;height:100%;border:0;background:#000}.recent-media.vertical .recent-frame{left:50%;right:auto;width:31.640625%;transform:translateX(-50%)}.recent-meta{position:relative;z-index:1;display:block;padding:10px 14px 12px;pointer-events:none;background:var(--lt-recent-meta-bg,transparent);transition:background-color .18s ease}.recent-meta small{display:block;font-size:12px;letter-spacing:.04em;color:var(--lt-muted)}.recent-meta strong{display:flex;align-items:center;gap:8px;margin:3px 0 2px;font-size:15px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.recent-media--memo{aspect-ratio:auto;display:grid;place-items:center;padding:16px;min-height:96px}.recent-media--slot{aspect-ratio:auto}.recent-memo{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;font-size:14px;line-height:1.7;color:#e6ddef;overflow-wrap:anywhere}@media(max-width:650px){.center{width:calc(100vw - 16px);max-width:calc(100vw - 16px)}.recent-card{width:calc(100vw - 32px);margin-top:16px}.recent-media.vertical{width:100%;aspect-ratio:1/1}.recent-media.vertical .recent-frame{width:56.25%}.recent-card.is-playing-mobile{position:fixed;inset:8px;z-index:4000;width:calc(100vw - 16px);max-width:none;height:calc(100dvh - 16px);margin:0;display:flex;flex-direction:column;justify-content:center}.recent-card.is-playing-mobile .recent-media{flex:1 1 auto;min-height:0;max-height:calc(100dvh - 120px);aspect-ratio:auto}.recent-card.is-playing-mobile .recent-frame{height:100%;width:100%;left:0;transform:none}.recent-card.is-playing-mobile .recent-meta{flex:none}.recent-card.is-playing-mobile .recent-play{z-index:2;inset:auto 6px 6px auto;width:52px;height:52px}.recent-card.is-playing-mobile .recent-play>span{min-width:44px;min-height:44px}}`;
// 261116 PR 2: 머리글 단추(카드 모드 고르기). 눈에 보이는 글자 12px 이상·대비 4.5:1 위, 누름 영역은 :after로 44px를 채운다(menuBtn과 같은 판). 카드 열림(recent-open)과 갈라진다 — 단추 자체가 위에 있어 그쪽이 눌린다.
/* #1284: 세로 영상 카드가 길어져도 상단 안내가 화면 밖으로 밀리지 않도록 위에서부터 배치한다. */
// #1939 27: 터치(폭 650 이하·hover 없음)에서는 제목 옆 '자세히 ›'가 늘 보이므로 아래 줄의 '자세히 보기 →'는 감춘다(둘이 겹쳐 보였다). 글자는 남아 있어 읽기 이름·시험은 그대로다.
extraCSS+=`@media(max-width:650px),(hover:none){.recent-meta .recent-more{display:none}}`;
extraCSS+=`@media(max-width:650px){:host([data-lt-home-portrait]) .center{top:18px;transform:translateX(-50%)}:host([data-lt-home-portrait]) .center.dim{transform:translateX(-50%) scale(.96)}}`;
// 세로 터치는 안쪽 문서 스크롤에 넘기고 가로 끌기는 궤도가 계속 받는다.
extraCSS+=`.app{touch-action:pan-y}`;
extraCSS+=`.recent-head{position:relative;display:inline-flex;align-items:baseline;gap:1px;min-height:24px;margin:-4px 0;padding:2px 0;border:0;background:none;cursor:pointer;font:inherit;font-size:13px;letter-spacing:.04em;color:#cdc5da;text-align:left;white-space:nowrap}.recent-head:after{content:'';position:absolute;inset:-10px -12px -10px -8px;border-radius:8px}.recent-head:focus-visible{outline:3px solid #e8b8c9;outline-offset:2px}.recent-head-arrow{font-size:12px;color:#a79db8}.recent-head:hover{color:#eee6f6}.recent-head-row{display:flex;align-items:center;justify-content:space-between;gap:10px}.recent-change{position:relative;min-height:24px;padding:2px 0;border:0;background:none;cursor:pointer;font:inherit;font-size:13px;color:#cdc5da;white-space:nowrap;text-decoration:underline;text-underline-offset:3px}.recent-change:after{content:'';position:absolute;inset:-10px -8px;border-radius:8px}.recent-change:hover{color:#eee6f6}.recent-change:focus-visible{outline:3px solid #e8b8c9;outline-offset:2px}:host([data-lt-theme=garden]) .recent-head,:host([data-lt-theme=garden]) .recent-change,:host([data-lt-theme=garden]) .recent-head-arrow{color:var(--lt-muted)}`;
extraCSS+=`.recent-title-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.recent-meta strong,.recent-meta small{pointer-events:auto;cursor:pointer}.recent-head,.recent-change{pointer-events:auto}.recent-open:hover~.recent-meta,.recent-meta:has(strong:hover),.recent-meta:has(small:hover){--lt-recent-meta-bg:var(--lt-role-hover-bg)}.recent-open:focus-visible{outline:0}.recent-open:focus-visible~.recent-meta{--lt-recent-meta-bg:var(--lt-role-hover-bg);box-shadow:inset 0 0 0 2px var(--lt-gold)}.recent-detail-cue{flex:none;margin-left:auto;font-size:12px;font-weight:500;color:var(--lt-muted);opacity:0;transition:opacity .18s ease}.recent-open:hover~.recent-meta .recent-detail-cue,.recent-meta:has(strong:hover) .recent-detail-cue,.recent-open:focus-visible~.recent-meta .recent-detail-cue{opacity:1}@media(max-width:650px),(hover:none){.recent-detail-cue{opacity:1}}@media(prefers-reduced-motion:reduce){.recent-meta,.recent-detail-cue{transition:none}}`;
// #1109: 정리 창과 같은 닫기 단추·뒤 덮개·390 꽉 찬 창 규칙.
extraCSS+=`.orbit-dialog:not(#guidePanel)::backdrop{background:rgba(3,3,7,.85);backdrop-filter:blur(12px)}.orbit-dialog:not(#guidePanel) .close,#guidePanel .close{box-sizing:border-box;width:44px;height:44px;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;padding:0;border:1px solid #615364;border-radius:50%;background:#ffffff07;font-size:24px;line-height:1;color:inherit;position:absolute;right:12px;top:10px;z-index:7}@media(max-width:520px){.orbit-dialog:not(#guidePanel){width:100vw;max-width:none;height:100dvh;max-height:100dvh;inset:0;margin:0;border:0;border-radius:0}.orbit-dialog:not(#guidePanel) .close{top:8px;right:8px;background:#151118e6}}`;
// #2231: 목록 스크롤바는 창 안쪽에 가늘게, 밤·정원 테마 색으로. 0개면 가운데 안내와 '+ 순간 추가'.
extraCSS+=`.index-list{scrollbar-width:thin;scrollbar-color:rgba(245,241,233,.32) transparent}
:host([data-lt-theme=garden]) .index-list{scrollbar-color:rgba(64,53,54,.35) transparent}
@media(min-width:651px){.index-sticky .index-filters{margin:-6px 0 0}}
.index-list:has(> .index-empty-state){display:flex;flex-direction:column;align-items:stretch;align-content:normal}
.index-empty-state{flex:1 1 auto;display:grid;place-items:center;align-content:center;gap:14px;padding:24px 12px;text-align:center}
.index-empty-state .index-empty{margin:0;font-size:15px}
.indexEmptyAdd{min-height:44px;padding:0 18px;border:1px solid #e8b8c9;border-radius:999px;background:#3a2c40;color:#fff;font:inherit;font-size:14px;cursor:pointer}
.indexEmptyAdd:focus-visible{outline:3px solid #e8b8c9;outline-offset:2px}
:host([data-lt-theme=garden]) .indexEmptyAdd{border-color:var(--lt-rose-ink,#98505e);color:var(--lt-ink,#403536)}
`;
// #1887 후속: 상세 창은 스크롤되지 않는 머리 줄(.detail-head) + 그 아래에서만 스크롤되는 본문(.detail-scroll)으로
// 나눠 닫기 단추가 처음 자리(오른쪽 위)에 남는다. 쇼츠 영상은 머리 줄 아래에서 크기 그대로 시작해 단추와 겹치지 않는다.
// #1077: 바닥 링크·새 소식 카드 자리를 지나는 예시 카드는 그 구간만 투명하게(자리와 장수는 유지).
extraCSS+=`.card.lt-under-link{opacity:0}\n.card .surface .lt-orbit-texture{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:var(--fit,cover);object-position:var(--pos,50% 50%);transform:scale(1.02);pointer-events:none}\n.card.fitContain .surface .lt-orbit-texture{padding:7px;object-fit:contain;transform:scale(.94)}\n.card .surface.lt-textured img{opacity:0;filter:none}.card .surface:not(.lt-textured) img{filter:saturate(var(--sat,.66)) brightness(var(--bright,.86)) var(--lt-orbit-depth,brightness(1))}\n.card.memo .surface{filter:var(--lt-orbit-depth,brightness(1))}\n:host(:not([data-lt-busy])) .card:is(:hover,:focus-visible,.hovered) .surface.lt-textured .lt-orbit-texture{opacity:0}:host(:not([data-lt-busy])) .card:is(:hover,:focus-visible,.hovered) .surface.lt-textured img{opacity:1;filter:saturate(.9) brightness(1.06) var(--lt-orbit-depth,brightness(1))}\n.card::before,.card>.lt-shadow-hover,.card>.lt-shadow-busy{content:"";position:absolute;inset:-1px;border-radius:inherit;pointer-events:none;transition:opacity .18s;z-index:-1}\n.card::before{box-shadow:var(--lt-orbit-shadow);opacity:1}.card>.lt-shadow-hover{box-shadow:0 24px 60px rgba(0,0,0,.4),0 0 0 2px rgba(255,224,158,.75),0 0 26px rgba(238,190,104,.68);opacity:0}.card>.lt-shadow-busy{box-shadow:var(--lt-orbit-busy-shadow);opacity:0}\n.card.mine::before,.card.mine>.lt-shadow-hover,.card.mine>.lt-shadow-busy{inset:-3px}:host(:not([data-lt-busy])) .card:is(:hover,:focus-visible,.hovered)::before,:host([data-lt-busy]) .card::before{opacity:0}:host(:not([data-lt-busy])) .card:is(:hover,:focus-visible,.hovered)>.lt-shadow-hover,:host([data-lt-busy]) .card>.lt-shadow-busy{opacity:1}\n`;

// #1204: opacity/transform only; existing layout boxes are allocated before paint.
extraCSS+=`@keyframes lt-home-rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
@keyframes lt-home-fade{from{opacity:0}to{opacity:1}}
.center .lt-home-line{display:block}.center .lt-home-enter{animation:lt-home-rise 460ms cubic-bezier(.2,.7,.2,1) both;animation-delay:calc(var(--lt-home-order)*100ms)}
/* 단추 묶음은 변형 없이 페이드해 44px 누름 높이가 애니메이션 중에도 유지된다. */
.center .actions.lt-home-enter{animation-name:lt-home-fade}
@media(prefers-reduced-motion:reduce){.center .lt-home-enter{animation:none;opacity:1;transform:none}}
.card.lt-first-frame{visibility:hidden}
.center[data-lt-home-wait] .lt-home-enter{animation-play-state:paused;opacity:0}
.center .eyebrow{min-height:1.3em}.center h1{min-height:1em}.center>p:not(.center-note){min-height:3.6em}.center:has(.recent-card)>p:not(.center-note){min-height:1.9em}.center .actions{min-height:44px}
.center[data-lt-title-pending] .lt-home-enter{animation:none;opacity:0;pointer-events:none}
.center[data-lt-title-pending] .actions{visibility:hidden}
.center .lt-home-pending-indicator{position:absolute;top:27%;left:50%;transform:translateX(-50%);width:min(240px,85vw);display:grid;justify-items:center;gap:9px;z-index:2;color:var(--lt-pearl);pointer-events:none}
.center .lt-home-pending-indicator[hidden]{display:none}
.lt-home-pending-orbit[hidden],.lt-home-pending-label[hidden]{display:none}
.center[data-lt-empty-owned]>p:not(.center-note){min-height:3.6em}
@media(max-width:650px){.center[data-lt-empty-owned] .actions{padding-bottom:44px}}
.lt-home-pending-orbit{width:42px;height:42px;border-radius:50%;border:1px solid var(--lt-gold-line);display:grid;place-items:center;box-shadow:0 0 28px var(--lt-gold-glow);animation:lt-home-wait-pulse 2.8s ease-in-out infinite}
.lt-home-pending-orbit:before{content:'';width:8px;height:8px;border-radius:50%;background:var(--lt-gold-deep);box-shadow:0 0 14px var(--lt-gold-glow)}
.lt-home-pending-label{font-size:12px;letter-spacing:.06em;white-space:nowrap}
/* #1940: 처음 기록을 읽다 실패했을 때의 안내(상태 부품 .lt-state). 불러오는 중 표시와 같은 자리에서 대신 보인다. */
.center .lt-home-failed{position:absolute;top:27%;left:50%;transform:translateX(-50%);width:min(340px,calc(100vw - 32px));z-index:3;pointer-events:auto}
.center .lt-home-failed[hidden]{display:none}
.center .lt-home-failed .lt-state{width:100%;background:var(--lt-stage)}
.center .lt-home-failed .lt-state-title{margin:0;font-size:16px;line-height:1.5;font-weight:700;letter-spacing:0;color:var(--lt-pearl);opacity:1}
.center .lt-home-failed .lt-state-detail{margin:0;font-size:13px;line-height:1.7;letter-spacing:0;color:var(--lt-pearl);opacity:1;max-width:none}
.center[data-lt-load-failed]>.eyebrow,.center[data-lt-load-failed]>h1,.center[data-lt-load-failed]>p,.center[data-lt-load-failed]>.actions{visibility:hidden}
.lt-home-pending-retry{font:inherit;font-size:12px;min-height:44px;padding:5px 12px;border:1px solid var(--lt-gold-line);border-radius:999px;background:var(--lt-stage);color:var(--lt-pearl);pointer-events:auto;cursor:pointer}
@keyframes lt-home-wait-pulse{0%,100%{opacity:.58;transform:scale(.94)}50%{opacity:1;transform:scale(1.06)}}
@media(prefers-reduced-motion:reduce){.lt-home-pending-orbit{animation:none}}

@media(max-width:650px){.center:has(.recent-media.vertical) .actions{position:relative;top:-4px}}
.lt-card-tip{position:absolute;z-index:4;left:50%;bottom:8px;transform:translateX(-50%);padding:3px 7px;border:1px solid var(--lt-gold-line);border-radius:999px;background:var(--lt-stage);color:var(--lt-pearl);font-size:12px;line-height:16px;white-space:nowrap;pointer-events:none;opacity:0}
.card:has(.lt-fallback-notice) .lt-card-tip{bottom:44px}
.world.lt-hint-ready .lt-card-tip{opacity:1}
.world.lt-hint-ready .card.lt-card-hint:after{animation:lt-card-pulse 1.2s ease-in-out 2}
@keyframes lt-card-pulse{0%,100%{border-color:var(--lt-gold-line);box-shadow:none}50%{border-color:var(--lt-gold);box-shadow:0 0 0 2px var(--lt-gold-line),0 0 18px var(--lt-gold-glow)}}
:host([data-lt-motion-paused]) .card.lt-card-hint:after{animation:none}
@media(prefers-reduced-motion:reduce){.world.lt-hint-ready .card.lt-card-hint:after{animation:none}}
.world.lt-ribbon .card{left:0;top:0;transform-origin:0 0}
.world.lt-ribbon .card .lt-lift{transform:none}
/* #1939 8: 띠 자리가 없을 때. display:none 이면 게으른 그림이 안 불러와 첫 화면 공개가 늦으므로 보이지만 않게 한다(초점·누름도 막는다). */
.world.lt-ribbon-none .card{visibility:hidden;pointer-events:none}
@media(max-height:500px){.center{width:min(500px,62vw);top:45%}.center .eyebrow{margin-bottom:6px;font-size:10px}.center h1{font-size:30px}.center>p:not(.center-note){display:none}.center .actions{margin-top:12px}.center .recent-card{width:min(300px,40vw);margin-top:10px}.center .recent-media{aspect-ratio:16/7}.center-scrim{width:min(700px,90vw);height:min(300px,80dvh)}}
`;

// #1571: 낮은 첫 화면은 본문을 스크롤하고 제목·카드·조작줄을 위에서부터 배치한다.
extraCSS+=`:host{--lt-home-count-target:44px;--lt-home-count-row-gap:2px}
/* #2079: 기존 기록이 있는 첫 화면만 숫자판을 조밀하게 한다. */
.actions[data-inline]{--lt-home-count-reserve:calc(2 * var(--lt-home-count-target) + var(--lt-home-count-row-gap))}
@media(pointer:fine){.actions[data-inline]{--lt-home-count-target:24px;--lt-home-count-row-gap:1px}}
@media(max-width:780px), (max-width:1000px) and (max-height:520px) and (orientation:landscape){:host,.actions[data-inline]{--lt-home-count-row-gap:0px}}
.home-count[data-reserve][hidden]{display:block;visibility:hidden;min-height:var(--lt-home-count-reserve,88px)}
@media(max-width:900px) and (max-height:750px){
 .app{height:auto;min-height:100dvh;overflow:visible;overscroll-behavior-y:contain}
}
@media(max-width:650px) and (max-height:850px){
 :host([data-lt-home-portrait]) .center .recent-card:not(.is-playing-mobile){width:min(206px,calc(100vw - 32px));margin-top:8px}
}
/* #2079: 세로 영상만 5:8 틀로 좁혀 원본 9:16 그림과 재생기가 같은 높이를 쓴다. */
@media(min-width:651px) and (min-height:501px){
 :host([data-lt-home-portrait]) .center .recent-card{width:clamp(206px,calc((100dvh - 460px) * .625 + 6px),300px);margin-top:16px}
 :host([data-lt-home-portrait]) .center .actions{margin-top:20px}
 :host([data-lt-home-portrait]) .recent-media.vertical{aspect-ratio:5/8}
 :host([data-lt-home-portrait]) .recent-media.vertical .recent-frame{width:90%}
}
/* #2079: 낮은 가로 화면은 제목과 카드 아래 정보를 남기고 영상 칸만 화면 높이에 맞춘다. */
@media(min-width:651px) and (max-height:500px){
 :host([data-lt-home-portrait]) .center .recent-media.vertical{height:clamp(64px,calc(100dvh - 238px),128px);aspect-ratio:auto}
 :host([data-lt-home-portrait]) .center .recent-media.vertical .recent-frame{width:auto;height:100%;aspect-ratio:9/16}
}
@media(min-width:651px) and (min-height:501px) and (pointer:coarse){:host([data-lt-home-portrait]) .center .recent-card{width:clamp(206px,calc((100dvh - 502px) * .625 + 6px),300px)}}
@media(max-width:650px){
 :host([data-lt-home-portrait]) .center .recent-card:not(.is-playing-mobile){width:min(206px,calc(100vw - 32px))}
 :host([data-lt-home-portrait]) .recent-card:not(.is-playing-mobile) .recent-media.vertical{aspect-ratio:5/8}
 :host([data-lt-home-portrait]) .recent-card:not(.is-playing-mobile) .recent-media.vertical .recent-frame{width:90%}
}
:host([data-lt-home-portrait]) .recent-card:not(.is-playing-mobile) .recent-meta{padding-inline:12px}
:host([data-lt-home-portrait]) .recent-media.vertical.lt-video-thumb>.lt-video-thumb-backdrop{inset:-4px;width:calc(100% + 8px);height:calc(100% + 8px);filter:blur(4px)}
@media(prefers-reduced-motion:reduce){:host([data-lt-home-portrait]) .recent-media.vertical.lt-video-thumb>.lt-video-thumb-backdrop{filter:none}}
@media(max-width:650px) and (min-height:700px){
 :host(:not([data-lt-home-portrait])) .center{top:calc(48% + 20px)}
}
@media(min-width:651px) and (max-width:900px) and (max-height:520px){
 .center{position:relative;left:auto;top:auto;width:min(500px,calc(100% - 32px));margin:18px auto 64px;transform:none}
 .center.dim{transform:scale(.96)}
 .center .eyebrow{font-size:12px}
}
/* #1601: 낮은 가로 첫 화면은 가운데 내용과 여백을 문서 높이에 포함한다.
   궤도 호스트 안에 별도 스크롤을 만들지 않는다. */
@media(min-width:651px) and (max-height:520px){
 :host(.home-stage){height:auto;min-height:100dvh;overflow:clip}
 :host(.home-stage) .app{display:flow-root;height:auto;min-height:100dvh;overflow:clip;overscroll-behavior-y:contain}
 :host(.home-stage) .center{position:relative;left:auto;top:auto;width:min(500px,calc(100% - 32px));margin:18px auto 12px;transform:none}
 :host(.home-stage) .center.dim{transform:scale(.96)}
 :host(.home-stage) .center .eyebrow{font-size:12px}
}
:host([data-lt-theme=garden]) .center .eyebrow{color:var(--lt-ink)}`;
export function mountOrbit(host,{trees,storage,context,actions,authHtml='',onSelect=()=>{},recordNote=null,examples=[],onOpen=null,empty=false,titleDisplay='both',momentList=null,dateStyle='dot',prefs=null,initialPicking=false,initialNotice=null,homePin=null,homeHistory=null,loggedIn,homeTitlePending=false,homeTitleHint=false}) {
 performance.mark('m0');
 const example=context.readOnly;
 const {root:shadow, signal, track, dispose}=createView(host);
 const demo=empty?false:(example || !trees.length);
 // #780: 큰 제목·부제목·눈썹·가운데 단추는 카드(mix-empty)가 비었는지보다 로그인 여부를 먼저 본다.
 // mix-empty(사진 3장 미만)에서도 로그인 상태면 회원 문구가 나와야 한다. loggedIn을 넘기지 않으면(4.0) 기존 demo 규칙을 그대로 쓴다.
 // 카드는 demo대로 예시를 유지하고, 안내 줄(center-note)과 힌트도 카드 상태(demo)를 따른다 — mix-empty는 카드·안내 줄에만 영향을 준다.
 const noOwnMoments=loggedIn===true&&Array.isArray(momentList?.entries)&&momentList.entries.length===0;
 const titleState=homeTitleDecision({pending:homeTitlePending,hint:homeTitleHint,loggedIn,momentCount:Array.isArray(momentList?.entries)?momentList.entries.length:null});
 const titlePending=titleState==='pending';
 const titleDemo=titleState==='guest';
 const records=orbitRecords(trees);
 // #347 후속: 화면 제목 한 벌(book-usability)로 큰 제목·작은 영상 제목·날짜를 그린다.
 const titleMode=titleDisplay;
 // The shell updates the iframe's date display attribute without remounting.
 const activeDateStyle=()=>dateStyleFromFrame(host,dateStyle);
 const displayFor=m=>displayMoment(m,{dateStyle:activeDateStyle(),titleDisplay:titleMode});
 const titleOf=m=>{const v=displayFor(m);return {main:v.title,sub:v.sub}};
 const mainOf=m=>titleOf(m).main||m.title||'';
 // #441 후속: 첫 화면 날짜도 책·보드·지도와 같은 계정 설정(dateStyle)을 따른다. 이 화면은 저장소를
 // 직접 읽지 않으므로(server-only-contract) 호출하는 쪽(v41/home.js)이 미리 읽어 넘긴다.
 const dateOf=m=>displayFor(m).date;
 const subMarkup=m=>{const sub=titleOf(m).sub;return sub?'<span class="videoTitle">▶ '+esc(sub)+'</span>':''};
 // 2026-11-08: 내 순간이 궤도 수보다 적으면 남는 자리만 예시로 채운다(흐린 카드).
 // 2026-11-10(#340): 내 기록 YouTube 썸네일 카드(youtubeThumb)는 사진 카드 모양에 재생 표시(.card.video .playGlyph)를 붙인다.
 const memberCards=records.map((m,i)=>({...m,type:m.youtubeThumb&&m.image?'video':(m.image?'photo':'memo'),first:m.parentId===null,ring:Object.keys(rings)[i%5],baseAngle:i*2.399967,phaseOffset:i*.29,zOffset:(i%7-3)*28,tiltX:(i%5-2)*3.2,tiltY:(i%7-3)*4.2,tiltZ:(i%9-4)*1.8,sizeClass:i%3===0?'lg':'md'}));
  // #379: 채우는 예시 카드는 줄여서 궤도를 가볍게 — 내 카드가 먼저 채워진다.
  const fillers=demo?[]:(Array.isArray(examples)?examples:[]).slice(0,Math.max(0,24-memberCards.length)).map((c,extraIndex)=>{const i=memberCards.length+extraIndex;return {...c,key:'example-'+c.id,treeId:ORBIT_EXAMPLE.id,example:true,type:c.image?'photo':'memo',first:false,note:c.note||c.memo||c.whyNext,next:c.nextIds?.[0]||null,branch:c.nextIds?.[1]||null,ring:Object.keys(rings)[i%5],baseAngle:i*2.399967,phaseOffset:i*.29,zOffset:(i%7-3)*28,tiltX:(i%5-2)*3.2,tiltY:(i%7-3)*4.2,tiltZ:(i%9-4)*1.8,sizeClass:i%3===0?'lg':'md'};});
  const all=demo?samples.map(c=>({...c,key:c.id,treeId:ORBIT_EXAMPLE.id,title:demoTitle(c),note:demoNote(c)})):[...memberCards,...fillers];
  // #394: 순간 목록은 모든 트리의 순간(최근 순)을 쓴다. 없으면(예시 판본) 기존 카드 목록을 그대로 쓴다.
  // 목록에서 연 순간의 앞·뒤 순서는 열기 전 목록 순서(트리 고르기 포함)를 그대로 따른다.
  let listFilter=momentList?.initialTreeId||'all';
  // 순간 목록에서의 옮기기·칩 순서(2026-11-17, 대표 결정). 쓰기 가능한 내 기록(서버·소유자)에서만 동작한다.
  // demo는 첫 화면 카드가 비었는지(trees prop=cardTrees)만 본다 — 목록의 기록 여부와 무관해 가드에 넣지 않는다.
  // 예시 행은 행별 !c.example 필터로 막는다. 읽기 전용(공유·예시 판본)은 context.readOnly가 막는다.
  const canMoveMoments=()=>!context.readOnly&&Boolean(momentList)&&typeof actions.moveMoments==='function';
  let chipOrder=Array.isArray(prefs?.treeChipOrder)?[...prefs.treeChipOrder]:[];
  let picking=initialPicking===true||momentList?.initialPicking===true;
  let pickedKeys=new Set();
  let indexNotice=(initialNotice&&initialNotice.text)?initialNotice:((momentList?.initialNotice&&momentList.initialNotice.text)?momentList.initialNotice:null);
  // #2714 후속: 되돌리기는 읽고 누를 시간이 필요하다. 안내 노드를 다시 그려도 같은 시계가 남는다.
  const moveNoticeTimer=globalThis.LTToastTimer.createToastTimer();
  const MOVE_NOTICE_MS=globalThis.LTToastTimer.ACTION_TOAST_MS||10000;
  function finishMoveNotice(){
   moveNoticeTimer.cancel();indexNotice=null;
   try{parent.postMessage({type:MSG.momentsOpened,noticeDone:true},location.origin)}catch{}
  }
  function armMoveNotice(){
   moveNoticeTimer.cancel();
   if(indexNotice?.text)moveNoticeTimer.arm(null,MOVE_NOTICE_MS,()=>{finishMoveNotice();index();});
  }
  function syncMoveNoticeInteraction(){
   const bar=dialog.querySelector('.index-move-feedback'),active=shadow.activeElement||document.activeElement;
   moveNoticeTimer.setHovering(!!bar?.matches(':hover'));
   moveNoticeTimer.setFocusing(!!(bar&&active&&bar.contains(active)));
  }
  track(()=>moveNoticeTimer.cancel());
  armMoveNotice();
  let moveMenuFor=null; // 옮기기 메뉴를 띄운 대상('picked' 또는 행 key)
  let suppressClickKey=''; // 손가락 길게 누른 뒤 이어지는 click이 상세를 열지 않게 한 번만 막는다
  const listRows=()=>momentList?filterMomentEntries(momentList.entries,listFilter):all;
  // #678 후속(꼬리표 걸러 보기): 걸러 보기는 저장하지 않는다 — 창을 닫으면 풀린다(닫기 리스너에서 비운다).
  let tagSelected=new Set();
  let tagExpanded=new Set();
  const findMoment=key=>(momentList?momentList.entries:all).find(c=>c.key===key)||all.find(c=>c.key===key)||null;
  const poolFor=c=>(momentList&&momentList.entries.some(x=>x.key===c.key))?momentList.entries:all;
  // #379: 궤도마다 카드 수를 세어 각도를 같은 간격으로 나눈다 — 같은 궤도에 카드가 몰리면 서로 포개진다.
  // 간격은 여기서 한 번만 정하고(회전 중에도 유지), 프레임 계산은 더하지 않는다.
  if(!demo){const ringNames=Object.keys(rings);const perRing={},slot={};for(const c of all)perRing[c.ring]=(perRing[c.ring]||0)+1;for(const c of all){const k=slot[c.ring]||0;slot[c.ring]=k+1;c.baseAngle=(k/perRing[c.ring])*Math.PI*2;c.phaseOffset=ringNames.indexOf(c.ring)*.78;}}
  // #429 2/2: 화면 폭별 카드 수 상한 — 1280 이상 28장, 900~1279 20장, 650~899 14장, 그 아래(390 포함) 10장.
 // 값은 마운트 때 정하지 않고 frame마다 폭으로 다시 판정해 창 크기가 바뀌면 따라간다(넘치는 카드는 숨긴다).
  // #942: 안전 구역 피하기는 자리에 앉은 카드의 크기 클래스별 이름표(crumb)로 계산한다.
  // 그림자 안에서 offsetWidth 는 글꼴·썸네일 로딩 전 0/작은 값일 수 있어 lg 카드가 가운데를 스쳤다.
  const CARD_NOMINAL={wide:{sm:[128,166],md:[180,232],lg:[226,292]},narrow:{sm:[92,120],md:[132,172],lg:[168,218]}};
  const forceLg=()=>globalThis.__LT_FORCE_LG__===true;
  const CARD_CAPS=[[1280,28],[900,20],[650,14],[0,10]];
 const cardCapFor=(w,h)=>w<=520&&h>500?8:h<=500?Math.min(10,cardCapForWidth(w)):cardCapForWidth(w);
 const cardCapForWidth=w=>{for(const [min,cap] of CARD_CAPS)if(w>=min)return cap;return 10;};
  const cards=all.slice(0,48).map((c)=>forceLg()?{...c,sizeClass:'lg'}:c), last=demo?all[0]:resume(storage,trees);
 const lastCard=demo?all[0]:all.find(c=>c.treeId===last?.tree.id&&c.id===last?.moment.id)||all[0];
 // #426: 첫 화면 가운데 "최근 순간 카드" — 모든 트리의 최근 순간 한 장. 궤도가 예시 모드(로그인 후 '섞어서'에서 사진 3장 미만·mix-empty, 또는 예시 고름)여도
 // 순간만 있으면 내 최근 순간 카드를 보여 준다(둘째 줄 안내를 대신한다). 로그아웃은 momentList가 없어 자동으로 카드가 없다.
 // 썸네일은 썸네일 공용 모듈(#435) 그대로: 회색이면 글 카드·최소 카드로 내려간다. 플레이어는 ▶를 누른 뒤에만 만든다.
 // 261116 PR 2: 홈(v41/home.js)이 고른 카드(momentList.recent)를 넘겨 갈아끼운다. 머리글은 '오늘의 무작위'로 고정(#2230).
 // 없으면 지금처럼 최근 순간 한 장('마지막 순간 · N일 전'). 머리글은 언제나 눌러 카드 모드를 고르는 단추다(4.1만 — 4.0에는 momentList가 없어 카드 자체가 없다).
 let recentMoment=(Array.isArray(momentList?.entries)&&momentList.entries.length)?(momentList.recent||momentList.entries[0]):null;
 const checkRecentVideo=card=>{
  const media=card?.querySelector('[data-recent-video]');
  const id=media?.dataset.recentVideo;
  if(!id)return;
  fetchVideoStatus(id).then(status=>{
   if(!media.isConnected)return;
   if(status==='gone'||status==='private')media.dataset.recentPlayback='unavailable';
  }).catch(()=>{});
 };
 const recentMarkup=c=>{
  // #2256: 첫 화면 카드 제목도 같은 규칙 — 자동 문구는 거르고, 남는 제목이 없으면 마음 한마디,
  // 그것도 없으면 짧은 대체 제목('이름 없는 순간')을 쓴다(mainOf의 '||m.title' 폴백은 자동 문구를 되돌려 보였다).
  const head=momentHeadTitle(c,titleMode).main;
  const writable=!c.example;
  const vertical=isVerticalMoment(c);
  // The recent owned moment may arrive before its thumbnail flag is enriched.
   // A valid YouTube URL is enough to reserve the same-sized loading image slot.
   const videoId=(c.youtubeThumb||!c.image)?youtubeIdFrom(c.url||c.externalUrl):'';
  const candidates=videoId?thumbnailCandidates(c,{autoLoad:true}):[];
  const media=videoId&&candidates.length
   ?`<span class="recent-media${vertical?' vertical':''}" data-recent-video="${esc(videoId)}" data-recent-state="loading"><img class="recent-thumb" src="${esc(candidates[0])}" alt="" draggable="false"${thumbFallbackAttrs(c,{candidates,mode:'recent-video'})} referrerpolicy="no-referrer" decoding="async"><span class="recent-video-status" role="status">${VIDEO_UNAVAILABLE_TEXT}</span><small class="recent-video-unavailable-note" role="status">${t('home.videoUnavailable')}</small><button type="button" class="recent-play" data-recent-play aria-label="${esc(t('media.playAria'))}"><span aria-hidden="true">▶</span></button></span>`
   :c.image
   ?`<span class="recent-media${vertical?' vertical':''}"><img class="recent-thumb" src="${esc(c.image)}" alt="" draggable="false"${thumbFallbackAttrs(c,{candidates:c.thumbCandidates||[c.image],writable,variant:'orbit'})}${c.youtubeThumb?' referrerpolicy="no-referrer"':''} decoding="async">${c.youtubeThumb&&c.url?`<button type="button" class="recent-play" data-recent-play aria-label="${esc(t('media.playAria'))}"><span aria-hidden="true">▶</span></button>`:''}</span>`
   :(!c.example&&needsFallbackCard(c,{autoLoad:false})?`<span class="recent-media recent-media--slot">${fallbackCardMarkup(c,{writable,variant:'orbit',dateStyle})}</span>`:`<span class="recent-media recent-media--memo"><span class="recent-memo">${esc(c.note||head)}</span></span>`);
  // #466 M6: 카드 전체를 role="button"으로 감싸면 안의 ▶ 재생 단추(또는 글 카드의 "제목 달기")가
  // 중첩 상호작용(axe nested-interactive)이 된다. 카드는 평범한 div로 두고, 뒤에 깔린 투명 단추
  // (recent-open)가 카드 전체의 클릭·키보드 열기를 맡는다 — media·meta가 그 위(z-index 1)에 있어
  // ▶ 단추·제목 달기는 그대로 따로 눌린다(마우스 클릭 범위·Enter·Space는 이전과 같다).
  return `<div class="recent-card mine" data-do="recent" data-moment-id="${esc(c.id)}"><button type="button" class="recent-open" data-do="recent" aria-label="${esc(head)} ${t('home.recentDetails')}"></button>${media}<span class="recent-meta"><span class="recent-head-row"><button type="button" class="recent-head" data-recent-head aria-haspopup="true" aria-expanded="false" aria-label="${t('home.recentPickAria',{name:t('home.recentRandom')})}">${t('home.recentRandom')}<span class="recent-head-arrow" aria-hidden="true"> ▾</span></button><button type="button" class="recent-change" data-recent-change aria-label="${t('home.recentChangeAria')}">${t('home.recentAnother')}</button></span><strong><span class="recent-title-text">${esc(head)}</span><span class="recent-detail-cue" aria-hidden="true">${t('home.recentDetailsCue')}</span></strong><small>${esc(c.subject||t('home.countMyTrees'))}<span class="recent-more"> · ${t('home.recentDetails')} →</span></small></span></div>`;
 };
 let renderedRecent=recentMoment?recentMarkup(recentMoment):'';
 extraCSS+=`.lt-recent-fallback{--lt-tone:var(--lt-group-1);position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:6px;width:100%;height:100%;padding:10px;box-sizing:border-box;background:linear-gradient(155deg,color-mix(in srgb,var(--lt-tone) 34%,var(--lt-stage-2)),color-mix(in srgb,var(--lt-tone) 18%,var(--lt-stage)));color:var(--lt-pearl)}.lt-recent-fallback[data-tone="2"]{--lt-tone:var(--lt-group-2)}.lt-recent-fallback[data-tone="3"]{--lt-tone:var(--lt-group-3)}.lt-recent-fallback[data-tone="4"]{--lt-tone:var(--lt-group-4)}.lt-recent-fallback[data-tone="5"]{--lt-tone:var(--lt-group-5)}.lt-recent-fallback[data-tone="6"]{--lt-tone:var(--lt-group-6)}.lt-recent-fallback-letter{font-size:clamp(28px,6vw,44px);font-weight:700;line-height:1}.lt-recent-fallback-title{font-size:13px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}.recent-media[data-recent-state=failed] .recent-video-status[hidden]{display:none}:host([data-lt-theme=garden]) .lt-recent-fallback{color:var(--lt-ink);background:linear-gradient(155deg,color-mix(in srgb,var(--lt-tone) 22%,var(--lt-paper)),color-mix(in srgb,var(--lt-tone) 12%,var(--lt-stage)))}`;
 // #1695: 정상 썸네일은 남기고 작은 재생 불가 표시만 올린다. 후보가 없으면 공용 카드 한 벌로 대체한다.
 extraCSS+=`.recent-video-unavailable-note{display:none;position:absolute;right:10px;bottom:10px;z-index:3;padding:5px 8px;max-width:calc(100% - 20px);border:1px solid var(--lt-gold-line);border-radius:8px;background:color-mix(in srgb,var(--lt-stage) 90%,transparent);color:var(--lt-pearl);font:600 11px/1.3 var(--ui);pointer-events:none}.recent-media[data-recent-playback=unavailable]:not([data-recent-state=failed]) .recent-video-unavailable-note{display:block}.recent-media[data-recent-state=failed] .lt-recent-fallback{padding:0;background:transparent;display:block}.recent-media[data-recent-state=failed] .lt-recent-fallback>.lt-fallback-card{box-sizing:border-box;width:100%;height:100%;min-height:0;border:0;border-radius:0}:host([data-lt-theme=garden]) .recent-video-unavailable-note{background:var(--lt-paper);color:var(--lt-ink)}`;
 performance.mark('m1');shadow.innerHTML=`<style>${originalCSS}${extraCSS}${stateNoticeCSS}.auth-entry{white-space:nowrap}</style><section class="app" aria-label="${esc(t('home.appAria'))}"><div class="topbar"><span class="brand">${esc(t('common.serviceName'))} · MEMORY ORBIT</span><div class="top-actions"><button class="menuBtn" data-do="index">${t('header.homeMoments')}</button>${authHtml}</div></div><div class="world"></div><div class="center-scrim" aria-hidden="true"></div><div class="center-frame"><div class="center" data-lt-keep-clear${titlePending?' data-lt-title-pending':''}>${titlePending?'<div class="lt-home-pending-indicator" role="status" aria-live="polite" hidden><span class="lt-home-pending-orbit" aria-hidden="true"></span><span class="lt-home-pending-label">'+esc(t('home.pendingMoments'))+'</span><button class="lt-home-pending-retry" type="button" data-do="title-retry" hidden>'+esc(t('state.slowRetry'))+'</button></div>':''}<div class="lt-home-failed" hidden></div><div class="eyebrow lt-home-enter" style="--lt-home-order:0">${titlePending?'':titleDemo?t('home.firstEyebrow'):t('home.memberEyebrow')}</div><h1 class="lt-home-enter" style="--lt-home-order:1">${titlePending?'':titleDemo?t('home.firstTitle'):t('home.memberTitle')}</h1><p class="lt-home-enter" style="--lt-home-order:2">${titlePending?'':titleDemo?`${t('home.firstDesc1')}<br>${t('home.firstDesc2')}`:t('home.memberDesc')}</p>${recentMoment?renderedRecent:''}<div class="actions lt-home-enter"${titlePending?' inert aria-hidden="true"':''} style="--lt-home-order:4"><button class="subtleBtn primary-cta" data-do="${titleDemo?'new':'continue'}">${titlePending?'':titleDemo?t('home.newTree'):t('home.continueMoment')}</button><button class="subtleBtn" data-do="${titleDemo?'continue':'new'}">${titlePending?'':titleDemo?t('home.exampleView'):t('home.newTree')}</button><button class="subtleBtn" data-do="trees">${titlePending?'':t('header.homeShelf')}</button></div></div></div></section><dialog class="orbit-dialog" aria-label="${esc(t('home.dialogAria'))}"></dialog>`;
 const app=shadow.querySelector('.app'),world=shadow.querySelector('.world'),dialog=shadow.querySelector('dialog');
 dialog.addEventListener('mouseover',syncMoveNoticeInteraction,{signal});
 dialog.addEventListener('mouseout',syncMoveNoticeInteraction,{signal});
 dialog.addEventListener('focusin',syncMoveNoticeInteraction,{signal});
 dialog.addEventListener('focusout',()=>{queueMicrotask(syncMoveNoticeInteraction);},{signal});
 const centerTitle=shadow.querySelector('.center');
 const pendingIndicator=centerTitle?.querySelector('.lt-home-pending-indicator');
 let pendingShowTimer=0,pendingSlowTimer=0;
 if(titlePending&&pendingIndicator){
  pendingShowTimer=setTimeout(()=>{if(centerTitle?.hasAttribute('data-lt-title-pending'))pendingIndicator.hidden=false;},400);
  pendingSlowTimer=setTimeout(()=>{
   if(!centerTitle?.hasAttribute('data-lt-title-pending'))return;
   pendingIndicator.hidden=false;
   pendingIndicator.querySelector('.lt-home-pending-orbit').hidden=true;
   pendingIndicator.querySelector('.lt-home-pending-label').hidden=true;
   pendingIndicator.querySelector('.lt-home-pending-retry').hidden=false;
  },5000);
  track(()=>{clearTimeout(pendingShowTimer);clearTimeout(pendingSlowTimer)});
 }
 // #1940 4번: 처음 기록을 읽다 실패하면 셸이 문서에 data-lt-load-failed 를 남긴다. 그때는 '느리게 불러오고 있어요'가 아니라
 // 무엇이 안 됐는지와 '다시 시도'를 보인다(글·단추는 상태 부품). 시간이 오래 걸리는 것(느림)과 실패를 가른다.
 const failBox=centerTitle?.querySelector('.lt-home-failed');
 const paintFailure=()=>{
  if(!failBox||!centerTitle?.isConnected)return;
  const state=window.parent.document.documentElement.dataset.ltLoadFailed||'';
  if(!state){failBox.hidden=true;failBox.replaceChildren();centerTitle.removeAttribute('data-lt-load-failed');return;}
  centerTitle.setAttribute('data-lt-load-failed',state);
  clearTimeout(pendingShowTimer);clearTimeout(pendingSlowTimer);
  if(pendingIndicator)pendingIndicator.hidden=true;
  const text=failedText('내 기록');
  paintStateNotice(failBox,{kind:'failed',title:text.title,detail:text.detail,actions:[{label:state==='retrying'?STATE_TEXT.retrying:STATE_TEXT.retry,primary:true,disabled:state==='retrying',onClick:()=>window.parent.document.dispatchEvent(new CustomEvent('lt41:retry-load'))}]});
  failBox.hidden=false;
 };
 {const failObserver=new MutationObserver(paintFailure);failObserver.observe(window.parent.document.documentElement,{attributes:true,attributeFilter:['data-lt-load-failed']});track(()=>failObserver.disconnect());paintFailure();}

 const updateTitle=(isMember)=>{
  if(!centerTitle || !centerTitle.isConnected)return;
  clearTimeout(pendingShowTimer);clearTimeout(pendingSlowTimer);
  pendingIndicator?.remove();
  const owned=window.parent.document.body.dataset.member==='in';
  const trees=window.parent.LT41?.trees||[];
  const treeCount=Number(window.parent.document.body.dataset.treeCount||trees.length);
  const treeZero=owned&&treeCount===0;
  if(treeZero){centerTitle.dataset.ltEmptyOwned='1';world.querySelectorAll('.card').forEach(card=>card.remove());}
  const guest=!isMember;
  centerTitle.querySelector('.eyebrow').textContent=treeZero?t('home.treeZeroEyebrow'):guest?t('home.firstEyebrow'):t('home.memberEyebrow');
  centerTitle.querySelector('h1').textContent=treeZero?t('home.treeZeroTitle'):guest?t('home.firstTitle'):t('home.memberTitle');
  const p=centerTitle.querySelector('p.lt-home-enter, p:not(.center-note)');
  if(p){const copy=treeZero?[t('home.treeZeroDesc')]:guest?[t('home.firstDesc1'),t('home.firstDesc2')]:[t('home.memberDesc')];p.classList.remove('lt-home-enter');p.innerHTML=copy.map((line,i)=>`<span class="lt-home-line lt-home-enter" style="--lt-home-order:${2+i}">${line}</span>`).join('');}
  const momentCount=trees.reduce((n,t)=>n+(t?.moments?.length||0),0);
  const plan=homeCenterState({member:isMember?'in':'out',treeCount:trees.length,momentCount});
  const buttons=[...centerTitle.querySelectorAll('.actions button')].slice(0,3);
  buttons.forEach((b,i)=>{
   if(treeZero){
    b.hidden=i===2;
    if(i===0){b.dataset.do='new';b.textContent=t('home.firstMomentAdd');b.classList.add('primary-cta');b.onclick=e=>{e.stopPropagation();actions.requestMoment('new');};}
    if(i===1){b.dataset.do='example';b.textContent=t('home.exampleBrowse');b.classList.remove('primary-cta');}
    return;
   }
   const item=plan.buttons[i];if(!item)return;b.hidden=false;b.dataset.do=item.key;b.textContent=item.label;b.classList.toggle('primary-cta',item.emphasis);
  });
  centerTitle.querySelector('.actions')?.removeAttribute('inert');
  centerTitle.querySelector('.actions')?.removeAttribute('aria-hidden');
  centerTitle.removeAttribute('data-lt-title-pending');
 };
 if(!homeTitlePending&&loggedIn===true&&empty)updateTitle(false);
 if(homeTitlePending){
  const parentRoot=window.parent.document.documentElement;
  const finish=()=>{
   if(parentRoot.dataset.ltAuthPhase!=='ready')return;
   const owned=window.parent.document.body.dataset.member==='in';
   const trees=window.parent.LT41?.trees||[];
   const total=trees.reduce((n,t)=>n+(t?.moments?.length||0),0);
   updateTitle(owned&&total>0);
   observer.disconnect();
  };
  const observer=new MutationObserver(finish);
  observer.observe(parentRoot,{attributes:true,attributeFilter:['data-lt-auth-phase']});
  finish();
  track(()=>observer.disconnect());
 }

 shadow.querySelector('.center')?.setAttribute('data-lt-home-wait','');
 // Separate the two descriptive lines without inserting or removing any layout box.
 const description=shadow.querySelector('.center > p.lt-home-enter');
 if(description){
  const lines=description.innerHTML.split(/<br\s*\/?>/i);
  description.classList.remove('lt-home-enter');
  description.innerHTML=lines.map((line,i)=>`<span class="lt-home-line lt-home-enter" style="--lt-home-order:${2+i}">${line}</span>`).join('');
 }

 // #1010: 예시 안내 줄 — 떠다니는 예시 카드가 숨는 좁은 화면에서는 함께 숨긴다(아래 배치에서 data-off를 묻는다).
 const centerNote=shadow.querySelector('.center-note');
 const fallbackCanvas=document.createElement('canvas'),glCanvas=document.createElement('canvas');
 let canvas=fallbackCanvas,renderer=null;
 for(const board of [fallbackCanvas,glCanvas]){board.className='orbit-canvas';board.setAttribute('aria-hidden','true');}
 const activateCanvas=board=>{if(canvas!==board){canvas.remove();canvas=board;}if(!canvas.isConnected)world.prepend(canvas);app.classList.toggle('lt-webgl-vignette',board===glCanvas&&world.classList.contains('lt-canvas')&&host.getAttribute('data-lt-theme')!=='garden');};
 try{renderer=createOrbitGL(glCanvas);}catch{}
 if(renderer)activateCanvas(glCanvas);else activateCanvas(fallbackCanvas);
 const canvasStyle=document.createElement('style');canvasStyle.textContent='.app.lt-webgl-vignette::before{z-index:2}.orbit-canvas{position:absolute;inset:0;width:100%;height:100%;display:none;pointer-events:auto}.world.lt-canvas .orbit-canvas{display:block}.world.lt-canvas .card{opacity:0;will-change:auto;contain:none;pointer-events:none}.world.lt-canvas .card *{will-change:auto;pointer-events:none}';shadow.append(canvasStyle);
 const canvasCtx=fallbackCanvas.getContext('2d');
 const reduceQuery=matchMedia('(prefers-reduced-motion: reduce)');let reduced=reduceQuery.matches,paused=reduced,phase=0,raf=0,previous=0,drag=null,moved=0,opener=null,spin=0,glide=0;
 host.toggleAttribute('data-lt-motion-paused',paused);
  // #942: 가리키기·클릭으로 배경이 움직이지 않게 카메라는 항상 중심(0,0)에 둔다. 회전은 끌 때만 phase 로 누적한다.
  let cameraTarget={x:0,y:0}, camera={x:0,y:0};
 // #586: 패럴랙스는 pointermove마다 화면 중심을 재지 않는다 — 끄는 동안 pointermove가 프레임보다
 // 자주 불려 강제 배치 읽기가 늘었다. rect는 창 크기가 바뀔 때(fitNotice)만 다시 재고 캐시를 쓴다.
 let appBox=null;
 const motionRunning=()=>!paused&&!reduced&&!dialog.open&&!document.hidden;
 const neutralizePointer=() => { cameraTarget={x:0,y:0}; camera={x:0,y:0}; };
 // #213 2번: 움직임 켜기/멈춤은 도구 줄의 "보기" 메뉴가 부른다(setMotionPaused).
 // #535-3: 끄는 동안에만 카드 레이어를 미리 승격하고(스타일 재계산 28.8→14.6ms) 금빛 번짐을 가볍게 한다.
 // 손을 떼면 두 표시를 모두 지워, 멈춘 화면 모양은 지금과 완전히 같다.
 const setBusy=(on)=>{const v=on?'1':null;
  if(v===host.getAttribute('data-lt-busy'))return;
  if(v)host.setAttribute('data-lt-busy','1');else host.removeAttribute('data-lt-busy');};
 // #952 후속(261120): 멈춤·재생 모두 이미 걸린 WAAPI 궤도·떠 있음 애니메이션의 재생 속도를 즉시 맞춘다.
 // syncMotion을 부르지 않으면(수정 전) 스위치를 꺼도 rAF 루프만 멈추고 애니메이션은 계속 돌아 카드가 멈추지 않았다.
 // 다만 유효 상태(animRunning)가 실제로 바뀔 때만 맞춘다 — 동작 줄이기 기기에서 셸이 뜰 때 보내는
 // lt41-motion(paused:false)이 syncMotion의 떠 있음 위상 리셋을 새로 발동시켜 #535가 재던 자리를 바꾸지 않게.
 const setMotionPaused=(next)=>{const running=animRunning();paused=!!next;host.toggleAttribute('data-lt-motion-paused',paused);if(paused)neutralizePointer();if(animRunning()!==running||layoutMode==='ribbon')syncMotion();schedule();};
 function rememberCard(c){if(!demo)remember(storage,c.treeId,c.id);}
 // #394 1번: 상세 창에서 열기 전 목록 순서(트리 고르기 포함) 그대로 앞·뒤로 옮겨 본다.
 // 목록에 없는 순간(예시 채움 카드 등)은 옮겨 볼 목록이 없으니 화살표를 두지 않는다.
 let detailMoment=null;
 // 261117 대표 검수: 대화상자를 연 입력 경로(마우스·키보드)를 기록한다 — 마우스로 열었으면 닫기 단추의
 // 초점 테두리를 그리지 않고(#795 계정 메뉴와 같은 방식), 키보드로 열었으면 테두리가 보인다.
 let lastInputWasKeyboard=false;
 shadow.addEventListener('keydown',()=>{lastInputWasKeyboard=true;},{capture:true,signal});
 shadow.addEventListener('pointerdown',()=>{lastInputWasKeyboard=false;},{capture:true,signal});
 const openDialogCentered=(d)=>{d.dataset.ltOpenedBy=lastInputWasKeyboard?'keyboard':'mouse';d.showModal();d.dataset.ltHomeKind=d.querySelector('.index-list')?'index':'detail';homeHistory?.open(d.dataset.ltHomeKind,()=>d.close());};
 function stepDetail(dir){const order=listRows();const at=order.findIndex(x=>x.key===detailMoment?.key);const next=order[at+dir];if(!next)return;renderDetail(next);dialog.querySelector(dir<0?'[data-do=prev]':'[data-do=next]')?.focus();}
 function focus(c){if(!c)return;if(!c.example){onSelect(c.id);rememberCard(c);}if(!dialog.open)opener=shadow.activeElement;renderDetail(c);}
 let detailSeq=0;
let detailPlayHandler=null;
let detailPlayerStop=null;
let pendingNote=null;
let pendingNoteTimer=0;
function renderDetail(c){
 if(dialog.open&&dialog.dataset.ltHomeKind==='index'){dialog.dataset.ltHomeKind='detail';const listScroll=dialog.querySelector('.index-list')?.scrollTop||0,previousOpener=opener;homeHistory?.open('detail',()=>{index();dialog.dataset.ltHomeKind='index';opener=previousOpener;const restore=()=>{const list=dialog.querySelector('.index-list');if(list)list.scrollTop=listScroll;};restore();requestAnimationFrame(()=>{if(dialog.open&&dialog.dataset.ltHomeKind==='index')restore()})});}
 detailMoment=c;
 const seq=++detailSeq;
 pendingNote=null;clearTimeout(pendingNoteTimer);
 if(detailPlayHandler){removeEventListener('message',detailPlayHandler);detailPlayHandler=null;}
 if(detailPlayerStop){try{detailPlayerStop();}catch{}detailPlayerStop=null;}
 // #393: 순간 상세 창도 같은 틀 규칙 — 세로 영상(쇼츠·세로 비율 정보)은 세로 틀, 썸네일 잘림 없음.
 const vertical=!!(c.url&&globalThis.LTMedia?.verticalVideo?.(c.url,c.mediaMetadata));
 const order=listRows(),at=order.findIndex(x=>x.key===c.key),hasNav=at>=0&&order.length>1;
 const atStart=hasNav&&at===0,atEnd=hasNav&&at===order.length-1;
 // #394 3번: 제목은 정리 화면과 같은 규칙(momentHeadTitle) — 자동 기본 문구("youtube.com에서 간직한 순간")는
 // 표시하지 않고, 직접 쓴 제목이 없으면 마음 한마디를 큰 글씨로 쓴다(둘 다 없으면 짧은 대체 제목을 쓴다).
 const head=momentHeadTitle(c,titleMode);
 const displayed=displayFor(c);
 const detailTags=displayed.tagTexts.length?`<small class="lt-moment-tags detail-tags">${esc(displayed.tagTexts.join(' · '))}</small>`:'';
 const link = mediaLinkView(c.url);
 // #2631: 열면 그 순간의 시작 시간부터 바로 재생한다 — 기존 임베드 길(embedUrl, autoplay·start) 그대로 쓰고
 // 재생 막대 위에 이 순간 구간(시작~끝)을 금색으로 얹는다. 구간이 없으면 시작부터 끝까지가 금색이다.
 const videoId=youtubeIdFrom(c.url||c.externalUrl||'');
 const startSec=Number(c.startSeconds)>0?Number(c.startSeconds):0;
 const endSec=Number(c.endSeconds)>startSec?Number(c.endSeconds):null;
 const embed=videoId?embedUrl(videoId,startSec):null;
 let stageMedia;
 if(c.image){
  stageMedia=`<img class="detail-image${vertical?' detail-image--vertical':''}" src="${esc(c.image)}" alt="${esc(head.main||c.title)}"${thumbFallbackAttrs(c,{candidates:c.thumbCandidates||[c.image],writable:!demo&&!c.example,variant:'detail'})} referrerpolicy="no-referrer">`;
 }else if(!demo&&!c.example&&needsFallbackCard(c,{autoLoad:false})){
  stageMedia=fallbackCardMarkup(c,{writable:!demo&&!c.example,variant:'detail',dateStyle});
 }else{
  stageMedia=`<div class="detail-paper">${esc(c.note)}</div>`;
 }
 if(embed){
  stageMedia=`<iframe class="detail-frame" title="${esc(head.main||c.title||'')}" src="${esc(embed+'&enablejsapi=1&origin='+encodeURIComponent(location.origin))}" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="detail-segbar" hidden><span class="detail-seg"></span><span class="detail-seg-fill"></span></div>`;
 }
 // #2631: 마음 한마디 칸은 남는 자리를 채운다. 비어 있으면 그 자리에서 바로 쓰고 저장한다(기존 순간 저장 길).
 const noteText=String(c.note||'').trim();
 const canEditNote=!demo&&!c.example&&typeof actions.saveMomentNote==='function'&&(c.source==='mine'||Boolean(momentList));
 const noteEditorMarkup=value=>`<div class="detail-note-edit" data-note-edit><label class="detail-note-label">${esc(t('moment.detail.noteLabel'))}</label><textarea class="detail-note-input" maxlength="500" rows="4" aria-label="${esc(t('moment.detail.noteLabel'))}" placeholder="${esc(t('moment.detail.notePlaceholder'))}">${esc(value||'')}</textarea><div class="detail-note-actions"><span class="detail-note-status" role="status"></span><button type="button" class="detail-note-save" data-do="note-save">${esc(t('moment.detail.noteSave'))}</button></div></div>`;
 let noteZone='';
 if(noteText&&!head.memoAsMain){
  noteZone=canEditNote?`<div class="detail-note-box" data-note-box tabindex="0" role="button" aria-label="${esc(t('moment.detail.editNote'))}"><p class="detail-note-text">${esc(c.note)}</p></div>`:`<div class="detail-note-box" data-note-box><p class="detail-note-text">${esc(c.note)}</p></div>`;
 }else if(!noteText&&canEditNote){
  noteZone=`<div class="detail-note-box" data-note-box>${noteEditorMarkup('')}</div>`;
 }
 const relationZone=c.relation&&noteText?`<small>${esc(t('home.relationPrev'))}</small><p class="detail-note-text detail-relation">${esc(c.relation)}</p>`:'';
 const rangeZone=c.startSeconds!==undefined&&c.startSeconds!==null?`<small class="detail-range">${esc(t('media.memoryRange'))} ${esc(formatRange(c.startSeconds,c.endSeconds))}</small>`:'';
 // #2631: 단추는 셋 — 트리에서 보기(주 단추)·책에서 보기·⋯(외부 열기·첫 화면 걸기·고치기·옮기기).
 const primaryLabel=demo||c.example?t('home.newTree'):t('moment.detail.viewTree');
 const body=`<div class="detail-grid detail-grid--2631"><div class="detail-stage${vertical&&c.youtubeThumb?' detail-stage--vertical detail-vertical-stage':''}" data-lt-thumb-host${vertical&&c.youtubeThumb?' data-vertical="1"':''}>${stageMedia}</div><div class="detail-copy">${head.main?`<h2 class="detail-title" title="${esc(head.main)}">${esc(head.main)}</h2>`:''}${head.sub?`<span class="videoTitle">▶ ${esc(head.sub)}</span>`:''}<div class="detail-notezone">${noteZone}${relationZone}</div>${detailTags}${rangeZone}<div class="detail-buttons"><button type="button" data-do="work" class="detail-primary">${esc(primaryLabel)}</button><button type="button" data-do="book" title="${esc(t('moment.detail.bookTitle'))}">${esc(demo||c.example?t('moment.detail.bookExample'):t('moment.detail.readBook'))}</button><div class="detail-more-wrap"><button type="button" data-do="more" aria-haspopup="true" aria-expanded="false" aria-label="${esc(t('moment.detail.more'))}">⋯</button><div class="detail-more-menu" role="menu" hidden></div></div></div></div></div>`;
 // #2631 아래 줄: 이 트리의 앞뒤 순간. PC는 가운데 5칸, 휴대폰은 옆으로 넘기는 줄. 지금 순간은 금색 테두리.
 const treePool=poolFor(c).filter(x=>x.treeId===c.treeId);
 let stripItems=treePool;
 const stripScroll=matchMedia('(max-width:650px)').matches;
 if(!stripScroll&&treePool.length>5){const idx=treePool.findIndex(x=>x.key===c.key);const from=Math.min(Math.max(0,idx-2),treePool.length-5);stripItems=treePool.slice(from,from+5);}
 const strip=treePool.length>1?`<section class="detail-strip"><h4>${esc(t('moment.detail.siblings'))}</h4><div class="detail-strip-row${stripScroll?' detail-strip-row--scroll':''}">${stripItems.map(x=>{
  const cur=x.key===c.key;
  const title=mainOf(x)||x.title||'';
  const initial=Array.from(String(title||x.subject||t('label.type.moment')))[0]||t('label.type.moment').slice(0,1);
  const thumb=x.image?`<span class="detail-strip-thumb"><img src="${esc(x.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`:`<span class="detail-strip-initial" aria-hidden="true">${esc(initial)}</span>`;
  return `<button type="button" class="detail-strip-cell${cur?' is-current':''}" data-strip-key="${esc(x.key)}"${cur?' aria-current="true"':''} aria-label="${esc(t('moment.detail.openMoment',{title:title||initial}))}">${thumb}<span class="detail-strip-title">${esc(title)}</span></button>`;
 }).join('')}</div></section>`:'';
 const pos=hasNav?`<span class="detail-pos">${at+1} / ${order.length}</span>`:'';
 const headChips=`<span class="detail-head-chips"><span class="detail-chip detail-chip--tree">${esc(c.treeLabel||c.subject||t('explore.scopeMine'))}</span>${c.emotion?`<span class="detail-chip">${esc(t(c.emotion))}</span>`:''}<span class="detail-chip detail-chip--date">${esc(dateOf(c))}</span></span>`;
 const nav=hasNav?`<button class="detail-nav detail-nav--prev" data-do="prev" aria-label="${esc(t('moment.detail.prev'))}"${atStart?' disabled':''}>←</button>${pos}<button class="detail-nav detail-nav--next" data-do="next" aria-label="${esc(t('moment.detail.next'))}"${atEnd?' disabled':''}>→</button>`:'';
 dialog.innerHTML=`<div class="detail-head">${nav}${headChips}<button class="close" data-do="close" aria-label="${esc(t('state.close'))}">×</button></div><div class="detail-scroll">${body}${strip}</div>`;
 // #1010: 예시(데모) 카드의 '책 읽기'도 onOpen으로 새지 않게 !demo를 더한다 — openBook이 기존 lt41-example 경로로 예시 기억책을 연다.
 dialog.querySelector('[data-do=book]').onclick=()=>{dialog.close();if(onOpen&&!c.example&&!demo)onOpen(c);else actions.openBook(c.treeId,c.id,demo)};
 dialog.querySelector('[data-do=work]').onclick=()=>{dialog.close();demo?actions.requestMoment('new'):actions.openWorkspace(c.treeId,c.id)};
 dialog.querySelector('[data-do=prev]')?.addEventListener('click',()=>stepDetail(-1));
 dialog.querySelector('[data-do=next]')?.addEventListener('click',()=>stepDetail(1));
 // #2631 ⋯ 메뉴: 기존에 단추로 있던 외부 열기·첫 화면 걸기에 고치기·옮기기를 더한다.
 const moreBtn=dialog.querySelector('[data-do="more"]'),moreMenu=dialog.querySelector('.detail-more-menu');
 const closeMore=()=>{if(moreMenu){moreMenu.hidden=true;moreBtn?.setAttribute('aria-expanded','false');}};
 const renderMore=()=>{
  moreMenu.replaceChildren();
  const addItem=(label,action)=>{
   const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.textContent=label;b.onclick=()=>action();moreMenu.append(b);return b;
  };
  if(link){
   if(link.kind==='invalid'){
    const note=document.createElement('span');note.className='media-unrecognized';note.setAttribute('role','note');note.textContent=link.text;moreMenu.append(note);
   }else{
    addItem(`${link.text} ↗`,()=>{closeMore();window.open(link.href,'_blank','noopener,noreferrer');});
   }
  }
  if(homePin&&!demo&&!c.example){
   addItem(homePin.pinned(c)?t('moment.detail.unpin'):t('moment.detail.pin'),()=>{homePin?.toggle?.(c);renderMore();});
  }
  if(!demo&&!c.example){
   addItem(t('moment.detail.edit'),()=>{
    dialog.close();
    if(typeof actions.saveMomentNote==='function')actions.requestMoment('edit',c.treeId,c.id);
    else actions.requestMoment('edit',c.id);
   });
  }
  if(canMoveMoments()){
   const moveBtn=addItem(t('moment.detail.move'),()=>{
    const targets=momentList?.trees||[];
    let list=moreMenu.querySelector('[data-move-targets]');
    if(list){list.remove();return;}
    list=document.createElement('span');list.dataset.moveTargets='1';list.className='detail-more-targets';
    const others=targets.filter(tr=>tr.id!==c.treeId);
    if(!others.length){
     const empty=document.createElement('span');empty.className='detail-more-empty';empty.textContent=t('moment.detail.move');list.append(empty);
    }
    for(const tr of others){
     const tb=document.createElement('button');tb.type='button';tb.setAttribute('role','menuitem');tb.textContent=tr.label||tr.id;
     tb.onclick=()=>{
      const notice=movedNotice({targetLabel:tr.label||''});
      actions.moveMoments({momentIds:[c.id],pairs:[{id:c.id,fromTreeId:c.treeId}],toTreeId:tr.id,targetLabel:tr.label||'',noticeText:notice.text});
      dialog.close();index();
     };
     list.append(tb);
    }
    moreMenu.append(list);
   });
   moveBtn.setAttribute('aria-expanded','false');
  }
 };
 renderMore();
 moreBtn.onclick=event=>{
  event.stopPropagation();
  const open=moreMenu.hidden;
  moreMenu.hidden=!open;
  moreBtn.setAttribute('aria-expanded',String(open));
 };
 dialog.querySelectorAll('[data-strip-key]').forEach(btn=>{
  btn.onclick=()=>{const target=findMoment(btn.dataset.stripKey);if(target)renderDetail(target);};
 });
 if(stripScroll){
  const cur=dialog.querySelector('.detail-strip-cell.is-current');
  cur?.scrollIntoView({block:'nearest',inline:'center'});
 }
 // 마음 한마디 바로 저장. 쓴 칸도 같은 칸을 눌러 바로 고친다(빈 칸 편집기와 같은 칸).
 const wireNoteSave=()=>{
  const noteSaveBtn=dialog.querySelector('[data-do="note-save"]');
  noteSaveBtn?.addEventListener('click',()=>{
   const ta=dialog.querySelector('.detail-note-input'),status=dialog.querySelector('.detail-note-status');
   const value=String(ta?.value||'').trim();
   if(!value){if(status)status.textContent=t('moment.detail.notePlaceholder');ta?.focus();return;}
   noteSaveBtn.disabled=true;
   if(status)status.textContent=t('moment.detail.noteSaving');
   pendingNote={seq,treeId:c.treeId,momentId:c.id,moment:c,ta,status,btn:noteSaveBtn};
   clearTimeout(pendingNoteTimer);
   pendingNoteTimer=setTimeout(()=>{
    if(!pendingNote||pendingNote.seq!==seq)return;
    pendingNote=null;
    const s=dialog.querySelector('.detail-note-status'),b=dialog.querySelector('[data-do="note-save"]');
    if(s)s.textContent=t('moment.detail.noteSaveFailed');
    if(b)b.disabled=false;
   },8000);
   actions.saveMomentNote(c.treeId,c.id,value);
  });
 };
 wireNoteSave();
 const noteBoxEl=dialog.querySelector('[data-note-box]');
 if(noteBoxEl&&canEditNote){
  const openNoteEditor=()=>{
   if(noteBoxEl.querySelector('.detail-note-input'))return;
   noteBoxEl.removeAttribute('tabindex');noteBoxEl.removeAttribute('role');
   noteBoxEl.innerHTML=noteEditorMarkup(String(c.note||''));
   wireNoteSave();
   const ta=noteBoxEl.querySelector('.detail-note-input');
   ta?.focus();
   try{ta?.setSelectionRange(ta.value.length,ta.value.length);}catch{}
  };
  noteBoxEl.addEventListener('click',openNoteEditor);
  noteBoxEl.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openNoteEditor();}});
 }
 // 재생 막대 금색 구간(#2631): 기존 순간 재생기 길(loadYouTubeIframeApi)로 임베드를 감싸
 // 길이·현재 위치를 받아 이 순간 구간(시작~끝)을 금색으로 얹는다. 재생기를 받지 못하면 임베드만 남는다.
 const frameEl=dialog.querySelector('.detail-frame');
 if(frameEl){
  const bar=dialog.querySelector('.detail-segbar'),seg=bar?.querySelector('.detail-seg'),fill=bar?.querySelector('.detail-seg-fill');
  let duration=0,player=null,tickTimer=0;
  const paint=current=>{
   if(!bar||!seg||!fill||!(duration>0))return;
   bar.hidden=false;
   const left=Math.min(100,Math.max(0,startSec/duration*100));
   const segEnd=endSec?Math.min(100,endSec/duration*100):100;
   seg.style.left=left+'%';seg.style.width=Math.max(0,segEnd-left)+'%';
   const curPct=Math.min(100,Math.max(0,(Number(current)||0)/duration*100));
   fill.style.left=left+'%';fill.style.width=Math.max(0,Math.min(segEnd,curPct)-left)+'%';
  };
  const stopTick=()=>{if(tickTimer){clearInterval(tickTimer);tickTimer=0;}try{player?.destroy?.();}catch{}player=null;};
  detailPlayerStop=stopTick;
  void loadYouTubeIframeApi().then(YT=>{
   if(seq!==detailSeq||!frameEl.isConnected)return;
   try{
    player=new YT.Player(frameEl,{events:{onReady:()=>{if(seq===detailSeq)try{player.playVideo();}catch{}}}});
   }catch{return;}
   tickTimer=setInterval(()=>{
    if(seq!==detailSeq||!frameEl.isConnected){stopTick();return;}
    try{
     const d=Number(player.getDuration?.());
     if(d>0)duration=d;
     const cur=Number(player.getCurrentTime?.())||0;
     paint(cur);
     if(endSec&&cur>=endSec)player.pauseVideo?.();
    }catch{}
   },500);
  }).catch(()=>{});
  dialog.addEventListener('close',stopTick,{once:true,signal});
 }
 if(!dialog.open)openDialogCentered(dialog);else dialog.querySelector('.close').focus();
}
// #2631: 마음 한마디 저장 답 — 셸(momentNoteSaved)이 돌려주면 그 자리에서 글로 바꾼다.
addEventListener('message',event=>{
 if(event.origin!==location.origin||event.data?.type!==MSG.momentNoteSaved)return;
 const pending=pendingNote;pendingNote=null;clearTimeout(pendingNoteTimer);
 if(!pending||pending.seq!==detailSeq||event.data.treeId!==pending.treeId||event.data.momentId!==pending.momentId)return;
 const saved=String(event.data.note||pending.ta?.value||'').trim();
 if(event.data.ok){
  if(pending.moment)pending.moment.note=saved;
  if(detailMoment&&detailMoment.id===pending.momentId)detailMoment.note=saved;
  const zone=dialog.querySelector('[data-note-edit]');
  if(zone){
   const box=zone.closest('[data-note-box]')||zone.parentElement;
   const text=document.createElement('p');text.className='detail-note-text';text.textContent=saved;
   const status=document.createElement('small');status.className='detail-note-saved';status.setAttribute('role','status');status.textContent=t('moment.detail.noteSaved');
   box.replaceChildren(text,status);
   box.setAttribute('tabindex','0');box.setAttribute('role','button');box.setAttribute('aria-label',t('moment.detail.editNote'));
  }
  return;
 }
 if(pending.status)pending.status.textContent=String(event.data.error||'')||t('moment.detail.noteSaveFailed');
 if(pending.btn)pending.btn.disabled=false;
},{signal});
// #2631: 상세 창을 닫으면 재생도 멈춘다(iframe 제거) — 닫힌 채 재생이 이어지지 않는다.
dialog.addEventListener('close',()=>{
 detailSeq++;
 if(detailPlayHandler){removeEventListener('message',detailPlayHandler);detailPlayHandler=null;}
 if(detailPlayerStop){try{detailPlayerStop();}catch{}detailPlayerStop=null;}
 dialog.querySelectorAll('.detail-frame').forEach(frame=>frame.remove());
},{signal});
 // #394: 순간 목록 — 모든 트리의 순간을 최근 순으로, 위에서 트리를 골라 본다([전체][모아둔 순간][트리1]…).
 // 제목은 정리 화면과 같은 규칙(momentHeadTitle): 자동 기본 문구는 표시하지 않고 마음 한마디를 큰 글씨로 쓴다.
 function index(options={}){opener=shadow.activeElement;
  // #776가 쓸 문(2026-11-17): 목록을 열 때 트리 칩·고르기·안내를 정해 받을 수 있다(인자만 열어 두었다).
  if(options.treeFilter!==undefined)listFilter=options.treeFilter||'all';
  if(options.picking!==undefined)picking=options.picking===true;
  if(options.notice!==undefined){indexNotice=options.notice||null;armMoveNotice();}
  if(!canMoveMoments())picking=false;
  // #678 후속(꼬리표 걸러 보기): 고른 꼬리표가 모두 붙은 순간만 남긴다(그리고). 꼬리표가 하나도 없는
  // 트리에서는 꼬리표 줄 자체가 숨는다(facets가 비면 tagRowMarkup이 빈 문자열).
  const rowsAll=listRows();
  const rows=tagSelected.size?filterMomentsByTags(rowsAll,[...tagSelected]):rowsAll;
  const facets=tagFacets(rowsAll);
  const TAG_PREVIEW=3;
  const tagRowMarkup=()=>{
   if(!facets.length)return '';
   const picked=[...tagSelected].map(key=>{
    const found=facets.flatMap(f=>f.tags.map(t=>({label:f.label,tag:t}))).find(x=>x.tag.key===key);
    return '<button type="button" class="indexTagPicked" data-tag-pick="' + esc(key) + '">' + esc(found?found.label+' · ':'') + esc(found?found.tag.value:key) + ' ✕</button>';
   }).join('');
   const kinds=facets.map(f=>{
    const kindId=f.kindId||'plain';
    const expanded=tagExpanded.has(kindId);
    const shown=expanded?f.tags:f.tags.slice(0,TAG_PREVIEW);
    const hidden=f.tags.length-shown.length;
    const chips=shown.map(tag=>'<button type="button" class="indexTagChip' + (tagSelected.has(tag.key)?' active':'') + '" data-tag-key="' + esc(tag.key) + '" aria-pressed="' + tagSelected.has(tag.key) + '">' + esc(f.label + ' · ' + tag.value) + ' ' + tag.count + '</button>').join('');
    const more=hidden>0?'<button type="button" class="indexTagMore" data-tag-more="' + esc(kindId) + '">' + esc(t('index.tagMore',{count:hidden})) + '</button>':'';
    return '<div class="indexTagKind"><span class="indexTagKindName">' + esc(f.label) + '</span><span class="indexTagChips">' + chips + more + '</span></div>';
   }).join('');
   const pickedRow=picked?'<div class="indexTagPickedRow" role="group" aria-label="' + esc(t('index.pickedTags')) + '">' + picked + '</div>':'';
   return '<div class="index-tag-filter"><p class="indexTagTitle">' + esc(t('index.tagFilterTitle')) + '</p>' + pickedRow + kinds + '</div>';
  };
  const chipTrees=orderedTrees(momentList?.trees||[],chipOrder);
  const chipDots=t=>t.color?`<span class="lt-tree-dot" style="--lt-tree-dot:${t.color}" aria-hidden="true"></span>`:'';
  const filterChips=chipTrees.map(t=>`<button class="indexFilter${listFilter===t.id?' active':''}" data-tree-filter="${esc(t.id)}" aria-pressed="${listFilter===t.id}">${chipDots(t)}${esc(t.label)}</button>`).join('');

  const filterMarkup=filterChips?`<div class="index-filters-wrap"><button type="button" class="index-filter-arrow" data-filter-scroll="-1" aria-label="${esc(t('index.filterScrollPrev'))}" hidden>‹</button><div class="index-filters" role="group" aria-label="${esc(t('index.filterByTree'))}"><button class="indexFilter${listFilter==='all'?' active':''}" data-tree-filter="all" aria-pressed="${listFilter==='all'}">${esc(t('shelf.filterAll'))}</button>${filterChips}</div><button type="button" class="index-filter-arrow" data-filter-scroll="1" aria-label="${esc(t('index.filterScrollNext'))}" hidden>›</button></div>`:'';
  const heading=listFilter==='all'?(demo?t('index.headingExample'):t('index.headingMine')):(momentList?.trees||[]).find(t=>t.id===listFilter)?.label||t('index.headingMine');
  const treeColorOf=treeId=>(momentList?.trees||[]).find(t=>t.id===treeId)?.color||'';  const treeTag=c=>c.treeLabel?'<span class="lt-tree-tag"><span class="lt-tree-dot" style="--lt-tree-dot:'+treeColorOf(c.treeId)+'" aria-hidden="true"></span>'+esc(c.treeLabel)+'</span>':'';
  const rowOf=c=>{
   const head=momentHeadTitle(c,titleMode).main;
   const thumb=c.image?`<span class="index-row-thumb${isVerticalMoment(c)&&c.youtubeThumb?' is-vertical':''}"><img src="${esc(c.image)}" alt=""${thumbFallbackAttrs(c,{candidates:c.thumbCandidates||[c.image],mode:'thumb-slot'})} referrerpolicy="no-referrer" loading="lazy" decoding="async"></span>`:'';
   let inner;
   const pickedNow=picking&&canMoveMoments()&&pickedKeys.has(c.key);
   const pickedAttr=pickedNow?' data-picked="1"':'';
   if(!head&&!demo&&!c.example){
    inner=`<button data-next="${esc(c.key)}" data-lt-moment-row${pickedAttr} class="index-row-card">${thumb}<span class="index-row-body">${fallbackCardMarkup(c,{writable:!demo&&!c.example,variant:'row',dateStyle})}${listFilter==='all'?treeTag(c):''}</span></button>`;
   }else{
    inner=`<button data-next="${esc(c.key)}" data-lt-moment-row${pickedAttr}>${thumb}<span class="index-row-body">${head?`<span class="index-row-title" title="${esc(head)}">${esc(head)}</span>`:''}<small class="lt-row-unavailable" data-lt-row-unavailable hidden>${VIDEO_UNAVAILABLE_TEXT}</small><small>${listFilter==='all'&&c.treeLabel?treeTag(c)+' · ':''}${esc(dateOf(c))} · ${esc(c.emotion)}</small></span></button>`;
   }
   // #2630: 고르기 중에는 카드 안 작은 원형 체크만 보인다(줄마다 옮기기는 숨는다). 고르지 않을 때는 행별 '옮기기'(키보드 길)만 보인다.
   if(canMoveMoments()&&!c.example){
    const pickBtn=picking?`<button type="button" class="indexPick" data-pick="${esc(c.key)}" aria-pressed="${pickedKeys.has(c.key)?'true':'false'}" aria-label="${pickedKeys.has(c.key)?esc(t('index.pickAriaPicked')):esc(t('index.pickAria'))}">${pickedKeys.has(c.key)?'✓':''}</button>`:'';
    const moveBtn=picking?'':`<button type="button" class="indexMoveOne" data-move-one="${esc(c.key)}" aria-expanded="${moveMenuFor===c.key?'true':'false'}">${esc(t('index.moveOne'))}</button>`;
    if(pickBtn||moveBtn)return `<span class="index-row-line">${pickBtn}${inner}${moveBtn}</span>${moveMenuFor===c.key?moveMenu(c.key):''}`;
   }
   return inner;

  };
  // #2630: 고르기 도구 줄 — 제목 옆이 아니라 칩 줄 아래, 목록 바로 위(붙는 머리 안 아래쪽).
  const pickTools=canMoveMoments()&&rows.length?`<div class="index-pick-tools"><button type="button" class="indexPickToggle" data-pick-toggle="1" aria-pressed="${picking?'true':'false'}">${esc(picking?t('index.pickDone'):t('index.pickToggle'))}</button>${picking&&pickedKeys.size?`<button type="button" class="indexMovePicked" data-move-picked="1" aria-expanded="${moveMenuFor==='picked'?'true':'false'}">${esc(t('index.movePicked',{count:pickedKeys.size}))}</button>`:''}</div>`:'';
  // #1887: 휴대폰 고르기 띠 — 고른 수와 옮기기를 창 아래에 붙인다(넓은 화면은 CSS가 숨긴다). 동작은 기존 것 그대로.
  const pickBar=picking&&canMoveMoments()?`<div class="index-pick-bar" role="group" aria-label="${esc(t('board.selectedMoment'))}"><span>${esc(t('index.pickedCount',{count:pickedKeys.size}))}</span><button type="button" data-move-picked="1" aria-expanded="${moveMenuFor==='picked'?'true':'false'}"${pickedKeys.size?'':' disabled'}>${esc(t('index.moveOne'))}</button></div>`:'';
  const noticeMarkup=(indexNotice&&canMoveMoments())?`<div class="index-move-feedback" role="status"><span>${esc(indexNotice.text)}</span>${indexNotice.undo&&Array.isArray(indexNotice.undo.records)&&indexNotice.undo.records.length?`<button type="button" class="index-move-undo" data-move-undo="1">되돌리기</button>`:''}</div>`:'';
  // 옮기기 메뉴: 대상 트리 목록(출발 트리는 뺀다) — 행별 '옮기기'·길게 누르기·고른 것 옮기기가 같은 메뉴를 연다.
  const moveMenu=(forKey=moveMenuFor)=>{
   if(!forKey)return '';
   const rowsFor=forKey==='picked'?rows.filter(c=>pickedKeys.has(c.key)&&!c.example):[findMoment(forKey)].filter(Boolean).filter(c=>c&&!c.example);
   const sources=new Set(rowsFor.map(c=>c.treeId));
   const targets=chipTrees.filter(item=>!sources.has(item.id));
   const what=forKey==='picked'?t('index.moveWhatPicked',{count:rowsFor.length}):(()=>{const c=findMoment(forKey);return c?t('index.moveWhatMoment',{title:momentHeadTitle(c,titleMode).main||c.treeLabel||''}):'';})();
   if(!targets.length||!rowsFor.length)return `<div class="index-move-menu" role="menu"><p class="index-empty">${esc(t('index.noOtherTree'))}</p><button type="button" class="indexMoveCancel" data-move-cancel="1">${esc(t('index.moveCancel'))}</button></div>`;
   const moveTreeLabel=esc(t('index.moveTreeLabel',{what}));
   return `<div class="index-move-menu" role="menu" aria-label="${moveTreeLabel}"><p class="indexTagTitle">${moveTreeLabel}</p>${targets.map(item=>`<button type="button" class="indexMoveTarget" data-move-to="${esc(item.id)}" data-move-label="${esc(item.label)}">${chipDots(item)}${esc(item.label)}</button>`).join('')}<button type="button" class="indexMoveCancel" data-move-cancel="1">${esc(t('index.moveCancel'))}</button></div>`;
  };
  const emptyTreeId=listFilter!=='all'?listFilter:'';
  const canAddHere=!context.readOnly&&Boolean(momentList);
  const emptyMarkup=`<div class="index-empty-state"><p class="index-empty">${esc(listFilter==='all'?t('index.emptyAll'):t('book.emptyTree'))}</p>${canAddHere?`<button type="button" class="indexEmptyAdd" data-empty-add data-tree-id="${esc(emptyTreeId)}">${esc(t('index.emptyAdd'))}</button>`:''}</div>`;
  dialog.innerHTML=`<div class="index-list${picking?' is-picking':''}"><div class="index-sticky"><button class="close" data-do="close" aria-label="${esc(t('state.close'))}">×</button><h2>${esc(heading)} · ${rows.length}</h2>${filterMarkup}${pickTools}</div>${noticeMarkup}${moveMenuFor==='picked'?moveMenu('picked'):''}${tagRowMarkup()}${rows.length?rows.map(rowOf).join(''):emptyMarkup}${pickBar}</div>`;
  // #2630: 칩 줄이 넘칠 때만 양끝 흐림과 화살표를 보인다(모든 폭에서 한 줄 가로 스크롤). 닫힌 창에서는 폭을 잴 수 없어 열린 뒤 한 번 더 잰다.
  const syncFilterOverflow=()=>{
   const wrap=dialog.querySelector('.index-filters-wrap'),chipRow=dialog.querySelector('.index-filters');
   if(!wrap||!chipRow)return;
   const maxScroll=Math.max(0,chipRow.scrollWidth-chipRow.clientWidth);
   const overflow=maxScroll>1;
   wrap.classList.toggle('is-overflow',overflow);
   // 화살표는 그쪽으로 더 넘길 것이 있을 때만 보인다(맨 왼쪽에서는 '‹' 없음). 칩을 가리지 않게 줄 안쪽 여백은 CSS가 둔다.
   const prev=wrap.querySelector('[data-filter-scroll="-1"]'),next=wrap.querySelector('[data-filter-scroll="1"]');
   if(prev)prev.hidden=!(overflow&&chipRow.scrollLeft>4);
   if(next)next.hidden=!(overflow&&chipRow.scrollLeft<maxScroll-4);
  };
  syncFilterOverflow();
  // #1887: 좁은 화면에서 고른 칩이 한 줄 스크롤 밖에 있으면 가운데로 데려온다.
  {const activeChip=dialog.querySelector('.indexFilter.active'),chipRow=activeChip&&activeChip.closest('.index-filters');
   if(chipRow&&chipRow.scrollWidth>chipRow.clientWidth+1){const chipRect=activeChip.getBoundingClientRect(),rowRect=chipRow.getBoundingClientRect();
    if(chipRect.left<rowRect.left||chipRect.right>rowRect.right)activeChip.scrollIntoView({block:'nearest',inline:'center'});}}
  requestAnimationFrame(syncFilterOverflow);
  dialog.querySelectorAll('[data-filter-scroll]').forEach(b=>b.onclick=()=>{const row=dialog.querySelector('.index-filters');if(row)row.scrollBy({left:Number(b.dataset.filterScroll||1)*180,behavior:'smooth'});});
  dialog.querySelector('.index-filters')?.addEventListener('scroll',syncFilterOverflow,{passive:true});
  dialog.querySelectorAll('[data-tree-filter]').forEach(b=>b.onclick=()=>{listFilter=b.dataset.treeFilter||'all';tagSelected.clear();tagExpanded.clear();moveMenuFor=null;index();});
  // — 옮기기 배선(2026-11-17) —
  dialog.querySelectorAll('[data-pick-toggle]').forEach(b=>b.onclick=()=>{picking=!picking;if(!picking)pickedKeys.clear();moveMenuFor=null;index();});
  dialog.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{const key=b.dataset.pick||'';if(pickedKeys.has(key))pickedKeys.delete(key);else pickedKeys.add(key);index();});
  dialog.querySelectorAll('[data-move-picked]').forEach(b=>b.onclick=()=>{moveMenuFor=moveMenuFor==='picked'?null:'picked';index();});
  dialog.querySelectorAll('[data-move-one]').forEach(b=>b.onclick=()=>{const key=b.dataset.moveOne||'';moveMenuFor=moveMenuFor===key?null:key;index();});
  dialog.querySelectorAll('[data-move-cancel]').forEach(b=>b.onclick=()=>{moveMenuFor=null;index();});
  dialog.querySelectorAll('[data-move-to]').forEach(b=>b.onclick=()=>{
   const toTreeId=b.dataset.moveTo||'',targetLabel=b.dataset.moveLabel||'';
   const rowsFor=moveMenuFor==='picked'?rows.filter(c=>pickedKeys.has(c.key)&&!c.example):[findMoment(moveMenuFor)].filter(Boolean).filter(c=>c&&!c.example);
   const ids=rowsFor.map(c=>c.id).filter(Boolean);
   const pairs=rowsFor.map(c=>({id:c.id,fromTreeId:c.treeId}));
   moveMenuFor=null;
   if(!ids.length){index();return;}
   const noticeText=t('index.movedCount',{count:ids.length,label:targetLabel});
   actions.moveMoments({momentIds:ids,pairs,toTreeId,targetLabel,noticeText});
   picking=false;pickedKeys.clear();
   index();
  });
  dialog.querySelectorAll('[data-move-undo]').forEach(b=>b.onclick=()=>{
   const undo=indexNotice&&indexNotice.undo;
   finishMoveNotice();
   if(undo&&Array.isArray(undo.records)&&undo.records.length){
    actions.moveMoments({records:undo.records,undoMove:true,noticeText:t('index.undoDone')});
   }
   index();
  });
  // #2630: 옮기기 메뉴가 열리면 첫 대상으로 초점을 옮긴다(키보드로 바로 고를 수 있게).
  if(moveMenuFor){const firstTarget=dialog.querySelector('.index-move-menu [data-move-to]');if(firstTarget)firstTarget.focus({preventScroll:true});}
  syncMoveNoticeInteraction();
  // — 끌기(2026-11-17): 칩을 끌어 순서를 바꾸고, 행을 칩에 끌어다 옮긴다. 마우스는 바로, 손가락은 길게 누른 뒤(행은 메뉴로).
  let dragState=null;
  const chipAt=(x,y)=>[...dialog.querySelectorAll('[data-tree-filter]')].find(b=>{const r=b.getBoundingClientRect();return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;})||null;
  const clearDrop=()=>dialog.querySelectorAll('.indexFilter.drop-ok').forEach(b=>b.classList.remove('drop-ok'));
  // #2630: 끌어 놓을 수 있는 칩 — '전체'·출발 트리·지금 보고 있는 트리 칩은 뺀다. 고른 것이 있으면 고른 것 전체가 출발이다.
  const dragGroupRows=state=>picking&&pickedKeys.size?rows.filter(c=>pickedKeys.has(c.key)&&!c.example):[state.row].filter(c=>c&&!c.example);
  const dropSources=state=>new Set(dragGroupRows(state).map(c=>c.treeId));
  const dropTargetOk=(chip,state)=>{
   if(!chip||!state)return false;
   const id=chip.dataset.treeFilter||'';
   if(state.kind==='chip')return chip!==state.chip&&id!=='all';
   if(!id||id==='all')return false;
   if(listFilter!=='all'&&id===listFilter)return false;
   return !dropSources(state).has(id);
  };
  dialog.addEventListener('pointerdown',e=>{
   if(e.button)return;
   if(e.target.closest('.index-move-menu')||e.target.closest('[data-move-undo]')||e.target.closest('[data-pick-toggle]')||e.target.closest('[data-move-picked]')||e.target.closest('[data-pick]')||e.target.closest('[data-move-one]'))return;
   const chip=e.target.closest('[data-tree-filter]');
   const rowBtn=e.target.closest('[data-lt-moment-row]');
   if(chip){dragState={kind:'chip',chip,sx:e.clientX,sy:e.clientY,started:false,long:false,cancelled:false,pointerId:e.pointerId,timer:canMoveMoments()?setTimeout(()=>{dragState&&(dragState.long=true);},450):null};return;}
   if(rowBtn&&canMoveMoments()){
    const row=findMoment(rowBtn.dataset.next);
    if(!row||row.example)return;
    suppressClickKey='';
    dragState={kind:'row',row,sx:e.clientX,sy:e.clientY,started:false,long:false,cancelled:false,pointerId:e.pointerId,timer:setTimeout(()=>{if(dragState){dragState.long=true;suppressClickKey=row.key;}},450)};
   }
  },{signal});
  dialog.addEventListener('pointermove',e=>{
   if(!dragState||e.pointerId!==dragState.pointerId)return;
   const dist=Math.hypot(e.clientX-dragState.sx,e.clientY-dragState.sy);
   if(!dragState.started&&!dragState.long&&dist>8&&e.pointerType!=='mouse'){if(dragState.timer)clearTimeout(dragState.timer);dragState.cancelled=true;} // 손가락이 흐르면 길게 누르기 취소(스크롤) — 마우스 끌기는 바로 시작한다
   if(dragState.cancelled)return;
   if(!dragState.started&&(dragState.long?dist>10:dist>6)){dragState.started=true;dialog.classList.add('lt-dragging');}
   if(!dragState.started)return;
   clearDrop();
   const chip=chipAt(e.clientX,e.clientY);
   if(dropTargetOk(chip,dragState))chip.classList.add('drop-ok');
  },{signal});
  const endDrag=e=>{
   if(!dragState||e.pointerId!==dragState.pointerId)return;
   if(dragState.timer)clearTimeout(dragState.timer);
   const {kind,chip:srcChip,row,started,long}=dragState;
   dialog.classList.remove('lt-dragging');
   clearDrop();
   const chip=chipAt(e.clientX,e.clientY);
   dragState=null;
   // 손가락 길게 누르기(끌지 않음): 그 행의 옮기기 메뉴를 연다
   if(kind==='row'&&long&&!started){moveMenuFor=row.key;index();return;}
   if(!started||!chip)return;
   if(kind==='chip'){
    const from=srcChip.dataset.treeFilter||'',to=chip.dataset.treeFilter||'';
    if(!from||!to||from==='all'||to==='all'||from===to){index();return;}
    const order=chipTrees.map(t=>t.id);
    const fromIdx=order.indexOf(from),toIdx=order.indexOf(to);
    if(fromIdx>=0&&toIdx>=0){order.splice(toIdx,0,order.splice(fromIdx,1)[0]);chipOrder=order;actions.saveTreeChipOrder(chipOrder);}
    index();return;
   }
   // 행을 칩에 끌어다 놓기 — 그 행(고르기 중이면 고른 것들)을 그 트리로 옮긴다. 출발·지금 보는 트리 칩에는 못 놓는다.
   const toTreeId=chip.dataset.treeFilter||'';
   const group=dragGroupRows({row});
   const sources=new Set(group.map(c=>c.treeId));
   if(!toTreeId||toTreeId==='all'||sources.has(toTreeId)||(listFilter!=='all'&&toTreeId===listFilter)){index();return;}
   const target=(momentList?.trees||[]).find(t=>t.id===toTreeId);
   const ids=group.map(c=>c.id).filter(Boolean);
   if(!ids.length){index();return;}
   const pairs=group.map(c=>({id:c.id,fromTreeId:c.treeId}));
   const noticeText=t('index.movedCount',{count:ids.length,label:target?.label||''});
   actions.moveMoments({momentIds:ids,pairs,toTreeId,targetLabel:target?.label||'',noticeText});
   picking=false;pickedKeys.clear();
   index();
  };
  dialog.addEventListener('pointerup',endDrag,{signal});
  dialog.addEventListener('pointercancel',e=>{if(dragState&&e.pointerId===dragState.pointerId){if(dragState.timer)clearTimeout(dragState.timer);dragState=null;dialog.classList.remove('lt-dragging');clearDrop();}},{signal});
  // 꼬리표 칩: 누르면 고르고(그리고 걸러 보기), 다시 누르면 푼다. 더보기는 종류의 나머지 칩을 펼친다.
  dialog.querySelectorAll('[data-tag-key]').forEach(b=>b.onclick=()=>{const key=b.dataset.tagKey||'';if(tagSelected.has(key))tagSelected.delete(key);else tagSelected.add(key);index();});
  dialog.querySelectorAll('[data-tag-more]').forEach(b=>b.onclick=()=>{const kind=b.dataset.tagMore||'plain';if(tagExpanded.has(kind))tagExpanded.delete(kind);else tagExpanded.add(kind);index();});
  dialog.querySelectorAll('[data-tag-pick]').forEach(b=>b.onclick=()=>{tagSelected.delete(b.dataset.tagPick||'');index();});
  dialog.querySelector('[data-tag-clear]')?.addEventListener('click',()=>{tagSelected.clear();index();});
  // #2231: 0개일 때 '+ 순간 추가' — 이 트리(전체면 지금 트리)를 골라 쓰기 창을 연다.
  dialog.querySelectorAll('[data-empty-add]').forEach(b=>b.onclick=()=>{const treeId=b.dataset.treeId||'';dialog.close();actions.requestMoment?.('new',treeId);});
  if(!dialog.open){
   openDialogCentered(dialog);
   // #2231: 창 크기는 열 때 한 번 고정한다 — 칩을 바꿔도 x·y·폭·높이가 그대로다.
   // 높이 = min(화면 높이의 85%, 지금 '전체' 높이). 휴대폰은 화면을 채우는 판이라 CSS 그대로 둔다.
   if(!globalThis.matchMedia?.('(max-width:520px)')?.matches){
    const screenH=(()=>{try{return window.parent!==window?window.parent.innerHeight:innerHeight}catch{return innerHeight}})();
    const frameH=(()=>{try{return window.frameElement?.getBoundingClientRect().height||innerHeight}catch{return innerHeight}})();
    const listEl=dialog.querySelector('.index-list');
    // 지금(클래스가 붙기 전) 높이는 안전 여백만큼 작게 잡힌다 — 목록 내용 높이를 쓰고 88vh 한도로 자른다.
    const natural=Math.min(listEl?listEl.scrollHeight:dialog.getBoundingClientRect().height,frameH*.88);
    const fixed=Math.floor(Math.min(screenH*.85,natural));
    if(fixed>0){dialog.style.height=fixed+'px';dialog.style.maxHeight=fixed+'px';}
   }
  }}
 // #426: 최근 순간 카드 — 본문을 누르면(클릭·Enter·Space) 그 순간을 연다(궤도 카드와 같은 onOpen 경로). ▶는 카드 안 재생/정지로 구분하고, 플레이어는 누른 뒤에만 만든다(첫 화면 열 때 YouTube 요청 0건).
const openRecent=()=>{if(!recentMoment)return;if(onOpen&&!recentMoment.example){onOpen(recentMoment);return;}actions.openBook(recentMoment.treeId,recentMoment.id,demo);};
let recentFrame=null,recentHistory=false,recentCardSlot=null;
const signalRecentView=open=>{try{const type=globalThis.LT41_MSG?.viewer;if(type&&parent!==window)parent.postMessage({type,open},location.origin);}catch{}};
const toggleRecentPlay=btn=>{if(!recentMoment)return;const card=shadow.querySelector('.recent-card');if(!card)return;const media=card.querySelector('.recent-media');if(!media)return;if(recentFrame){recentFrame.remove();recentFrame=null;card.classList.remove('is-playing-mobile');if(recentCardSlot){recentCardSlot.replaceWith(card);recentCardSlot=null;signalRecentView(false);}if(recentHistory){recentHistory=false;if(history.state?.ltRecentPlaying===true)history.back();}media.querySelector('img')?.removeAttribute('hidden');btn.setAttribute('aria-label',t('media.playAria'));const glyph=btn.querySelector('span');if(glyph)glyph.textContent='▶';return;}
 const id=youtubeIdFrom(recentMoment.url)||(globalThis.LTMedia?.describe?.(recentMoment.url)||{}).videoId;
 const embed=id?embedUrl(id):null;
 if(!embed)return;
 const frame=document.createElement('iframe');frame.className='recent-frame';frame.src=embed;frame.title=mainOf(recentMoment)||t('media.youtubeTitle');frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');media.querySelector('img')?.setAttribute('hidden','');media.append(frame);recentFrame=frame;if(matchMedia('(max-width:650px)').matches){recentCardSlot=document.createComment('recent-card-slot');card.before(recentCardSlot);shadow.append(card);card.classList.add('is-playing-mobile');signalRecentView(true);history.pushState({...history.state,ltRecentPlaying:true},'');recentHistory=true;}btn.setAttribute('aria-label',t('home.stopVideo'));const glyph=btn.querySelector('span');if(glyph)glyph.textContent='■';btn.focus();};
addEventListener('popstate',()=>{if(recentFrame&&recentHistory){recentHistory=false;const btn=shadow.querySelector('[data-recent-play]');if(btn){toggleRecentPlay(btn);btn.focus();}}},{signal});
shadow.addEventListener('keydown',e=>{if(e.key==='Escape'&&recentFrame){const btn=shadow.querySelector('[data-recent-play]');if(btn){e.preventDefault();toggleRecentPlay(btn);btn.focus();}}},{signal});
shadow.addEventListener('click',e=>{const play=e.target.closest('[data-recent-play]');if(play){e.stopPropagation();toggleRecentPlay(play);return;}const b=e.target.closest('button');if(!b){if(!e.target.closest?.('[data-lt-title-edit]')&&e.target.closest?.('[data-do=recent]'))openRecent();return;}if(b.dataset.next){if(suppressClickKey&&suppressClickKey===b.dataset.next){suppressClickKey='';return;}if(picking){const key=b.dataset.next;if(pickedKeys.has(key))pickedKeys.delete(key);else pickedKeys.add(key);index();return;}focus(findMoment(b.dataset.next));return;}switch(b.dataset.do){case'close':dialog.close();break;case'new':actions.requestMoment('new');break;case'example':actions.community();break;case'title-retry':window.parent.location.reload();break;case'trees':actions.navigate('trees');break;case'continue':focus(lastCard);break;case'index':index();break;case'recent':if(!e.target.closest?.('[data-lt-title-edit]'))openRecent();break;}},{signal});
 dialog.addEventListener('close',()=>{opener?.focus();syncMotion();schedule();tagSelected.clear();tagExpanded.clear();picking=false;pickedKeys.clear();moveMenuFor=null;suppressClickKey='';finishMoveNotice();},{signal});
 dialog.addEventListener('close',()=>{opener?.focus();syncMotion();schedule();tagSelected.clear();tagExpanded.clear();},{signal});
 // 목록 창도 바깥(동영상 뒤 배경)을 누르면 닫힌다(2026-11-16 대표 지적) — 상세 창은 '맨 위 창 하나' 규칙 그대로.
 dialog.addEventListener('click',event=>{if(event.target===dialog&&!dialog.querySelector('.detail-grid'))dialog.close();},{signal});

 // #394 1번: 상세 창에서 화살표 키와(모바일) 옆으로 밀기로도 앞·뒤 순간으로 옮겨 간다.
 dialog.addEventListener('keydown',e=>{if(!detailMoment)return;const target=e.target;if(target&&(target.tagName==='TEXTAREA'||target.tagName==='INPUT'||target.tagName==='SELECT'||target.isContentEditable))return;if(e.key==='ArrowLeft'){e.preventDefault();stepDetail(-1);}else if(e.key==='ArrowRight'){e.preventDefault();stepDetail(1);}},{signal});
 let detailSwipe=null;
 dialog.addEventListener('touchstart',e=>{if(!detailMoment)return;const t=e.touches[0];detailSwipe={x:t.clientX,y:t.clientY};},{passive:true,signal});
 dialog.addEventListener('touchend',e=>{if(!detailSwipe||!detailMoment)return;const t=e.changedTouches[0];const dx=t.clientX-detailSwipe.x,dy=t.clientY-detailSwipe.y;detailSwipe=null;if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.5)stepDetail(dx<0?1:-1);},{passive:true,signal});
 const disposeThumb=mountThumbFallback(shadow,{
  isReadOnly:()=>demo,
  onEditTitle:({momentId,treeId})=>{
   if(dialog.open)dialog.close();
   if(typeof window!=='undefined'&&window.parent&&window.parent!==window){
    window.parent.postMessage({type:MSG.write,mode:'edit',treeId:treeId||'',momentId,focusTitle:true},location.origin);
   }
  }
 });
 track(disposeThumb);
 checkRecentVideo(shadow.querySelector('.recent-card'));
// #1204: per-device first-use hint; failure to access storage must not block cards.
 let hintDismissed=orbitHintSeen(),hintStartedAt=0,hintTimer=0,hintVisible=false,hintSpritePending=false,hintCardIndex=-1;
 let layoutMode='orbit',ribbonAnims=[],ribbonSeek=null,ribbonNone=false;host.dataset.ltLayout=layoutMode;
 // #1939 8: 띠 카드가 이 배율보다 작아지는 자리면 띠를 감춘다(폭 약 13px 미만은 점일 뿐이다). 지금 보이는 띠(360×800의 .127)는 그대로다.
 const RIBBON_MIN_SCALE=.1;
 function selectCardHint(i){
  if(hintDismissed||i<0||!elements[i])return;
  if(hintCardIndex===i&&elements[i].querySelector('.lt-card-tip'))return;
  for(const el of elements){el.classList.remove('lt-card-hint');el.querySelector('.lt-card-tip')?.remove();}
  hintCardIndex=i;const card=elements[i],tip=document.createElement('span');tip.className='lt-card-tip';tip.setAttribute('aria-hidden','true');tip.textContent=t('home.cardTip');card.classList.add('lt-card-hint');if(layoutMode!=='ribbon')card.append(tip);
 }
 function activateCardHint(){
  if(hintDismissed||hintVisible||hintCardIndex<0)return;
  hintVisible=true;hintStartedAt=performance.now();world.classList.add('lt-hint-ready');
  clearTimeout(hintTimer);hintTimer=setTimeout(dismissCardHint,3000);track(()=>clearTimeout(hintTimer));
 }
 function dismissCardHint(){
  if(hintDismissed)return;
  hintDismissed=true;hintVisible=false;clearTimeout(hintTimer);world.classList.remove('lt-hint-ready');rememberOrbitHint();
  const card=elements[hintCardIndex];card?.classList.remove('lt-card-hint');card?.querySelector('.lt-card-tip')?.remove();
  queueHintSpriteRefresh();
 }

performance.mark('m2'); const elements=cards.map(c=>{const b=document.createElement('button');b.className=`card ${c.type} ${c.sizeClass}${c.example?' example':''}${c.source==='mine'?' mine':''} lt-first-frame`;b.style.setProperty('--fit',c.fitMode==='contain'?'contain':'cover');;b.dataset.example=c.example?'1':'';b.dataset.id=c.id||'';b.setAttribute('tabindex','-1');b.setAttribute('aria-hidden','true');b.innerHTML=`<span class="lt-shadow-hover" aria-hidden="true"></span><span class="lt-shadow-busy" aria-hidden="true"></span><span class="lt-move"><span class="lt-lift"><span class="surface" data-lt-thumb-host>${c.image?`<img src="${esc(c.image)}" alt="" draggable="false" loading="lazy" decoding="async"${devicePixelRatio<=1&&compactOrbitImages[c.image]?` srcset="${esc(compactOrbitImages[c.image])}"`:''}${thumbFallbackAttrs(c,{candidates:c.thumbCandidates||[c.image],writable:!demo&&!c.example,variant:'orbit'})}${c.youtubeThumb?' referrerpolicy="no-referrer"':''}>`:(!demo&&!c.example&&needsFallbackCard(c,{autoLoad:false})?fallbackCardMarkup(c,{writable:!demo&&!c.example,variant:'orbit',dateStyle}):`<div class="memoKicker">${esc(dateOf(c))}</div><div class="memoText">${esc(mainOf(c))}</div><div class="memoFoot">${esc(t(c.emotion))}</div>`)}</span></span></span>${c.youtubeThumb&&c.image?'<span class="playGlyph" aria-hidden="true">▶</span>':''}${c.first?'<div class="firstMark">FIRST</div>':''}<div class="caption"><span>${esc(mainOf(c))}${subMarkup(c)}</span></div>`;
 // #593: 바깥 .card 는 자리(궤도 애니메이션)만 맡는다 — 실제로 눌리고 초점을 받는 것은 안쪽 .surface 다(중첩 단추 방지).
 const surface=b.querySelector('.surface'),surfaceLabel=b.querySelector('.caption span')?.textContent||mainOf(c)||t('label.type.moment');
 surface.setAttribute('role','button');surface.setAttribute('tabindex','0');surface.setAttribute('aria-label',surfaceLabel+t('home.cardOpenHint'));
 surface.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&!drag)hoveredCard=surface;},{signal});
 surface.addEventListener('pointerleave',()=>{if(hoveredCard===surface)hoveredCard=null;},{signal});
 // #1010: 예시(데모) 카드 누름은 궤도의 자세히 보기 창으로 돌려 놓는다 — onOpen은 내·공개 카드용이다.
 // 데모 표본에는 example 자리표가 없어(onOpen&&!c.example) onOpen으로 새어 openMine이 조용히 무시됐다(눌러도 무반응).
 // 창의 '책 읽기'는 기존 lt41-example 경로로 예시 기억책을 연다(home-actions openBook).
 surface.addEventListener('click',e=>{if(e.target?.closest?.('[data-lt-title-edit]'))return;dismissCardHint();if(e.detail===0||moved<9){if(onOpen&&!c.example&&!demo){onOpen(c);return;}focus(c)}},{signal});
 world.append(b);return b;});performance.mark('m3');
 shadow.addEventListener('click',e=>{if(e.target.closest('.card'))dismissCardHint();},{capture:true,signal});
 // #429 2/2: 카드 기본 폭·높이와 안전 구역은 둘째 번에 한 번만 잰다. 첫 그리기에서 강제 레이아웃을 하면
 // 뼈대 완성(DOMContentLoaded)이 그 만큼 늦어진다(#400 뼈대 완성 보호 — 첫 그리기는 밀어내기 없이 그린다).
 let layoutBox=null,cardSizes=null,warmups=0;
 // ── #593 애니메이션 엔진 ─────────────────────────────────────────────────────────────
 // 전에는 카드 28장의 transform·filter·z-index 를 매 프레임 JS 로 다시 썼다(실측 #586: 스타일 재계산 ~1000ms/s).
 // 이제 유휴에는 카드마다 걸어 둔 애니메이션(WAAPI)만 돈다. JS 는 배치가 바뀌는 사건(창 크기·좁은 화면 대역·
 // 안전 구역·예시 장수·끌기)에만 카드 자리를 쓴다.
 //  · .card      — 궤도(타원 위 자리·깊이 배율·기울기·밝기·z-index). 카드마다 표본 48개.
 //  · .lt-lift   — 떠 있음(#535: 11·18px, 주기 11~16.1초). .card 와 다른 층이라 궤도와 겹치지 않는다.
 //  · .lt-move   — 패럴랙스(카메라)와 끄는 동안의 자리. 이 층이 있어야 애니메이션 transform 을 덮지 않는다.
 // 끄는 동안·관성 동안에는 .card 에 !important 로 transform 을 직접 써서 잡은 손을 그대로 따라가게 한다
 // (애니메이션보다 인라인 !important 가 이기므로 애니메이션을 껐다 켤 필요가 없다 — 끌 때 다시 트는 비용 0).
 let hoveredCard=null;
  const TWO_PI=Math.PI*2, ORBIT_MS=90000, ORBIT_STEPS=48, PHASE_STEP=.000018;
 const orbitAnims=cards.map(()=>null), floatAnims=cards.map(()=>null);
 let imagesReady=false,spritesReady=false;
 // #1365: 첫 화면 뼈대(글귀·단추·카드 자리)는 기다리지 않고 바로 보인다.
 // 카드는 궤도 첫 자리를 받은 뒤에 공개하고, 그림·글꼴은 준비되는 대로 바꾼다(#1026 첫 자리 규칙 유지).
 let firstFrameDone=false,contentReady=false,revealed=false;
 const revealCenter=shadow.querySelector('.center');
 const frontImgs=elements.slice(0,6).map(el=>el.querySelector('.surface img')).filter(Boolean);
 function markContentReady(){if(contentReady)return;contentReady=true;tryReveal();}
 function checkFrontImages(){if(frontImgs.length&&frontImgs.every(img=>img.complete))markContentReady();}
 function tryReveal(){
  if(revealed||!firstFrameDone||!contentReady)return;
  revealed=true;
  requestAnimationFrame(()=>{
   revealCenter?.removeAttribute('data-lt-home-wait');
   for(const el of elements)el.classList.remove('lt-first-frame');
   activateCardHint();
   globalThis.LT41_viewPainted?.('home', visible =>
    visible('.center h1',shadow) && visible('.actions button',shadow) &&
    (visible('.center[data-lt-empty-owned]',shadow) || (layoutMode === 'ribbon' && ribbonNone) ||
      ((layoutMode === 'ribbon' || spritesReady || elements.some(el => el.__orbitTf)) && visible('.card, .orbit-canvas',shadow))));
  });
 }
 // 그림이 늦어도 뼈대는 바로 보인다 — 첫 자리(firstFrameDone)가 준비되면 함께 공개한다.
 markContentReady();
 // 안전장치: 어떤 까닭으로 첫 궤도 자리가 끝내 안 들어와도 1.5초 뒤에는 글귀와 카드를 보인다(빈 첫 화면 방지).
 const revealSafety=setTimeout(()=>{firstFrameDone=true;contentReady=true;tryReveal();},1500);
 track(()=>clearTimeout(revealSafety));
 for(const img of frontImgs){img.addEventListener('load',checkFrontImages,{signal});img.addEventListener('error',checkFrontImages,{signal});}
 checkFrontImages();
 const animRunning=()=>layoutMode!=='ribbon'&&imagesReady&&spritesReady&&!paused&&!reduced&&!dialog.open&&!document.hidden;
 const floatDelay=cards.map((c,i)=>i*370);
 // 멈춤(동작 줄이기·보기 메뉴)·팝업·숨은 탭이면 애니메이션만 세운다. 멈출 때는 떠 있음 위상을 첫 자리(0·18px)로
 // 되돌려, 예전에 elapsed 가 0 에 얼어 있던 화면과 같은 자리를 보여 준다.
 // #1086 3차 완결: 진행률은 누적 dt가 아니라 전역 시작 시각 하나에서 계산한다.
 // 프레임이 느려도 위치는 실제 경과 시간을 따라가고, 멈춘 시간은 pausedTotal로 보정한다.
 let orbitRaf=0,orbitStart=performance.now(),pausedTotal=0,pausedAt=orbitStart,lastWriteAt=orbitStart;
 const orbitPause=()=>{if(!pausedAt)pausedAt=performance.now();};
 const orbitResume=()=>{if(pausedAt){pausedTotal+=performance.now()-pausedAt;pausedAt=0;}};
 const syncMotion=()=>{if(layoutMode==='ribbon'){syncRibbonMotion();return;}const rate=animRunning()?1:0;
  for(const a of orbitAnims)if(a)a.playbackRate=rate;
  floatAnims.forEach((a,i)=>{if(!a)return;a.playbackRate=rate;if(!rate){const d=a.effect.getTiming().duration;a.currentTime=floatDelay[i]%d;}});
  if(rate){orbitResume();startOrbitLoop();}else{orbitPause();stopOrbitLoop();orbitWrite(performance.now());}};
 // 떠 있음: 사인 한 주기를 네 점으로 나눈 표본. 카드마다 위상을 어긋내 한 덩어리로 흔들리지 않게 한다(#535).
 const floatKeyframes=()=>{const ax=11,ay=18,out=[];for(let k=0;k<=4;k++){const ph=k/4*TWO_PI;out.push({offset:k/4,translate:`${(Math.sin(ph)*ax).toFixed(2)}px ${(Math.cos(ph)*ay).toFixed(2)}px`,easing:'cubic-bezier(.37,0,.63,1)'});}return out;};
 // 궤도 키프레임: 아래 drawOnly 에서 카드 한 장에 하던 계산을 그대로 표본마다 되풀이해 굽는다.
 // 밀어내기(#429/#457/#491)도 표본마다 계산하므로, 애니메이션만 돌아도 가운데 안전 구역을 침범하지 않는다.
 const orbitKF=[];
 const orbitKeyframes=(i,w,h,warm)=>{if(orbitKF[i])return orbitKF[i];
  const c=cards[i],narrow=w<=650,compact=h<=500,cfg=orbitRings(w,h)[c.ring],fit=Math.min(1,w/780,h/850)*(narrow?.5:1)*(compact?.72:1),out=[];
  // #593: 판정 사각형을 떠 있음 폭만큼(+24·+40) 부풀려 잡으므로, 목표 구역도 그만큼 넓혀 잡는다 —
  // 부푼 만큼만 밀면 실제 카드가 그 차이만큼 안쪽(가운데 구역)에 서서 미리보기 검사에 걸린다(실측 20px).
  const padX=narrow?30:16,padY=narrow?30:20;
  const zs=safeZone?{l:safeZone.l-padX,t:safeZone.t-padY,r:safeZone.r+padX,b:safeZone.b+padY}:null;
  // 굽는 동안 깊이는 건드리지 않는다. 숨은 표본에는 직전 표본 자리를 쓰고, 마지막에 카드 숨김을 복원한다.
  let last=null,preferSide=null;
  const bake=(k)=>{const th=c.baseAngle+k/ORBIT_STEPS*TWO_PI+c.phaseOffset;let x=Math.cos(th)*cfg.rx,y=Math.sin(th)*cfg.ry+cfg.band,z=Math.sin(th+1.1+c.phaseOffset*4)*cfg.zAmp+cfg.zBase+c.zOffset;
   if(w<=650&&((!demo&&cards.length<=8)||(demo&&loggedIn===true)))return null; // 261117 대표 결정: 좁은 화면 소수 카드(≤8)는 궤도 카드를 숨긴다 — 표본 없음=noFit. 로그인 예시(mix-empty 포함)도 390에서 숨긴다(#780 후속)
   if(!demo&&cards.length<=8){const angle=i*TWO_PI/cards.length+k/ORBIT_STEPS*TWO_PI;x=Math.cos(angle)*Math.min(w*.34,420);y=Math.sin(angle)*Math.min(h*.3,250)+(i%2===0?80:-80);z=0;}
   const sc=Math.max(.18,Math.min(narrow?1.1:1.82,1050/(1050-z)));
   const next=placeCard(elements[i],c,i,th,x,y,z,sc,w,h,fit,narrow,zs,warm,preferSide||last?.side,true);
   const at=next||last;
   if(!at)return null;last=at;at.k=k;at.th=th;return at;};
  const samples=[];
  const bakeSweep=()=>{last=null;const sides={t:0,b:0};samples.length=0;
   for(let k=0;k<ORBIT_STEPS;k++){const at=bake(k);if(at){samples.push(at);if(at.side)sides[at.side]++;}}
   return sides.b>=sides.t?'b':'t';};
  // #949: 좁은 화면은 한 바퀴의 밀어내기 쪽(위/아래)을 많이 앉는 쪽으로 통일해 다시 굽는다 —
  // 표본마다 '가까운 쪽'으로 밀면 한 바퀴 경계에서 위·아래가 갈리고(실측 390 card 7: k0 위, k1 아래),
  // 부드럽게 나누는 pass 가 그 틈을 평균 내며 카드를 가운데로 끌어 들였다(CI 390 침범의 원인).
  const firstSide=bakeSweep();
  if(w<=650){preferSide=firstSide;bakeSweep();}
  // #593: 표본 사이는 브라우저가 직선으로 잇는다. 이웃 두 표본은 각각 구역 밖이어도 그 사이 직선이 가운데
  // 구역을 스칠 수 있다(미리보기 검사에서 1장 침범으로 잡혔다). 판정 사각형을 선형 보간해 보고 걸리는
  // 구간은 가운데를 다시 굽는다 — 두 번 접으면 최대 1/4 표본 간격까지 촘촘해진다.
  const lerpBox=(a,b,t)=>({l:a.judge.l+(b.judge.l-a.judge.l)*t,t:a.judge.t+(b.judge.t-a.judge.t)*t,r:a.judge.r+(b.judge.r-a.judge.r)*t,b:a.judge.b+(b.judge.b-a.judge.b)*t});
  const hits=(a,b)=>{if(!a.judge||!b.judge||b.k-a.k<.2)return false;
   for(const t of [.25,.5,.75]){const x=lerpBox(a,b,t);if(x.l<zs.r&&x.r>zs.l&&x.t<zs.b&&x.b>zs.t)return true;}return false;};
  for(let pass=0;pass<2;pass++){
   const next=[];let added=0;
   for(let n=0;n<samples.length;n++){next.push(samples[n]);
    const a=samples[n],b=samples[n+1];if(!b||!hits(a,b))continue;
    const at=bake((a.k+b.k)/2);if(at&&at.judge){at.side=a.side;next.push(at);added++;}
   }
   samples.length=0;for(const at of next)samples.push(at);
   if(!added)break;
  }
   // #942: 안전 구역 밀어내기가 표본 사이에서 켜질 때 자리가 10~24px 튄다 — 이웃 표본과 부드럽게 나눠 쓴다.
   for(let pass=0;pass<1;pass++){
    const smooth=samples.map((at,i)=>{const a=samples[(i-1+samples.length)%samples.length],b=samples[(i+1)%samples.length];
     return {...at,px:(a.px+2*at.px+b.px)/4,py:(a.py+2*at.py+b.py)/4,scale:(a.scale+2*at.scale+b.scale)/4};});
    samples.splice(0,samples.length,...smooth);
   }
    for(const at of samples){
     const k=at.k,th=at.th;
   // 떠 있음은 .lt-lift 가 따로 맡는다 — 여기서는 궤도 자리만 굽는다.
   // #593: transform 만 굽는다. filter·z-index 를 키프레임에 넣으면 브라우저가 애니메이션을 컴포지터에 넘기지 못하고
   // 매 프레임 스타일 재계산을 다시 한다(실측 120→418ms/s). 깊이 밝기와 순서는 배치(layout) 때 한 번만 쓴다.
   // 사선 잘림 방지: .world가 flat이라 카드가 각자 perspective를 직접 쓴다(공유 3D 공간에서 카드 평면끼리 관통하지 않게).
   out.push({offset:k/ORBIT_STEPS,transform:`perspective(1200px) translate3d(${at.px.toFixed(2)}px,${at.py.toFixed(2)}px,0) scale(${at.scale.toFixed(4)}) rotateX(${(c.tiltX+Math.sin(th)*9).toFixed(2)}deg) rotateY(${(c.tiltY+Math.cos(th)*18).toFixed(2)}deg) rotateZ(${(c.tiltZ+Math.sin(th*.6)*7).toFixed(2)}deg)`});
  }
  // #593: 48 표본이 모두 판정에서 숨겨졌다면(좁은 화면에서 띠에 못 들어가는 큰 카드) 그 카드는 이 폭에서
  // 보여 줄 자리가 없다. 예전 코드는 그런 위상마다 숨겼으므로, 여기서도 숨긴 채로 둔다(가운데 제목을 가로지르지 않게).
  noFit[i]=!out.length;
  // 첫·마지막 표본이 빠졌으면 0·1 로 늘여 붙인다 — 0 이 없으면 애니메이션 시작 구간에서 변형이 적용되지 않아
  // 카드가 제자리(화면 가운데)에 남는다.
  if(out.length){out[0].offset=0;out[out.length-1].offset=1;}
  orbitKF[i]=out;
  // 261117 대표 결정: 표본이 하나도 없으면(noFit — 좁은 화면 소수 카드 궤도 숨김 포함) 굽는 동안의 숨김을 되돌리지 않는다.
  const el0=elements[i];
  if(el0&&el0.classList.contains('off')&&i<cardCapFor(w,layoutBox?.h||h)&&!noFit[i])el0.classList.remove('off');
  return out;};
 // 좁은 화면 반지름 표가 다르므로 폭 대역이 바뀔 때만 궤도 애니메이션을 다시 건다(창 크기가 바뀔 때 몇 번).
 let orbitBand=null,orbitBox=null,bakeGeneration=0,bakedGeneration=0;
 // 이 폭에서 보여 줄 자리가 없는 카드(모든 표본이 안전 구역 판정에서 숨겨짐) — 배치 때 숨긴다.
 const noFit=[];
  // #1086 3차: lt-orbit CSS 애니메이션을 없애고 JS 한 곳에서 transform만 적는다.
  // 궤도 식·표본·보간은 orbitKeyframes가 만든 값을 그대로 쓰므로 모양·속도·시작 위치는 동일하다.
  // #1086: 깊이와 채도가 달라질 때만 그림을 한 번 칠한 뒤, 움직이는 동안 완성된 그림을 쓴다.
  const paintOrbitTexture=el=>{
   if(!el||el.classList.contains('off')||!el.__depth)return;
   const [fv,bv]=el.__depth,surface=el.querySelector('.surface'),img=surface?.querySelector('img');
   const depthFilter='brightness('+fv+') blur('+bv+'px)';
   if(el.__appliedDepth!==depthFilter){el.__appliedDepth=depthFilter;el.style.setProperty('--lt-orbit-depth',depthFilter);}
   if(!img||!img.complete||!img.naturalWidth||!img.naturalHeight||el.classList.contains('video')&&img.referrerPolicy==='no-referrer')return;
   const key=[img.currentSrc,depthFilter,img.naturalWidth,img.naturalHeight,img.offsetWidth,img.offsetHeight].join('|');
   if(el.__textureKey===key)return;orbitEvent("texture-start");
   const canvas=surface.querySelector('.lt-orbit-texture')||document.createElement('canvas');
   canvas.className='lt-orbit-texture';canvas.setAttribute('aria-hidden','true');
   const w=img.naturalWidth,h=img.naturalHeight,cssScale=(el.classList.contains('fitContain')?Math.min:Math.max)(img.offsetWidth/w,img.offsetHeight/h)||1;
   canvas.width=w;canvas.height=h;
   try{
    const ctx=canvas.getContext('2d');if(!ctx)return;
    ctx.filter='saturate(.66) brightness(.86) brightness('+fv+') blur('+(Number(bv)/cssScale)+'px)';
    ctx.drawImage(img,0,0,w,h);
   }catch{surface.classList.remove('lt-textured');canvas.remove();return;}
   if(!canvas.isConnected)surface.append(canvas);
   surface.classList.add('lt-textured');el.__textureKey=key;orbitEvent("texture-end");
  };
  for(const el of elements){const img=el.querySelector('.surface img');if(img)img.addEventListener('load',()=>{paintOrbitTexture(el);if(spritesReady)void rebuildSprites(true);},{signal});}
  const orbitFrames=cards.map(()=>null);
 const sprites=cards.map(()=>null),poses=cards.map(()=>null);
 const floatOffset=(i,elapsed,out={x:0,y:0})=>{const duration=Math.round(1000*(11+(i%4)*1.7)),pos=((elapsed+floatDelay[i])%duration+duration)%duration/duration*4,k=Math.floor(pos),f=pos-k;let l=0,r=1;for(let n=0;n<9;n++){const t=(l+r)/2,u=1-t,x=3*u*u*t*.37+3*u*t*t*.63+t*t*t;if(x<f)l=t;else r=t;}const t=(l+r)/2,e=t*t*(3-2*t),a=k*Math.PI/2,b=(k+1)*Math.PI/2;out.x=11*(Math.sin(a)+(Math.sin(b)-Math.sin(a))*e);out.y=18*(Math.cos(a)+(Math.cos(b)-Math.cos(a))*e);return out;};let spriteOrder=[],spriteKey='',spriteEpoch=0,building=false,rebuildPending=false,hoverIndex=-1,focusIndex=-1,lastPoseAt=0;
 const orderZ=new Int32Array(elements.length);
 // 부모는 flat이고, 배치가 쓰는 카드 z-index와 가리킴·초점의 CSS 3000 우선순위가 전부다.
 const syncPaintOrder=()=>{const busy=host.hasAttribute('data-lt-busy');for(const i of spriteOrder)orderZ[i]=!busy&&(i===hoverIndex||i===focusIndex)?3000:Number(elements[i].style.zIndex)||0;sortPaintOrder(spriteOrder,orderZ);};
 const orbitEvent=name=>{if(globalThis.__LT_ORBIT_PROFILE__)performance.mark('orbit:event:'+name);};
 const releaseSprites=()=>{for(const x of sprites)x?.image.close();};track(releaseSprites);
 track(()=>renderer?.dispose());
 glCanvas.addEventListener('webglcontextlost',e=>{e.preventDefault();renderer=null;activateCanvas(fallbackCanvas);if(layoutBox){fallbackCanvas.width=Math.ceil(layoutBox.w*(devicePixelRatio||1));fallbackCanvas.height=Math.ceil(layoutBox.h*(devicePixelRatio||1));}if(spritesReady)drawCanvas(performance.now());},{signal});
 glCanvas.addEventListener('webglcontextrestored',async()=>{if(signal.aborted)return;try{
  const next=createOrbitGL(glCanvas);if(!next)return;
  const epoch=spriteEpoch,entries=sprites.map((sp,i)=>[i,sp]);
  if(!await next.prepare(entries,signal,{...layoutBox,dpr:devicePixelRatio||1,theme:host.getAttribute("data-lt-theme")})||epoch!==spriteEpoch||signal.aborted){next.dispose();return;}
  renderer=next;glCanvas.width=fallbackCanvas.width;glCanvas.height=fallbackCanvas.height;activateCanvas(glCanvas);if(spritesReady)drawCanvas(performance.now());
 }catch{}},{signal});
 const rebuildSprites=async(force=false)=>{
  if(layoutMode==='ribbon')return;
  if(!imagesReady||!layoutBox||!canvasCtx||signal.aborted||bakedGeneration!==bakeGeneration)return;if(building){rebuildPending=true;return;}
  const {w,h}=layoutBox,dpr=devicePixelRatio||1,key=[w,h,dpr,host.getAttribute('data-lt-theme'),orbitBox].join('|');
  if(!force&&spriteKey===key)return;building=true;orbitEvent("bitmap-start");const epoch=++spriteEpoch,generation=bakeGeneration;
  const active=elements.map((el,i)=>!el.classList.contains('off')&&orbitFrames[i]?.length?i:-1).filter(i=>i>=0);
  if(!active.length){building=false;return;}
  try{
   const next=[];for(const i of active){if(spritesReady)await new Promise(resolve=>requestIdleCallback(resolve));if(signal.aborted)break;next.push([i,await paintCardBitmap(elements[i],dpr,false,floatOffset(i,0))]);}
   if(signal.aborted||epoch!==spriteEpoch||generation!==bakeGeneration){for(const [,x] of next)x?.image.close();return;}
   const currentRenderer=renderer;if(currentRenderer&&!await currentRenderer.prepare(next,signal,{w,h,dpr,theme:host.getAttribute("data-lt-theme")})&&renderer===currentRenderer){renderer.dispose();renderer=null;activateCanvas(fallbackCanvas);}
   if(signal.aborted||epoch!==spriteEpoch||generation!==bakeGeneration){for(const [,x] of next)x?.image.close();return;}
   orbitEvent("card-swap");releaseSprites();sprites.fill(null);for(const [i,x] of next)sprites[i]=x;
   spriteOrder=active.filter(i=>sprites[i]);syncPaintOrder();
   for(const board of [fallbackCanvas,glCanvas]){board.width=Math.ceil(w*dpr);board.height=Math.ceil(h*dpr);}spriteKey=key;
   spritesReady=true;for(const a of floatAnims)a?.cancel();floatAnims.fill(null);world.classList.add('lt-canvas');activateCanvas(renderer?glCanvas:fallbackCanvas);
   for(const el of elements){el.removeAttribute('aria-hidden');el.setAttribute('role','presentation');}
   syncMotion();drawCanvas(performance.now());if(revealed)activateCardHint();schedule();
  }finally{orbitEvent("bitmap-end");building=false;if(rebuildPending&&!signal.aborted){rebuildPending=false;void rebuildSprites(true);}}
 };
 const queueHintSpriteRefresh=()=>{
  if(layoutMode==='ribbon'||!spritesReady||hintSpritePending||signal.aborted)return;
  hintSpritePending=true;requestIdleCallback(async()=>{
   try{
    const next=await paintCardBitmap(elements[hintCardIndex],devicePixelRatio||1,false,floatOffset(hintCardIndex,0));
    if(signal.aborted||!next){next?.image.close();return;}
    if(renderer&&!renderer.update(hintCardIndex,next)){next.image.close();return;}
    const previous=sprites[hintCardIndex];sprites[hintCardIndex]=next;previous?.image.close();drawCanvas(performance.now());
   }finally{hintSpritePending=false;}
  },{timeout:500});
 };
 const spriteFallback=new MutationObserver(records=>{
  if((spritesReady||building)&&records.some(record=>record.target.matches?.('.surface')&&
    [...record.addedNodes].some(node=>node.classList?.contains('lt-video-thumb-fallback'))))void rebuildSprites(true);
 });
 spriteFallback.observe(world,{childList:true,subtree:true});track(()=>spriteFallback.disconnect());
 const spriteTheme=new MutationObserver(()=>{void rebuildSprites(true);});spriteTheme.observe(host,{attributes:true,attributeFilter:['data-lt-theme']});track(()=>spriteTheme.disconnect());
  const startOrbit=(i,w,h,warm)=>{const el=elements[i];if(!el)return;orbitAnims[i]?.cancel();orbitAnims[i]=null;
   orbitFrames[i]=orbitKeyframes(i,w,h,warm).map(f=>({...f,values:(f.transform.match(NUM)||[]).map(Number),parts:f.transform.split(NUM)}));paintOrbitTexture(el);};
   // #1086: 숫자 토큰 앞이 ( / , / 공백 일 때만 보간한다 — translate3d의 '3'을 숫자로 읽어
   // 'translate3.00d'로 망가뜨리는 것을 막는다. perspective(1200px)는 첫 값으로 고정.
   const NUM=/(?<=[(, ])-?[\d.]+/g;
   const lerpTransform=(a,b,t)=>{let result=a.parts[0];for(let k=0;k<a.values.length;k++){const v=a.values[k]+(b.values[k]-a.values[k])*t;result+=(k===0?String(a.values[0]):v.toFixed(2))+a.parts[k+1];}return result;};
  const orbitTransform=(frames,t)=>{if(!frames||!frames.length)return null;
   if(t<=frames[0].offset)return frames[0].transform;
   for(let j=1;j<frames.length;j++){const b=frames[j];if(t<=b.offset){const a=frames[j-1],span=b.offset-a.offset||1;
    return lerpTransform(a,b,(t-a.offset)/span);}}
   return frames[frames.length-1].transform;};
 const startFloat=(i)=>{if(spritesReady||layoutMode==='ribbon')return;const lift=elements[i]?.querySelector('.lt-lift');if(!lift)return;
  floatAnims[i]=lift.animate(floatKeyframes(),{duration:Math.round(1000*(11+(i%4)*1.7)),iterations:Infinity,id:'lt-float',delay:-floatDelay[i]});
  floatAnims[i].playbackRate=animRunning()?1:0;};
 // 애니메이션의 현재 시각을 phase 에 맞춘다(끌고 난 뒤 이어지는 자리가 튀지 않게).
  const syncOrbitTime=()=>{}; // #1086 3차: WAAPI 제거로 할 일 없음(끌기 복귀 시 자리는 JS 루프가 이어감).
  const valuesAt=(frames,t,out)=>{if(t<=frames[0].offset)return frames[0].values;for(let j=1;j<frames.length;j++){const b=frames[j];if(t<=b.offset){const a=frames[j-1],f=(t-a.offset)/(b.offset-a.offset||1);for(let k=0;k<a.values.length;k++)out[k]=k===0?a.values[0]:Math.round((a.values[k]+(b.values[k]-a.values[k])*f)*100)/100;return out;}}return frames[frames.length-1].values;};
 const fractionAt=(i,now)=>{const cfg=orbitRings(layoutBox?.w||0,layoutBox?.h||0)[cards[i].ring];const elapsed=now-orbitStart-pausedTotal-(pausedAt?now-pausedAt:0);return ((elapsed/Math.round(ORBIT_MS/cfg.speed)+phase)%1+1)%1;};
 const valuePool=elements.map(()=>new Float64Array(8)),floatPool=elements.map(()=>({x:0,y:0})),posePool=elements.map(()=>({a:0,b:0,c:0,d:0,x:0,y:0,box:{l:0,t:0,r:0,b:0}})),screenBox={l:0,t:0,r:0,b:0};
 let zoneIdle=0,testSeek=null,testFloatActive=false,testFloatPaused=false;
 const scheduleBottomZones=()=>{if(zoneIdle)return;zoneIdle=requestIdleCallback(()=>{zoneIdle=0;if(!signal.aborted)measureBottomZones();},{timeout:500});};
 track(()=>{if(zoneIdle)cancelIdleCallback(zoneIdle);});
 const drawCanvas=(now,seek=null)=>{if(layoutMode==='ribbon'||!spritesReady||!layoutBox)return;lastPoseAt=now;seek=seek??testSeek;
  const {w,h}=layoutBox,ratio=devicePixelRatio||1,elapsed=now-orbitStart-pausedTotal-(pausedAt?now-pausedAt:0);
  if(renderer)renderer.begin();else{canvasCtx.setTransform(1,0,0,1,0,0);canvasCtx.clearRect(0,0,canvas.width,canvas.height);}
  const zone=safeZone,ox=appBox?.left||0,oy=appBox?.top||0;
  if(now-bottomZonesAt>500){scheduleBottomZones();bottomZonesAt=now;}
  syncPaintOrder();
  for(const i of spriteOrder){const el=elements[i],sprite=sprites[i],frames=orbitFrames[i];if(!sprite||!frames?.length||el.classList.contains('off'))continue;
   const values=jsMode&&el.__dragTf?(el.__dragTf.match(NUM)||[]).map(Number):valuesAt(frames,seek??fractionAt(i,now),valuePool[i]);
   const fp=floatOffset(i,testFloatPaused||(seek!==null&&!testFloatActive)||!animRunning()?0:elapsed,floatPool[i]);
   const pose=cardPose(values,w,h,sprite.w,sprite.h,fp.x-sprite.offset.x,fp.y-sprite.offset.y,posePool[i]);
   poses[i]=pose;const box=pose.box;
   // #1382: DOM 상자 갱신을 줄인다 — 초점 카드는 매 프레임, 나머지는 250ms마다 한 번.
   // 그림과 누름 판정(hitProjective)은 매 프레임 그대로다.
   if(i===focusIndex||now-(el.__domSyncAt||0)>=250){syncDomPose(i);el.__domSyncAt=now;}
   const gx=(Math.abs(pose.a)*sprite.guardW+Math.abs(pose.c)*sprite.guardH)/2,gy=(Math.abs(pose.b)*sprite.guardW+Math.abs(pose.d)*sprite.guardH)/2;
   screenBox.l=pose.x-gx;screenBox.r=pose.x+gx;screenBox.t=pose.y-gy;screenBox.b=pose.y+gy;
   const centerHit=zone&&zoneOverlapArea(zone,screenBox)>1;
   screenBox.l+=ox;screenBox.t+=oy;screenBox.r+=ox;screenBox.b+=oy;
   let bottomHit=false;if(demo||cards[i]?.example)for(const z of bottomZones)if(zoneOverlapArea(z,screenBox)>1){bottomHit=true;break;}
   const under=bottomHit&&w<=650&&!centerHit,clash=!!(centerHit||(bottomHit&&w>650));pose.hidden=!!(under||clash);
   if(el.classList.contains('clash')!==clash)el.classList.toggle('clash',clash);
   if(el.classList.contains('lt-under-link')!==under)el.classList.toggle('lt-under-link',under);
   const padX=(Math.abs(pose.a)+Math.abs(pose.c))*sprite.pad,padY=(Math.abs(pose.b)+Math.abs(pose.d))*sprite.pad;if(pose.hidden||box.r+padX<0||box.l-padX>w||box.b+padY<0||box.t-padY>h)continue;
   const pulse=i===hintCardIndex?cardHintPulse(now):0;
   if(renderer){renderer.draw(i,sprite,pose,w,h,i===focusIndex||i===hoverIndex,pulse);continue;}
   const {a,b,c,d,x,y}=pose;canvasCtx.setTransform(a*ratio,b*ratio,c*ratio,d*ratio,x*ratio,y*ratio);
   canvasCtx.drawImage(sprite.image,sprite.drawX,sprite.drawY,sprite.drawW,sprite.drawH);
   if(i===focusIndex||i===hoverIndex||pulse>0){canvasCtx.strokeStyle='#ffe6a6';canvasCtx.lineWidth=2;canvasCtx.globalAlpha=pulse>0?pulse:1;canvasCtx.beginPath();canvasCtx.roundRect(-sprite.w/2,-sprite.h/2,sprite.w,sprite.h,12);canvasCtx.stroke();canvasCtx.globalAlpha=1;}
  }
 };
 const cardHintPulse=(now)=>{
  if(!hintVisible||hintDismissed||reduced||paused)return 0;
  const elapsed=(now-hintStartedAt)/1200;if(elapsed<0||elapsed>=2)return 0;
  return .2+.6*(1-Math.cos(elapsed*Math.PI*2))/2;
 };

 // #1382: 캔버스 경로에서는 .lt-lift 의 WAAPI 부유가 끊기므로(697행) 그림에 쓰인 포즈 행렬을
 // 같은 시각에 DOM 상자에도 쓴다. 부유 오프셋은 회전·배율 안쪽에서 적용돼야 하므로 translate에 더하지 않는다.
 const syncDomPose=(i,t=null)=>{const el=elements[i],f=orbitFrames[i];if(!el||!f?.length)return;
  if(spritesReady&&poses[i]&&!el.__dragTf){const p=poses[i];
   const cx=(p.box.l+p.box.r)/2,cy=(p.box.t+p.box.b)/2;
   const tf=`matrix(${p.a.toFixed(4)},${p.b.toFixed(4)},${p.c.toFixed(4)},${p.d.toFixed(4)},${(cx-p.ox).toFixed(2)},${(cy-p.oy).toFixed(2)})`;
   if(el.__orbitTf!==tf){el.__orbitTf=tf;el.style.transform=tf;}return;}
  const tf=orbitTransform(f,t??testSeek??fractionAt(i,lastPoseAt||performance.now()));
  if(tf&&el.__orbitTf!==tf){el.__orbitTf=tf;el.style.transform=tf;}};
 const orbitWrite=(now)=>{lastWriteAt=now;if(layoutMode==='ribbon'){if(!firstFrameDone){firstFrameDone=true;tryReveal();}return;}if(spritesReady){if(!firstFrameDone){firstFrameDone=true;tryReveal();}drawCanvas(now);return;}for(let i=0;i<elements.length;i++){
   const frames=orbitFrames[i],el=elements[i];if(!frames||!frames.length||!el||el.classList.contains('off'))continue;
   const cfg=orbitRings(layoutBox?.w||0,layoutBox?.h||0)[cards[i].ring];
   const elapsed=now-orbitStart-pausedTotal-(pausedAt?now-pausedAt:0);
   const t=((elapsed/Math.round(ORBIT_MS/cfg.speed))+phase)%1;
   const tf=orbitTransform(frames,t);
   if(tf&&el.__orbitTf!==tf){el.__orbitTf=tf;el.style.transform=tf;}
  }
  if(!firstFrameDone){
   const visible=elements.filter(el=>!el.classList.contains('off'));
   if(!visible.length||visible.every(el=>el.__orbitTf)){firstFrameDone=true;tryReveal();}
  }
 };
 const ribbonPoses=()=>elements.map((el,i)=>{
  if(el.classList.contains('off'))return null;
  const origin=app.getBoundingClientRect(),r=el.getBoundingClientRect(),box={l:r.left-origin.left,t:r.top-origin.top,r:r.right-origin.left,b:r.bottom-origin.top};
  return {x:(box.l+box.r)/2,y:(box.t+box.b)/2,box,hidden:box.r<0||box.l>origin.width||box.b<0||box.t>origin.height,ribbon:true,index:i};
 });
 const syncRibbonMotion=()=>{const rate=motionRunning()&&ribbonSeek===null?1:0;for(const a of ribbonAnims)if(a){a.playbackRate=rate;if(rate)a.play();else a.pause();}};
 const setLayoutMode=(next,w,h)=>{
  if(next===layoutMode&&next!=='ribbon')return;
  if(next!==layoutMode&&!hintDismissed){hintCardIndex=-1;hintVisible=false;clearTimeout(hintTimer);world.classList.remove('lt-hint-ready');}
  for(const a of ribbonAnims)a?.cancel();ribbonAnims=[];ribbonSeek=null;ribbonNone=false;world.classList.remove('lt-ribbon','lt-ribbon-none');
  for(const a of floatAnims)a?.cancel();floatAnims.fill(null);
  for(const el of elements){el.style.removeProperty('transform');el.style.removeProperty('z-index');el.style.removeProperty('--lt-orbit-depth');delete el.__orbitTf;delete el.__domSyncAt;el.classList.remove('clash','lt-under-link');const surface=el.querySelector('.surface');surface?.classList.remove('lt-textured');surface?.querySelector('.lt-orbit-texture')?.remove();}
  layoutMode=next;host.dataset.ltLayout=next;
  if(next==='ribbon'){
   stopOrbitLoop();world.classList.remove('lt-canvas');world.classList.add('lt-ribbon');const duration=96000;if(!hintDismissed)selectCardHint(0);
   // #1939 8: 띠 자리를 먼저 모두 잰다. 가운데 덩어리가 위쪽까지 올라와(세로 영상 최근 카드, 짧은 휴대폰 화면) 자리가 없으면
   // 예전에는 배율 바닥(.01)이 폭 1~2px 점 줄을 만들었다. 한 장이라도 RIBBON_MIN_SCALE 밑이면 점으로 줄이지 않고 띠를 통째로 감춘다.
   const plans=elements.slice(0,8).map((el,i)=>{
    el.classList.remove('off');const tilt=-5+(i%4)*3,baseH=el.offsetHeight||172,baseW=el.offsetWidth||132;
    const preferredY=48+(i%2)*8,limit=(safeZone?.t??150)+20,angle=tilt*Math.PI/180,extent=baseH*Math.cos(angle)+Math.max(0,baseW*Math.sin(angle));
    const preferredScale=Math.max(.32,Math.min(i===0?.68:.56+(i%3)*.04,((safeZone?.t??150)-12-preferredY-8)/baseH));
    const y=Math.max(8,Math.min(preferredY,limit-extent*preferredScale));
    return {el,i,tilt,baseW,y,preferredScale,room:(limit-y)/extent};
   });
   ribbonNone=plans.some(p=>Math.min(p.preferredScale,p.room)<RIBBON_MIN_SCALE);
   world.classList.toggle('lt-ribbon-none',ribbonNone);
   if(!ribbonNone)plans.forEach(({el,i,tilt,baseW,y,preferredScale,room})=>{
    const scale=Math.min(preferredScale,room),from=-baseW*scale-20,to=w+20,slot=(i===0?4:i<=4?i+4:i-4)/8;
    const anim=el.animate([{transform:`translate3d(${from}px,${y}px,0) scale(${scale}) rotate(${tilt}deg)`},{transform:`translate3d(${to}px,${y}px,0) scale(${scale}) rotate(${tilt}deg)`}],{duration,iterations:Infinity,easing:'linear',delay:-slot*duration});
    el.__ribbonDuration=duration;el.style.zIndex=String(20-i);ribbonAnims[i]=anim;
   });
   elements.slice(8).forEach(el=>el.classList.add('off'));syncRibbonMotion();if(revealed)activateCardHint();
  }else{
   if(spritesReady)world.classList.add('lt-canvas');orbitKF.fill(null);orbitBox=null;noFit.length=0;
  }
 };
 const selectFrontCardHint=(w,h)=>{
  if(hintDismissed||hintCardIndex>=0)return;
  let best=-1,bestScale=-1;
  for(let i=0;i<Math.min(cardCapFor(w,h),elements.length);i++){
   const el=elements[i],frames=orbitFrames[i],base=cardSizes[i];if(el.classList.contains('off')||!frames?.length||!base)continue;
   const values=valuesAt(frames,phase,valuePool[i]),pose=cardPose(values,w,h,base.w,base.h,0,0,posePool[i]),box=pose.box;
   if(box.l<8||box.t<8||box.r>w-8||box.b>h-8||(safeZone&&zoneOverlapArea(safeZone,box)>1))continue;
   if(values[4]>bestScale){best=i;bestScale=values[4];}
  }
  selectCardHint(best);
 };
  // #1086: 궤도 경로 검사용 — 지정 진행률로 카드를 그린다(실제 루프와 같은 orbitWrite 경로).
  globalThis.__LT_ORBIT_TEST__={
   lastWriteAt(){return lastWriteAt;},hintIndex(){return hintCardIndex;},ribbonTime(){return ribbonAnims[0]?.currentTime||0;},ribbonAdvanced(initial){return (ribbonAnims[0]?.currentTime||0)-initial;},
   progress(now){if(layoutMode==='ribbon')return ((ribbonAnims[0]?.currentTime||0)/(elements[0]?.__ribbonDuration||96000)%1+1)%1;const cfg=orbitRings(layoutBox?.w||0,layoutBox?.h||0)[cards[0].ring];const elapsed=now-orbitStart-pausedTotal-(pausedAt?now-pausedAt:0);return ((elapsed/Math.round(ORBIT_MS/cfg.speed))+phase)%1;},
   period(){if(layoutMode==='ribbon')return elements[0]?.__ribbonDuration||96000;const cfg=orbitRings(layoutBox?.w||0,layoutBox?.h||0)[cards[0].ring];return Math.round(ORBIT_MS/cfg.speed);},
   hold(on){if(layoutMode==='ribbon'){if(on)ribbonAnims.forEach(a=>a?.pause());else{ribbonSeek=null;syncRibbonMotion();}return;}if(on){orbitPause();stopOrbitLoop();const now=performance.now();for(let i=0;i<elements.length;i++)if(elements[i]&&!elements[i].classList.contains('off')){syncDomPose(i);elements[i].__domSyncAt=now;}}else{testSeek=null;orbitResume();startOrbitLoop();}},
   seek(t){if(layoutMode==='ribbon'){ribbonSeek=t;ribbonAnims.forEach(a=>{if(a){a.pause();a.currentTime=t*(elements[0]?.__ribbonDuration||96000);}});return true;}testSeek=t;for(let i=0;i<elements.length;i++){
    const frames=orbitFrames[i],el=elements[i];if(!frames||!frames.length||!el)continue;
    if(el.__seekSaved===undefined)el.__seekSaved=el.style.transform;
    const tf=orbitTransform(frames,t);if(tf){el.style.transform=tf;}}
    if(spritesReady)drawCanvas(performance.now(),t);return true;},
   restore(){if(layoutMode==='ribbon'){ribbonSeek=null;syncRibbonMotion();return;}testSeek=null;for(const el of elements){if(el.__seekSaved!==undefined){el.style.transform=el.__seekSaved;el.__orbitTf=el.__seekSaved;delete el.__seekSaved;}}if(spritesReady)drawCanvas(performance.now());},
   freezeOrbit(t){testSeek=t;testFloatActive=true;},pauseFloat(){testFloatPaused=true;},syncDomPoses(){if(layoutMode!=='ribbon')for(let i=0;i<elements.length;i++)syncDomPose(i);},
   canvasReady(){return layoutMode==='ribbon'||spritesReady;},canvasSettled(){return layoutMode==='ribbon'?!layoutPending:spritesReady&&!building&&!rebuildPending&&!layoutPending&&!safeZoneDirty&&!zoneIdle&&bakedGeneration===bakeGeneration&&layoutBox?.w===app.clientWidth&&layoutBox?.h===app.clientHeight;},renderer(){return layoutMode==='ribbon'?'ribbon':renderer?'webgl':'2d';},paintOrder(){return layoutMode==='ribbon'?[7,6,5,4,3,2,1,0]:spriteOrder.slice();},blurStages(){return sprites.map((sp,i)=>sp?{i,css:sp.cssBlur,baked:sp.bakedBlur}:null);},poses(){return layoutMode==='ribbon'?ribbonPoses():poses.map(p=>p?{...p,box:{...p.box}}:null);},rasterStats(){return sprites.map(sp=>sp?{alpha:sp.alpha,brightness:sp.brightness,blur:sp.cssBlur,bakedBlur:sp.bakedBlur,borderColor:sp.borderColor,borderWidth:sp.borderWidth,rimColor:sp.rimColor,rimWidth:sp.rimWidth,shadowRaster:sp.shadowRaster,baseAlpha:sp.baseAlpha,guardW:sp.guardW,guardH:sp.guardH,guardScale:sp.guardScale}:null);}
  };
  const orbitTick=(now)=>{if(!animRunning()){orbitRaf=0;return;}orbitWrite(now);orbitRaf=requestAnimationFrame(orbitTick);};
  const startOrbitLoop=()=>{if(!orbitRaf){orbitWrite(performance.now());orbitRaf=requestAnimationFrame(orbitTick);}};
  const stopOrbitLoop=()=>{if(orbitRaf)cancelAnimationFrame(orbitRaf);orbitRaf=0;};
 // 카메라(패럴랙스): 가까운 카드가 더 크게 움직인다. 층마다 값을 넘겨 애니메이션 사이에 끼어든다.
 // 깊이별 계수에 쓰는 sc 는 카드가 궤도 한 바퀴에서 갖는 배율의 평균(카드마다 고정) — 흔들림 폭 차이는 눈에 띄지 않는다.
 let avgScales=cards.map(()=>1);
 const camWrite=()=>{if(layoutMode==='ribbon'||spritesReady)return;elements.forEach((el,i)=>{const move=el.querySelector('.lt-move');if(!move)return;const sc=avgScales[i];
  const mx=(camera.x*(.45+sc*.3)).toFixed(2),my=(camera.y*(.38+sc*.24)).toFixed(2);
  if(move.__mx===mx&&move.__my===my)return;move.__mx=mx;move.__my=my;move.style.transform=`translate3d(${mx}px,${my}px,0)`;});};
// 카드 한 장의 자리 계산 — 궤도 키프레임을 구울 때와 끄는 동안(JS 쓰기) 모두 이 함수를 쓴다.
 // 안전 구역 밀어내기(#429/#457/#491)는 카드 사각형을 회전·원근까지 투영해 가장 얇은 쪽으로 민다.
 // warm(2번째 배치부터) 전에는 재지 않은 값(카드 크기)이 없으므로 밀어내기를 하지 않는다 — 첫 그리기 보호(#400).
 // 키프레임 준비 도중의 임시 z-index를 노출하지 않고 마지막 유효 표본을 한 번 반영한다.
 function applyCardPaint(el,zv,depthFilter,fv,bv){if(el.__b!==depthFilter){el.__b=depthFilter;el.__depth=[fv,bv];el.style.setProperty("--lt-orbit-depth",depthFilter);el.__appliedDepth=depthFilter;}if(el.__z!==zv){el.__z=zv;el.style.zIndex=zv;}}
 function placeCard(el,c,i,th,x,y,z,sc,w,h,fit,narrow,zs,warm,prefer,baking=false){
  let outSide=null;
  // #429 2/2: 폭별 상한을 넘는 카드는 숨긴다(가로 넘침·과밀 방지). 창이 넓어지면 다시 보인다.
  if(i>=cardCapFor(w,h)){el.classList.add('off');return;}
  if(el.classList.contains('off'))el.classList.remove('off');
  // 카드는 left/top:50% 에 놓이므로 카드 중심을 궤도 자리에 맞추는 -90·-116(카드 기본 폭·높이의 절반)을 늘 더한다.
  let px=x*sc*(!demo&&cards.length<=8?1:fit)-90,py=y*sc*(!demo&&cards.length<=8?1:fit)-116;
  let drawShrink=1,judge=null;
  if(zs&&warm&&cardSizes&&cardSizes[i]){
   // #593: 떠 있음(±11·18px)은 .lt-lift 층이 따로 들고 있어 판정 시점의 사각형에 들어 있지 않다.
   // 흔들려도 안전 구역을 넘지 않도록 판정 사각형을 그만큼(가로 24·세로 40) 부풀려 잡는다.
   const base=cardSizes[i];const size={w:base.w+24,h:base.h+40};
   const AX=(c.tiltX+Math.sin(th)*9)*Math.PI/180,AY=(c.tiltY+Math.cos(th)*18)*Math.PI/180,AZ=(c.tiltZ+Math.sin(th*.6)*7)*Math.PI/180;
   const rX=Math.cos(AX),uX=Math.sin(AX),rY=Math.cos(AY),uY=Math.sin(AY),rZ=Math.cos(AZ),uZ=Math.sin(AZ);
   // 판정 사각형은 '실제 카드 중심' 둘레로만 부풀린다 — 부푼 크기로 중심까지 옮기면 모델이 실제보다
   // 12·20px 어긋나, 아래로 민 카드가 실제로는 20px 더 위(=가운데 구역 안)에 서게 된다(실측 4px 침범).
   const Cx0=w/2+px+base.w/2,Cy0=h/2+py+base.h/2;
   const cScale=(narrow||h<=500)?sc*(!demo&&cards.length<=8?1:Math.max(.58,fit)):sc;
   let minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9;
   for(const corner of [[-1,-1],[1,-1],[-1,1],[1,1]]){
    const X=size.w/2*corner[0],Y=size.h/2*corner[1];
    const x1=X*rZ-Y*uZ,y1=X*uZ+Y*rZ;
    const x2=x1*rY,y2=y1,z2=-x1*uY;
    const y3=y2*rX-z2*uX,z3=y2*uX+z2*rX;
    const k=1200/(1200-z3);
    const sxp=w/2+(Cx0-w/2+x2*cScale)*k,syp=h/2+(Cy0-h/2+y3*cScale)*k;
    if(sxp<minX)minX=sxp;if(sxp>maxX)maxX=sxp;if(syp<minY)minY=syp;if(syp>maxY)maxY=syp;
   }
   if(narrow){
    const fabPad=document.documentElement.hasAttribute('data-lt-fab')?76:0;
    if(minX<0){px-=minX;maxX-=minX;minX=0;}else if(maxX>w-fabPad){const over=maxX-(w-fabPad);px-=over;maxX-=over;minX-=over;}
    if(maxX>zs.l&&minX<zs.r&&maxY>zs.t&&minY<zs.b){
     const pushT=maxY-zs.t,pushB=zs.b-minY,upFits=minY-pushT>=0,downFits=maxY+pushB<=h;
     if(!upFits&&!downFits){
      const band=Math.max(zs.t,h-zs.b),rectH=maxY-minY,rectW=maxX-minX,shrink=Math.max(.5,Math.min(1,band/rectH));
      drawShrink*=shrink;
      const cx=(minX+maxX)/2,cy=(minY+maxY)/2,nw=rectW*shrink,nh=rectH*shrink;
      minX=cx-nw/2;maxX=cx+nw/2;minY=cy-nh/2;maxY=cy+nh/2;
      const pushT2=maxY-zs.t,pushB2=zs.b-minY;
      if(pushT2<=pushB2){py-=pushT2;minY-=pushT2;maxY-=pushT2;}else{py+=pushB2;minY+=pushB2;maxY+=pushB2;}
     }
     else if(upFits&&downFits?(prefer==='b'?false:prefer==='t'?true:pushT<=pushB):upFits){py-=pushT;minY-=pushT;maxY-=pushT;outSide='t';}else{py+=pushB;minY+=pushB;maxY+=pushB;outSide='b';}
    }
    if(minY<0){py-=minY;maxY-=minY;minY=0;}else if(maxY>h){const over=maxY-h;py-=over;maxY-=over;minY-=over;}
    // 마지막 안전망: 그래도 겹치는 극단 경우는 숨긴다(침범 0 보장).
    if(maxX>zs.l&&minX<zs.r&&maxY>zs.t&&minY<zs.b){el.classList.add('off');return;}
   }
   // 261118 대표 지적 5·6번(이슈 #884): 넓은 화면에서 '가장 얇은 쪽으로 밀고 같은 쪽에 붙이는'(prefer)
   // 밀어내기는 거둔다 — 카드가 양옆에 세워져 위아래로만 출렁였고, 좌우 밀린 양이 어긋나 화면이 쏠렸다.
   // 대신 가운데 구역 중심에서 카드 쪽으로 뻗는 방사 방향으로만 벗어나게 민다 — 방향이 위상에 따라
   // 부드럽게 돌아 카드가 구역 둘레를 흐른다(원래 궤도 동작). 밀린 양은 분리 축 계산이라 침범 0 이 보장된다.
   else if(maxX>zs.l&&minX<zs.r&&maxY>zs.t&&minY<zs.b){
     // #942: 화면 중심에서 카드로 뻗는 방향으로만 민다. 가운데 구역 중심에서 밀면 화면 중심 기준
     // 겉보기 각속도가 카드마다 달라져(42~189초) 행성처럼 돌지 않는다.
     const zx=w/2,zy=h/2,cx=(minX+maxX)/2,cy=(minY+maxY)/2;
    let dx=cx-zx,dy=cy-zy;const len=Math.hypot(dx,dy)||1;dx/=len;dy/=len;
    const need=Math.max(0,Math.abs(dx)*(zs.r-zs.l)/2+Math.abs(dy)*(zs.b-zs.t)/2+Math.abs(dx)*(maxX-minX)/2+Math.abs(dy)*(maxY-minY)/2-len);
    if(need>0){px+=dx*need;py+=dy*need;if(h<=500){minX+=dx*need;maxX+=dx*need;minY+=dy*need;maxY+=dy*need;}}
   }
   if(h<=500){
    const shiftX=minX<0?-minX:maxX>w?w-maxX:0,shiftY=minY<0?-minY:maxY>h?h-maxY:0;
    px+=shiftX;py+=shiftY;minX+=shiftX;maxX+=shiftX;minY+=shiftY;maxY+=shiftY;
    if(maxX>zs.l&&minX<zs.r&&maxY>zs.t&&minY<zs.b){el.classList.add('off');return;}
   }
   // #593: 모델을 계산한 표본은 밀어내지 않았어도 판정 사각형을 남긴다 — 굽는 쪽이 '표본 사이 직선'이
   // 가운데 구역을 지나는지 검사할 때 쓴다(비어 있으면 그 구간을 건너뛰어 침범이 남았다).
   judge={l:minX,t:minY,r:maxX,b:maxY};
  }
  // #429 2/2: 깊이는 크기와 밝기로만 — 카드는 언제나 불투명(opacity 1, 비침 없음), blur는 쓰지 않는다.
  // #593: 밝기·순서는 궤도 키프레임이 아니라 배치 때 한 번만 쓴다(키프레임에 넣으면 컴포지터로 못 넘어간다).
  const depth=(!demo&&cards.length<=8)?1:Math.max(0,Math.min(1,(z+520)/1040));
  // #1086: 깊이는 매 프레임 조금씩 바뀐다. 0.02 단위로 반올림해 같은 값이면 쓰지 않는다 —
  // filter 쓰기는 카드 전체 스타일 재계산을 부르므로 값이 같을 때 쓰면 안 된다.
  const fv=(Math.round((0.78+0.22*depth)*50)/50).toFixed(2),bv=(Math.round((1-depth)*2.2*50)/50).toFixed(2);
  const depthFilter=`brightness(${fv}) blur(${bv}px)`;

  // 사선 잘림 방지: .world를 flat으로 바꾸고 카드가 각자 perspective를 쓰므로, 겹침 순서도 깊이(z)가 아니라
  // 화면 배율로 매긴다 — scale 큰(가까운) 카드가 위. #586 계약은 그대로: z-index는 64 단계 밴드로 묶어
  // 궤도 굽기·끌기 자리 쓰기 때만 다시 쓴다(매 프레임이 아니다) — 밴드 안의 순서 오차는 배율(깊이) 차가 작아 눈에 띄지 않는다.
  const drawScale=sc*(!demo&&cards.length<=8?1:Math.max(.58,fit))*drawShrink;
  const zv=Math.round(drawScale*1000/64)*64;if(!baking)applyCardPaint(el,zv,depthFilter,fv,bv);
  return {px,py,scale:drawScale,side:outSide,judge,zv,depthFilter,fv,bv};
 }
 // 배치(layout): 창 크기·안전 구역·좁은 화면 대역·예시 장수가 바뀔 때만 카드 자리를 다시 쓴다.
 function layout(){orbitEvent("layout");
  const w=app.clientWidth,h=app.clientHeight;
  if(safeZoneDirty){measureSafeZone();safeZoneDirty=false;}
  // #593: 카드 크기는 배치할 때마다 다시 잰다 — 첫 배치 때 크기 클래스(.lg/.sm)·글꼴이 아직 안 붙어
  // 작게 재면, 안전 구역 밀어내기가 실제보다 작은 사각형으로 계산해 카드가 가운데를 침범한다(실측 52px).
  const nominal=(w<=650?CARD_NOMINAL.narrow:CARD_NOMINAL.wide);
  cardSizes=elements.map((el,i)=>{const n=nominal[cards[i].sizeClass]||nominal.md;return {w:Math.max(el.offsetWidth||0,n[0]),h:Math.max(el.offsetHeight||0,n[1])};});
  layoutBox={w,h};
  if(warmups<1)warmups=1;
  setLayoutMode(w<=520&&h>500?'ribbon':h<=500?'compact':'orbit',w,h);
  if(layoutMode==='ribbon'){
   if(bakedGeneration!==bakeGeneration)bakedGeneration=++bakeGeneration;
   orbitWrite(performance.now());return;
  }
  const cap=cardCapFor(w,h);
  // 궤도 애니메이션 — 폭 대역(좁은 화면 반지름 표)이나 안전 구역이 바뀌면 다시 굽고, 아니면 시각만 맞춘다.
  const band=layoutMode,boxKey=`${band}|${Math.round(w)}x${Math.round(h)}|${safeZone?`${Math.round(safeZone.l)},${Math.round(safeZone.t)},${Math.round(safeZone.r)},${Math.round(safeZone.b)}`:'-'}|${warmups}|${cards.map((c)=>c.sizeClass).join('')}`;
  const needBake=orbitBox!==boxKey;let depthChanged=false;
  // #593: 지금 위상의 자리로 한 번 배치해 밝기·z-index(placeCard)를 쓰고, 떠 있음 애니메이션을 건다.
  // 유휴에는 이 배치를 다시 부르지 않는다 — 프레임마다 쓰던 style 쓰기가 사라진 자리다.
  const zs=safeZone?{l:safeZone.l-(w<=650?50:12),t:safeZone.t-(w<=650?50:12),r:safeZone.r+(w<=650?50:12),b:safeZone.b+(w<=650?50:12)}:null,fit=Math.min(1,w/780,h/850)*(w<=650?.5:1)*(h<=500?.72:1),narrow=w<=650;
  // 상한을 넘는 카드도 placeCard 를 거쳐야 숨김(display:none)이 유지된다 — 건너뛰면 화면 가운데에 남는다.
  // #1010: 떠다니는 예시 카드가 숨는 좁은 화면(390 등)에서는 예시 안내 줄도 함께 숨긴다 — 카드 없는 안내만 남아 헷갈리지 않게.
  // 신규 사용자(로그아웃 예시)는 390에서도 카드가 보이므로(fewHide=false) 안내 줄이 그대로다.
  const fewHide=w<=650&&((!demo&&cards.length<=8)||(demo&&loggedIn===true)); // 261117 대표 결정: 좁은 화면 소수 카드(≤8)는 궤도 카드를 숨긴다 — 가운데 카드·단추·숫자에 집중(9장 이상은 기존 좁은 화면 궤도). 로그인 예시(mix-empty 포함)도 390에서 숨긴다(#780 후속)
  if(demo)centerNote?.toggleAttribute('data-off',fewHide);
  cards.forEach((c,i)=>{
   avgScales[i]=avgScaleOf(c,w,h);
   const cfg=orbitRings(w,h)[c.ring],th=c.baseAngle+phase*cfg.speed+c.phaseOffset;
   let x=Math.cos(th)*cfg.rx,y=Math.sin(th)*cfg.ry+cfg.band,z=Math.sin(th+1.1+c.phaseOffset*4)*cfg.zAmp+cfg.zBase+c.zOffset;
   if(!fewHide&&!demo&&cards.length<=8){const angle=i*Math.PI*2/cards.length+phase;x=Math.cos(angle)*Math.min(w*.34,420);y=Math.sin(angle)*Math.min(h*.3,250)+(i%2===0?80:-80);z=0;}
   const sc=Math.max(.18,Math.min(narrow?1.1:1.82,1050/(1050-z)));
   if(fewHide){elements[i].classList.add('off');noFit[i]=true;console.log('[few] hide',i,'of',cards.length);}
   else{const el=elements[i],paint=placeCard(el,c,i,th,x,y,z,sc,w,h,fit,narrow,zs,warmups,undefined,true);
    // 화면 크기를 잰 배치만 카드의 깊이를 쓴다. 키프레임 표본은 움직일 자리만 정한다.
    if(paint){depthChanged=depthChanged||el.__b!==paint.depthFilter;applyCardPaint(el,paint.zv,paint.depthFilter,paint.fv,paint.bv);}
   if(noFit[i])elements[i].classList.add('off');else if(i<cap&&!floatAnims[i])startFloat(i);}});
   if(needBake){
    // #1026 E 2단계: 카드 48장의 궤도 애니메이션 굽기를 한 프레임에 다 하지 않고 여러 프레임에 나눈다.
    // 첫 자리·모양은 위 placeCard 가 이미 다 그렸으므로(화면 변화 0), WAAPI 붙임만 뒤로 미룬다.
    elements.forEach((el,i)=>{orbitKF[i]=null;});
    const total=Math.min(cap,elements.length),chunk=12;
    orbitBox=boxKey;
    const generation=++bakeGeneration;
    for(let from=0;from<total;from+=chunk){
     const start=from;
     requestAnimationFrame(()=>{
      if(signal.aborted||generation!==bakeGeneration)return;
      for(let i=start;i<Math.min(start+chunk,total);i++)startOrbit(i,w,h,warmups);
      if(start+chunk>=total){
       bakedGeneration=generation;
       selectFrontCardHint(w,h);
       void rebuildSprites();
      }
      if(animRunning())startOrbitLoop();
      orbitWrite(performance.now());
     });
    }
   }
   if(spritesReady)syncPaintOrder();if(!needBake&&depthChanged&&(spritesReady||building))void rebuildSprites(true);
   orbitBand=band;
  camWrite();
  dragDraw();
 }
 // 카드가 궤도 한 바퀴에서 갖는 배율의 평균 — 패럴랙스 깊이 계수에만 쓴다.
 function avgScaleOf(c,w,h){
  const narrow=w<=650,cfg=orbitRings(w,h)[c.ring],narrowMax=narrow?1.1:1.82;let sum=0,N=16;
  for(let k=0;k<N;k++){const th=c.baseAngle+k/N*TWO_PI;const z=Math.sin(th+1.1+c.phaseOffset*4)*cfg.zAmp+cfg.zBase+c.zOffset;sum+=Math.max(.18,Math.min(narrowMax,1050/(1050-z)));}
  return sum/N;
 }
 // 끄는 동안·관성 동안의 자리 쓰기. 유휴에는 부르지 않는다 — 그때는 애니메이션만 돈다.
 let jsMode=false;
 function dragDraw(){
  if(layoutMode==='ribbon'||(!drag&&!glide)||!jsMode)return;
  const w=layoutBox?.w||app.clientWidth,h=layoutBox?.h||app.clientHeight;
  const zs=safeZone?{l:safeZone.l-(w<=650?50:12),t:safeZone.t-(w<=650?50:12),r:safeZone.r+(w<=650?50:12),b:safeZone.b+(w<=650?50:12)}:null,fit=Math.min(1,w/780,h/850)*(w<=650?.5:1)*(h<=500?.72:1),narrow=w<=650;
  cards.forEach((c,i)=>{const el=elements[i],cfg=orbitRings(w,h)[c.ring];const th=c.baseAngle+phase*cfg.speed+c.phaseOffset;
   let x=Math.cos(th)*cfg.rx,y=Math.sin(th)*cfg.ry+cfg.band,z=Math.sin(th+1.1+c.phaseOffset*4)*cfg.zAmp+cfg.zBase+c.zOffset;
   if(w<=650&&((!demo&&cards.length<=8)||(demo&&loggedIn===true))){el.classList.add('off');return;} // 261117: 좁은 화면 소수 카드 숨김 유지. 로그인 예시도 390에서 숨김(#780 후속)
   if(!demo&&cards.length<=8){const angle=i*Math.PI*2/cards.length+phase;x=Math.cos(angle)*Math.min(w*.34,420);y=Math.sin(angle)*Math.min(h*.3,250)+(i%2===0?80:-80);z=0;}
   const sc=Math.max(.18,Math.min(narrow?1.1:1.82,1050/(1050-z)));
   const at=placeCard(el,c,i,th,x,y,z,sc,w,h,fit,narrow,zs,warmups);
   if(!at)return;
   // 애니메이션 transform 을 이기려면 !important — 유휴 때 굽은 키프레임과 같은 자리 식을 쓴다(카드가 각자 perspective를 쓴다).
   const tf=`perspective(1200px) translate3d(${at.px.toFixed(2)}px,${at.py.toFixed(2)}px,0) scale(${at.scale.toFixed(4)}) rotateX(${(c.tiltX+Math.sin(th)*9).toFixed(2)}deg) rotateY(${(c.tiltY+Math.cos(th)*18).toFixed(2)}deg) rotateZ(${(c.tiltZ+Math.sin(th*.6)*7).toFixed(2)}deg)`;if(spritesReady)el.__dragTf=tf;else el.style.setProperty('transform',tf,'important');});
 }
 const dropJsWrite=()=>{elements.forEach(el=>{delete el.__dragTf;if(!spritesReady)el.style.removeProperty('transform');});};
 // 움직임이 멈춘 뒤: 손으로 쓴 자리를 걷고 애니메이션 시각을 phase 에 맞춘다(자리가 튀지 않게).
 const endJsMode=()=>{if(!jsMode)return;jsMode=false;dropJsWrite();elements.forEach(paintOrbitTexture);syncOrbitTime();if(host.getAttribute('data-lt-busy'))setBusy(false);};
 const cameraSettling=()=>Math.abs(camera.x-cameraTarget.x)>.05||Math.abs(camera.y-cameraTarget.y)>.05;
 // #949: 판정은 그리기 전에 한다 — 카드를 놓는 그 rAF 안에서 다음 자리가 가운데 구역과 겹치는지 보고
 // 겹치면 그 프레임에서 숨긴다(clash=visibility:hidden, 사각형은 남아 구역 밖으로 나가면 다시 보인다).
 // 카드 사각형은 button.card 대신 안쪽 img(실제로 그려진 크기)로 잰다 — 3D 변환 직후 button 이 0×0 인 일이 있다.
 // 구역은 가드·시험이 같은 함수(safeZoneOf)로 실측한 값이다. 0.25초 들어온 뒤 숨기는 박동은 없다.
 // #1018: 바닥 고정 UI(셸의 링크 줄·새 소식 카드) 자리 — 떠다니는 예시 카드는 그 뒤를 지나가므로 가운데 구역처럼 숨긴다.
 // 셸은 부모 문서(같은 출처)다. 링크 묶음 상자+여유 12px, 새 소식 카드+12px을 잰다(이슈 판정 자리).
 // #1077: 좁은 화면도 같은 규칙 — 390 로그아웃 첫 화면의 예시 카드가 바닥 링크를 가리지 않게 한다.
 // 예시 카드만 해당(내 카드는 그대로).
 // 0.5초마다 다시 재서 새 소식 카드가 늦게 뜨거나 링크 줄이 바뀌어도 따른다(매 프레임 재측정은 아니다 — #586 캐시).
 let bottomZones=[],bottomZonesAt=0;
 const measureBottomZones=()=>{orbitEvent("bottom-zone-start");bottomZones=[];
  try{
   const shell=parent.document,fr=frameElement?.getBoundingClientRect(),ox=fr?.left||0,oy=fr?.top||0;
   const add=el=>{if(!el)return;const cs=parent.getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden')return;const r=el.getBoundingClientRect();if(r.width<1||r.height<1)return;
    bottomZones.push({l:r.left-ox-12,t:r.top-oy-12,r:r.right-ox+12,b:r.bottom-oy+12});};
   add(shell.querySelector('.home-links'));
   add(shell.getElementById('updates-card'));orbitEvent('bottom-zone-end');
  }catch{ /* 부모 문서를 읽을 수 없으면(다른 출처 등) 바닥 구역 없음 — 가운데 가드만 돈다 */ }
 };
 const guardClash=(now)=>{if(layoutMode==='ribbon'||spritesReady||!safeZone||!appBox)return;
  if(now-bottomZonesAt>500){measureBottomZones();bottomZonesAt=now;}
  // 구역은 measureSafeZone 이 같은 함수(safeZoneOf)로 실측해 둔 값 — 매 프레임 다시 재지 않는다(#586 rect 캐시).
  const zone={l:safeZone.l+appBox.left,t:safeZone.t+appBox.top,r:safeZone.r+appBox.left,b:safeZone.b+appBox.top};
  // 진단(#949): 가드가 본 구역을 남긴다 — CI 실패 시 시험이 잰 구역과 비교한다.
  const key=`${Math.round(zone.l)},${Math.round(zone.t)},${Math.round(zone.r)},${Math.round(zone.b)}`;
  if(host.dataset.ltGuardZone!==key)host.dataset.ltGuardZone=key;
  const changes=[],narrow=layoutBox?.w<=650;
  for(const [i,el] of elements.entries()){if(el.classList.contains('off'))continue;
   const inner=el.__guardInner?.isConnected?el.__guardInner:(el.__guardInner=el.querySelector('.surface img')||el.querySelector('.surface')||el);
   const r=inner.getBoundingClientRect();
   // img 꾸밈 배율(transform:scale)은 카드 크기가 아니다 — 중심 기준으로 나눠 시험과 같은 사각형을 쓴다.
   let k=1;const img=inner.tagName==='IMG';const hovered=el.classList.contains('hovered')||el.matches(':hover,:focus-visible');const t=hovered?getComputedStyle(inner).transform:'none';if(img&&!hovered)k=el.classList.contains('fitContain') ? .94 : 1.02;
   if(t&&t!=='none'){const m=t.match(/^matrix\(([^)]+)\)/);if(m){const v=m[1].split(',').map(Number);k=Math.hypot(v[0],v[1])||1;}}
   const cx=r.left+r.width/2,cy=r.top+r.height/2,w=r.width/k,h=r.height/k;
   const box={l:cx-w/2,t:cy-h/2,r:cx+w/2,b:cy+h/2};
   const exampleCard=demo||!!cards[i]?.example;
   const centerHit=w>=2&&h>=2&&zoneOverlapArea(zone,box)>1;
   // #1077: 좁은 화면은 바닥 자리를 지나는 동안만 투명하게 — 궤도와 카드 수(9장 이상)는 그대로다.
   // 넓은 화면은 기존처럼 숨긴다(#1018).
   const bottomHit=w>=2&&h>=2&&exampleCard&&bottomZones.some(z=>zoneOverlapArea(z,box)>1);
   const under=bottomHit&&narrow&&!centerHit;
   const clash=centerHit||(bottomHit&&!narrow);
   if(el.classList.contains('lt-under-link')!==under||el.classList.contains('clash')!==clash)changes.push({el,under,clash});
  }
  // #1086: 모든 카드의 사각형을 먼저 읽고, 실제로 달라진 표시만 한꺼번에 반영한다.
  for(const {el,under,clash} of changes){
   el.classList.toggle('lt-under-link',under);
   el.classList.toggle('clash',clash);
  }};
 let layoutPending=true;
 function frame(now){performance.mark('f'+warmups);raf=0;
  if(layoutPending||safeZoneDirty){layoutPending=false;layout();}
  const dt=Math.min(40,now-previous||16);previous=now;
  // #535-3: 손을 뗀 뒤 관성(초당 6%씩 줄어 0.7초쯤 미끄러짐)으로 돌다가 멈춘다. 동작 줄이기면 관성 없음.
  if(glide){phase+=glide*dt/16.7;glide*=Math.pow(.94,dt/16.7);if(Math.abs(glide)<.0004)glide=0;}
  dragDraw();
  if(!drag&&!glide)endJsMode();
  guardClash(now);if(spritesReady&&(drag||glide||!animRunning()))drawCanvas(now);
  if(!drag&&!glide&&!cameraSettling()&&(!animRunning()||spritesReady))return;
  schedule();
 }
 function schedule(){if(!raf&&!document.hidden)raf=requestAnimationFrame(frame);}
 const cardAt=(e)=>{const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;for(let j=spriteOrder.length-1;j>=0;j--){const i=spriteOrder[j],p=poses[i],sp=sprites[i];if(p&&!p.hidden&&sp&&(renderer?hitProjective:hitPose)(p,sp.w,sp.h,x,y))return i;}return -1;};
 for(const board of [fallbackCanvas,glCanvas]){board.addEventListener('pointermove',e=>{if(drag)return;hoverIndex=cardAt(e);canvas.style.cursor=hoverIndex>=0?'pointer':'';if(!animRunning())drawCanvas(performance.now());},{signal});
 board.addEventListener('pointerleave',()=>{hoverIndex=-1;if(!animRunning())drawCanvas(performance.now());},{signal});
 let pressed=-1;
 board.addEventListener('pointerdown',e=>{pressed=cardAt(e);},{signal});
 board.addEventListener('pointercancel',()=>{pressed=-1;},{signal});
 board.addEventListener('click',()=>{const i=pressed;pressed=-1;if(moved>=9||i<0)return;dismissCardHint();syncDomPose(i);const surface=elements[i].querySelector('.surface');surface.focus({preventScroll:true});surface.click();},{signal});}
 for(const [i,el] of elements.entries()){const surface=el.querySelector('.surface');surface.addEventListener('focus',()=>{focusIndex=i;syncDomPose(i);if(!animRunning())drawCanvas(performance.now());},{signal});surface.addEventListener('blur',()=>{focusIndex=-1;if(!animRunning())drawCanvas(performance.now());},{signal});surface.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();surface.click();}},{signal});}
 app.addEventListener('pointerdown',e=>{if(layoutMode==='ribbon'||e.target.closest('.center,.topbar'))return;drag={x:e.clientX,id:e.pointerId,at:performance.now()};moved=0;spin=0;glide=0;},{signal});
 // 261118 대표 지적 4번(이슈 #884): 누르는 것만으로는 무대를 움직이지 않는다 — 카드가 잠깐 흔들렸다.
 // 실제로 누른 채 끌 때(6px 넘을 때)만 끌기 모드로 들어가 자리를 손으로 쓴다. 카드 클릭은 원래 동작 그대로.
 app.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x;moved+=Math.abs(dx);
  if(!jsMode){if(moved>6){jsMode=true;setBusy(true);}else{drag.x=e.clientX;return;}} // 임계값 전에는 위상도 쓰지 않는다(클릭 전후 자리 변화 0)
  // #535-3: 손 움직임 대비 회전량을 화면 폭에 맞춘다. 전에는 화면 폭과 무관한 dx*.0038 이라
  // 1440에서 한 화면 폭을 끌면 313°, 390에서는 85°로 크게 달랐다. 화면 폭만큼 끌면 어디서나 172°가 되게 한다.
  const k=3.0/Math.max(360,app.clientWidth);phase+=dx*k;spin=dx*k;
  drag.x=e.clientX;drag.at=performance.now();schedule();},{signal});
  // 클릭·탭·가리키기만으로는 배경을 움직이지 않는다 — 누른 채 끌 때만 phase 가 바뀐다(#942).

 window.addEventListener('pointerup',()=>{
  // #535-3: 관성 — 손을 뗀 뒤에도 남은 속도로 살짝 미끄러지다 천천히 멈춘다(동작 줄이기면 곧바로 멈춤).
  if(drag&&!reduced&&performance.now()-drag.at<120)glide=Math.max(-.05,Math.min(.05,spin));else glide=0;
  drag=null;schedule();},{signal});window.addEventListener('pointercancel',()=>{drag=null;moved=20},{signal});window.addEventListener('resize',()=>fitNotice(),{signal});document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0;orbitPause();stopOrbitLoop();}else{syncMotion();fitNotice();}},{signal});
 // #81 뷰포트 높이 계약은 첫 화면만 갖는다. 동기화 안내가 흐름에 얹히는 만큼만 빼고,
 // 나머지 화면(책장·기억책·작업공간)은 본문 자연 높이 뒤에 안내가 오도록 건드리지 않는다.
 // 가리는 방식(overflow)은 쓰지 않고, 안내가 자라면 첫 화면이 그 만큼 줄어든다.
 const noticeOuter=()=>{const bar=document.getElementById("sync-bar");if(!bar)return 0;const cs=getComputedStyle(bar);return Math.round(bar.getBoundingClientRect().height+parseFloat(cs.marginTop||0)+parseFloat(cs.marginBottom||0));};
 // #429 2/2·#949: 가운데 안전 구역 = 가운데 덩어리(.center: 눈썹~h1~문구~단추~숫자 줄)의 실제 사각형 + 여백 32px.
 // 구역 함수는 겹침 시험(v41-orbit-535)과 같은 것을 쓴다(public/v41/orbit-safe-zone.mjs).
 // 측정은 getBoundingClientRect 강제 레이아웃을 일으키므로 첫 프레임으로 미룬다(#400 뼈대 완성 보호).
 let safeZone=null,safeZoneDirty=true;
 const measureSafeZone=()=>{const c=shadow.querySelector('.center');if(!c){safeZone=null;return;}safeZone=safeZoneOf(c.getBoundingClientRect(),app.getBoundingClientRect());measureBottomZones();};
 const fitNotice=()=>{
  const viewportHeight=Math.max(0,innerHeight-noticeOuter()),centerHeight=shadow.querySelector('.center')?.getBoundingClientRect().height||0;
  const portrait=host.hasAttribute('data-lt-home-portrait')&&innerWidth<=650;
  // 가운데 덩어리가 화면보다 길면 iframe 문서가 스크롤하도록 실제 높이를 넘긴다.
  const contentHeight=portrait?Math.max(app.clientWidth+372,centerHeight+34):centerHeight+32;
  // #1601: 낮은 가로 첫 화면은 실제 문서 흐름이 높이를 결정한다.
  const landscapeHome=host.classList.contains('home-stage')&&matchMedia('(min-width:651px) and (max-height:520px)').matches;
  host.style.height=landscapeHome?'':`${Math.ceil(Math.max(viewportHeight,contentHeight))}px`;appBox=app.getBoundingClientRect();safeZoneDirty=true;schedule();
 };
 const noticeResize=typeof ResizeObserver==="function"?new ResizeObserver(fitNotice):null;
 const barNow=document.getElementById("sync-bar");
 if(noticeResize&&barNow)noticeResize.observe(barNow);
 const barWatch=typeof MutationObserver==="function"?new MutationObserver(()=>{if(noticeResize){noticeResize.disconnect();const bar=document.getElementById("sync-bar");if(bar)noticeResize.observe(bar);}fitNotice();}):null;
 if(barWatch)barWatch.observe(document.body,{childList:true});
 // #949: 안전 구역은 실측으로 정한다 — 글꼴 도착(document.fonts.ready) 뒤와 가운데 덩어리 크기 변화
 // (ResizeObserver)마다 다시 잰다. CI(Noto CJK)와 컴1(윈도 글꼴)의 글 덩어리 높이 차이가 남지 않게 한다.
 // fonts.ready 접근은 뼈대 완성 뒤로 미룬다(#400) — 첫 그리기를 막지 않는다.
 const remeasure=()=>{safeZoneDirty=true;schedule();};
 const centerNow=shadow.querySelector('.center');
 const centerResize=typeof ResizeObserver==="function"&&centerNow?new ResizeObserver(()=>{fitNotice();remeasure();}):null;
 if(centerResize)centerResize.observe(centerNow);
 setTimeout(()=>{document.fonts?.ready?.then(remeasure).catch(()=>{});},0);
 track(()=>centerResize?.disconnect());

 track(()=>noticeResize?.disconnect());
 track(()=>barWatch?.disconnect());
 // #394: 트리 드롭다운의 "내 순간 전체 보기"로 열렸으면 순간 목록을 처음부터 연다(트리 골라진 상태).
 if(momentList?.initialOpen)index();
 fitNotice();
 // #593: 첫 배치를 한 번 하고 나면 유휴에는 프레임을 예약하지 않는다. 화면이 살아 있음을 확인하는
 // 낮은 주기 박동(초당 4회)만 남긴다 — 카드 style 은 쓰지 않으므로 스타일 재계산이 들지 않는다.
 layoutPending=true;schedule();
 // #1086: 동작 줄이기가 켜져도 정지 위치는 한 번 써서 카드가 보이게 한다. 설정 변경 시 루프를 켜고 끄고 위치를 다시 쓴다.
 orbitWrite(performance.now());
 const prepareOrbitImages=async()=>{
  const ribbonAtStart=app.clientWidth<=520&&app.clientHeight>500;
  const images=(ribbonAtStart?elements.slice(0,8):elements).flatMap(el=>[...el.querySelectorAll('.surface img')]);
  await Promise.allSettled(images.map(async img=>{
   // 숨은 접근성 카드의 지연 불러오기 속성은 그대로 두고 그림판용 원본만 미리 해독한다.
   const source=new Image();source.referrerPolicy=img.referrerPolicy;
   if(img.crossOrigin!==null)source.crossOrigin=img.crossOrigin;
   const original=img.src;source.sizes=img.sizes;source.srcset=img.srcset;source.src=original;
   await source.decode();if(img.src===original){img.__ltOrbitDecoded=source;img.__ltOrbitDecodedFrom=original;}
  }));
  if(signal.aborted)return;
  elements.forEach(paintOrbitTexture);
  imagesReady=true;if(layoutMode==='ribbon')syncRibbonMotion();else void rebuildSprites();schedule();
 };
 void prepareOrbitImages();
 const onReduceChange=(e)=>{reduced=e.matches;syncMotion();orbitWrite(performance.now());};
 reduceQuery.addEventListener?.('change',onReduceChange);track(()=>reduceQuery.removeEventListener?.('change',onReduceChange));
 track(()=>cancelAnimationFrame(raf));track(()=>stopOrbitLoop());track(()=>orbitAnims.forEach(a=>a?.cancel()));track(()=>floatAnims.forEach(a=>a?.cancel()));track(()=>ribbonAnims.forEach(a=>a?.cancel()));track(()=>dialog.close());
 // #213 2번: 첫 화면 도구 줄의 "보기" 메뉴가 움직임을 읽고 바꾼다. dispose는 함수 그대로 둔다.
 dispose.motion={get paused(){return paused;},set(value){setMotionPaused(value);},toggle(){setMotionPaused(!paused);return paused;}};
 // 261116 PR 2: 홈(v41/home.js)이 쓰는 좁은 출구 둘. recent.set — 모드가 바뀌면 카드 한 장을 같은 결(recentMarkup)로 갈아끼운다(머리글은 고정 문구).
 // index — 순간 목록을 특정 트리 고른 상태로 열게 한다('모아둔' 줄). 재생 중 프레임은 갈아끼우면서 함께 거둔다.
 dispose.recent={set(moment){
  if(!moment)return;
  recentMoment=moment;
  const markup=recentMarkup(moment);
  if(markup===renderedRecent)return;
  const card=shadow.querySelector('.recent-card');if(!card)return;
  const play=card.querySelector('[data-recent-play]');
  const restorePlayFocus=play&&shadow.activeElement===play;
  if(recentFrame&&play)toggleRecentPlay(play);
  const wrap=document.createElement('div');wrap.innerHTML=markup;
  const next=wrap.firstElementChild;
  if(!next)return;
  renderedRecent=markup;
  card.replaceWith(next);
  checkRecentVideo(next);
  if(restorePlayFocus)next.querySelector('[data-recent-play]')?.focus({preventScroll:true});
 }};
 dispose.index=(treeId='')=>{if(typeof treeId==='string'&&treeId)listFilter=treeId;index();};
 return dispose;
}
