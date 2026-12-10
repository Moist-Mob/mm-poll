import { createServer } from 'node:http';
import { initConfig } from './config.js';
import { initExpress } from './express.js';
import { initLiquid } from './express-liquid.js';
import { initSiteRoutes } from './routers/site.js';
import { initSecrets } from './config/secrets.js';
import { initAuthRoutes } from './routers/auth.js';
import { initTwurple } from './twurple.js';
import { initPoll } from './poll.js';
import { initDb } from './db.js';
import { initApiRoutes } from './routers/api.js';
import { initNominateRoutes } from './routers/nominate.js';
import { initNominations } from './nomination.js';
import { describeError } from './errors.js';

import Debug from 'debug';

// --smoke: start as far as needs no secrets, network or state, then exit. For the image's
// smoke test in CI: every module loads (the imports above), the configuration parses, the
// migrations run (against a database in memory: the native sqlite binding, the compiled
// migrations) and the templates render.
const smoke = async () => {
  const { config } = await initConfig();
  const kysely = await initDb(':memory:');
  await kysely.destroy();
  const liquid = initLiquid({ config });
  await new Promise<void>((resolve, reject) =>
    liquid('error', { settings: { views: config.views }, _locals: {}, site: {}, message: 'smoke' }, err =>
      err ? reject(err) : resolve()
    )
  );
  console.log('smoke ok');
};

(async () => {
  if (process.argv.includes('--smoke')) {
    await smoke();
    process.exit(0);
  }

  const debug = Debug('vote:index');

  const { config, pretty } = await initConfig();
  debug('Running configuration', pretty);

  const secrets = initSecrets(config.secrets);
  await secrets.load();

  const kysely = await initDb(config.dbFile);

  const { apiClient, twitchHealth } = await initTwurple({ secrets });

  const liquid = initLiquid({ config });
  const app = await initExpress({ config, liquid, secrets, kysely, twitchHealth });
  const poll = initPoll({ kysely, config });
  const nominations = initNominations({ kysely, config });

  const { mount: mountAuth, authRedirect } = await initAuthRoutes({ config, secrets, apiClient });
  mountAuth(app, '/auth');

  const { mount: mountApi } = initApiRoutes({ poll });
  mountApi(app, '/api');

  const { mount: mountNominate } = initNominateRoutes({ nominations, authRedirect, apiClient, config });
  mountNominate(app, '/nominate');

  const { mount: mountSite } = initSiteRoutes({ poll, authRedirect, config });
  mountSite(app, '/');

  const server = createServer(app);
  server.listen(config.port, () => {
    console.log('listening on port', config.port, 'origin', config.origin);
  });
  server.on('error', err => {
    console.error(err);
    process.exit(1);
  });
})().catch(e => {
  // not the error itself, which can carry secrets: see describeError
  console.error(`startup failed: ${describeError(e, { frames: true })}`);
  process.exit(1);
});
