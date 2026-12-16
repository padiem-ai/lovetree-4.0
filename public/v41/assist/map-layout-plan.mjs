// #2622 방향은 사용자 문장에서만, 뜻이 비슷한 순간은 점검이 돌려준 첫 묶음에서만 고른다.
const directions = {
  left: /왼쪽|좌측|\bleft\b/i,
  right: /오른쪽|우측|\bright\b/i,
  up: /위쪽|위로|위에|상단|\b(up|top)\b/i,
  down: /아래(?:쪽)?|밑으로|하단|\b(down|bottom)\b/i
};

// UI → 지도 도구 → 이 모듈 순서이므로 UI를 역으로 불러오지 않는다. #2731 matchFindIntent와 같은 부탁만 받는다.
function findRequest(text) {
  return /찾아\s*(?:줘|주세요|주시겠어요|줄래|봐|볼래|줄\s*수\s*있어)/u.test(text)
    || /검색\s*해\s*(?:줘|주세요|줄래|봐|볼래)/u.test(text)
    || /\b(?:can|could)\s+you\s+(?:please\s+)?find\b/i.test(text)
    || /\bfind\b[\s\S]*\bfor\s+me\b/i.test(text)
    || /\b(?:search|look)\s+for\b/i.test(text);
}

export function mapIntent(question) {
  const text = question.normalize('NFC').trim();
  const restricted = /비공개|다른\s*(?:사람의?\s*)?트리|남의\s*트리|\bprivate\b/i;
  const edit = /(?:지워|옮겨|이동(?:\s*해)?|(?:삭제|공개)\s*해|바꿔|끊어|꺼|켜)\s*(?:줘|주세요|줄래|주실래요)?[.!?]*$|^(?:please\s+)?(?:delete|remove|publish|disconnect|move)\b/i;
  // 찾는 영상 속 움직임이나 이름은 지도 지시가 아니다. 별도의 편집 명령·제한된 범위는 그대로 검사한다.
  const find = findRequest(text);
  const combined = /지우고|지워\s*(?:줘|주)|(?:삭제|공개)(?:를|로)?\s*(?:하고|해|바꿔|꺼|켜|전환)|(?:연결|선)을?\s*(?:끊|이어|잇|추가)|\b(?:and|then)\s+(?:delete|remove|publish|disconnect)\b/i;
  if (find && !restricted.test(text) && !edit.test(text) && !combined.test(text)) return null;
  const matches = Object.keys(directions).filter(key => directions[key].test(text));
  const forbidden = /삭제|지워|지우|휴지통|공개(?:를|로)?\s*(?:해|하|로|설정|전환|바꿔|꺼|켜|부탁|[.!?]*$)|(?:선|연결)을?\s*(?:끊|이어|잇|추가)|\b(delete|remove|publish|public|disconnect)\b/i;
  // 방향을 언급한 설명·찾기 질문은 원래 대화로 보낸다. “2019년 것은 위로” 같은 짧은 지시도 받는다.
  const request = /옮|이동(?!하는)|모아|모으|배치|놓아|놔|정렬|합쳐|\b(move|place|group|arrange)\b/i;
  const short = /(?:쪽|측|위|아래|밑|상단|하단)(?:으로|로|에)?[.!\s]*$|\b(?:up|down|left|right)[.!\s]*$/i;
  const layout = matches.length ? request.test(text) || short.test(text)
    : /자리.{0,8}옮|배치.{0,10}(바꿔|추천|정리)|묶음.{0,8}(합쳐|옮겨)|모아\s*줘/.test(text);
  // 금지어 자체는 이름이나 설명에도 나온다. 이동과 섞였거나 지도 자체를 바꾸라는 명령일 때만 막는다.
  const subject = /지도|트리|묶음|순간|(?:^|\s)점|\b(map|tree|group|point|dot|moment)\b/i;
  if ((restricted.test(text) || forbidden.test(text)) && (layout || (subject.test(text) && edit.test(text)))) return { blocked: true };
  if (find || !layout) return null;
  if (matches.length > 1 || /지\s*(?:마|말)|말고|취소|\b(don't|not|cancel)\b/i.test(text)) return { blocked: true };
  return { text, direction: matches[0] || 'center' };
}

function suggestedGroup(review) {
  const together = review.findings?.find(f => f?.kind === 'scattered_moments' && Array.isArray(f.moment_ids) && f.moment_ids.length > 1);
  if (together) return together.moment_ids;
  // 가지 편집은 실행하지 않는다. 같은 쪽으로 옮기라는 점검 결과에서 점 번호만 취한다.
  const move = review.proposals?.find(p => p?.type === 'branch_move');
  if (!move?.branch_id) return [];
  return review.proposals.filter(p => p?.type === 'branch_move' && p.branch_id === move.branch_id).map(p => p.moment_id);
}

// 방향·동작을 떼고 남은 대상 전체를 판정한다. 방향 뒤에 범위가 더 붙어도 버리지 않는다.
function targetPhrase({ text, direction }) {
  const command = text.replace(/^(?:please\s+)?(?:move|place|arrange)\s+/i, '')
    .replace(/[.!?]+$/, '')
    .replace(/(?:옮겨|이동|모아|배치|놓아|놔|정렬|합쳐)\s*(?:해\s*)?(?:줘|주세요|줄래|주실래요)?$/, '').trim();
  const dest = directions[direction]?.exec(command);
  if (!dest) return command;
  if (!/^(?:으로|로|에)?$/.test(command.slice(dest.index + dest[0].length).trim())) return null;
  return command.slice(0, dest.index).trim().replace(/\s+to(?:\s+the)?$/i, '');
}

function wholeScope(phrase) {
  return phrase.replace(/(?:[을를은는만]?\s*(?:전체|모두|전부))?[을를은는만]?$/, '').trim();
}

export function mapTargets(intent, snap, review) {
  if (!intent?.direction || !['ok', 'partial', 'nothing'].includes(review?.status)) return [];
  const phrase = targetPhrase(intent);
  if (phrase === null) return [];
  const { groups, points, selected, cluster } = snap;
  const scope = wholeScope(phrase);
  const named = groups.filter(g => g.name && phrase.includes(g.name));
  const picked = groups.find(g => g.id === cluster);
  const hints = suggestedGroup(review);
  // 연도와 점검 결과도 대상 전체가 일치할 때만 쓴다. 일부를 가리키는 말이 남으면 다른 묶음으로 대체하지 않는다.
  const topic = scope.replace(/(?:것|무대|순간|점|묶음)들?$|\b(?:moments|points|dots|stages|group)$/i, '').trim();
  const year = topic.match(/^(\d{4})(?:\s*년(?:도)?의?)?$/);
  const single = /^(?:(?:이|그|저|한|선택한|선택된|고른)\s*)?(?:점|순간|무대)(?:\s*하나)?$|^(?:(?:the|this|selected)\s+)*(?:point|dot|moment)$/i;
  const collective = /^(?:지금\s*)?(?:(?:이|선택한|고른|선택된|선택)\s*)?(?:묶음|무대들|순간들)$|^(?:(?:this|selected)\s+)?group$/i;
  let ids;
  if (!phrase || single.test(scope)) ids = selected ? [selected] : [];
  else if (named.length) {
    const { name } = named[0];
    if (named.length !== 1 || !phrase.startsWith(name) || !/^(?:묶음|무대들|순간들|group)?$/i.test(wholeScope(phrase.slice(name.length)))) return [];
    ids = named[0].ids;
  } else if (year) ids = points.filter(p => p.date?.slice(0, 4) === year[1]).map(p => p.id);
  else if (/^(?:흩어진|흩어져\s*있는|비슷한|같은|추천한?|정리|similar|scattered)$/i.test(topic)) ids = hints;
  else if (collective.test(scope)) ids = picked?.ids;
  const available = new Set(points.map(p => p.id));
  if (!ids?.length || new Set(ids).size !== ids.length || ids.some(id => !available.has(id))) return [];
  // 사용자가 지정한 범위를 넓히지 않고, 함께 두면 좋을 점끼리 이웃한 자리를 준다.
  if (hints.filter(id => ids.includes(id)).length < 2) return [...ids];
  const order = new Map(hints.map((id, i) => [id, i]));
  return [...ids].sort((a, b) => (order.get(a) ?? hints.length) - (order.get(b) ?? hints.length));
}

const anchors = { left: [.16, .5], right: [.84, .5], up: [.5, .16], down: [.5, .84], center: [.5, .5] };

// 확인할 후보만 만든다. 다른 점이나 묶음 표지와 겹치면 이웃한 빈 칸을 쓰고, 부족하면 전부 취소한다.
export function planPositions({ box, points, hubs = [] }, ids, direction) {
  const chosen = new Set(ids);
  if (!chosen.size || chosen.size !== ids.length || !Object.hasOwn(anchors, direction) ||
      points.filter(p => chosen.has(p.id) && p.drawn !== false).length !== ids.length) return null;
  const fixed = [...points.filter(p => !chosen.has(p.id)), ...hubs];
  const [ax, ay] = anchors[direction];
  const goal = { x: box.x + ax * box.w, y: box.y + ay * box.h };
  const slots = [];
  for (let x = box.x + 24; x <= box.x + box.w - 24; x += 12) {
    for (let y = box.y + 24; y <= box.y + box.h - 24; y += 12) {
      if ((x - box.x - box.w / 2) * (ax - .5) < 0 || (y - box.y - box.h / 2) * (ay - .5) < 0) continue;
      slots.push({ x, y, distance: Math.hypot(x - goal.x, y - goal.y) });
    }
  }
  slots.sort((a, b) => a.distance - b.distance);
  const next = new Map();
  for (const { x, y } of slots) {
    if (fixed.some(p => Math.hypot(x - p.x, y - p.y) < 44)) continue;
    next.set(ids[next.size], { x, y });
    fixed.push({ x, y });
    if (next.size === ids.length) return next;
  }
  return null;
}
