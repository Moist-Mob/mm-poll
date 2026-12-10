import { resolve } from 'node:path';

import { Static, Type as T } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import Debug from 'debug';

const ENV_ENVNAME = process.env.ENVNAME;
const ENV_BIND_PORT = process.env.BIND_PORT;
const ENV_ORIGIN = process.env.ORIGIN;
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

const getOrigin = (): string => {
  if (ENV_ORIGIN) {
    try {
      return new URL(ENV_ORIGIN).toString();
    } catch (e) {
      debug(`Invalid ORIGIN set in env: '${ENV_ORIGIN}'`);
    }
  }

  // not HOSTNAME: in a container that's the container id
  return new URL(`http://localhost:${ENV_BIND_PORT ?? '3000'}/`).toString();
};

export const initConfig = async (): Promise<{ config: Config; pretty: any }> => {
  const origin = getOrigin();
  const env = ENV_ENVNAME ?? 'Dev';

  const config: Config = {
    port: parseInt(ENV_BIND_PORT ?? '3000', 10),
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
