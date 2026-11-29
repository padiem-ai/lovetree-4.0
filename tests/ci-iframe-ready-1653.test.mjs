import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluateWhenReady } from './helpers/visible-frame.mjs';

const probes = [
  {
    name: 'home media detail in orbit shadow DOM',
    file: 'v41-home-screen-952.test.mjs',
    locator: "shadow?.getElementById('mediaViewerHome')",
    guard: 'if(!el||!root)return false;'
  },
  {
    name: 'shelf screen geometry',
    file: 'v41-screen-audit.test.mjs',
    locator: "document.querySelector('.shelf-screen')",
    guard: 'if (!root || !el) return false;'
  },
  {
    name: 'toolbar hover outline',
    file: 'v41-screen-audit.test.mjs',
    locator: "document.querySelector('button.lt-toolbar-tree-choice')",
    guard: 'if (!b || !body) return false;'
  },
  {
    name: 'tree line action button',
    file: 'v41-tree-line-view-row.test.mjs',
    locator: 'document.getElementById(id)',
    guard: 'if(!el)return false;'
  },
  {
    name: 'shelf search input',
    file: 'v41-tree-line-view-row.test.mjs',
    locator: "document.getElementById('searchInput')",
    guard: 'if(!el)return false;'
  },
  {
    name: 'graph iframe screen marker',
    file: 'v41-screen-audit.test.mjs',
    locator: "root.getAttribute('data-v41-screen')",
    guard: "document.readyState !== 'complete'"
  }
];

for (const probe of probes) {
  test(`#1653 blocked frame: ${probe.name} must not count as ready`, async () => {
    const source = readFileSync(new URL(probe.file, import.meta.url), 'utf8');
    assert.ok(source.includes(probe.locator), `${probe.name}: element is queried in frame`);
    assert.ok(source.includes(probe.guard), `${probe.name}: missing document/element is guarded`);
    let attempts = 0;
    const target = {
      async evaluate() {
        attempts += 1;
        if (attempts === 4) throw new Error('deliberate frame-unavailable error');
        return false;
      },
      async waitForTimeout(ms) { assert.equal(ms, 50); }
    };
    await assert.rejects(evaluateWhenReady(target, () => false), /deliberate frame-unavailable error/);
    assert.equal(attempts, 4, 'false must keep retrying until the external failure is surfaced');
  });
}

test('#1653 frame becomes ready after two missed reads', async () => {
  let reads = 0;
  const ready = { screen: 'shelf' };
  const target = {
    async evaluate() { reads += 1; return reads < 3 ? false : ready; },
    async waitForTimeout(ms) { assert.equal(ms, 50); }
  };
  assert.deepEqual(await evaluateWhenReady(target, () => false), ready);
  assert.equal(reads, 3);
});
