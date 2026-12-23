import type { User } from './accounts';
import type { Env } from './env';
import { consentPage, page } from './pages';

const startAgain = () => page('That did not work', '<p>The connecting page expired or was already used. Go back to Claude and press Connect again.</p>', 400);

/** The page where someone, already signed in, says yes or no to their Claude. */
export async function authorise(request: Request, env: Env, user: User): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  try {
    if (request.method === 'GET') {
      const asked = await oauth.parseAuthRequest(request);
      const details = await oauth.describeConsent(asked);
      const consent = await oauth.beginConsent(asked);
      return consentPage(details.clientName, details.redirectHost, details.redirectIsLoopback, consent.handle, user.email, consent.headers);
    }
    const form = await request.formData();
    const handle = String(form.get('handle'));
    if (form.get('decision') !== 'approve') {
      const denied = await oauth.denyConsent(request, handle);
      return new Response(null, { status: 302, headers: denied.headers });
    }
    const approved = await oauth.approveConsent(request, handle);
    const { redirectTo } = await oauth.completeAuthorization({ request: approved.request, userId: user.id, metadata: {}, scope: approved.request.scope, props: { userId: user.id } });
    approved.headers.set('location', redirectTo);
    return new Response(null, { status: 302, headers: approved.headers });
  } catch (e) {
    // matched by name: importing the library here would tie these pages to Cloudflare, and they are tested without it
    if (!(e instanceof Error) || e.name !== 'AuthorizationError') throw e;
    console.error('connecting Claude failed:', e.message);
    return startAgain();
  }
}

/** Takes back everything granted to this person's Claude. */
export async function forgetClaude(env: Env, user: User): Promise<void> {
  const { items } = await env.OAUTH_PROVIDER.listUserGrants(user.id);
  for (const grant of items) await env.OAUTH_PROVIDER.revokeGrant(grant.id, user.id);
  await env.SWITCHBOARD.get(env.SWITCHBOARD.idFromName(user.id)).fetch('https://switchboard/forget', { method: 'POST' });
}
