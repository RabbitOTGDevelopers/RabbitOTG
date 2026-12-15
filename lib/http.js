// Shared by every backend endpoint.
// A JSON response that is never cached (extra headers can be added, e.g. a short cache on /api/count).
export const json = (o, status = 200, extra = {}) =>
  new Response(JSON.stringify(o), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra }
  });
// The visitor's IP address as Cloudflare reports it; used only for rate limits. null in tests without the header.
export const clientIp = request => (request.headers.get('CF-Connecting-IP') || '').slice(0, 64) || null;
