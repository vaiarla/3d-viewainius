// Lets a button in the 3D Viewainius app start work in this Claude Code session ("Update with Claude" on an older model).
// Every two seconds it asks the app on this computer (127.0.0.1 only) whether the user pressed one. The question holds the
// session id and the folder, nothing else; the app answers only sessions in its workspace. A request becomes a prompt of its
// own once Claude is idle, shown in the session as coming from this plugin, and Claude's permission questions apply as always.
const APP = 'http://127.0.0.1:7733/api/claude/next';
export function register(on) {
  on('session.start', async ($, e, next) => {
    if (e.isInteractive) {   // not in a `claude -p` run: nobody is there to follow it
      let asking = false;
      $.clock.every(2000, async () => {
        if (asking) return;
        asking = true;
        try {
          const id = await $.session.id(), cwd = await $.session.cwd();
          const r = await $.http.fetch(`${APP}?id=${encodeURIComponent(id)}&cwd=${encodeURIComponent(cwd)}`, { timeoutMs: 1500 });
          if (r.status === 200 && r.text) $.prompt.submit({ text: r.text, asUser: true }).catch(() => {});   // not awaited: it settles when Claude is idle
        } catch { /* the app is closed */ } finally { asking = false; }
      });
    }
    return next(e);
  });
}
