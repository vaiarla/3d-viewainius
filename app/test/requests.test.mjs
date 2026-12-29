// A button in the app gives Claude work: which session gets it, and the plugin's side of it (hooks/requests.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequests } from '../requests.mjs';
import { register } from '../../claude-plugin/hooks/requests.js';

test('the session used last gets it, once; silent sessions get nothing', async () => {
  let t = 0; const r = createRequests({ now: () => t }), used = { a: 1, b: 2, c: 3 };
  assert.equal(await r.give('x'), false, 'nobody asks');
  r.next('c'); t = 6000; r.next('a'); r.next('b');   // c asked too long ago
  const given = r.give('work', id => used[id]); assert.equal(r.next('a'), ''); assert.equal(r.next('b'), 'work'); assert.equal(await given, true); assert.equal(r.next('b'), '');
});
test('a second press while the first still waits is refused, not mixed up', async () => {
  const r = createRequests(); r.next('a'); const first = r.give('one'); assert.equal(await r.give('two'), false); assert.equal(r.next('a'), 'one'); assert.equal(await first, true);
});

// runs the plugin's file with a stand-in for Claude Code; answer: what the app says
async function plugin(answer, isInteractive = true) {
  let start, tick; const urls = [], prompts = [];
  const $ = { session: { id: async () => 's 1', cwd: async () => '/w&x' }, clock: { every: (_, f) => { tick = f; } },
    http: { fetch: async u => { urls.push(u); return answer(); } }, prompt: { submit: a => { prompts.push(a); return new Promise(() => {}); } } };   // Claude is busy: submit settles later
  register((_, f) => { start = f; }); assert.equal(await start($, { isInteractive }, e => e && 'started'), 'started');
  return { tick, urls, prompts };
}
test('the plugin asks only this computer, and passes a request on as a prompt', async () => {
  const p = await plugin(() => ({ status: 200, text: 'work' })); await p.tick(); await p.tick();
  assert.equal(p.urls[0], 'http://127.0.0.1:7733/api/claude/next?id=s%201&cwd=%2Fw%26x'); assert.equal(p.urls.length, 2, 'it keeps asking while Claude is busy');
  assert.deepEqual(p.prompts[0], { text: 'work', asUser: true });
});
test('no request, an app that is closed or too old, and a run without a person start nothing', async () => {
  for (const answer of [() => ({ status: 204, text: '' }), () => ({ status: 404, text: 'not found' }), () => { throw new Error('closed'); }]) { const p = await plugin(answer); await p.tick(); assert.deepEqual(p.prompts, []); }
  assert.equal((await plugin(() => {}, false)).tick, undefined);
});
