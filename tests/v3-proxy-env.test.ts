// isV3ProxyEnabled: /api/v3 opens on the dev server and Vercel preview only, never production.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { isV3ProxyEnabled } from '@/server/env';

const NAMES = ['NODE_ENV', 'VERCEL_ENV'] as const;

describe('/api/v3 프록시 열림 조건', () => {
  const saved = new Map<string, string | undefined>();
  const env = process.env as Record<string, string | undefined>;

  before(() => NAMES.forEach((name) => saved.set(name, env[name])));

  after(() =>
    saved.forEach((value, name) => {
      if (value === undefined) delete env[name];
      else env[name] = value;
    }),
  );

  const given = (nodeEnv: string, vercelEnv: string | undefined): boolean => {
    env.NODE_ENV = nodeEnv;
    if (vercelEnv === undefined) delete env.VERCEL_ENV;
    else env.VERCEL_ENV = vercelEnv;
    return isV3ProxyEnabled();
  };

  it('개발 서버와 Vercel preview에서 열린다', () => {
    assert.equal(given('development', undefined), true);
    assert.equal(given('production', 'preview'), true);
  });

  it('Vercel production과 로컬 next start에서는 닫힌다', () => {
    assert.equal(given('production', 'production'), false);
    assert.equal(given('production', undefined), false);
  });
});
