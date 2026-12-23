import type { OAuthHelpers } from '@cloudflare/workers-oauth-provider';

export interface Env {
  /** One per person: their browser's socket and their Claude's requests. */
  SWITCHBOARD: DurableObjectNamespace;
  /** The sign-in library's own store, and the helpers it hands to our pages. */
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
  DB: D1Database;
  /** The sound bank, which is too big to be served with the app's own files. */
  BANK: R2Bucket;
  ASSETS: Fetcher;
  ENVIRONMENT: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Comma-separated addresses that may always sign in and may invite others. */
  ADMIN_EMAILS?: string;
  /** Stand-in for Google in local tests. Ignored unless ENVIRONMENT is "local". */
  LOCAL_GOOGLE_URL?: string;
}

// kept out of the entry file: the Workers runtime allows that to export only functions and handlers
export const BANK_PATH = '/packs/musescore-general/MuseScore_General.sf3';
export const BANK_KEY = 'MuseScore_General.sf3';
