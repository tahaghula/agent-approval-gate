import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));

test('the registry entry matches the npm package', () => {
  const [entry, npm] = [read('server.json'), read('package.json')];
  assert.equal(entry.name, npm.mcpName);
  assert.equal(entry.version, npm.version);
  assert.deepEqual([entry.packages[0].identifier, entry.packages[0].version], [npm.name, npm.version]);
  assert.ok(entry.description.length <= 100);
});
