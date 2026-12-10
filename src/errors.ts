export class UserVisibleError extends Error {
  constructor(message: string) {
    super(message);

    Object.setPrototypeOf(this, UserVisibleError.prototype);
  }
}

// An error, described safely for logs and responses: its type, and its HTTP status if it has
// one; with `frames`, where it was thrown. Never the message: twurple's HTTP errors carry the
// request (a token refresh's URL holds the client secret and refresh token), and JSON parse
// errors quote their input (secrets.json).
export const describeError = (e: unknown, { frames = false } = {}): string => {
  if (!(e instanceof Error)) {
    return typeof e;
  }
  const { statusCode, code } = e as { statusCode?: unknown; code?: unknown };
  let out = e.constructor.name;
  if (typeof statusCode === 'number') out += ` (HTTP ${statusCode})`;
  // e.g. EACCES, ENOSPC: Node's system errors
  else if (typeof code === 'string' && /^[A-Z0-9_]+$/.test(code)) out += ` (${code})`;
  if (frames && e.stack) {
    // the stack's first line is the message
    out +=
      '\n' +
      e.stack
        .split('\n')
        .filter(line => /^\s+at /.test(line))
        .join('\n');
  }
  return out;
};
