// Pages Function for the customer site at mymarinocool.pages.dev.
// POST /api/orders saves an order to the shared D1 database and sends it to the shop's WhatsApp (see src/orders.js).
import { createOrder, json } from '../../../src/orders.js';

export async function onRequestPost(context) {
  try { return await createOrder(context.request, context.env, context); }
  catch (e) { return json({ error: 'server_error' }, 500); }
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
