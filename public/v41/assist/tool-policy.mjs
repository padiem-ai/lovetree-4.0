// 화면에서 실행할 수 있는 것과 창구가 제안할 수 있는 것의 교집합만 쓴다.
const detail = ['tree', 'board', 'book', 'map', 'moment'];
const writes = [
  ['edit_moment', '순간 제목이나 메모 고치기', 'moment'],
  ['move_moment', '순간을 다른 트리로 옮기기', 'moment'],
  ['add_moment', '링크로 순간 담기', 'current_tree'],
  ['link_moments', '선택한 순간에 관련 순간 잇기', 'moment'],
  ['create_path', '지금 트리에 길 만들기', 'current_tree'],
  ['trash_moment', '순간을 최근 삭제로 옮기기', 'moment']
];
export const localTools = [
  ...writes.map(([name, description, target]) => ({
    name, description, target, screens: detail, owned: true, write: true, grade: 2
  })),
  { name: 'account_help', description: '탈퇴·결제·계정 보안 안내만 보기',
    screens: ['settings'], choices: { topic: ['withdraw', 'billing', 'security'] }, grade: 4 }
];

// #2862: 답이 단추·도구를 말했는데 호출이 없을 때만 쓴다. 사용자가 쓴 질문 낱말로 선언한 쓰기 도구 하나를 고른다.
// 한 도구에만 맞아야 하고 대상은 지금 트리나 화면에서 고른 것뿐이다. 실행은 언제나 확인 카드의 단계를 거친다.
const intents = {
  add_moment: [/링크|주소|\burl\b|\blink\b/i, /순간|무대|영상|\bmoment|\bvideo|\bclip/i, /담|추가|넣|올려|저장|\badd\b|\bsave\b|\bput\b/i],
  create_path: [/길(?:을|이|로|\s|하나|$)|경로|\bpath\b|\broute\b/i, /만들|생성|그려|\bcreate\b|\bmake\b|\bbuild\b/i],
  trash_moment: [/삭제|지워|지우|버려|휴지통|\bdelete\b|\bremove\b|\btrash\b/i],
  move_moment: [/옮겨|옮기|옮길|이동|\bmove\b/i, /트리|\btree\b/i],
  edit_moment: [/제목|메모|\btitle\b|\bmemo\b|\bnote\b/i, /고쳐|고치|바꿔|바꾸|수정|\bedit\b|\bchange\b|\brename\b/i],
  link_moments: [/관련\s*순간|잇|이어\s*줘|연결|\bconnect\b|\brelate\b/i]
};
const refusal = /하지\s*(?:마|말)|말고|않|취소|\bdon.?t\b|\bdo not\b|\bnever\b|\bcancel\b/i;
export function intentCall(sent, text) {
  const words = typeof text === 'string' ? text.normalize('NFKC') : '';
  if (!words.trim() || refusal.test(words)) return null;
  const names = new Set((sent || []).map(tool => tool.name));
  const hits = writes.filter(([name]) => names.has(name) && intents[name].every(rule => rule.test(words)));
  if (hits.length !== 1) return null;
  const [name, , target] = hits[0];
  return { name, arguments: { target: target === 'current_tree' ? 'current_tree' : 'selected' } };
}

// 답 글이 화면에 단추·카드·열린 도구가 있다고 말하는지 본다. 말하지 않는 보통 답에는 아무것도 덧붙이지 않는다.
const claim = /(?:아래|밑|다음)[^.!?\n]{0,24}(?:버튼|단추|카드)|(?:버튼|단추)(?:을|를)?\s*(?:누르|눌러|클릭|탭)|(?:도구|판|창|카드|폼|양식)(?:을|를)?\s*(?:열어\s*(?:드리|드릴|드렸)|열었|열렸|열립니다|열게요|띄워)|\b(?:click|tap|press)\b[^.!?\n]{0,30}\b(?:button|card)\b|\bbutton below\b|\b(?:opened|opening)\s+the\s+(?:tool|panel|form)\b/i;
export const claimsTool = text => typeof text === 'string' && claim.test(text.normalize('NFKC'));

function declaration(tool, context) {
  const options = { ...tool.choices };
  if (tool.target) {
    // selected는 로컬에서만 푼다. 비공개 선택 여부에 따라 선언을 바꾸지 않는다.
    options.target = tool.target === 'current_tree' ? ['current_tree']
      : ['selected', ...context.items.filter(item => item.type === tool.target).map(item => item.id)];
  }
  const properties = Object.fromEntries(Object.entries(options).map(([key, values]) =>
    [key, { type: 'string', enum: values }]));
  const parameters = { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
  return { name: tool.name, description: tool.description, parameters };
}

export function definitions(tools, context, access) {
  if (!context) return [];
  return tools.filter(tool => tool.screens.includes(context.screen) && (!tool.owned || access.owned) &&
    (!tool.write || access.writable)).map(tool => declaration(tool, context));
}

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export function checkCall(sent, call) {
  if (!record(call) || Object.keys(call).length !== 2 || !Object.hasOwn(call, 'name') ||
      !Object.hasOwn(call, 'arguments') || !record(call.arguments)) return null;
  const schema = sent.find(tool => tool.name === call.name)?.parameters;
  if (!schema || schema.required.length !== Object.keys(call.arguments).length) return null;
  for (const key of schema.required) {
    if (!Object.hasOwn(call.arguments, key) || !schema.properties[key].enum.includes(call.arguments[key])) return null;
  }
  return { name: call.name, arguments: { ...call.arguments } };
}
