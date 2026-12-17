// #2251 4·5단계 C·D 시험판: 결산 세로 영상·그래픽을 브라우저 canvas에 그린다.
// 그리는 것은 글자와 우리 그림(선·원·둥근 사각형·나무)뿐이다 — 그림 파일·영상 화면·썸네일·사진은
// 읽지도, 그리지도 않는다(drawImage·Image 를 이 파일에서 쓰지 않는다).
// 좌표는 모두 1080×1920 설계 단위이고, 부르는 쪽이 캔버스 크기에 맞춰 배율만 바꾼다.
import { RECAP_WIDTH, RECAP_HEIGHT, RECAP_SECONDS, RECAP_SCENE_COUNT, recapScenes, recapWord, recapLang, recapDateLabel } from './recap-data.mjs';

// identity.css의 --lt-* 토큰과 같은 값(캔버스는 CSS 변수를 못 읽는 환경도 있어 대비값을 둔다).
export const RECAP_FALLBACK_PALETTE = Object.freeze({
  stage: '#040407', stage2: '#0a0a11',
  pearl: '#f5f1e9', muted: '#9b98a6',
  gold: '#ffe6a6', goldDeep: '#e6b14c', line: 'rgba(255,255,255,.14)',
  rose: '#d88f9c',
  groups: Object.freeze(['#c9748a', '#8f7fc0', '#5a9aa6', '#c59a3c', '#6f9a7a', '#6b86c2'])
});

export function recapPalette(doc) {
  const read = (name) => {
    try {
      const value = doc?.defaultView?.getComputedStyle?.(doc.documentElement).getPropertyValue(name);
      return String(value || '').trim();
    } catch { return ''; }
  };
  const groups = RECAP_FALLBACK_PALETTE.groups.map((fallback, index) => read(`--lt-group-${index + 1}`) || fallback);
  return {
    stage: read('--lt-stage') || RECAP_FALLBACK_PALETTE.stage,
    stage2: read('--lt-stage-2') || RECAP_FALLBACK_PALETTE.stage2,
    pearl: read('--lt-pearl') || RECAP_FALLBACK_PALETTE.pearl,
    muted: read('--lt-muted') || RECAP_FALLBACK_PALETTE.muted,
    gold: read('--lt-gold') || RECAP_FALLBACK_PALETTE.gold,
    goldDeep: read('--lt-gold-deep') || RECAP_FALLBACK_PALETTE.goldDeep,
    line: read('--lt-line') || RECAP_FALLBACK_PALETTE.line,
    rose: read('--lt-rose') || RECAP_FALLBACK_PALETTE.rose,
    groups
  };
}

const clamp01 = (value) => Math.max(0, Math.min(1, value));
const easeOut = (value) => 1 - Math.pow(1 - clamp01(value), 3);
const FONT_STACK = '"Pretendard Variable", Pretendard, "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';

function setFont(ctx, px, weight = 600) {
  ctx.font = `${weight} ${Math.round(px)}px ${FONT_STACK}`;
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// 글자를 폭 안에 맞춰 줄바꿈한다. 낱말 하나가 폭보다 길면 글자 단위로 나눈다.
export function wrapCanvasLines(ctx, text, maxWidth) {
  const source = String(text ?? '');
  const lines = [];
  for (const paragraph of source.split(/\r?\n/)) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let line = '';
    const push = () => { if (line) { lines.push(line); line = ''; } };
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) { line = candidate; continue; }
      push();
      if (ctx.measureText(word).width <= maxWidth) { line = word; continue; }
      let piece = '';
      for (const ch of [...word]) {
        if (piece && ctx.measureText(piece + ch).width > maxWidth) { lines.push(piece); piece = ''; }
        piece += ch;
      }
      line = piece;
    }
    push();
  }
  return lines.length ? lines : [''];
}

function fitFontSize(ctx, text, { maxWidth, maxPx, minPx, weight = 700, maxLines = 2 }) {
  let size = maxPx;
  while (size > minPx) {
    setFont(ctx, size, weight);
    const lines = wrapCanvasLines(ctx, text, maxWidth);
    if (lines.length <= maxLines) return { size, lines };
    size -= 4;
  }
  setFont(ctx, minPx, weight);
  return { size: minPx, lines: wrapCanvasLines(ctx, text, maxWidth).slice(0, maxLines) };
}

