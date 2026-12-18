// A new workspace gets its folders, the starter library and instructions; an existing one is never overwritten.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scaffold } from '../paths.mjs';

test('scaffold: creates a usable workspace and keeps existing files', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'viewainius-ws-'));
  scaffold(ws);
  for (const f of ['library/items', 'projects', 'README.md', 'CLAUDE.md']) assert.ok(fs.existsSync(path.join(ws, f)), f);
  const items = fs.readdirSync(path.join(ws, 'library/items'));
  assert.ok(items.length >= 1 && fs.existsSync(path.join(ws, 'library/items', items[0], 'model.js')), 'starter item with a model.js');
  assert.ok(fs.readdirSync(path.join(ws, 'projects')).some(p => fs.existsSync(path.join(ws, 'projects', p, 'model.js'))), 'starter project with a model.js');
  fs.writeFileSync(path.join(ws, 'README.md'), 'mine');
  fs.writeFileSync(path.join(ws, 'library/items', items[0], 'model.js'), '// edited');
  scaffold(ws);
  assert.equal(fs.readFileSync(path.join(ws, 'README.md'), 'utf8'), 'mine');
  assert.equal(fs.readFileSync(path.join(ws, 'library/items', items[0], 'model.js'), 'utf8'), '// edited');
  fs.rmSync(ws, { recursive: true, force: true });
});
