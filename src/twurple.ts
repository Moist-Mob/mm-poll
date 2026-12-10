import { RefreshingAuthProvider } from '@twurple/auth';
import { ApiClient } from '@twurple/api';

import { PDeps } from './deps.js';
import { UpdateUserCredentials } from './config/secrets.js';
import { Secret } from './config/secret.js';
import { initTwitchHealth, type TwitchHealth } from './twitch-health.js';
import { describeError } from './errors.js';

export const initTwurple = async ({
  secrets,
}: PDeps<'secrets'>): Promise<{ apiClient: ApiClient; twitchHealth: TwitchHealth }> => {
  const { app: appCreds, user: userCreds } = (await secrets.load()).twitch;

  const updateUserCredentials = async (newCredentials: UpdateUserCredentials): Promise<void> => {
    const accessToken = new Secret('accessToken', newCredentials.accessToken);
    const refreshToken = new Secret('accessToken', newCredentials.refreshToken);

    await secrets.update(({ twitch: { user, ...rest }, ...others }) => ({
      twitch: {
        ...rest,
        user: {
          ...newCredentials,
          accessToken,
          refreshToken,
        },
      },
      ...others,
    }));
  };

  const authProvider = new RefreshingAuthProvider({
    clientId: appCreds.clientId,
    clientSecret: appCreds.clientSecret.unwrap(),
  });

  const tokenUserId = await authProvider.addUserForToken({
    accessToken: userCreds.accessToken.unwrap(),
    refreshToken: userCreds.refreshToken.unwrap(),
    scope: userCreds.scope,
    obtainmentTimestamp: userCreds.obtainmentTimestamp,
    expiresIn: userCreds.expiresIn,
  });
  console.log(`[init] addUserForToken: ${tokenUserId}`);

  authProvider.onRefresh(async (userId, token) => {
    try {
      await updateUserCredentials({
        accessToken: token.accessToken,
        refreshToken: token.refreshToken,
        scope: token.scope,
        obtainmentTimestamp: token.obtainmentTimestamp,
        expiresIn: token.expiresIn,
      });
      console.log(`[authProvider]: saved user credentials for userid=${userId}`);
    } catch (e) {
      console.log(`[authProvider]: failed to save user credentials for userid=${userId}: ${describeError(e)}`);
    }
  });

  authProvider.onRefreshFailure((userId, error) => {
    console.log(`[authProvider]: failed to refresh the token of userid=${userId}: ${describeError(error)}`);
  });

  const apiClient = new ApiClient({ authProvider });

  const twitchHealth = initTwitchHealth({
    getToken: async () => {
      const token = await authProvider.getAccessTokenForUser(tokenUserId);
      if (!token) throw new Error(`no token for user ${tokenUserId}`);
      return token.accessToken;
    },
    // addUserForToken has just validated it (or refreshed it)
    checkedOk: true,
  });

  return { apiClient, twitchHealth };
};
