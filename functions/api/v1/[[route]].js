// Catch-all for /api/v1/*: hands the path to the app API router in lib/app/api.js. waitUntil lets notifications
// be sent after the answer has gone back to the app.
import { handle } from '../../../lib/app/api.js';
export const onRequest = ({ request, env, params, waitUntil }) =>
  handle(request, env, Array.isArray(params.route) ? params.route : [params.route], waitUntil);
