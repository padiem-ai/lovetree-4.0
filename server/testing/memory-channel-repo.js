// #3213 내 채널 메모리 저장소. 시험만 쓴다.

const key = (...parts) => parts.join('\0');

export function createMemoryChannelRepo() {
  const channels = new Map();
  const follows = new Map();
  const videos = new Map();
  const alerts = new Map();
  const channelKey = (productId, channelId) => key(productId, channelId);
  const followKey = (productId, subjectId, channelId) => key(productId, subjectId, channelId);
  const alertKey = (productId, subjectId) => key(productId, subjectId);
  return {
    async getChannel(productId, channelId) {
      return channels.get(channelKey(productId, channelId)) || null;
    },
    async videosOf(productId, channelId) {
      return (videos.get(channelKey(productId, channelId)) || []).map((row) => ({ ...row }));
    },
    async followsOf(productId, subjectId) {
      const out = [];
      for (const [id, row] of follows) {
        if (!id.startsWith(key(productId, subjectId) + '\0')) continue;
        const channelId = id.slice(key(productId, subjectId).length + 1);
        const channel = channels.get(channelKey(productId, channelId));
        if (!channel) continue;
        out.push({ id: channelId, title: channel.title, at: row.at, seen: row.seen, ok: channel.ok, read: channel.read, fails: channel.fails });
      }
      out.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
      return out;
    },
    async followCount(productId, subjectId) {
      return (await this.followsOf(productId, subjectId)).length;
    },
    async following(productId, subjectId, channelId) {
      return follows.has(followKey(productId, subjectId, channelId));
    },
    async followerCount(productId, channelId) {
      const head = productId + '\0', tail = '\0' + channelId;
      let n = 0;
      for (const id of follows.keys()) if (id.startsWith(head) && id.endsWith(tail) && id.split('\0').length === 3) n += 1;
      return n;
    },
    async addFollow(productId, subjectId, channelId, title, at) {
      if (!channels.has(channelKey(productId, channelId))) {
        channels.set(channelKey(productId, channelId), { title: title || '', read: 0, ok: true, fails: 0 });
      } else if (title) {
        channels.get(channelKey(productId, channelId)).title = title;
      }
      follows.set(followKey(productId, subjectId, channelId), { at, seen: at });
    },
    async removeFollow(productId, subjectId, channelId) {
      follows.delete(followKey(productId, subjectId, channelId));
    },
    async deleteChannel(productId, channelId) {
      channels.delete(channelKey(productId, channelId));
      videos.delete(channelKey(productId, channelId));
      for (const id of [...follows.keys()]) if (id.startsWith(key(productId)) && id.endsWith('\0' + channelId)) follows.delete(id);
    },
    async setAlert(productId, subjectId, on, at) {
      alerts.set(alertKey(productId, subjectId), { on: !!on, last: at });
    },
    async getAlert(productId, subjectId) {
      return alerts.get(alertKey(productId, subjectId)) || null;
    },
    async markSeen(productId, subjectId, at) {
      for (const [id, row] of follows) {
        if (id.startsWith(key(productId, subjectId) + '\0')) row.seen = at;
      }
    },
    async writeState(productId, channelId, state) {
      const prev = channels.get(channelKey(productId, channelId)) || { title: '', read: 0, ok: true, fails: 0 };
      channels.set(channelKey(productId, channelId), {
        title: state.title != null && state.title !== '' ? state.title : prev.title,
        read: state.read,
        ok: state.ok !== false,
        fails: state.fails
      });
      videos.set(channelKey(productId, channelId), state.videos.map((row) => ({ ...row })));
    },
    async touchFail(productId, channelId, state) {
      const prev = channels.get(channelKey(productId, channelId));
      if (!prev) return;
      prev.read = state.read;
      prev.fails = state.fails;
    },
    async alertDue(productId, before) {
      const out = [];
      for (const [id, row] of alerts) {
        if (!id.startsWith(productId + '\0') || !row.on || row.last > before) continue;
        out.push({ subjectId: id.slice(productId.length + 1), last: row.last });
      }
      return out;
    },
    async channelIds(productId, subjectId) {
      return (await this.followsOf(productId, subjectId)).map((row) => row.id);
    },
    async freshBetween(productId, subjectId, start, end) {
      const ids = [];
      for (const follow of await this.followsOf(productId, subjectId)) {
        for (const row of await this.videosOf(productId, follow.id)) {
          if (row.gone) continue;
          if (row.first > start && row.first <= end && row.first > follow.at + 2 && row.up > follow.at - 3600) ids.push({ id: row.id, up: row.up });
        }
      }
      ids.sort((a, b) => b.up - a.up);
      return { count: ids.length, videoId: ids[0]?.id || '' };
    },
    async dropOrphans(productId) {
      let n = 0;
      for (const id of [...channels.keys()]) {
        if (!id.startsWith(productId + '\0')) continue;
        const channelId = id.slice(productId.length + 1);
        if (await this.followerCount(productId, channelId)) continue;
        await this.deleteChannel(productId, channelId);
        n += 1;
      }
      return n;
    }
  };
}
