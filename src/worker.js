// Old customer address (my-marino-cool.mymarinocool.workers.dev).
// The shop now lives at https://mymarinocool.pages.dev, so every page here forwards there, keeping the path.
// /api/orders still saves orders, for anyone whose order page was already open before the move.
import { createOrder, json } from './orders.js';

const NEW_HOME = 'https://mymarinocool.pages.dev';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/orders') {
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      try { return await createOrder(request, env, ctx); }
      catch (e) { return json({ error: 'server_error' }, 500); }
    }
    return Response.redirect(NEW_HOME + url.pathname + url.search, 301);
  },
};
