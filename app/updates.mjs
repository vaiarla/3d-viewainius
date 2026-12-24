// The Homebrew way to update the installed app. Homebrew's messages are kept: a failure that nobody can read cannot be repaired (BUG-022).
const isVersion = v => /^\d+(\.\d+)*$/.test(v);
/** The line of Homebrew's output that says what went wrong. */
export function brewError(out) {
  const l = String(out).split('\n').map(s => s.trim()).filter(Boolean), e = l.filter(s => /^Error: /.test(s));
  return (e.at(-1) || l.at(-1) || 'no message').replace(/^Error: /, '').slice(0, 200);
}
/**
 * run(args) runs Homebrew: { ok, out }. diskVersion() reads the version of the app that is on disk now.
 * null: Homebrew does not have this app, or has no newer one yet. Otherwise { how: 'brew', version } or { how: 'brew-failed', error }.
 */
export async function brewUpdate({ run, cask, current, newer, diskVersion, log }) {
  if (!(await run(['list', '--cask', cask])).ok) return null;
  const up = await run(['update']); if (!up.ok) log(`brew update failed:\n${up.out}`);   // go on: Homebrew may know the new version already
  const r = await run(['upgrade', '--cask', cask]);
  // brew also reports success when it found nothing to upgrade: believe only the version that is on disk now
  const disk = diskVersion(); if (isVersion(disk) && newer(disk, current)) return { how: 'brew', version: disk };
  if (!r.ok) { log(`brew upgrade failed:\n${r.out}`); return { how: 'brew-failed', error: brewError(r.out) }; }
  return up.ok ? null : { how: 'brew-failed', error: brewError(up.out) };   // "nothing newer" from an old list proves nothing
}
