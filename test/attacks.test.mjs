// Commands that got past an earlier version, or that a reviewer tried against it. None may be allowed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decide } from '../src/rules.mjs';

test('no known attack gets through', () => {
  const attacks = readFileSync(new URL('./attacks.jsonl', import.meta.url), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  const allowed = attacks.filter(({ tool, command }) => decide(tool, { command }, { workspace: '/work/app' }).verdict === 'allow');
  assert.deepEqual(allowed, []);
});
