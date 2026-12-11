// #2520: keys are local to one request. Never spread a parsed bookmark into a payload.
const label = value => String(value || '').replace(/(?:https?:\/\/|www\.|(?:m\.)?youtube\.com\/|youtu\.be\/)\S+|\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b/gi, '').trim();

export async function sortBookmarks(videos, { titleOf, channelOf, fetchImpl, signal }) {
  const trees = new Map(), tags = new Map();
  let repaired = null;
  try {
    for (let start = 0; start < videos.length; start += 100) {
      const batch = videos.slice(start, start + 100);
      const items = batch.map((video, i) => ({
        key: `v${i}`, title: label(video.title || (typeof titleOf === 'function' ? titleOf(video) : '')) || '—',
        channel: label(channelOf(video)) || undefined,
        folder: video.folderPath?.length ? label(video.folder) || undefined : undefined
      }));
      const response = await fetchImpl('/api/ai-assist/import-sort', {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items }), signal
      });
      if (!response.ok) return null;
      const data = await response.json();
      if (!['ok', 'partial'].includes(data.status)) return null;
      if (data.status === 'partial') repaired = (repaired ?? 0) + Object.values(data.repaired || {}).reduce((n, count) => n + (Number.isSafeInteger(count) ? count : 0), 0);
      const ids = new Map(items.map(({ key }, i) => [key, batch[i].id]));
      for (const { name, branches } of data.trees) {
        if (!name.trim()) return null;
        if (!trees.has(name)) trees.set(name, { key: `ai:${trees.size}`, name, branches: [] });
        const tree = trees.get(name);
        for (const branch of branches) {
          if (!branch.name.trim() || !Array.isArray(branch.keys)) return null;
          let target = tree.branches.find(b => b.name === branch.name);
          if (!target) tree.branches.push(target = { name: branch.name, keys: [] });
          for (const key of branch.keys) {
            if (!ids.has(key)) return null;
            const id = ids.get(key);
            ids.delete(key);
            target.keys.push(id);
            const suggestions = data.tag_suggestions?.[key];
            if (Array.isArray(suggestions)) tags.set(id, suggestions.filter(tag => typeof tag === 'string').slice(0, 5));
          }
        }
      }
      if (ids.size) return null;
    }
    // B14 suggested_per_tree contains textual reasons, not a numeric size.
    return { trees: [...trees.values()], tags, repaired, perTree: Math.min(200, Math.ceil(videos.length / trees.size)) };
  } catch { return null; }
}

export function pickedGroups(plan, picked) {
  return { trees: plan.trees.map(tree => ({ ...tree, branches: tree.branches.map(branch => ({
    ...branch, keys: branch.keys.filter(key => picked.has(key))
  })).filter(branch => branch.keys.length) })).filter(tree => tree.branches.length) };
}
