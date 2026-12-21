// #3016: 지도 '날아가며 보기'의 새 스타일 '시간 줄' 계산 한 벌(순수 계산 — 화면 없이도 시험한다).
//   · 순서: 날짜 순(YYYY-MM-DD). 날짜가 같거나 없는 순간은 저장된(트리) 순서 그대로.
//   · 날짜 글자는 저장된 날짜가 있을 때만 쓴다(오늘 날짜로 지어내지 않는다).
//   · 숨긴 순간은 넣지 않는다. 남의 공개 트리에서 비공개 표식이 붙은 마음 한마디 원문은 내보내지 않는다.
(typeof window !== 'undefined' ? window : globalThis).LT56Timeline = (() => {
  const isHidden = m => !!m && (m.hidden === true || m.hiddenMoment === true || m.visibility === 'hidden' || (m.hiddenAt != null && m.hiddenAt !== ''));
  const isPrivateNote = m => !!m && (m.notePublic === false || m.memoPublic === false || m.notePrivate === true || m.memoPrivate === true || m.privateNote === true || m.noteVisibility === 'private' || m.memoVisibility === 'private');
  const dateOnly = m => String(m?.date || '').slice(0, 10);
  // 날짜 순 + 같은 날짜·날짜 없음은 저장된 순서(원래 차례). 숨긴 순간은 뺀다.
  function order(moments) {
    const list = (Array.isArray(moments) ? moments : []).map((m, i) => ({ m, i })).filter(x => x.m && x.m.id && !isHidden(x.m));
    list.sort((a, b) => {
      const da = dateOnly(a.m), db = dateOnly(b.m);
      if (da !== db) return da < db ? -1 : 1;
      return a.i - b.i;
    });
    return list.map(x => x.m.id);
  }
  // 카드 한 줄 설명: 마음 한마디(없으면 메모)의 첫 줄. 비공개 표식이 붙으면 빈 글.
  function noteOf(m) {
    if (isPrivateNote(m)) return '';
    const text = String(m?.note || m?.memo || '').trim();
    return text ? text.split('\n')[0].trim() : '';
  }
  // 연도(YYYY) — 저장된 날짜가 없으면 빈 글(오늘로 지어내지 않는다).
  function yearOf(m) {
    const s = dateOnly(m);
    return /^\d{4}/.test(s) ? s.slice(0, 4) : '';
  }
  return { order, noteOf, yearOf, isHidden, isPrivateNote };
})();
