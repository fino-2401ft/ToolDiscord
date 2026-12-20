// Goi Telegram Bot API bang fetch (khong them thu vien). Tu cho khi bi gioi han toc do (429).

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class TelegramError extends Error {
  constructor(method, body) {
    super(`${method}: ${body.error_code || '?'} ${body.description || 'loi khong ro'}`);
    this.code = body.error_code;
    this.description = String(body.description || '');
    this.retryAfter = body.parameters && body.parameters.retry_after;
  }
}

function createApi(token) {
  const base = `https://api.telegram.org/bot${token}`;

  /**
   * @param {string} method
   * @param {object|FormData} params
   * @param {{timeoutMs?: number}} [opts]
   */
  async function call(method, params = {}, { timeoutMs = 60_000 } = {}) {
    for (let attempt = 0; ; attempt += 1) {
      const isForm = typeof FormData !== 'undefined' && params instanceof FormData;
      let body;
      try {
        const res = await fetch(`${base}/${method}`, {
          method: 'POST',
          headers: isForm ? undefined : { 'Content-Type': 'application/json' },
          body: isForm ? params : JSON.stringify(params),
          signal: AbortSignal.timeout(timeoutMs),
        });
        body = await res
          .json()
          .catch(() => ({ ok: false, error_code: res.status, description: res.statusText }));
      } catch (err) {
        // Loi mang: khong de lo URL (co token) ra log
        throw new Error(`${method}: loi mang (${err.name || 'Error'}: ${err.cause?.code || err.message})`);
      }
      if (body.ok) return body.result;
      const err = new TelegramError(method, body);
      if (err.code === 429 && attempt < 6) {
        const wait = (err.retryAfter || 5) * 1000 + 500;
        console.warn(`[TG] ${method} bi gioi han toc do, cho ${Math.round(wait / 1000)}s`);
        await sleep(wait);
        continue;
      }
      throw err;
    }
  }

  return { call };
}

module.exports = { createApi, TelegramError, sleep };