function drawBackground(ctx, palette) {
  const gradient = ctx.createLinearGradient(0, 0, 0, RECAP_HEIGHT);
  gradient.addColorStop(0, palette.stage2);
  gradient.addColorStop(0.55, palette.stage);
  gradient.addColorStop(1, palette.stage2);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, RECAP_WIDTH, RECAP_HEIGHT);
  const glow = ctx.createRadialGradient(RECAP_WIDTH / 2, 760, 40, RECAP_WIDTH / 2, 760, 780);
  glow.addColorStop(0, 'rgba(238,190,104,.10)');
  glow.addColorStop(1, 'rgba(238,190,104,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, RECAP_WIDTH, RECAP_HEIGHT);
}

function drawFrame(ctx, palette) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,230,166,.42)';
  ctx.lineWidth = 3;
  roundRect(ctx, 40, 40, RECAP_WIDTH - 80, RECAP_HEIGHT - 80, 42);
  ctx.stroke();
  ctx.restore();
}

function drawKicker(ctx, text, palette) {
  setFont(ctx, 46, 700);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = palette.gold;
  ctx.fillText(String(text ?? ''), RECAP_WIDTH / 2, 300);
  ctx.strokeStyle = 'rgba(230,177,76,.65)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(RECAP_WIDTH / 2 - 90, 352);
  ctx.lineTo(RECAP_WIDTH / 2 + 90, 352);
  ctx.stroke();
}

function drawProgressDots(ctx, sceneIndex, palette) {
  const total = RECAP_SCENE_COUNT;
  const gap = 46;
  const startX = RECAP_WIDTH / 2 - ((total - 1) * gap) / 2;
  const y = RECAP_HEIGHT - 132;
  for (let i = 0; i < total; i += 1) {
    ctx.beginPath();
    ctx.arc(startX + i * gap, y, i === sceneIndex ? 11 : 7, 0, Math.PI * 2);
    ctx.fillStyle = i === sceneIndex ? palette.gold : 'rgba(245,241,233,.34)';
    ctx.fill();
  }
}

function drawTextBlock(ctx, { big, unit, sub, toneColor, palette, quiet = false }) {
  const maxWidth = RECAP_WIDTH - 220;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (!quiet) {
    // 감정 색 은은한 원 — 글자 뒤에만 옅게 깔아 글자 가독성은 그대로 둔다.
    const halo = ctx.createRadialGradient(RECAP_WIDTH / 2, 900, 30, RECAP_WIDTH / 2, 900, 520);
    halo.addColorStop(0, toneColor + '38');
    halo.addColorStop(1, toneColor + '00');
    ctx.fillStyle = halo;
    ctx.fillRect(140, 360, RECAP_WIDTH - 280, 1100);
  }
  // 큰 글자(제목·가수·감정·첫 순간): 두 줄까지 폭에 맞춘다.
  const bigFit = fitFontSize(ctx, big, { maxWidth, maxPx: 132, minPx: 58, weight: 700, maxLines: 2 });
  const lineHeightBig = bigFit.size * 1.24;
  const unitSize = unit ? 62 : 0;
  const subSize = sub ? 52 : 0;
  const totalHeight = bigFit.lines.length * lineHeightBig + (unit ? unitSize * 1.5 : 0) + (sub ? subSize * 2.1 : 0);
  let y = 880 - totalHeight / 2 + lineHeightBig / 2;
  setFont(ctx, bigFit.size, 700);
  ctx.fillStyle = palette.pearl;
  for (const line of bigFit.lines) {
    ctx.fillText(line, RECAP_WIDTH / 2, y);
    y += lineHeightBig;
  }
  if (unit) {
    setFont(ctx, unitSize, 600);
    ctx.fillStyle = toneColor;
    ctx.fillText(unit, RECAP_WIDTH / 2, y - lineHeightBig / 2 + unitSize * 0.95);
    y += unitSize * 1.5;
  }
  if (sub) {
    setFont(ctx, subSize, 500);
    ctx.fillStyle = palette.muted;
    ctx.fillText(sub, RECAP_WIDTH / 2, y + subSize * 0.4);
  }
}

