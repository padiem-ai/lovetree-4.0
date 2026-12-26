import assert from 'node:assert/strict';

const installStubs = (p) => p.evaluate(() => {
  window.__copy = '';
  window.__blockCopy = false;
  window.__opened = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text) => { if (window.__blockCopy) throw new Error('blocked'); window.__copy = String(text); } }
  });
  window.open = (url) => { window.__opened.push(String(url)); return null; };
});

const serverState = (p, key) => p.evaluate(async (k) => {
  const [vis, list] = await Promise.all([
    fetch('/api/trees/' + encodeURIComponent(k) + '/visibility').then((r) => r.json()),
    fetch('/api/shares').then((r) => r.json())
  ]);
  return { visibility: vis.visibility, active: (list.shares || []).filter((s) => s.treeId === k && s.status === 'active').length };
}, key);

async function waitState(p, key, want) {
  let last = null;
  for (let i = 0; i < 80; i += 1) {
    last = await serverState(p, key);
    if (last.visibility === want.visibility && last.active === want.active) return last;
    await p.waitForTimeout(100);
  }
  assert.fail('서버 상태가 기대와 다르다: ' + JSON.stringify(last) + ' want ' + JSON.stringify(want));
}

// 5.1 의 [공유 취소]: 먼저 묻고, 그러겠다고 한 뒤에 거둔다(#3209)
const cutShare = async (p) => { await p.locator('#shareMore [data-share=revoke]').click(); await p.waitForFunction(() => document.getElementById('ask').open && /공유를 취소할까요/.test(document.getElementById('askText').textContent), null, { timeout: 10000 }); await p.locator('#askYes').click(); };

const openShare = async (p) => {
  await p.locator('#treeSend').click();
  await p.waitForFunction(() => {
    const d = document.getElementById('share');
    return d.open && !d.classList.contains('busy') && document.getElementById('sharePic').src.startsWith('data:');
  }, null, { timeout: 20000 });
};

export { installStubs, serverState, waitState, cutShare, openShare };
