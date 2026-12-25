// Requests waiting for an answer, and an append-only log of every decision. A request and its answer are separate files:
// each is created once and never edited, so the first answer stands even when two arrive together.
import { randomInt, randomUUID } from 'node:crypto';
import { appendFileSync, linkSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const PRIVATE = { mode: 0o600 };
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

export class Store {
  constructor(home = process.env.APPROVAL_GATE_HOME || path.join(homedir(), '.agent-approval-gate')) {
    this.home = home;
    this.requests = path.join(home, 'requests');
    mkdirSync(this.requests, { recursive: true, mode: 0o700 });
  }

  #file(code, kind) {
    if (!/^\d{6}$/.test(code)) throw new Error('A code is six digits.');
    return path.join(this.requests, `${code}.${kind}.json`);
  }

  /** Shows a finished file under its name in one step. Returns false if the name is taken. */
  #publish(file, content) {
    const draft = path.join(this.requests, `${randomUUID()}.draft`);
    writeFileSync(draft, JSON.stringify(content), PRIVATE);
    try {
      linkSync(draft, file);
      return true;
    } catch (error) {
      if (error.code === 'EEXIST') return false;
      throw error;
    } finally {
      rmSync(draft);
    }
  }

  create({ tool, input, reason, waitMs, now = Date.now() }) {
    const request = { id: randomUUID(), tool, input, reason, expires: now + waitMs };
    do request.code = String(randomInt(1_000_000)).padStart(6, '0');
    while (!this.#publish(this.#file(request.code, 'request'), request));
    return request;
  }

  read(code) {
    try {
      return readJson(this.#file(code, 'request'));
    } catch (error) {
      throw error.code === 'ENOENT' ? new Error('No request has that code.') : error;
    }
  }

  pending(now = Date.now()) {
    const codes = readdirSync(this.requests).filter((name) => name.endsWith('.request.json')).map((name) => name.slice(0, 6));
    const open = codes.map((code) => {
      try {
        return this.read(code);
      } catch {
        return null; // it ended while this was listing
      }
    });
    return open.filter((request) => request && request.expires > now && !this.answerTo(request));
  }

  /** The id ties an answer to one request, so an answer to an earlier request with the same code doesn't count. */
  answer({ code, id }, approved, by, now = Date.now()) {
    const request = this.read(code);
    if (request.id !== id) throw new Error('That request is over.');
    if (now >= request.expires) throw new Error('That request has expired.');
    if (!this.#publish(this.#file(code, 'answer'), { id, approved, by })) throw new Error('That request already has an answer.');
  }

  answerTo({ code, id }) {
    try {
      const answer = readJson(this.#file(code, 'answer'));
      return answer.id === id ? answer : null;
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  remove({ code }) {
    for (const kind of ['request', 'answer']) rmSync(this.#file(code, kind), { force: true });
  }

  log(entry) {
    appendFileSync(path.join(this.home, 'decisions.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, PRIVATE);
  }
}

/**
 * The whole request as plain text. Everything the tool was given is shown and marked with ">", so it can't pass for the
 * gate's own words, and hidden characters are spelled out.
 */
export function describe({ tool, input, reason }) {
  const visible = (text) => text.replace(/[^\n\x20-\x7e]/g, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);
  const { command, ...others } = input;
  const shown = typeof command === 'string' ? [command] : command === undefined ? [] : [`command: ${JSON.stringify(command)}`];
  for (const [name, value] of Object.entries(others)) shown.push(`${name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
  return `${visible(tool)} wants to run:\n\n${shown.map(visible).join('\n').replace(/^/gm, '> ')}\n\nIt's asking because: ${visible(reason).replaceAll('\n', ' ')}`;
}
