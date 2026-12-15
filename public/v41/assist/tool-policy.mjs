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
