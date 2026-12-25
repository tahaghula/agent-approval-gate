// Sends a request to one Telegram user as a message with two buttons and turns the press into an answer.
import { describe } from './store.mjs';

const LIMIT = 3500; // Telegram allows 4096

export class Telegram {
  constructor({ token, userId, store, api = 'https://api.telegram.org', fetch: request = fetch }) {
    if (!token || !/^\d+$/.test(String(userId))) throw new Error('Telegram needs TELEGRAM_BOT_TOKEN and a numeric TELEGRAM_USER_ID.');
    Object.assign(this, { base: `${api}/bot${token}`, userId: Number(userId), store, fetch: request, offset: 0 });
  }

  async #call(method, body) {
    let reply;
    try {
      const response = await this.fetch(`${this.base}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(40_000),
      });
      reply = await response.json();
    } catch {
      // The address holds the bot token, so the original error isn't passed on.
      throw new Error(`Telegram ${method} could not be reached`);
    }
    if (!reply.ok) throw new Error(`Telegram ${method} was refused (${reply.error_code})`);
    return reply.result;
  }

  async notify(request) {
    const text = describe(request);
    // Nobody can judge a request they only see part of.
    if (text.length > LIMIT) throw new Error(`the request is ${text.length} characters, too long to show on a phone`);
    const button = (label, choice) => ({ text: label, callback_data: `${request.code}:${request.id}:${choice}` });
    await this.#call('sendMessage', { chat_id: this.userId, text, reply_markup: { inline_keyboard: [[button('Approve', 'y'), button('Deny', 'n')]] } });
  }

  async poll(seconds) {
    const updates = await this.#call('getUpdates', { offset: this.offset, timeout: seconds, allowed_updates: ['callback_query'] });
    for (const { update_id: updateId, callback_query: press } of updates) {
      this.offset = updateId + 1;
      if (press?.from?.id !== this.userId) continue;
      const [code, id, choice] = String(press.data).split(':');
      let text = choice === 'y' ? 'Approved' : 'Denied';
      try {
        this.store.answer({ code, id }, choice === 'y', 'telegram');
      } catch (error) {
        text = error.message;
      }
      await this.#call('answerCallbackQuery', { callback_query_id: press.id, text }).catch(() => {});
    }
  }
}
