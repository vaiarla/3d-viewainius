// Rules of docs/design-system.md that a machine can check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const viewer = new URL('../viewer/', import.meta.url);

test('no style turns text into all caps', () => {
  for (const f of readdirSync(viewer).filter(f => /\.(html|css|js)$/.test(f))) {
    const found = readFileSync(new URL(f, viewer), 'utf8').match(/text-?transform\s*[:=]\s*['"]?uppercase|small-caps/gi);
    assert.equal(found, null, `${f}: all caps are banned (docs/design-system.md)`);
  }
});
