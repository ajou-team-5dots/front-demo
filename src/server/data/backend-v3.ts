import 'server-only';

import { getBackendConfig } from '@/server/env';

// Dashboard v3 endpoints on the NestJS backend, for the /v3-test load check only.
// A = /v3/mem/* (daily tables in memory), B = /v3/db/* (same calculation from ClickHouse).
// Only these paths are forwarded, so the route can't be used to reach anything else with our key.

const ALLOWED = /^(meta|(mem|db)\/(home|dungeon|monster))$/;
const TIMEOUT_MS = 20_000;

export const isAllowedV3Path = (path: string): boolean => ALLOWED.test(path);

export interface BackendReply {
  status: number;
  body: string;
  contentType: string;
  serverTiming: string | null;
}

/** GET <BACKEND_URL>/v3/<path>?<search>. Throws on network failure or timeout. */
export async function fetchBackendV3(path: string, search: string): Promise<BackendReply> {
  const { url, apiKey } = getBackendConfig();
  const response = await fetch(`${url}/v3/${path}${search}`, {
    headers: { 'x-api-key': apiKey, accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return {
    status: response.status,
    body: await response.text(),
    contentType: response.headers.get('content-type') ?? 'application/json',
    serverTiming: response.headers.get('server-timing'),
  };
}