// 나무 그림: 뿌리에서 가지로 퍼지며 자란다. g=0..1(성장률), 성장한 끝마다 감정 색 열매(순간)가 맺힌다.
const TREE_LEVELS = 5;
function drawTree(ctx, { cx, baseY, scale = 1, grow = 1, toneColor, palette, moments = 0 }) {
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  const reached = clamp01(grow) * TREE_LEVELS;
  const tips = [];
  const branch = (x, y, angle, length, depth, width) => {
    const local = clamp01(reached - depth);
    if (local <= 0) return;
    const len = length * local;
    const x2 = x + Math.sin(angle) * len;
    const y2 = y - Math.cos(angle) * len;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = depth === 0 ? palette.goldDeep : palette.gold;
    ctx.globalAlpha = depth === 0 ? 0.95 : 0.82;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (depth >= TREE_LEVELS - 1) { tips.push({ x: x2, y: y2, local }); return; }
    if (local < 1) return;
    const spread = 0.5 + depth * 0.04;
    branch(x2, y2, angle - spread, length * 0.72, depth + 1, width * 0.66);
    branch(x2, y2, angle + spread * 0.92, length * 0.72, depth + 1, width * 0.66);
    if (depth < 2) branch(x2, y2, angle + (depth ? -0.12 : 0.1), length * 0.62, depth + 1, width * 0.58);
  };
  branch(0, 0, 0, 330, 0, 26);
  // 땅: 옅은 호.
  ctx.beginPath();
  ctx.ellipse(0, 14, 250, 26, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,230,166,.10)';
  ctx.fill();
  // 잔가지 끝마다 옅은 잎을 두고, 담은 순간 수만큼(최소 1, 최대 끝 수) 감정 색 열매를 맺힌다.
  for (const tip of tips) {
    const leafR = 9 * easeOut(tip.local);
    if (leafR <= 0.5) continue;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, leafR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,230,166,.42)';
    ctx.fill();
  }
  const blossomCount = moments > 0 ? Math.min(tips.length, Math.max(1, moments)) : tips.length;
  for (let i = 0; i < blossomCount; i += 1) {
    const tip = tips[i];
    const r = 21 * easeOut(tip.local);
    if (r <= 0.5) continue;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, r + 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.10)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, r, 0, Math.PI * 2);
    ctx.fillStyle = toneColor;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(tip.x - r * 0.28, tip.y - r * 0.28, r * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(245,241,233,.85)';
    ctx.fill();
  }
  ctx.restore();
}

function sceneTone(scene, palette) {
  const index = (Math.max(1, Number(scene?.tone) || 1) - 1) % palette.groups.length;
  return palette.groups[index];
}

