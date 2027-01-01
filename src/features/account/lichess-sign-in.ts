import { AuthRequest } from 'expo-auth-session';
import { LICHESS_CLIENT, type LichessCode } from '../../lib/lichess-puzzles';

/** The app's own ID: Lichess turns away schemes that are not reverse domains. */
const redirectUri = 'app.knightlychess://lichess';
const endpoint = { authorizationEndpoint: 'https://lichess.org/oauth' };

/** Opens Lichess's own sign-in; undefined when you closed it. */
export async function askLichess(
  username?: string,
): Promise<LichessCode | undefined> {
  const request = new AuthRequest({
    clientId: LICHESS_CLIENT,
    redirectUri,
    scopes: ['puzzle:read'],
    ...(username && { extraParams: { username } }),
  });
  const result = await request.promptAsync(endpoint);
  if (result.type === 'cancel' || result.type === 'dismiss') return;
  const code = result.type === 'success' && result.params.code;
  if (code && request.codeVerifier)
    return { code, verifier: request.codeVerifier, redirectUri };
  // Pressing Cancel on Lichess comes back as an error.
  if (result.type === 'error' && result.params.error === 'access_denied')
    return;
  throw new Error('Lichess sign-in did not finish. Try again.');
}
/** Only the web leaves the app to sign in. */
export const keepLichessReturn = () => {};
export const takeLichessReturn = (): LichessCode | undefined => undefined;
