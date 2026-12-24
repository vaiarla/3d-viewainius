import test from 'node:test';
import assert from 'node:assert/strict';
import { brewUpdate, brewError } from '../updates.mjs';

const BROKEN = `==> Fetching downloads for: vaiarla/tap/3d-viewainius
Error: Failure while executing; \`/usr/bin/env hdiutil attach x.dmg\` exited with 1. Here's the output:
hdiutil: attach failed - error 3840
Error: vaiarla/tap/3d-viewainius: Download failed for 3d-viewainius.`;
const newer = (a, b) => a > b;
const go = (answers, disk = '0.2.26') => { const logged = [], ran = []; return brewUpdate({ cask: 'x', current: '0.2.26', newer, diskVersion: () => disk, log: m => logged.push(m),
  run: async a => { ran.push(a[0]); return answers[a[0]] ?? { ok: true, out: '' }; } }).then(result => ({ result, logged: logged.join('\n'), ran })); };

test('BUG-022: when Homebrew fails, the reason is told and kept in the log', async () => {
  const { result, logged } = await go({ upgrade: { ok: false, out: BROKEN } });
  assert.deepEqual(result, { how: 'brew-failed', error: 'vaiarla/tap/3d-viewainius: Download failed for 3d-viewainius.' });
  assert.match(logged, /error 3840/, 'the whole message is in the log');
});
test('an update that arrived counts, also when Homebrew complains afterwards', async () => {
  assert.deepEqual((await go({ upgrade: { ok: false, out: 'Error: cleanup' } }, '0.2.29')).result, { how: 'brew', version: '0.2.29' });
});
test('Homebrew has nothing newer yet, or does not have the app: the other way to update is used', async () => {
  assert.equal((await go({})).result, null);
  const no = await go({ list: { ok: false, out: '' } }); assert.equal(no.result, null); assert.deepEqual(no.ran, ['list']);
});
test('a failed "brew update" (offline) is logged and does not stop the upgrade', async () => {
  const r = await go({ update: { ok: false, out: 'no network' } }, '0.2.29'); assert.equal(r.result.how, 'brew'); assert.match(r.logged, /no network/);
});
test('Homebrew could not refresh its list and finds nothing newer: that is a failure, not "no update yet"', async () => {
  assert.deepEqual((await go({ update: { ok: false, out: 'Error: Fetching the tap failed!' } })).result, { how: 'brew-failed', error: 'Fetching the tap failed!' });
});
test('the error is one short line, whatever Homebrew says', () => {
  assert.equal(brewError(''), 'no message'); assert.equal(brewError('a\nlast line\n'), 'last line'); assert.ok(brewError('Error: ' + 'x'.repeat(900)).length <= 200);
});
