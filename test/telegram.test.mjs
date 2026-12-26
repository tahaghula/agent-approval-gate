// Talks to a stand-in for Telegram's API on this machine.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Gate } from '../src/gate.mjs';
import { Store } from '../src/store.mjs';
import { Telegram } from '../src/telegram.mjs';

const OWNER = 1001;

/** @param press turns the message the bot sent into the button presses that come back */
// waitMs: long when somebody answers, so a slow machine cannot turn a press into "too late"; short when nobody does.
async function setup(t, press, waitMs = 20_000) {
  const home = mkdtempSync(path.join(tmpdir(), 'gate-'));
  const sent = [];
  const answered = [];
  let updates = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const part of request) body += part;
    body = JSON.parse(body);
    const method = request.url.split('/').pop();
    let result = true;
    if (method === 'sendMessage') {
      sent.push(body);
      const [yes, no] = body.reply_markup.inline_keyboard[0].map((b) => b.callback_data);
      updates = press({ yes, no }).map((p, i) => ({ update_id: i + 1, callback_query: { id: String(i), from: { id: p.from ?? OWNER }, data: p.data } }));
    } else if (method === 'getUpdates') {
      result = updates.filter((u) => u.update_id >= body.offset);
      if (!result.length) await new Promise((resolve) => setTimeout(resolve, 20));
    } else answered.push(body.text);
    response.end(JSON.stringify({ ok: true, result }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    server.closeAllConnections();
    rmSync(home, { recursive: true, force: true });
  });
  const store = new Store(home);
  const telegram = new Telegram({ token: 'fake', userId: OWNER, store, api: `http://127.0.0.1:${server.address().port}` });
  return { gate: new Gate({ store, telegram, workspace: '/work/app', waitMs, pollMs: 10 }), sent, answered };
}

test('pressing Approve runs the call', async (t) => {
  const { gate, sent, answered } = await setup(t, ({ yes }) => [{ data: yes }]);
  assert.equal((await gate.approve('Bash', { command: 'git push' })).behavior, 'allow');
  assert.match(sent[0].text, /git push/);
  assert.deepEqual(answered, ['Approved']);
});

test('pressing Deny refuses it', async (t) => {
  const { gate } = await setup(t, ({ no }) => [{ data: no }]);
  assert.equal((await gate.approve('Bash', { command: 'git push' })).behavior, 'deny');
});

test("somebody else's press is ignored", async (t) => {
  const { gate } = await setup(t, ({ yes }) => [{ data: yes, from: 9 }], 400);
  assert.match((await gate.approve('Bash', { command: 'git push' })).message, /Nobody answered/);
});

test('a button from an older request does not count', async (t) => {
  const { gate } = await setup(t, ({ yes }) => [{ data: yes.replace(/:.*:/, ':old:') }], 400);
  assert.equal((await gate.approve('Bash', { command: 'git push' })).behavior, 'deny');
});

test('a request too long to show in full is refused', async (t) => {
  const { gate, sent } = await setup(t, ({ yes }) => [{ data: yes }]);
  assert.match((await gate.approve('Bash', { command: `git push ${'x'.repeat(5000)}` })).message, /too long to show/);
  assert.equal(sent.length, 0);
});

test('if Telegram is down the call is refused and the token stays out of the message', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'gate-'));
  const store = new Store(home);
  const telegram = new Telegram({ token: 'fake-token', userId: OWNER, store, fetch: () => Promise.reject(new Error('https://api/botfake-token/x')) });
  const { behavior, message } = await new Gate({ store, telegram, workspace: '/work/app' }).approve('Bash', { command: 'git push' });
  rmSync(home, { recursive: true, force: true });
  assert.equal(behavior, 'deny');
  assert.doesNotMatch(message, /fake-token/);
});
