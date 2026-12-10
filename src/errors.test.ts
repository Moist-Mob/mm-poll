import { describeError } from './errors.js';

describe('describeError', () => {
  // as twurple's: the request's URL (a refresh holds the secrets) as a property and in the message
  class HttpStatusCodeError extends Error {
    constructor(
      readonly statusCode: number,
      readonly url: string
    ) {
      super(`Encountered HTTP status code ${statusCode}.\n\nURL: ${url}`);
    }
  }
  const secretUrl = 'token?grant_type=refresh_token&client_secret=s3cr3t&refresh_token=r3fr3sh';

  it('gives the type and HTTP status, never the message', () => {
    const out = describeError(new HttpStatusCodeError(400, secretUrl));
    expect(out).toBe('HttpStatusCodeError (HTTP 400)');
  });

  it('gives a system error code', () => {
    expect(describeError(Object.assign(new Error('EACCES: /data/secrets.json'), { code: 'EACCES' }))).toBe(
      'Error (EACCES)'
    );
  });

  it('with frames: where it was thrown, still without the message', () => {
    const out = describeError(new HttpStatusCodeError(400, secretUrl), { frames: true });
    expect(out.split('\n')[0]).toBe('HttpStatusCodeError (HTTP 400)');
    expect(out).toMatch(/\n\s+at /);
    expect(out).not.toContain('s3cr3t');
    expect(out).not.toContain('r3fr3sh');
  });

  it('describes what is not an Error by its type only', () => {
    expect(describeError('client_secret=s3cr3t')).toBe('string');
  });
});
