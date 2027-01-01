import { AuthRequest } from 'expo-auth-session';
import { LICHESS_CLIENT, type LichessCode } from '../../lib/lichess-puzzles';

/** Lichess cuts its pages off from the window that opened them, so a popup
 * could never answer. The whole page goes there and back instead, and this tab
 * remembers the request meanwhile. */
const ASKED = 'knightly.lichess-asked';
const RETURNED = 'knightly.lichess-returned';

export async function askLichess(
  username?: string,
): Promise<LichessCode | undefined> {
  const redirectUri = `${window.location.origin}/lichess`;
  const request = new AuthRequest({
    clientId: LICHESS_CLIENT,
    redirectUri,
    scopes: ['puzzle:read'],
    ...(username && { extraParams: { username } }),
  });
  const url = await request.makeAuthUrlAsync({
    authorizationEndpoint: 'https://lichess.org/oauth',
  });
  sessionStorage.setItem(
    ASKED,
    JSON.stringify({
      state: request.state,
      verifier: request.codeVerifier,
      redirectUri,
    }),
  );
  window.location.assign(url);
  return undefined;
}

/** On `/lichess`: keeps the answer until settings opens, if this tab asked. */
export function keepLichessReturn() {
  const asked = JSON.parse(sessionStorage.getItem(ASKED) ?? 'null');
  sessionStorage.removeItem(ASKED);
  const answer = new URLSearchParams(window.location.search);
  const code = answer.get('code');
  if (!asked || !code || answer.get('state') !== asked.state) return;
  const { verifier, redirectUri } = asked;
  sessionStorage.setItem(
    RETURNED,
    JSON.stringify({ code, verifier, redirectUri }),
  );
}
/** The answer kept above, once. */
export function takeLichessReturn(): LichessCode | undefined {
  const kept = sessionStorage.getItem(RETURNED);
  sessionStorage.removeItem(RETURNED);
  return kept ? JSON.parse(kept) : undefined;
}
