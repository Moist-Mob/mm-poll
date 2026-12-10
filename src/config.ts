import { resolve } from 'node:path';

import { Static, Type as T } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import Debug from 'debug';

const ENV_ENVNAME = process.env.ENVNAME;
const ENV_BIND_PORT = process.env.BIND_PORT;
// The origin the world sees (links, the OAuth redirect): exactly one of
//   ORIGIN       the full origin, e.g. https://poll.moistmob.com/ behind a proxy
//   PUBLIC_HOST  its host, when the app is reached directly: http://<PUBLIC_HOST>:<BIND_PORT>/
// (Not HOSTNAME, which Docker sets to the container's id.)
const ENV_ORIGIN = process.env.ORIGIN;
const ENV_PUBLIC_HOST = process.env.PUBLIC_HOST;
const ENV_TITLE = process.env.TITLE;
const ENV_VIEW_DIR = process.env.VIEW_DIR;
const ENV_SECRETS_FILE = process.env.SECRETS_FILE;
// the sqlite database; the image sets /data/db.sqlite
const ENV_DB_FILE = process.env.DB_FILE;
// minimum follow age (in days, fractions allowed) to take part in polls;
// 0 means any follower can take part
const ENV_FOLLOW_AGE_DAYS = process.env.FOLLOW_AGE_DAYS;

export const DEFAULT_FOLLOW_AGE_DAYS = 7;

const debug = Debug('vote:config');

export type Config = Static<typeof Config>;

export enum Env {
  Dev,
  Live,
}

const Config = T.Object({
  port: T.Number({ exclusiveMinimum: 0, maximum: 65535 }),
  title: T.String(),
  origin: T.String(),
  env: T.Enum(Env),
  views: T.String(),
  secrets: T.String(),
  dbFile: T.String(),
  followAgeDays: T.Number({ minimum: 0 }),
});

const HOP = (obj: any, key: string) => Object.prototype.hasOwnProperty.call(obj, key);
const noTrailingSlash = (str: string) => (str.endsWith('/') ? str.slice(0, -1) : str);

export const resolveOrigin = (env: { origin?: string; publicHost?: string; port: number }): string => {
  if (env.origin && env.publicHost) {
    throw new Error('set ORIGIN or PUBLIC_HOST, not both');
  }
  if (!env.origin && !env.publicHost) {
    throw new Error('set ORIGIN (the full origin, e.g. https://poll.example/) or PUBLIC_HOST (served directly)');
  }
  const text = env.origin ?? `http://${env.publicHost}:${env.port}/`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error(`not a valid origin: ${env.origin ? `ORIGIN='${env.origin}'` : `PUBLIC_HOST='${env.publicHost}'`}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`not an http(s) origin: '${text}'`);
  }
  return url.toString();
};

export const initConfig = async (): Promise<{ config: Config; pretty: any }> => {
  const port = parseInt(ENV_BIND_PORT ?? '3000', 10);
  let origin: string;
  try {
    origin = resolveOrigin({ origin: ENV_ORIGIN, publicHost: ENV_PUBLIC_HOST, port });
  } catch (e) {
    console.error(`config: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
  const env = ENV_ENVNAME ?? 'Dev';

  const config: Config = {
    port,
    title: ENV_TITLE ?? 'Vote',
    origin: noTrailingSlash(origin.toString()),
    env: HOP(Env, env) ? (Env as any)[env] : Env.Dev,
    views: ENV_VIEW_DIR ?? resolve(import.meta.dirname, '..', 'views'),
    secrets: resolve(import.meta.dirname, '..', ENV_SECRETS_FILE ?? 'secrets.json'),
    dbFile: resolve(import.meta.dirname, '..', ENV_DB_FILE ?? 'db.sqlite'),
    // an unparseable value becomes NaN and fails validation below
    followAgeDays: ENV_FOLLOW_AGE_DAYS === undefined ? DEFAULT_FOLLOW_AGE_DAYS : Number(ENV_FOLLOW_AGE_DAYS),
  };

  if (!Value.Check(Config, config)) {
    for (const err of Value.Errors(Config, config)) {
      debug('Invalid config:');
      debug(`${err.path}: ${err.message}`);
    }
    process.exit(1);
  }

  return {
    config,
    pretty: {
      ...config,
      env: Env[config.env],
    },
  };
};
