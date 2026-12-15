// Stand-in for Cloudflare Turnstile's check (siteverify), for the tests: a token starting with "pass" is accepted
// once; anything else fails. Also checks the secret. The server finds it through TURNSTILE_VERIFY_URL (run-local.sh).
import http from 'node:http';
export function startMockTurnstile(port = 8794) {
  const used = new Set();
  const calls = [];
  const srv = http
    .createServer((req, res) => {
      let b = '';
      req.on('data', d => (b += d));
      req.on('end', () => {
        const f = new URLSearchParams(b),
          token = f.get('response') || '';
        calls.push({ token, ip: f.get('remoteip') });
        const ok = f.get('secret') === 'test-turnstile-secret' && token.startsWith('pass') && !used.has(token);
        used.add(token);
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ success: ok, 'error-codes': ok ? [] : ['invalid-input-response'] }));
      });
    })
    .listen(port);
  srv.calls = calls;
  return srv;
}
