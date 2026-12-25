import { decide } from './rules.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const deny = (message) => ({ behavior: 'deny', message });

export class Gate {
  constructor({ store, workspace = process.cwd(), telegram = null, waitMs = 10 * 60_000, pollMs = 1000 }) {
    Object.assign(this, { store, workspace, telegram, waitMs, pollMs });
    this.questions = Promise.resolve();
  }

  async approve(tool, input) {
    const { verdict, reason } = decide(tool, input, { workspace: this.workspace });
    if (verdict === 'allow') return this.#finish({ tool, input, reason, outcome: 'allowed' });
    // Safe calls go straight through; questions wait their turn, so a person sees one at a time.
    const answer = this.questions.then(() => this.#ask(tool, input, reason));
    this.questions = answer.catch(() => {});
    return this.#finish({ tool, input, reason, ...(await answer.catch((error) => ({ outcome: 'failed', error: error.message }))) });
  }

  /** Nothing runs unless its line is in the log first. */
  #finish(decision) {
    try {
      this.store.log(decision);
    } catch {
      return deny("The decision couldn't be logged, so this was not run.");
    }
    switch (decision.outcome) {
      case 'allowed':
      case 'approved':
        return { behavior: 'allow', updatedInput: decision.input };
      case 'denied':
        return deny('A person denied this. Do not retry it or work around it.');
      case 'expired':
        return deny('Nobody answered in time, so this was not run. Carry on without it and say so.');
      default:
        return deny(`Nobody could be asked (${decision.error}), so this was not run.`);
    }
  }

  async #ask(tool, input, reason) {
    const request = this.store.create({ tool, input, reason, waitMs: this.waitMs });
    try {
      if (this.telegram) await this.telegram.notify(request);
      while (Date.now() < request.expires) {
        if (this.telegram) {
          const seconds = Math.min(25, Math.floor((request.expires - Date.now()) / 1000));
          await this.telegram.poll(seconds).catch(() => sleep(this.pollMs));
        } else await sleep(this.pollMs);
        const answer = this.store.answerTo(request);
        if (answer) return { outcome: answer.approved === true ? 'approved' : 'denied', by: answer.by };
      }
      return { outcome: 'expired' };
    } finally {
      this.store.remove(request);
    }
  }
}
