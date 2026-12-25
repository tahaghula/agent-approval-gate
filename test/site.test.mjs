// The page runs the real rules on small stand-ins for Node's modules, so the stand-ins have to agree with Node.
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { test } from 'node:test';
import * as shim from '../site/shim/path.mjs';

test('the path stand-in agrees with Node', () => {
  const calls = [
    ['resolve', '/work/app', '../x'], ['resolve', '/work/app', '/etc/passwd'], ['resolve', '/a', 'b/./c/..'], ['resolve', '/', '..'],
    ['join', 'a', '../b'], ['join', '/w/app', 'x'], ['join', 'a', './c'], ['join', '..', 'c'],
    ['dirname', '/a/b'], ['dirname', '/a'], ['basename', 'a/b/'], ['basename', 'c.ts'],
    ['relative', '/work/app', '/work/app/x/y'], ['relative', '/work/app', '/etc'], ['relative', '/work/app', '/work/app'], ['relative', '/work/app', '/work/apple'],
  ];
  for (const [name, ...args] of calls) assert.equal(shim[name](...args), posix[name](...args), `${name}(${args.join(', ')})`);
});
