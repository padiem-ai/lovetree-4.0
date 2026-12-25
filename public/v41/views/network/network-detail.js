// #1924: 지도 화면의 역할별 함수 묶음. 기존 실행 순서는 입구에서 연결한다.
function createLT56Detail({ $,state,canvas,dateText,byId,resize,draw,startPlayback,selectMoment,dismissBranchChooser }) {
  /* #951 ⑤: 순간 상세 판 — 보드(#891·#662)와 같은 틀을 쓴다. 판 안: 제목·사진/영상·남긴 마음 이름표·날짜와 트리·이어진 순간.
   아래 고정 줄: 크게 보기·여기부터 이어 보기·⋯ 더 보기. 지도에서 새로 만들지 않고 보드 판의 규칙(한 벌 스크롤·44px 줄)을 그대로 따른다. */
  const escHtml = globalThis.LTEscapeHtml; // A-15: 글자 막기 정본(html-escape.js) 한 벌
  const tr = (key, vars, fallback) => { const text = globalThis.LT41_I18N?.t?.(key, vars); return text && text !== key ? text : fallback; };
  // #2809: 감정 값은 저장 값(한국어 이름)을 그대로 두고 보일 때만 사전으로 옮긴다. 사전에 없는 사용자 감정은 이름 그대로다.
  const emotionText = value => { const raw = String(value ?? '').trim(); return raw ? tr(raw, {}, raw) : tr('emotion.unpicked', {}, '아직 고르지 않음'); };
  function autoTitleOf(n) {
    const raw = LTDEMO.moments.find(x => x.id === n.id);
    const view = window.LTTitle?.displayMoment?.(raw || n) || {};
    const clean = String(view.title || '').trim() || String(n.note || '').trim() || tr('map.moment', {}, '순간');
    const tags = window.LTTagLine?.cardTags?.((raw || n).keywords) || view.tags || [];
    // #2985: 지도 상세 요약줄도 칩과 같은 이름표(tag-model.chipText → 화면 언어 Artist/Song…)를 쓴다.
    const tagWords = tags.map(tag => window.LTTagLine?.chipText ? window.LTTagLine.chipText(tag) : (tag.label ? tag.label + ' · ' + tag.value : '#' + tag.value));
    return { raw, clean, date: view.date || dateText(n.date), sub: String(view.sub || '').trim(), tagWords };
  }
  function detailMediaHTML(n) {
    const m = LTDEMO.moments.find(x => x.id === n.id) || {};
    const url = m.url || m.externalUrl || '';
    if (url && window.LTMedia)
      return window.LTMedia.markup(url, autoTitleOf(n).clean, m.mediaMetadata, m.id, null, null, {
        compact: true
      });
    const img = m.image || m.asset || '';
    if (img)
      return `<img class="detailPhoto" src="${escHtml(img)}" alt="${escHtml(autoTitleOf(n).clean || tr('map.recordedImage', {}, '기록한 그림'))}">`;
    if (m.video)
      return `<video class="detailVideo" src="${escHtml(m.video)}" controls muted playsinline></video>`;
    return '';
  }
  function measureTitleToggle(n) {
    if (!n || state.selected?.id !== n.id) return;
    const title = $('detailTitle'), titleToggle = $('detailTitleToggle');
    if (!title || !titleToggle) return;
    const expanded = title.classList.contains('is-expanded');
    titleToggle.hidden = !expanded && title.scrollHeight <= title.clientHeight + 1;
  }
  function paintDetail(n) {
    const { raw, clean, date, sub, tagWords } = autoTitleOf(n);
    $('detailKicker').textContent = n.first ? tr('map.firstMoment', {}, '첫 순간') : tr('map.moment', {}, '순간');
    const title = $('detailTitle'), titleToggle = $('detailTitleToggle');
    title.textContent = clean;
    title.classList.add('is-clamped');
    title.classList.remove('is-expanded');
    titleToggle.hidden = true;
    titleToggle.textContent = tr('map.detailTitleToggle', {}, '제목 전체 보기');
    titleToggle.setAttribute('aria-expanded', 'false');
    requestAnimationFrame(() => measureTitleToggle(n));
    document.fonts?.ready?.then(() => measureTitleToggle(n));
    const ds = $('detailSub');
    if (ds) {
      const show = !!sub && sub !== clean;
      ds.textContent = show ? '▶ ' + sub : '';
      ds.hidden = !show;
    }
    const player = $('detailPlayer'),
      media = detailMediaHTML(n);
    player.innerHTML = media;
    player.hidden = !media;
    const sourceUrl = raw?.url || raw?.externalUrl || '';
    // #791: 틱톡 순간도 영상 아래에 'TikTok ↗' 원본 링크를 둔다(이름은 주소 판정 한 벌의 sourceLabel).
    let sourceInfo = null;
    try { sourceInfo = sourceUrl ? window.LTMedia?.describe?.(sourceUrl) : null; } catch {}
    const tiktokUrl = sourceInfo?.kind === 'tiktok' ? sourceInfo.openUrl : '';
    const vimeoUrl = sourceInfo?.kind === 'vimeo' ? sourceInfo.openUrl : '';
    const ytUrl = /youtu/i.test(String(sourceUrl)) ? sourceUrl : (tiktokUrl || vimeoUrl);
    const ytRow = $('ytLinkRow');
    if (ytRow) {
      ytRow.hidden = !ytUrl;
      if (ytUrl) {
        $('detailYtLink').href = ytUrl;
        $('detailYtLink').textContent = tiktokUrl ? (sourceInfo.sourceLabel || 'TikTok ↗') : vimeoUrl ? (sourceInfo.sourceLabel || 'Vimeo ↗') : 'YouTube ↗';
      }
    }
    const heart = $('detailNote');
    /* #2165: 남의 트리(방문·공유·예시)에서는 마음 줄 이름표를 '내가 남긴 마음'이 아니라 '남긴 마음'으로 쓴다.
       소유 판정은 요약 판(wide-info-panel.js)과 같은 한 벌(parent LT41 source·writable·demoData)이다. */
    const noteLabel = $('detailNoteLabel');
    if (noteLabel) {
      let own = false;
      try {
        const lt41 = globalThis.parent?.LT41 || globalThis.LT41 || null;
        own = !!(lt41 && lt41.source === 'server' && lt41.writable === true && lt41.tree && !lt41.tree.demoData);
      } catch {}
      const key = own ? 'detail.momentNoteMine' : 'detail.momentNoteOther';
      const text = globalThis.LT41_I18N?.t?.(key);
      noteLabel.textContent = text && text !== key ? text : (own ? '내가 남긴 마음' : '남긴 마음');
    }
    heart.textContent = n.note || '';
    heart.closest('.section').hidden = !n.note;
    const treeName = document.getElementById('treeTitleText')?.textContent?.trim() || '';
    $('dBasic').innerHTML =
      `<b>${escHtml(emotionText(n.emotion))}</b> · ${escHtml(date)}${n.first ? ' <span class="firstMark" title="${tr(\"map.firstMoment\", {}, \"첫 순간\")}">●</span>' : ''}${treeName ? ` · ${escHtml(treeName)}` : ''}${tagWords.length ? ` · ${escHtml(tagWords.join(' · '))}` : ''}`;
    // #1865: the detail panel of a public map shows the same quiet count line.
    void import('/v41/same-moment-appeal.mjs').then(({ mountSameMomentSlot }) => {
      const anchor = $('dBasic')?.closest('.section');
      if (anchor && state.selected?.id === n.id) mountSameMomentSlot({ anchor, momentId: n.id });
    }).catch(() => {});
    /* #1921 8: 나가는 연결은 받는 쪽(to), 들어오는 연결은 보내는 쪽(from)이 이어진 순간이다 — 가지 끝에서 자기 자신을 보이지 않는다. */
    const linked = (list, end) => list.map(e => ({ e, m: byId[e[end]] })).filter(x => x.m && x.m.id !== n.id);
    const outs = linked(LTDEMO.edges.filter(e => e.kind === 'parent' && e.from === n.id), 'to');
    const ins = linked(LTDEMO.edges.filter(e => e.kind === 'parent' && e.to === n.id), 'from');
    const row = x =>
      `<button type="button" class="connCard" data-id="${escHtml(x.m.id)}"><span class="connName">${escHtml(autoTitleOf(x.m).clean)}</span>${x.e.reason && x.e.reason !== '관련 순간' ? `<span class="connWhy">${escHtml(x.e.reason)}</span>` : ''}</button>`;
    const pick = outs.length ? outs : ins;
    $('dConn').innerHTML = pick.length
      ? pick.slice(0, 3).map(row).join('')
      : `<span class="connNone">${escHtml(tr('map.noConnectedMoments', {}, '이어진 순간이 아직 없어요'))}</span>`;
    /* '여기부터 이어 보기'는 이 순간에서 이어진 길이 있을 때만 — 보드의 detailButtonState와 같은 뜻이다. */
    const cin = $('cinemaFromMoment'),
      canGo = outs.length > 0;
    cin.disabled = !canGo;
    cin.title = canGo ? '' : tr('map.noPathFromHere', {}, '이 순간에서 이어진 길이 없어요');
    // #2347: 반응 줄은 단추 줄(#detailActions) 바로 아래 — 공용 한 벌을 쓴다.
    void import('/v41/detail-reactions.mjs').then(({ mountDetailReactions }) => {
      const anchor = $('detailActions');
      if (anchor && state.selected?.id === n.id) mountDetailReactions({ anchor, momentId: n.id });
    }).catch(() => {});
  }
  function closeDetail() {
    const id = state.selected?.id;
    $('detail').classList.remove('open');
    hideMoreMenu();
    resize();
    typeof draw === 'function' && draw();
    /* 닫은 뒤 초점은 누른 순간(캔버스 위 그 순간)으로 돌아간다 — 캔버스가 그 순간을 이고 있으므로 캔버스로 초점을 돌리고 표시를 남긴다. */
    if (id) canvas.dataset.ltFocusMoment = id;
    canvas.focus({ preventScroll: true });
  }
  function hideMoreMenu() {
    const menu = $('detailMoreMenu'),
      btn = $('detailMoreBtn');
    if (!menu || !btn) return;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  }
  let mapViewerSerial = 0;
  let viewerMoment = null;
  let viewerOpener = null;
  function openViewer({ moment: n = state.selected, autoplay = true } = {}) {
    if (!n) return;
    const serial = ++mapViewerSerial;
    viewerMoment = { id: n.id, autoplay };
    const { clean } = autoTitleOf(n);
    $('vTitle').textContent = clean;
    const media = detailMediaHTML(n);
    try { $('viewerMedia')._ltMarkerCleanup?.(); } catch {}
    $('viewerMedia')._ltMarkerCleanup = null;
    $('viewerMedia').innerHTML =
      media ||
      `<div class="detail-label" style="padding:22px">${escHtml(tr('map.noViewerMedia', {}, '크게 볼 사진이나 영상이 없어요'))}</div>`;
    $('vMeta').textContent = [emotionText(n.emotion), dateText(n.date), n.note].filter(Boolean).join(' · ');
    // #1865: add the count inside the opened moment viewer, never over the video.
    void import('/v41/same-moment-appeal.mjs').then(({mountSameMomentSlot})=>{
      if(serial!==mapViewerSerial)return;
      mountSameMomentSlot({anchor:$('vMeta'),momentId:n.id});
    }).catch(()=>{});
    const v = $('ltViewer');
    if (!v.classList.contains('open')) {
      viewerOpener = document.activeElement;
      rememberMapOpener(v, viewerOpener);
      recordMapOverlay('ltViewer');
    }
    v.classList.add('open');
    v.setAttribute('aria-hidden', 'false');
    if (document.documentElement.dataset.ltA11y !== 'on') $('closeViewer').focus();
    const raw = LTDEMO.moments.find(moment => moment.id === n.id);
    const source = raw?.url || raw?.externalUrl || '';
    const descriptor = source && window.LTMedia?.describe(source);
    if (descriptor?.kind === 'tiktok' || descriptor?.kind === 'vimeo') {
      // #791: 틱톡·비메오 크게 보기는 공용 빛상자로 연다(구간·신호는 media-preview가 맡는다).
      window.LTMedia?.openLightbox?.(source, clean, descriptor.kind === 'tiktok', { startSeconds: raw?.startSeconds, endSeconds: raw?.endSeconds });
      return;
    }
    if (descriptor?.kind === 'youtube' && descriptor.videoId) {
      // 사용자가 재생 표시 또는 크게 보기를 누른 뒤에만 iframe 하나를 만듭니다.
      void Promise.all([import('/v41/book-usability.mjs'), import('/v41/moment-markers.mjs')]).then(([{ embedUrl }, markers]) => {
        if (serial !== mapViewerSerial || !v.classList.contains('open')) return;
        const root = $('viewerMedia').querySelector('.lt-media');
        const body = root?.querySelector('.lt-media-body');
        const embed = embedUrl(descriptor.videoId, descriptor.startSeconds || 0, window.LT41_I18N?.getLang?.() || '');
        if (!body || !embed) {
          if (root) window.LTMedia?.applyNoEmbed?.(root);
          return;
        }
        const segments = markers.segmentsForViewer({ url: source, videoId: descriptor.videoId, platform: 'youtube' }, window);
        const iframe = document.createElement('iframe');
        iframe.className = 'lt-yt-frame';
        const src = new URL(embed);
        if (!autoplay) src.searchParams.set('autoplay', '0');
        // #2814: 이 영상에 담은 순간들이 있으면 재생기와 IFrame API로 현재 시각·구간 이동을 주고받는다.
        if (segments.length) {
          src.searchParams.set('enablejsapi', '1');
          src.searchParams.set('origin', location.origin);
        }
        iframe.src = src.href;
        iframe.title = n.title || tr('map.youtubeVideoTitle', {}, 'YouTube 영상');
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
        iframe.allowFullscreen = true;
        iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        // #2985: '불러오기' 단추가 초점을 가진 채 iframe으로 바뀌면 초점이 몸통으로 떨어진다 — 덮개 안에 남긴다.
        const focusWasInBody = body.contains(document.activeElement);
        body.replaceChildren(iframe);
        if (focusWasInBody && v.classList.contains('open')) $('closeViewer')?.focus?.({ preventScroll: true });
        if (segments.length) {
          $('viewerMedia')._ltMarkerCleanup?.();
          const markerHost = document.createElement('div');
          markerHost.className = 'lt-moment-markers';
          markerHost.dataset.ltMarkers = '1';
          body.after(markerHost);
          let bridge = null, bar = null;
          const seek = segment => {
            if (bridge) bridge.seekAndPlay(segment.start);
            if (bar) bar.setCurrentTime(segment.start);
          };
          bar = markers.createMomentMarkerBar(markerHost, { segments, onSeek: seek, currentTime: 0 });
          bridge = markers.youtubeMarkerBridge(iframe, {
            origin: src.origin,
            onTime: time => bar?.setCurrentTime(time),
            win: window
          });
          $('viewerMedia')._ltMarkerCleanup = () => {
            bridge?.cleanup();
            bar?.destroy();
            markerHost.remove();
          };
        }
      }).catch(() => {
        if (serial === mapViewerSerial) {
          const root = $('viewerMedia').querySelector('.lt-media');
          if (root) window.LTMedia?.applyNoEmbed?.(root);
        }
      });
    }
  }
  function refreshViewer() {
    if (!viewerMoment) return;
    openViewer({ moment: byId[viewerMoment.id], autoplay: viewerMoment.autoplay });
  }
  const mapOverlay = () => history.state?.lt56Overlay || (history.state?.lt56Viewer ? 'ltViewer' : null);
  function recordMapOverlay(id) {
    if (mapOverlay() === id) return;
    try { history.pushState({ ...history.state, lt56Overlay: id, lt56Viewer: id === 'ltViewer' }, ''); } catch {}
  }
  function consumeMapOverlay(id) {
    if (mapOverlay() === id) history.back();
  }
  function rememberMapOpener(overlay, opener) {
    document.dispatchEvent(new CustomEvent('lt:view-overlay-opening', { detail: { overlay, opener } }));
  }
  function closeViewer() {
    mapViewerSerial++;
    const v = $('ltViewer');
    if (!v.classList.contains('open')) return;
    consumeMapOverlay('ltViewer');
    try { $('viewerMedia')._ltMarkerCleanup?.(); } catch {}
    $('viewerMedia')._ltMarkerCleanup = null;
    $('viewerMedia').querySelectorAll('video').forEach(video => video.pause());
    // #1378: 숨겨 둔 iframe에서 소리가 이어지지 않도록 DOM 자체를 해제합니다.
    $('viewerMedia').replaceChildren();
    v.classList.remove('open');
    v.setAttribute('aria-hidden', 'true');
    viewerMoment = null;
    if (document.documentElement.dataset.ltA11y !== 'on') viewerOpener?.focus({ preventScroll: true });
    viewerOpener = null;
  }
  // #1298: 크게 보기 기록을 뒤로 가기로 되돌리면 상세 판은 그대로 두고 창만 닫는다.
  addEventListener('popstate', () => {
    const target = mapOverlay();
    if (target !== 'lightbox' && document.querySelector('.lt-lightbox')) LTMedia.closeLightbox();
    if (target !== 'ltViewer' && $('ltViewer').classList.contains('open')) closeViewer();
    if (target !== 'branchChooser' && $('branchChooser').classList.contains('open')) dismissBranchChooser();
  });
  document.addEventListener('lt-media-lightbox-open', () => recordMapOverlay('lightbox'));
  document.addEventListener('lt-media-lightbox-close', event => {
    if (!event.detail?.replacing) consumeMapOverlay('lightbox');
  });
  document.addEventListener('click', event => {
    const chooser = $('branchChooser');
    if (document.querySelector('.lt-lightbox,#ltViewer.open') || !chooser.classList.contains('open') || chooser.contains(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    dismissBranchChooser();
  }, true);
  // #1378: 좁은 상세 판에는 썸네일과 재생 표시만 둡니다.
  // 공용 미디어의 document 캡처 리스너보다 먼저 받아 카드 안 iframe 생성을 막습니다.
  window.addEventListener('click', event => {
    if (!event.target.closest?.('#detailPlayer [data-lt-play]')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openViewer();
  }, true);
  const mapVideoFrames = new MutationObserver(() => {
    for (const frame of $('viewerMedia').querySelectorAll('iframe.lt-yt-frame')) {
      if (frame.dataset.mapStatusChecked) continue;
      frame.dataset.mapStatusChecked = '1';
      const root = frame.closest('.lt-media');
      const videoId = globalThis.LTYouTubeId?.extractYoutubeId?.(root?.dataset.ltUrl || '')
        || (root?.dataset.ltUrl || '').match(/(?:youtu\.be\/|[?&]v=|\/shorts\/)([A-Za-z0-9_-]{11})/)?.[1];
      const unavailable = () => {
        if (!frame.isConnected || !root?.isConnected) return;
        frame.remove();
        window.LTMedia?.applyNoEmbed?.(root);
      };
      frame.addEventListener('error', unavailable, { once: true });
      if (videoId) void import('/v41/video-status.mjs')
        .then(module => module.fetchVideoStatus(videoId))
        .then(status => { if (['noembed', 'gone', 'private'].includes(status)) unavailable(); })
        .catch(() => {});
      const controller = new AbortController();
      const removed = new MutationObserver(() => {
        if (!frame.isConnected) { controller.abort(); removed.disconnect(); }
      });
      removed.observe($('viewerMedia'), { childList: true, subtree: true });
      window.addEventListener('message', event => {
        if (!frame.isConnected || event.source !== frame.contentWindow ||
            !['https://www.youtube.com', 'https://www.youtube-nocookie.com'].includes(event.origin)) return;
        let data = event.data;
        if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return; } }
        if (data?.event === 'onError' && [2, 5, 100, 101, 150, 153].includes(Number(data.info))) unavailable();
      }, { signal: controller.signal });
    }
  });
  mapVideoFrames.observe($('viewerMedia'), { childList: true, subtree: true });
  function wireDetail() {
    const back = $('detailClose');
    if (back) back.onclick = closeDetail;
    const titleToggle = $('detailTitleToggle');
    if (titleToggle)
      titleToggle.onclick = () => {
        const expanded = $('detailTitle').classList.toggle('is-expanded');
        titleToggle.textContent = expanded ? tr('map.detailTitleCollapse', {}, '제목 접기') : tr('map.detailTitleToggle', {}, '제목 전체 보기');
        titleToggle.setAttribute('aria-expanded', String(expanded));
      };
    const open = $('detailOpen');
    if (open) open.onclick = () => openViewer();
    const closeV = $('closeViewer');
    if (closeV) closeV.onclick = closeViewer;
    const cin = $('cinemaFromMoment');
    if (cin)
      cin.onclick = () => {
        if (cin.disabled) return;
        startPlayback();
      };
    const moreBtn = $('detailMoreBtn'),
      moreMenu = $('detailMoreMenu');
    if (moreBtn && moreMenu) {
      moreBtn.onclick = e => {
        e.stopPropagation();
        const openNow = moreMenu.hidden;
        moreMenu.hidden = !openNow;
        moreBtn.setAttribute('aria-expanded', String(openNow));
      };
    }
    const help = $('detailHelpBtn');
    if (help)
      help.onclick = () => {
        hideMoreMenu();
        $('helpBtn')?.click();
      };
    const conn = $('dConn');
    if (conn)
      conn.onclick = e => {
        const b = e.target.closest?.('.connCard');
        if (!b) return;
        const n = byId[b.dataset.id];
        if (n) {
          closeDetail();
          selectMoment(n, true);
        }
      };
    const viewer = $('ltViewer');
    if (viewer)
      viewer.onclick = e => {
        if (e.target === viewer) closeViewer();
      };
  }
  wireDetail();
  // Esc: 판이 열려 있으면 판만 닫고 초점을 누른 순간으로 돌린다(캔버스의 Esc=선택 풀기보다 먼저 — 캡처 단계).
  addEventListener(
    'keydown',
    e => {
      // #1865: while the public tree list (dialog) is open, Esc closes only that list.
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.lt-lightbox,dialog.lt-same-moment-dialog[open]')) return;
      if ($('ltViewer')?.classList.contains('open')) {
        e.preventDefault();
        e.stopPropagation();
        closeViewer();
        return;
      }
      if ($('branchChooser').classList.contains('open')) {
        e.preventDefault();
        e.stopPropagation();
        dismissBranchChooser();
        return;
      }
      if (
        $('detailMoreMenu') &&
        !$('detailMoreMenu').hidden &&
        !e.target.closest?.('#detailMoreBtn')
      ) {
        e.preventDefault();
        e.stopPropagation();
        hideMoreMenu();
        $('detailMoreBtn')?.focus();
        return;
      }
      if ($('detail')?.classList.contains('open')) {
        e.preventDefault();
        e.stopPropagation();
        closeDetail();
      }
    },
    true
  );
  document.addEventListener('click', e => {
    if ($('detailMoreMenu')?.hidden) return;
    if (e.target.closest?.('#detailMoreBtn') || e.target.closest?.('#detailMoreMenu')) return;
    hideMoreMenu();
  });
  return {autoTitleOf,paintDetail,measureTitleToggle,closeDetail,openViewer,refreshViewer,closeViewer,recordMapOverlay,consumeMapOverlay,rememberMapOpener,hideMoreMenu};
}
