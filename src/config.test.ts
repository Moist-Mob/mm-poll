import { resolveOrigin } from './config.js';

describe('resolveOrigin', () => {
  it('takes ORIGIN as the full origin (behind a proxy)', () => {
    expect(resolveOrigin({ origin: 'https://poll.example/', port: 3000 })).toBe('https://poll.example/');
    expect(resolveOrigin({ origin: 'https://poll.example', port: 3000 })).toBe('https://poll.example/');
  });

  it('builds it from PUBLIC_HOST and the port when served directly', () => {
    expect(resolveOrigin({ publicHost: 'example.com', port: 3000 })).toBe('http://example.com:3000/');
    expect(resolveOrigin({ publicHost: 'localhost', port: 8080 })).toBe('http://localhost:8080/');
  });

  it('wants exactly one of them', () => {
    expect(() => resolveOrigin({ port: 3000 })).toThrow(/set ORIGIN .* or PUBLIC_HOST/);
    expect(() => resolveOrigin({ origin: 'https://poll.example/', publicHost: 'example.com', port: 3000 })).toThrow(
      'set ORIGIN or PUBLIC_HOST, not both'
    );
  });

  it('refuses what is not an http(s) origin', () => {
    expect(() => resolveOrigin({ origin: 'poll.example', port: 3000 })).toThrow(
      "not a valid origin: ORIGIN='poll.example'"
    );
    expect(() => resolveOrigin({ publicHost: 'bad host', port: 3000 })).toThrow("PUBLIC_HOST='bad host'");
    expect(() => resolveOrigin({ origin: 'ftp://poll.example/', port: 3000 })).toThrow('not an http(s) origin');
  });
});