// 한 장면을 그린다. p=0..1은 그 장면 안의 진행(등장·나무 성장). still=true면 등장/퇴장 없이 완성된 모습.
function drawScene(ctx, scene, sceneIndex, p, { palette, still = false, stats = null }) {
  const toneColor = sceneTone(scene, palette);
  ctx.save();
  if (!still) {
    const fadeIn = clamp01(p / 0.16);
    const fadeOut = clamp01((1 - p) / 0.10);
    ctx.globalAlpha = Math.min(1, fadeIn, fadeOut === 0 ? 0 : fadeOut);
    const lift = (1 - easeOut(p / 0.4)) * 36;
    ctx.translate(0, lift);
  }
  drawKicker(ctx, scene.kicker, palette);
  if (scene.id === 'tree') {
    drawTree(ctx, {
      cx: RECAP_WIDTH / 2,
      baseY: 1430,
      scale: 0.96,
      grow: still ? 1 : clamp01(p / 0.82),
      toneColor,
      palette,
      moments: Math.max(1, Number(stats?.momentCount) || 0)
    });
    setFont(ctx, 62, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.gold;
    ctx.fillText(scene.big || '', RECAP_WIDTH / 2, 1640);
    setFont(ctx, 46, 500);
    ctx.fillStyle = palette.muted;
    ctx.fillText(scene.sub || '', RECAP_WIDTH / 2, 1720);
  } else if (scene.id === 'ending') {
    // 엔딩 카드: 작은 나무 문장 아래 제목·한 줄·연도.
    drawTree(ctx, { cx: RECAP_WIDTH / 2, baseY: 990, scale: 0.6, grow: 1, toneColor, palette, moments: 1 });
    const fit = fitFontSize(ctx, scene.big, { maxWidth: RECAP_WIDTH - 220, maxPx: 116, minPx: 56, weight: 700, maxLines: 2 });
    const lineH = fit.size * 1.24;
    let y = 1180 - ((fit.lines.length - 1) * lineH) / 2;
    setFont(ctx, fit.size, 700);
    ctx.fillStyle = palette.pearl;
    for (const line of fit.lines) { ctx.fillText(line, RECAP_WIDTH / 2, y); y += lineH; }
    const after = y - lineH + fit.size * 0.85;
    setFont(ctx, 52, 500);
    ctx.fillStyle = palette.muted;
    ctx.fillText(scene.sub || '', RECAP_WIDTH / 2, after + 80);
    setFont(ctx, 44, 600);
    ctx.fillStyle = palette.rose;
    ctx.fillText(recapWord(recapLang(stats?.lang), 'recap.scene.endingKicker'), RECAP_WIDTH / 2, after + 180);
    setFont(ctx, 46, 600);
    ctx.fillStyle = palette.gold;
    ctx.fillText(String(stats?.yearLabel || ''), RECAP_WIDTH / 2, after + 270);
  } else {
    drawTextBlock(ctx, { big: scene.big, unit: scene.unit, sub: scene.sub, toneColor, palette });
  }
  drawProgressDots(ctx, sceneIndex, palette);
  ctx.restore();
}

function applyCanvasScale(ctx, width, height) {
  ctx.save();
  ctx.setTransform(width / RECAP_WIDTH, 0, 0, height / RECAP_HEIGHT, 0, 0);
}

// 영상의 한 프레임: time(초)으로 장면과 성장률이 정해진다.
export function drawRecapFrame(ctx, { width = RECAP_WIDTH, height = RECAP_HEIGHT, time = 0, duration = RECAP_SECONDS, stats, lang = 'ko', palette } = {}) {
  const colors = palette || RECAP_FALLBACK_PALETTE;
  const scenes = recapScenes(stats, lang);
  const total = Math.max(0.3, Number(duration) || RECAP_SECONDS);
  const segment = total / RECAP_SCENE_COUNT;
  const safeTime = Math.max(0, Math.min(total - 1e-4, Number(time) || 0));
  const sceneIndex = Math.min(RECAP_SCENE_COUNT - 1, Math.floor(safeTime / segment));
  const p = clamp01((safeTime - sceneIndex * segment) / segment);
  applyCanvasScale(ctx, width, height);
  drawBackground(ctx, colors);
  drawFrame(ctx, colors);
  drawScene(ctx, scenes[sceneIndex], sceneIndex, p, { palette: colors, stats: { ...stats, lang } });
  ctx.restore();
}

// 미리보기 한 장면(완성된 모습).
export function drawRecapStill(ctx, { width = RECAP_WIDTH, height = RECAP_HEIGHT, sceneIndex = 0, stats, lang = 'ko', palette } = {}) {
  const colors = palette || RECAP_FALLBACK_PALETTE;
  const scenes = recapScenes(stats, lang);
  const index = Math.max(0, Math.min(RECAP_SCENE_COUNT - 1, Number(sceneIndex) || 0));
  applyCanvasScale(ctx, width, height);
  drawBackground(ctx, colors);
  drawFrame(ctx, colors);
  drawScene(ctx, scenes[index], index, 1, { palette: colors, still: true, stats: { ...stats, lang } });
  ctx.restore();
}

// D 그래픽(PNG): 'tree' 나무 그림 · 'title' 순간 제목 카드 · 'note' 한마디 자막 · 'ending' 엔딩 카드.
// transparent=true면 바탕(무대 그라데이션·테두리)을 지우고 내용만 남긴다 — 편집 영상 위에 얹기 좋다.
export function drawRecapGraphic(ctx, { width = RECAP_WIDTH, height = RECAP_HEIGHT, kind = 'tree', stats, lang = 'ko', palette, transparent = false } = {}) {
  const colors = palette || RECAP_FALLBACK_PALETTE;
  const L = recapLang(lang);
  const w = (key, vars) => recapWord(L, key, vars);
  const name = String(stats?.treeName || '').trim();
  const titleLine = name ? w('recap.scene.titleLine', { name }) : w('recap.scene.titleFallback');
  const toneColor = colors.groups[(Math.max(1, Number(stats?.topEmotion?.tone) || 1) - 1) % colors.groups.length];
  applyCanvasScale(ctx, width, height);
  ctx.clearRect(0, 0, RECAP_WIDTH, RECAP_HEIGHT);
  if (!transparent) {
    drawBackground(ctx, colors);
    drawFrame(ctx, colors);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (kind === 'tree') {
    drawKicker(ctx, w('recap.scene.endingKicker'), colors);
    drawTree(ctx, {
      cx: RECAP_WIDTH / 2, baseY: 1410, scale: 1.02, grow: 1, toneColor, palette: colors,
      moments: Math.max(1, Number(stats?.momentCount) || 0)
    });
    setFont(ctx, 62, 700);
    ctx.fillStyle = colors.gold;
    ctx.fillText(titleLine, RECAP_WIDTH / 2, 1640);
    setFont(ctx, 44, 500);
    ctx.fillStyle = colors.muted;
    ctx.fillText(String(stats?.yearLabel || ''), RECAP_WIDTH / 2, 1722);
  } else if (kind === 'title') {
    const card = { x: 90, y: 520, w: RECAP_WIDTH - 180, h: 880 };
    ctx.save();
    roundRect(ctx, card.x, card.y, card.w, card.h, 48);
    ctx.fillStyle = 'rgba(10,10,17,.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,166,.45)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    setFont(ctx, 44, 700);
    ctx.fillStyle = colors.gold;
    ctx.fillText(w('recap.graphic.titleKicker'), RECAP_WIDTH / 2, card.y + 120);
    const title = stats?.firstMoment?.title || w('recap.scene.untitled');
    const fit = fitFontSize(ctx, title, { maxWidth: card.w - 160, maxPx: 104, minPx: 54, weight: 700, maxLines: 4 });
    const lineH = fit.size * 1.28;
    let y = card.y + card.h / 2 - ((fit.lines.length - 1) * lineH) / 2 - 30;
    setFont(ctx, fit.size, 700);
    ctx.fillStyle = colors.pearl;
    for (const line of fit.lines) { ctx.fillText(line, RECAP_WIDTH / 2, y); y += lineH; }
    const dateText = recapDateLabel(stats?.firstMoment?.date || '', L);
    if (dateText) {
      setFont(ctx, 50, 500);
      ctx.fillStyle = colors.muted;
      ctx.fillText(dateText, RECAP_WIDTH / 2, card.y + card.h - 130);
    }
    ctx.beginPath();
    ctx.arc(RECAP_WIDTH / 2, card.y + 190, 14, 0, Math.PI * 2);
    ctx.fillStyle = toneColor;
    ctx.fill();
  } else if (kind === 'note') {
    const note = String(stats?.noteMoment?.note || '').trim();
    const fit = fitFontSize(ctx, note || w('recap.scene.untitled'), { maxWidth: RECAP_WIDTH - 260, maxPx: 96, minPx: 54, weight: 600, maxLines: 5 });
    const lineH = fit.size * 1.42;
    const lines = fit.lines;
    const startY = 980 - ((lines.length - 1) * lineH) / 2;
    setFont(ctx, fit.size, 600);
    for (let i = 0; i < lines.length; i += 1) {
      const y = startY + i * lineH;
      const textWidth = ctx.measureText(lines[i]).width;
      const padX = 44, padY = fit.size * 0.36;
      ctx.save();
      roundRect(ctx, RECAP_WIDTH / 2 - textWidth / 2 - padX, y - fit.size / 2 - padY / 2, textWidth + padX * 2, fit.size + padY, fit.size * 0.6);
      ctx.fillStyle = 'rgba(4,4,7,.78)';
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = colors.pearl;
      ctx.fillText(lines[i], RECAP_WIDTH / 2, y);
    }
    ctx.beginPath();
    ctx.moveTo(RECAP_WIDTH / 2 - 70, startY + (lines.length - 1) * lineH + fit.size * 1.25);
    ctx.lineTo(RECAP_WIDTH / 2 + 70, startY + (lines.length - 1) * lineH + fit.size * 1.25);
    ctx.strokeStyle = colors.rose;
    ctx.lineWidth = 4;
    ctx.stroke();
  } else if (kind === 'ending') {
    drawKicker(ctx, w('recap.scene.endingKicker'), colors);
    drawTree(ctx, { cx: RECAP_WIDTH / 2, baseY: 960, scale: 0.6, grow: 1, toneColor, palette: colors, moments: 1 });
    const fit = fitFontSize(ctx, titleLine, { maxWidth: RECAP_WIDTH - 220, maxPx: 116, minPx: 56, weight: 700, maxLines: 2 });
    const lineH = fit.size * 1.24;
    let y = 1180 - ((fit.lines.length - 1) * lineH) / 2;
    setFont(ctx, fit.size, 700);
    ctx.fillStyle = colors.pearl;
    for (const line of fit.lines) { ctx.fillText(line, RECAP_WIDTH / 2, y); y += lineH; }
    setFont(ctx, 52, 500);
    ctx.fillStyle = colors.muted;
    ctx.fillText(w('recap.scene.endingNote'), RECAP_WIDTH / 2, 1350);
    setFont(ctx, 46, 600);
    ctx.fillStyle = colors.gold;
    ctx.fillText(String(stats?.yearLabel || ''), RECAP_WIDTH / 2, 1480);
  }
  ctx.restore();
}
