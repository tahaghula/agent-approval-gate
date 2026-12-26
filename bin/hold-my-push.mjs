#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { Gate } from '../src/gate.mjs';
import { decide } from '../src/rules.mjs';
import { serve } from '../src/server.mjs';
import { Store, describe } from '../src/store.mjs';
import { Telegram } from '../src/telegram.mjs';

const HELP = `hold-my-push serve            run the MCP server (your agent starts this)
hold-my-push pending          show the calls waiting for an answer
hold-my-push approve CODE     let one run
hold-my-push deny CODE        refuse it
hold-my-push check 'COMMAND'  say what the gate would do, without running anything`;

const [command, value] = process.argv.slice(2);

try {
  if (command === 'serve') {
    const store = new Store();
    // Inside the workspace the agent could write its own answers. Links are followed: a path can look outside and lead in.
    const home = path.relative(realpathSync(process.cwd()), realpathSync(store.home));
    if (!home.startsWith('..') && !path.isAbsolute(home)) throw new Error('HOLD_MY_PUSH_HOME must be outside the folder the agent works in.');
    const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_USER_ID: userId } = process.env;
    const minutes = Number(process.env.HOLD_MY_PUSH_WAIT_MINUTES ?? 10);
    if (!(minutes > 0)) throw new Error('HOLD_MY_PUSH_WAIT_MINUTES must be a number above 0.');
    serve(new Gate({ store, waitMs: minutes * 60_000, telegram: token ? new Telegram({ token, userId, store }) : null }));
  } else if (command === 'pending') {
    console.log(new Store().pending().map((request) => `[${request.code}] ${describe(request)}`).join('\n\n') || 'Nothing is waiting.');
  } else if (command === 'approve' || command === 'deny') {
    const store = new Store();
    store.answer(store.read(value ?? ''), command === 'approve', 'terminal');
    console.log(command === 'approve' ? 'Approved.' : 'Denied.');
  } else if (command === 'check' && value) {
    const { verdict, reason } = decide('Bash', { command: value }, { workspace: process.cwd() });
    console.log(`${verdict}: ${reason}`);
  } else {
    console.log(HELP);
    process.exitCode = command ? 2 : 0;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
