// A request from a button in the app to the Claude Code session in the workspace. The plugin (claude-plugin/hooks/requests.js)
// asks every two seconds; a session that asked just now can be given work. The texts are the app's own (upgrades.mjs): a page
// or a model cannot put words of its own in here.
const FRESH_MS = 5000, TAKE_MS = 5000;
export function createRequests({ now = Date.now } = {}) {
  const asked = new Map(); let waiting = null;   // session id -> when it last asked; waiting: { id, text, taken }
  return {
    /** The plugin asks for this session. The text of a request, once, or ''. */
    next(id) {
      for (const [k, t] of asked) if (now() - t > FRESH_MS) asked.delete(k);
      asked.set(id, now());
      if (waiting?.id !== id) return '';
      const { text, taken } = waiting; waiting = null; taken(true); return text;
    },
    /** Give it to one session: the one of these that was used last (usedAt), of those that ask. False when none takes it. */
    async give(text, usedAt = () => 0) {
      const open = [...asked].filter(([, t]) => now() - t <= FRESH_MS).map(([id]) => id).sort((a, b) => usedAt(b) - usedAt(a));
      if (!open.length || waiting) return false;
      return new Promise(taken => {
        const mine = waiting = { id: open[0], text, taken };
        setTimeout(() => { if (waiting === mine) { waiting = null; taken(false); } }, TAKE_MS).unref();
      });
    },
  };
}
