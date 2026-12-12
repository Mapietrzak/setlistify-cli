import { setTimeout as sleep } from 'node:timers/promises';
import { HttpError } from './errors.js';

const MAX_RETRY_WAIT_MS = 60_000;

/**
 * fetch() a URL and parse the JSON response.
 * Retries rate-limit (429) and server (5xx) responses with backoff,
 * honouring Retry-After when it is short enough to be worth waiting for.
 */
export async function requestJson(url, { service, retries = 3, ...init } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, init);

    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const waitMs = retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt;
      if (waitMs <= MAX_RETRY_WAIT_MS) {
        await sleep(waitMs);
        continue;
      }
    }

    const text = await res.text();
    const body = parseJson(text);
    if (!res.ok) throw new HttpError(service, res.status, body);
    return body;
  }
}

function parseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
