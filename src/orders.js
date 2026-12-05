// Saves a customer order to the shared D1 database. Used by the customer site (Pages Function) and the old Worker.
// POST body: { name, phone, area, address, notes, lang, items: [{ id, qty }] }  ->  { id, total }
// Prices and delivery fees always come from prices.json on the server, never from the browser.

const MAX_BODY = 8000;

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

// Sends each new order to the shop owner's WhatsApp. Each way below is used if its secrets are set (several can be on):
//   0. Green-API (see sendGreenApi): GREENAPI_ID + GREENAPI_TOKEN + GREENAPI_URL.
//   1. Official WhatsApp Business Platform (Meta Cloud API): WHATSAPP_TOKEN + WHATSAPP_PHONE_ID,
//      optional WHATSAPP_TEMPLATE (default "new_order", one {{1}} body variable) and WHATSAPP_TEMPLATE_LANG (default "ar").
//   2. CallMeBot: CALLMEBOT_APIKEY.
// Failures never affect the customer's order; the order is already saved and shows in the admin page.
const ADMIN_URL = 'https://my-marino-cool-admin.mymarinocool.workers.dev';
const GRAPH = 'https://graph.facebook.com/v21.0/';

async function notifyOwner(env, phone, order) {
  if (!phone) return;
  const jobs = [];
  if (env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID) jobs.push(sendMeta(env, phone, order));
  if (env.CALLMEBOT_APIKEY) jobs.push(sendCallMeBot(env, phone, order));
  if (env.GREENAPI_ID && env.GREENAPI_TOKEN) jobs.push(sendGreenApi(env, phone, order));
  else console.log('green-api not configured:', env.GREENAPI_ID ? 'id ok' : 'no id', env.GREENAPI_TOKEN ? 'token ok' : 'no token');
  const results = await Promise.allSettled(jobs);
  results.forEach(r => { if (r.status === 'rejected') console.log('notify failed:', String(r.reason).slice(0, 300)); });
}

// Green-API (https://green-api.com): a WhatsApp number linked by QR code sends the order to the owner.
// Secrets: GREENAPI_ID (idInstance), GREENAPI_TOKEN (apiTokenInstance), GREENAPI_URL (apiUrl, e.g. https://7103.api.greenapi.com).
async function sendGreenApi(env, phone, order) {
  const base = (env.GREENAPI_URL || 'https://api.green-api.com').replace(/\/+$/, '');
  const url = base + '/waInstance' + encodeURIComponent(env.GREENAPI_ID) + '/sendMessage/' + encodeURIComponent(env.GREENAPI_TOKEN);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chatId: phone + '@c.us', message: fullText(order) }),
  });
  // Visible in Cloudflare's logs (Observability / wrangler tail); never includes the token.
  console.log('green-api order', order.id, 'to', phone, 'status', res.status, (await res.text()).slice(0, 300));
}

// Alerts to the owner are in English.
const money = v => (v == null ? 'to confirm' : 'EGP ' + v);

async function sendMeta(env, phone, order) {
  const headers = { authorization: 'Bearer ' + env.WHATSAPP_TOKEN, 'content-type': 'application/json' };
  const endpoint = GRAPH + encodeURIComponent(env.WHATSAPP_PHONE_ID) + '/messages';
  // Template variables can't contain line breaks, so the order goes on one line separated by " | ".
  const oneLine = [
    '#' + order.id,
    order.name + ' ' + order.phone,
    order.area_en + ' - ' + order.address,
    order.items.map(i => i.name_en + ' x' + i.qty).join(', '),
    'Total ' + money(order.total),
    order.notes ? 'Notes: ' + order.notes : '',
  ].filter(Boolean).join(' | ').replace(/\s+/g, ' ').slice(0, 1000);
  const res = await fetch(endpoint, {
    method: 'POST', headers,
    body: JSON.stringify({
      messaging_product: 'whatsapp', to: phone, type: 'template',
      template: {
        name: env.WHATSAPP_TEMPLATE || 'new_order',
        language: { code: env.WHATSAPP_TEMPLATE_LANG || 'en' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: oneLine }] }],
      },
    }),
  });
  if (res.ok) return;
  // Template not approved yet: a normal text message still works if the owner messaged the business number in the last 24 hours.
  await fetch(endpoint, {
    method: 'POST', headers,
    body: JSON.stringify({ messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: fullText(order) } }),
  });
}

async function sendCallMeBot(env, phone, order) {
  const url = 'https://api.callmebot.com/whatsapp.php?phone=' + encodeURIComponent('+' + phone) +
    '&text=' + encodeURIComponent(fullText(order)) + '&apikey=' + encodeURIComponent(env.CALLMEBOT_APIKEY);
  await fetch(url);
}

function fullText(order) {
  const lines = [
    '🛒 New order #' + order.id + ' - My Marino Cool',
    '👤 ' + order.name,
    '📞 ' + order.phone,
    '📍 ' + order.area_en + ' - ' + order.address,
    '',
    ...order.items.map(i => '• ' + i.name_en + ' x ' + i.qty + ' = ' + money(i.line)),
    '',
    'Delivery: ' + money(order.delivery),
    'Total: ' + money(order.total),
  ];
  if (order.notes) lines.push('Notes: ' + order.notes);
  lines.push('', 'Admin page: ' + ADMIN_URL);
  return lines.join('\n');
}

export async function createOrder(request, env, ctx) {
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ error: 'too_large' }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: 'bad_json' }, 400); }

  // Honeypot: real customers never fill this hidden field.
  if (body.website) return json({ id: 0 });

  const name = clean(body.name, 80);
  const phone = clean(body.phone, 20);
  const address = clean(body.address, 400);
  const notes = clean(body.notes, 400);
  const lang = body.lang === 'en' ? 'en' : 'ar';
  if (!name || !address || !/^[0-9+ ]{8,20}$/.test(phone)) return json({ error: 'missing_fields' }, 400);

  const pricesRes = await env.ASSETS.fetch(new Request(new URL('/prices.json', request.url)));
  const P = await pricesRes.json();
  const catalog = { bundle: P.bundle };
  for (const p of P.products) catalog[p.id] = p;

  const area = P.delivery.find(d => d.id === body.area) || P.delivery[0];
  const items = [];
  let subtotal = 0;
  let incomplete = false;
  for (const it of Array.isArray(body.items) ? body.items.slice(0, 20) : []) {
    const p = catalog[it && it.id];
    const qty = Math.floor(Number(it && it.qty));
    if (!p || !(qty >= 1 && qty <= 50)) continue;
    const line = p.price == null ? null : p.price * qty;
    if (line == null) incomplete = true; else subtotal += line;
    items.push({ id: it.id, name_ar: p.name_ar, name_en: p.name_en, qty, price: p.price, line });
  }
  if (!items.length) return json({ error: 'no_items' }, 400);

  const delivery = area.fee;
  const total = incomplete || delivery == null ? null : subtotal + delivery;
  const res = await env.DB.prepare(
    `INSERT INTO orders (name, phone, area, address, notes, items, subtotal, delivery, total, lang)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(name, phone, area.name_ar, address, notes, JSON.stringify(items), incomplete ? null : subtotal, delivery, total, lang).run();

  const id = res.meta.last_row_id;
  // New-order alerts go to order_alerts_to; the customer-facing WhatsApp button keeps using "whatsapp".
  const send = notifyOwner(env, P.order_alerts_to || P.whatsapp, { id, name, phone, area: area.name_ar, area_en: area.name_en, address, notes, items, delivery, total });
  if (ctx && ctx.waitUntil) ctx.waitUntil(send); else await send;
  return json({ id, total });
}
