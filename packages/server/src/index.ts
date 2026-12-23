import OAuthProvider from '@cloudflare/workers-oauth-provider';
import { can, userById } from './accounts';
import { handle } from './app';
import type { Env } from './env';
import { faultPage } from './pages';

export { Switchboard } from './switchboard';

/** Headers every answer gets: no guessing file types, no showing us inside another site, no leaking addresses. */
function harden(response: Response): Response {
  if (response.status === 101) return response; // a socket cannot be copied
  const out = new Response(response.body, response);
  out.headers.set('x-content-type-options', 'nosniff');
  out.headers.set('x-frame-options', 'DENY');
  out.headers.set('referrer-policy', 'same-origin');
  return out;
}

/**
 * Claude's way in (`/mcp`) is guarded by its own sign-in (OAuth), which the library runs: registering, tokens and checking them. The person still proves who
 * they are with the same Google sign-in as the website, on the page at `/authorize`.
 */
const provider = (origin: string) => new OAuthProvider<Env>({
  // tokens are only good for this site's own /mcp
  resourceMetadata: { resource: `${origin}/mcp`, authorization_servers: [origin], resource_name: 'AllegroScore' },
  apiRoute: '/mcp',
  apiHandler: {
    async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
      const { userId } = (ctx as ExecutionContext & { props: { userId: string } }).props;
      const user = await userById(env, userId);
      // asked every time, so removing someone also cuts off their Claude
      if (!user || !(await can(env, user.email, 'use'))) return new Response('This account may no longer use AllegroScore.', { status: 403 });
      return env.SWITCHBOARD.get(env.SWITCHBOARD.idFromName(user.id)).fetch(request);
    },
  },
  defaultHandler: {
    async fetch(request: Request, env: Env): Promise<Response> {
      try {
        return harden(await handle(request, env, { fetch: (input, init) => fetch(input, init), now: Date.now }));
      } catch (e) {
        console.error(e instanceof Error ? e.stack : e);
        return harden(faultPage());
      }
    },
  },
  authorizeEndpoint: '/authorize',
  tokenEndpoint: '/token',
  clientRegistrationEndpoint: '/register',
  scopesSupported: ['score'],
});

/** The address is not known until someone calls, and differs between the test and live sites. */
const providers = new Map<string, OAuthProvider<Env>>();

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { origin } = new URL(request.url);
    const made = providers.get(origin) ?? provider(origin);
    providers.set(origin, made);
    return made.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
