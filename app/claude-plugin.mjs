// Installs the Claude Code plugin that ships with the app, and keeps it at the app's version.
// The app may run from a temporary place, so Claude Code gets a copy in the app's support folder as its marketplace.
import fs from 'node:fs';
import path from 'node:path';

const NAME = '3d-viewainius@viewainius', DONE = 'installed-version.txt';   // DONE: written last, so a refresh that was cut short is done again
export const marketCopy = support => path.join(support, 'claude-marketplace');

function copyMarket(from, support) {
  // Claude Code reads the plugin from this folder in place: copy beside it first, then swap, so a full disk or a quit cannot leave half a plugin
  const to = marketCopy(support), fresh = `${to}-new`, old = `${to}-old`;
  putBack(support); fs.rmSync(fresh, { recursive: true, force: true });
  for (const d of ['.claude-plugin', 'claude-plugin']) fs.cpSync(path.join(from, d), path.join(fresh, d), { recursive: true });
  fs.rmSync(old, { recursive: true, force: true });
  if (fs.existsSync(to)) fs.renameSync(to, old);
  try { fs.renameSync(fresh, to); } catch (e) { putBack(support); throw e; }
  fs.rmSync(old, { recursive: true, force: true }); return to;
}
/** A swap that stopped between its two renames: the old copy is still good. */
function putBack(support) { const to = marketCopy(support), old = `${to}-old`; if (!fs.existsSync(to) && fs.existsSync(old)) fs.renameSync(old, to); }
const markDone = (support, version) => fs.writeFileSync(path.join(marketCopy(support), DONE), version);

/** A click on Connect or Reinstall. run(args) runs Claude Code: { ok, out }. bundled: the plugin is inside the installed app. */
export async function connect({ run, from, support, version, bundled }) {
  let market = from; const log = [];
  if (bundled) { market = copyMarket(from, support); await run(['plugin', 'marketplace', 'update', 'viewainius']); }
  const steps = [['plugin', 'marketplace', 'add', market], ['plugin', 'install', NAME, '--scope', 'user']];
  if (bundled) steps.push(['plugin', 'update', NAME]);   // "install" leaves an older version that is already there
  for (const a of steps) {
    const r = await run(a); log.push(`$ claude ${a.join(' ')}\n${r.out}`);
    if (!r.ok && !/already/i.test(r.out)) return { ok: false, log: log.join('\n') };
  }
  if (bundled) markDone(support, version);
  return { ok: true, log: log.join('\n') };
}
/** At the start of the app: after an update of the app, bring the plugin it installed earlier to the same version. True when it did. */
export async function refresh({ run, from, support, version }) {
  putBack(support); const at = path.join(marketCopy(support), DONE);
  if (!fs.existsSync(marketCopy(support)) || (fs.existsSync(at) && fs.readFileSync(at, 'utf8') === version)) return false;
  const list = await run(['plugin', 'list', '--json']);
  if (!list.ok || !list.out.includes(`"${NAME}"`)) return false;   // removed by the user, or from Anthropic's directory: not ours to touch
  copyMarket(from, support);
  for (const a of [['plugin', 'marketplace', 'update', 'viewainius'], ['plugin', 'update', NAME]]) {
    const r = await run(a); if (!r.ok) { console.error(`plugin refresh: claude ${a.join(' ')}: ${r.out}`); return false; }
  }
  markDone(support, version); return true;
}
