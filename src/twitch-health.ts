// Whether the stored Twitch token works: login's follow check and nominations need it, so
// /healthz reports it. Twitch asks apps to validate their tokens hourly
// (https://dev.twitch.tv/docs/authentication/validate-tokens/); the health check runs far
// more often, so it reuses the last answer: a success for an hour, a failure for a few
// minutes before trying again.

export type TwitchHealthResult = { ok: true } | { ok: false; reason: string };

export type TwitchHealth = {
  check(): Promise<TwitchHealthResult>;
};

// Reasons are fixed text, never an error's message: twurple's HTTP errors carry the request,
// whose URL holds the client secret and refresh token when a refresh fails. A reason ends up
// in /healthz's response and in the log.
const errorKind = (e: unknown): string => (e instanceof Error ? e.constructor.name : typeof e);

export const VALID_FOR = 60 * 60_000;
export const RETRY_AFTER = 5 * 60_000;

type Opts = {
  // the current access token (twurple's provider refreshes it first if it has expired)
  getToken: () => Promise<string>;
  validate?: (token: string) => Promise<TwitchHealthResult>;
  now?: () => number;
  // the token was just checked (at startup, adding it to the provider validates it)
  checkedOk?: boolean;
};

export const initTwitchHealth = ({
  getToken,
  validate = validateToken,
  now = Date.now,
  checkedOk = false,
}: Opts): TwitchHealth => {
  let last: { at: number; result: TwitchHealthResult } | undefined = checkedOk
    ? { at: now(), result: { ok: true } }
    : undefined;
  let inFlight: Promise<TwitchHealthResult> | undefined;

  const run = async (): Promise<TwitchHealthResult> => {
    let result: TwitchHealthResult;
    try {
      result = await validate(await getToken());
    } catch (e) {
      result = { ok: false, reason: 'token check failed' };
      console.log(`[twitch-health]: token check failed (${errorKind(e)})`);
    }
    if (!result.ok && (last === undefined || last.result.ok)) {
      console.log(`[twitch-health]: unhealthy: ${result.reason}`);
    } else if (result.ok && last !== undefined && !last.result.ok) {
      console.log('[twitch-health]: token check ok again');
    }
    last = { at: now(), result };
    return result;
  };

  return {
    check() {
      if (last !== undefined && now() - last.at < (last.result.ok ? VALID_FOR : RETRY_AFTER)) {
        return Promise.resolve(last.result);
      }
      // concurrent checks share one request
      inFlight ??= run().finally(() => {
        inFlight = undefined;
      });
      return inFlight;
    },
  };
};

export const validateToken = async (token: string): Promise<TwitchHealthResult> => {
  const res = await fetch('https://id.twitch.tv/oauth2/validate', {
    headers: { Authorization: `OAuth ${token}` },
    signal: AbortSignal.timeout(5_000),
  });
  return res.ok ? { ok: true } : { ok: false, reason: `token validation answered ${res.status}` };
};
