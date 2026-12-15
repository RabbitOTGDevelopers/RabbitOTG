// A tiny stand-in for Stripe, for local testing of the apps. Run: node tests/mock-stripe.mjs   (listens on 8799)
// POST /__pay/<checkout session id> pretends the customer paid.
import http from 'node:http';
import crypto from 'node:crypto';
const sess = {},
  pis = {};
http
  .createServer((req, res) => {
    let b = '';
    req.on('data', d => (b += d));
    req.on('end', () => {
      const u = req.url,
        send = o => {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(o));
        };
      let m;
      if (req.method === 'POST' && u === '/v1/checkout/sessions') {
        const id = 'cs_' + crypto.randomBytes(4).toString('hex');
        sess[id] = { id, status: 'open', url: 'https://pay.test/' + id, payment_intent: null };
        return send(sess[id]);
      }
      if (req.method === 'GET' && (m = u.match(/^\/v1\/checkout\/sessions\/(\w+)$/)))
        return sess[m[1]] ? send(sess[m[1]]) : ((res.statusCode = 404), send({ error: { message: 'nope' } }));
      if (req.method === 'POST' && (m = u.match(/^\/v1\/checkout\/sessions\/(\w+)\/expire$/))) {
        sess[m[1]].status = 'expired';
        return send(sess[m[1]]);
      }
      if (req.method === 'GET' && (m = u.match(/^\/v1\/payment_intents\/(\w+)(?:\?.*)?$/)))
        return send({
          ...(pis[m[1]] || { id: m[1], status: 'requires_capture' }),
          // like Stripe with ?expand[]=latest_charge: the deadline for taking the held money (here 7 days)
          latest_charge: {
            payment_method_details: { card: { capture_before: Math.floor(Date.now() / 1000) + 7 * 86400 } }
          }
        });
      if (req.method === 'POST' && (m = u.match(/^\/v1\/payment_intents\/(\w+)\/(capture|cancel)$/))) {
        pis[m[1]] = { id: m[1], status: m[2] === 'capture' ? 'succeeded' : 'canceled' };
        return send(pis[m[1]]);
      }
      if (req.method === 'POST' && (m = u.match(/^\/__pay\/(\w+)$/))) {
        sess[m[1]].status = 'complete';
        sess[m[1]].payment_intent = 'pi_' + m[1];
        pis['pi_' + m[1]] = { id: 'pi_' + m[1], status: 'requires_capture' };
        return send({});
      }
      res.statusCode = 404;
      send({});
    });
  })
  .listen(8799, () => console.log('mock Stripe on 8799'));
