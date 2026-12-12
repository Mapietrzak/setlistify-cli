/** An error with a message written for the person running the CLI. */
export class UserError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UserError';
  }
}

/** A non-2xx response from Spotify or setlist.fm. */
export class HttpError extends Error {
  constructor(service, status, body) {
    const detail = body?.error?.message ?? body?.message ?? (typeof body === 'string' ? body : '');
    super(`${service} returned ${status}${detail ? `: ${detail}` : ''}`);
    this.name = 'HttpError';
    this.service = service;
    this.status = status;
    this.body = body;
  }
}
