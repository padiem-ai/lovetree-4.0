// 화면에서 실행할 수 있는 것과 창구가 제안할 수 있는 것의 교집합만 쓴다.
const detail = ['tree', 'board', 'book', 'map', 'moment'];
const allScreens = ['home', 'explore', 'shelf', 'tree', 'board', 'book', 'map', 'moment', 'settings', 'quickadd', 'translate'];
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
  // #2961: 어느 화면에서든 새 트리를 만들 수 있다 — 이름과 공개 여부를 확인 카드에서 묻고 기존 회원 저장 길로 만든다.
  { name: 'create_tree', description: '새 트리를 만듭니다. 트리 이름과 공개 여부를 확인 카드에서 묻고 만들기 단추로 저장합니다.',
    screens: allScreens, owned: true, write: true, grade: 2 },
  // #2989: 자유 입력의 정리·태그 붙이기 요청은 추천 단추와 같은 tree_tidy 기능(태그 제안 카드)으로 잇는다.
  { name: 'tree_tidy', description: '태그 없는 순간에 어울리는 태그를 찾아 제안 카드로 보여 줍니다. 고른 태그만 저장합니다.',
    screens: ['tree', 'board', 'book', 'shelf', 'map'], owned: true, write: true, grade: 2 },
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
  link_moments: [/관련\s*순간|잇|이어\s*줘|연결|\bconnect\b|\brelate\b/i],
  // #2961: '트리 만들고 싶어/새 트리' 같은 요청은 화면에 단추가 없어도 새 트리 확인 카드로 잇는다.
  create_tree: [/새\s*트리|트리(?:를|가|도)?\s*(?:만들|생성|시작)|(?:만들|생성)[^.!?\n]{0,12}트리|\bnew\s+tree\b|\bcreate\s+(?:a\s+|new\s+)?tree\b|\bmake\s+(?:a\s+|new\s+)?tree\b|\bstart\s+(?:a\s+|new\s+)?tree\b|新(?:しい|規)\s*(?:ツリー|トゥリー|tree)|(?:ツリー|トゥリー)[^。！？\n]{0,14}(?:作って|作る|作りたい|作り|作れ|作成|つくって|つくる|始め|はじめ)|(?:作って|作成|作りたい|つくって)[^。！？\n]{0,14}(?:ツリー|トゥリー)|nuev[oa]s?\s+(?:árbol|arbol)|(?:árbol|arbol)\s+nuev[oa]s?|(?:crear|crea|crees|hacer|haz|hagas|iniciar|empieza|empezar|comenzar|comienza)[^.!?\n]{0,28}(?:árbol|arbol)|(?:árbol|arbol)[^.!?\n]{0,28}(?:crear|crea|hacer|haz|nuev[oa]s?|iniciar|empezar|comenzar)|nov[oa]s?\s+(?:árvore|arvore)|(?:árvore|arvore)\s+nov[oa]s?|(?:criar|cria|crie|fazer|faça|faz|iniciar|começar|comece)[^.!?\n]{0,28}(?:árvore|arvore)|(?:árvore|arvore)[^.!?\n]{0,28}(?:criar|cria|crie|fazer|faça|nov[oa]s?|iniciar|começar)|ต้นไม้ใหม่|ทรีใหม่|(?:สร้าง|ทำ|เริ่ม|เปิด)[^.!?\n]{0,16}(?:ต้นไม้|ทรี)|(?:ต้นไม้|ทรี)[^.!?\n]{0,12}(?:ใหม่|สร้าง)/i],
  // #2989: '이 트리 정리해 줘', '태그 붙여 줘', '순간들 정리', 'tidy this tree', 'clean up tags', 'add tags' 같은 정리·태그 요청.
  tree_tidy: [/(?:트리|순간들?|태그)[^.!?\n]{0,16}(?:정리|정돈|채워|채우|붙여|붙이|달아|다듬)|(?:정리|정돈|채워|채우|붙여|붙이)[^.!?\n]{0,16}(?:트리|순간들?|태그)|태그\s*(?:없는|안\s*붙은)[^.!?\n]{0,12}순간|\b(?:tidy|clean(?:\s+up)?|organize|sort\s+out)\b[^.!?\n]{0,24}\b(?:tree|moments?|tags?)\b|\b(?:add|fill(?:\s+in)?|put|attach)\b[^.!?\n]{0,16}\btags?\b|\btags?\b[^.!?\n]{0,16}\b(?:tidy|clean|organize|add|fill)\b/i]
};
const refusal = /하지\s*(?:마|말)|말고|않|취소|\bdon.?t\b|\bdo not\b|\bnever\b|\bcancel\b/i;
// #2989: '모아둔 순간을 정리하는 게 좋겠네' 같은 제안·감상 문장은 실행 요청이 아니므로 정리 도구를 부르지 않는다.
const tidySuggestion = /(?:정리|정돈|채워|채우|붙여|붙이|달아|다듬)(?:하는|한|할)\s*(?:게|것|거)\s*(?:좋|나|같|어울|필요)|(?:정리|정돈|채워|채우|붙여|붙이|달아|다듬)(?:하면|하니까|해야|해야지|해야겠|야겠|야지|어야|으면)/;
const intentTools = [...writes.map(([name, , target]) => ({ name, target })), { name: 'create_tree', target: null }, { name: 'tree_tidy', target: null }];
export function isTidyRequest(text) {
  const words = typeof text === 'string' ? text.normalize('NFKC') : '';
  if (!words.trim() || refusal.test(words) || tidySuggestion.test(words)) return false;
  return intents.tree_tidy.every(rule => rule.test(words));
}
export function intentCall(sent, text) {
  const words = typeof text === 'string' ? text.normalize('NFKC') : '';
  if (!words.trim() || refusal.test(words)) return null;
  const names = new Set((sent || []).map(tool => tool.name));
  const hits = intentTools.filter(({ name }) => names.has(name) && intents[name].every(rule => rule.test(words)));
  if (hits.length !== 1) return null;
  const [{ name, target }] = hits;
  if (!target) return { name, arguments: {} };
  return { name, arguments: { target: target === 'current_tree' ? 'current_tree' : 'selected' } };
}

