import { fetchBackendV3, isAllowedV3Path } from '@/server/data/backend-v3';
import { isV3ProxyEnabled } from '@/server/env';

// Proxy for the /v3-test page: browser → here → NestJS backend.
// It adds x-api-key on the server, so the key never reaches the browser, and passes the backend's
// Server-Timing header through. Open on the dev server and Vercel preview only (isV3ProxyEnabled);
// production answers 404 so a proxy carrying our key is never public.

export async function GET(request: Request, { params }: RouteContext<'/api/v3/[...path]'>) {
  if (!isV3ProxyEnabled()) {
    return new Response('Not Found', { status: 404 });
  }

  const { path } = await params;
  const joined = path.join('/');
  if (!isAllowedV3Path(joined)) {
    return Response.json({ error: `허용하지 않는 경로입니다: /v3/${joined}` }, { status: 404 });
  }

  try {
    const reply = await fetchBackendV3(joined, new URL(request.url).search);
    const headers = new Headers({ 'content-type': reply.contentType, 'cache-control': 'no-store' });
    if (reply.serverTiming) headers.set('server-timing', reply.serverTiming);
    return new Response(reply.body, { status: reply.status, headers });
  } catch (error) {
    // First line only: no request headers (and so no key) end up in the message.
    // fetch only says "fetch failed"; the cause carries ECONNREFUSED and the like.
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    const message = cause instanceof Error ? cause.message.split('\n')[0] : String(cause);
    return Response.json({ error: `백엔드에 연결하지 못했습니다: ${message}` }, { status: 502 });
  }
}
