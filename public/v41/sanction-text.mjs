// #2351 3단계: 회원 제재 문구 한 벌 — 내 소식 줄(my-news.mjs)과 제재 안내 창(sanction-notice.mjs)이 같이 쓴다.
// 문구는 사전(t)으로만 만든다. 서버는 종류·끝 시각·사유만 주고, 한국어 한 줄(lastBody)은 옛 화면용으로만 남는다.
import { t, getLang } from './i18n/index.mjs';

export const SANCTION_KINDS = Object.freeze(['warn', 'restrict_write', 'suspend', 'suspend_permanent', 'force_withdraw']);
// 안내 화면만 보이는 단계 — 정지·영구 정지·강제 탈퇴. 쓰기 제한은 닫을 수 있는 안내 창, 경고는 내 소식 줄만.
export const SANCTION_SCREEN_KINDS = Object.freeze(['suspend', 'suspend_permanent', 'force_withdraw']);

export function sanctionKindLabel(kind) {
  return SANCTION_KINDS.includes(kind) || kind === 'lift' ? t('sanction.kind.' + kind) : '';
}

/** 날짜 한 줄 — 화면 언어로 '2026년 12월 17일 오후 6:00' / 'Dec 17, 2026, 6:00 PM'. 읽지 못하면 빈 값. */
export function sanctionDate(value, lang = getLang()) {
  const at = Date.parse(String(value || ''));
  if (!Number.isFinite(at)) return '';
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : lang === 'ja' ? 'ja-JP' : 'ko-KR', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(at));
  } catch {
    return new Date(at).toISOString().slice(0, 16).replace('T', ' ');
  }
}

/** '언제까지' — 끝이 있으면 '…까지', 없으면 '끝나는 날 없음'. */
export function sanctionUntil(endsAt, lang = getLang()) {
  const date = sanctionDate(endsAt, lang);
  return date ? t('sanction.untilDate', { date }) : t('sanction.permanent');
}

/** 내 소식 한 줄 — 서버 줄의 sanction 재료({phase, kind, endsAt, reason})로 만든다. 재료가 없으면 서버 lastBody. */
export function sanctionNewsText(line) {
  const info = line?.sanction;
  if (!info || typeof info !== 'object') return String(line?.lastBody || '');
  const reason = info.reason ? ' ' + t('sanction.news.reason', { reason: info.reason }) : '';
  if (info.phase === 'appeal') {
    if (info.kind === 'accepted') return t('sanction.appeal.accepted');
    return info.reason ? t('sanction.appeal.rejectedReason', { reason: info.reason }) : t('sanction.appeal.rejected');
  }
  if (info.phase === 'lift' || info.kind === 'lift') return t('sanction.news.lift');
  if (info.phase === 'end') return t('sanction.news.end', { kind: sanctionKindLabel(info.kind) });
  if (info.kind === 'warn') return t('sanction.news.warn') + reason;
  return t('sanction.news.start', { kind: sanctionKindLabel(info.kind), until: sanctionUntil(info.endsAt) }) + reason;
}

/** 이의 신청 상태 한 줄 — 내 소식 시작 줄과 제재 안내 창이 같이 쓴다(#2351 후속).
 *  검토 중·받아들여짐·거절됨 셋만 만들고, 거절 사유는 운영자가 쓴 것을 그대로 앞 80자까지만 보인다. 상태 재료가 없으면 빈 값. */
export function sanctionAppealStateText(info) {
  const status = info?.appealStatus;
  if (status === 'open') return t('sanction.appealState.open');
  if (status === 'accepted') return t('sanction.appealState.accepted');
  if (status === 'rejected') {
    // #2351 후속: 글자(코드 포인트) 단위로 자른다 — 이모지가 반으로 잘려 홀로 남은 서러게이트가 생기지 않는다.
    const reason = [...String(info?.appealReason || '').trim()].slice(0, 80).join('');
    return reason ? t('sanction.appealState.rejectedReason', { reason }) : t('sanction.appealState.rejected');
  }
  return '';
}

/** 이의 신청 단추를 다는 줄 — 시작 줄만(끝·풀림·결과 줄에는 달지 않는다). 재료가 없는 옛 줄은 지금처럼 단다.
 *  #2351 대표 결정 D6(12-13): 이미 이의 신청을 낸 제재 시작 줄에도 달지 않는다(제재 하나에 한 번). */
export function sanctionLineCanAppeal(line) {
  if (line?.kind !== 'sanction') return false;
  if (!line.sanction || line.sanction.phase === 'start') return line?.sanction?.appealUsed !== true;
  return false;
}

/**
 * 안내 창 모양 — 서버 GET /api/community/me/sanction 의 sanction 값으로 만든다.
 *  · mode 'screen': 정지·영구 정지·강제 탈퇴 — 닫을 수 없는 안내 화면(로그아웃·이의 신청만).
 *  · mode 'restrict': 쓰기 제한 — 무엇을·왜·언제까지 안내하는 닫을 수 있는 창.
 *  · 경고·없음은 null(내 소식 줄이 맡는다). 내 소식의 이의 신청 단추로 열 때만 경고도 'warn' 창으로 그린다(includeWarn).
 */
export function sanctionNoticeModel(sanction, { lang = getLang(), includeWarn = false } = {}) {
  if (!sanction || typeof sanction !== 'object') return null;
  const kind = String(sanction.kind || '');
  const screen = SANCTION_SCREEN_KINDS.includes(kind);
  const warn = kind === 'warn' && includeWarn;
  if (!screen && kind !== 'restrict_write' && !warn) return null;
  const reason = String(sanction.reason || '').trim() || t('sanction.noReason');
  const appeal = sanction.appeal && typeof sanction.appeal === 'object' ? sanction.appeal : null;
  const appealState = appeal ? (['open', 'accepted', 'rejected'].includes(appeal.status) ? appeal.status : 'open') : (sanction.canAppeal ? 'can' : 'none');
  // #2351 후속: 이미 낸 이의 신청은 안내 창에서도 내 소식 줄과 같은 상태 한 줄로 보인다(칸 대신).
  const appealText = sanctionAppealStateText({ appealStatus: appealState === 'can' || appealState === 'none' ? '' : appealState, appealReason: appeal?.decisionReason });
  const rows = warn
    ? [{ key: 'why', label: t('sanction.label.why'), value: reason }]
    : screen
    ? [
      { key: 'why', label: t('sanction.label.why'), value: reason },
      { key: 'until', label: t('sanction.label.until'), value: kind === 'force_withdraw' ? sanctionKindLabel(kind) : sanctionUntil(sanction.endsAt, lang) }
    ]
    : [
      { key: 'what', label: t('sanction.label.what'), value: t('sanction.restrict.blocked') },
      { key: 'why', label: t('sanction.label.why'), value: reason },
      { key: 'until', label: t('sanction.label.until'), value: sanctionUntil(sanction.endsAt, lang) },
      { key: 'allowed', label: t('sanction.label.allowed'), value: t('sanction.restrict.allowed') }
    ];
  return {
    id: Number(sanction.id) || 0,
    kind,
    mode: screen ? 'screen' : warn ? 'warn' : 'restrict',
    title: screen ? t('sanction.screen.' + kind + '.title') : warn ? t('sanction.news.warn') : t('sanction.restrict.title'),
    lead: screen ? t('sanction.screen.' + kind + '.lead', { date: sanctionDate(sanction.retainedUntil, lang) }) : '',
    rows,
    appealState,
    appealText
  };
}