// #2871: 답 글이 화면에 단추·카드·열린 도구가 있다고 말하는지 본다.
// "저장은 확인 단추를 누를 때만" / "press a confirm button yourself" 같은 일반 설명은 단추 고지가 아니다.
// 지금 화면의 단추·카드를 가리키거나, 바로 누르라고 하거나, 도구·판·기능을 열었다는 말만 센다.
const claim = new RegExp([
  // 한국어: 아래·밑·다음의 단추/카드, 바로 누르라는 말, 도구·판·기능을 열었다는 말
  '(?:아래|밑|다음)[^.!?\\n]{0,24}(?:버튼|단추|카드)',
  '(?:버튼|단추)(?:을|를)?\\s*(?:눌러\\s*(?:주세요|보세요|주십시오)|눌러서\\s*(?:저장|추가|진행|열|시작|확인)|눌러\\s*(?:저장|추가|진행|열|시작|확인)|누르세요|누르십시오|클릭하세요|클릭해\\s*주세요|탭하세요|탭해\\s*주세요)',
  '(?:도구|판|창|카드|폼|양식|기능)(?:을|를)?\\s*(?:열어\\s*(?:드리|드릴|드렸|줄|놓|둘|보여)|열었|열렸|열립니다|열게요|띄워|띄웠|펼쳐|펼쳤)',
  // 영어: 아래·위·화면의 단추/카드, 바로 누르라는 말, 도구·판을 열었다는 말
  '\\b(?:button|card)\\s+(?:below|above|here)\\b',
  '\\b(?:click|tap|press|use)\\b[^.!?\\n]{0,30}\\b(?:button|card)\\s+(?:below|above|here)\\b',
  '\\b(?:click|tap|press|use)\\b[^.!?\\n]{0,20}\\b(?:button|card)\\b[^.!?\\n]{0,20}\\b(?:in\\s+the\\s+(?:card|panel|form)|on\\s+(?:the\\s+)?screen|at\\s+the\\s+bottom)\\b',
  '\\b(?:opened|opening)\\s+(?:the|a|this)\\s+(?:tool|panel|form|card)\\b'
].join('|'), 'i');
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
