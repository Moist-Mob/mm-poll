import { initTwitchHealth, RETRY_AFTER, VALID_FOR, type TwitchHealthResult } from './twitch-health.js';

const setup = (answers: Array<TwitchHealthResult | Error>, checkedOk = false) => {
  let clock = 1_000_000;
  const calls: string[] = [];
  const health = initTwitchHealth({
    getToken: async () => 'tok',
    validate: async token => {
      calls.push(token);
      const next = answers.shift() ?? { ok: true };
      if (next instanceof Error) throw next;
      return next;
    },
    now: () => clock,
    checkedOk,
  });
  return { health, calls, advance: (ms: number) => (clock += ms) };
};

describe('twitch token health', () => {
  beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it('validates at most hourly while the token is good', async () => {
    const { health, calls, advance } = setup([]);
    expect(await health.check()).toEqual({ ok: true });
    advance(VALID_FOR - 1);
    expect(await health.check()).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    advance(1);
    await health.check();
    expect(calls).toHaveLength(2);
  });

  it('counts the startup validation as the first check', async () => {
    const { health, calls, advance } = setup([], true);
    expect(await health.check()).toEqual({ ok: true });
    expect(calls).toHaveLength(0);
    advance(VALID_FOR);
    await health.check();
    expect(calls).toHaveLength(1);
  });

  it('reports a failing token, retries after a few minutes, and recovers', async () => {
    const { health, calls, advance } = setup([{ ok: false, reason: 'token validation answered 401' }]);
    expect(await health.check()).toEqual({ ok: false, reason: 'token validation answered 401' });
    advance(RETRY_AFTER - 1);
    expect((await health.check()).ok).toBe(false);
    expect(calls).toHaveLength(1);
    advance(1);
    expect(await health.check()).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it('treats an error (network, refresh) as a failure', async () => {
    const { health } = setup([new Error('fetch failed')]);
    expect(await health.check()).toEqual({ ok: false, reason: 'fetch failed' });
  });

  it('shares one request between concurrent checks', async () => {
    const { health, calls } = setup([]);
    await Promise.all([health.check(), health.check(), health.check()]);
    expect(calls).toHaveLength(1);
  });
});
