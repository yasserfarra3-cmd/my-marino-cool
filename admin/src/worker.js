// Private admin site for My Marino Cool orders.
// Login with the ADMIN_PASSWORD secret; a signed, HttpOnly session cookie keeps you logged in for 30 days.
//   GET  /                         dashboard (shows the login form when logged out)
//   POST /login   { password }     start a session
//   POST /logout                   end the session
//   GET  /api/orders?status=new    list orders (newest first)
//   POST /api/orders/:id/status    { status }  change an order's status

const COOKIE = 'mmc_admin';
const SESSION_DAYS = 30;
const STATUSES = ['new', 'confirmed', 'delivered', 'cancelled'];
const enc = new TextEncoder();

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret + ':mmc-session'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]));
}
async function sameText(a, b) {
  // Compare via hashes so the time taken doesn't reveal how much of the password matched.
  const [ha, hb] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', enc.encode(s))));
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
function readCookie(request) {
  const m = (request.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + COOKIE + '=([^;]+)'));
  return m ? m[1] : null;
}
async function loggedIn(request, env) {
  const c = readCookie(request);
  if (!c || !env.ADMIN_PASSWORD) return false;
  const [exp, sig] = c.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return sameText(sig, await hmac(env.ADMIN_PASSWORD, exp));
}

async function login(request, env) {
  if (!env.ADMIN_PASSWORD) return json({ error: 'not_configured' }, 503);
  let body = {};
  try { body = await request.json(); } catch {}
  const ok = await sameText(String(body.password || ''), env.ADMIN_PASSWORD);
  if (!ok) {
    await new Promise(r => setTimeout(r, 800)); // slow down password guessing
    return json({ error: 'wrong_password' }, 401);
  }
  const exp = String(Date.now() + SESSION_DAYS * 864e5);
  const value = exp + '.' + (await hmac(env.ADMIN_PASSWORD, exp));
  return json({ ok: true }, 200, {
    'set-cookie': `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}`,
  });
}

async function listOrders(url, env) {
  const status = url.searchParams.get('status');
  const where = STATUSES.includes(status) ? 'WHERE status = ?' : '';
  const stmt = env.DB.prepare(`SELECT * FROM orders ${where} ORDER BY id DESC LIMIT 300`);
  const { results } = await (where ? stmt.bind(status) : stmt).all();
  const counts = await env.DB.prepare(
    `SELECT
       SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_count,
       SUM(CASE WHEN date(created_at) = date('now') THEN 1 ELSE 0 END) AS today_count,
       SUM(CASE WHEN status = 'delivered' THEN COALESCE(total, 0) ELSE 0 END) AS delivered_revenue,
       SUM(CASE WHEN status IN ('new', 'confirmed') THEN COALESCE(total, 0) ELSE 0 END) AS open_value,
       COUNT(*) AS all_count
     FROM orders`
  ).first();
  return json({ orders: results.map(o => ({ ...o, items: JSON.parse(o.items) })), counts });
}

async function setStatus(id, request, env) {
  let body = {};
  try { body = await request.json(); } catch {}
  if (!STATUSES.includes(body.status)) return json({ error: 'bad_status' }, 400);
  const res = await env.DB.prepare(`UPDATE orders SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?`)
    .bind(body.status, id).run();
  return res.meta.changes ? json({ ok: true }) : json({ error: 'not_found' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;
    const secHeaders = {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'x-robots-tag': 'noindex, nofollow',
    };

    if (p === '/' && request.method === 'GET') return new Response(PAGE, { headers: secHeaders });
    if (p === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain' } });
    if (p === '/login' && request.method === 'POST') return login(request, env);
    if (p === '/logout' && request.method === 'POST')
      return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });

    if (p.startsWith('/api/')) {
      if (!(await loggedIn(request, env))) return json({ error: 'login_required' }, 401);
      if (p === '/api/orders' && request.method === 'GET') return listOrders(url, env);
      const m = p.match(/^\/api\/orders\/(\d+)\/status$/);
      if (m && request.method === 'POST') return setStatus(Number(m[1]), request, env);
    }
    return json({ error: 'not_found' }, 404);
  },
};

// The admin page. All order data is inserted with textContent, never as HTML.
const PAGE = `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>Orders · My Marino Cool</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap">
<style>
:root { --bg:#f6f4ef; --paper:#fff; --ink:#17231c; --muted:#5d6b62; --forest:#1c4a36; --gold:#b8893b; --line:#e4ded1; --sage:#e7efe3;
  --new:#b8893b; --confirmed:#1d5fa8; --delivered:#1f7a46; --cancelled:#9a2b2b; }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font-family:"IBM Plex Sans Arabic", system-ui, sans-serif; font-size:15px; line-height:1.6; }
.wrap { max-width:1100px; margin-inline:auto; padding-inline:16px; }
header { background:var(--forest); color:#fff; }
header .wrap { display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:64px; flex-wrap:wrap; }
.brand { font-family:"Cormorant Garamond", Georgia, serif; font-size:24px; font-weight:700; }
.brand small { font-family:inherit; font-size:13px; color:#f1d48f; margin-inline-start:8px; font-family:"IBM Plex Sans Arabic", sans-serif; font-weight:500; }
button, select { font:inherit; }
.btn { border:0; border-radius:999px; padding:8px 16px; font-weight:600; cursor:pointer; background:var(--forest); color:#fff; }
.btn.light { background:rgba(255,255,255,.14); color:#fff; }
.btn.ghost { background:#fff; color:var(--forest); border:1px solid var(--line); }
.btn:disabled { opacity:.5; cursor:default; }
#login { max-width:380px; margin:12vh auto; background:var(--paper); border:1px solid var(--line); border-radius:20px; padding:28px; box-shadow:0 12px 32px rgba(0,0,0,.08); }
#login h1 { margin:0 0 6px; font-size:22px; color:var(--forest); }
#login p { margin:0 0 18px; color:var(--muted); }
#login input { width:100%; font:inherit; padding:12px 14px; border:1px solid var(--line); border-radius:12px; margin-bottom:12px; }
#login .btn { width:100%; padding:12px; }
.err { color:var(--cancelled); min-height:1.6em; margin:6px 0 0; font-size:14px; }
.stats { display:grid; grid-template-columns:repeat(4, 1fr); gap:12px; margin:20px 0; }
.stat { background:var(--paper); border:1px solid var(--line); border-radius:16px; padding:14px 16px; }
.stat b { display:block; font-size:26px; color:var(--forest); font-variant-numeric:tabular-nums; line-height:1.3; }
.stat span { color:var(--muted); font-size:13px; }
.bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:14px; }
.tab { border:1px solid var(--line); background:#fff; border-radius:999px; padding:6px 14px; cursor:pointer; font-weight:500; }
.tab[aria-pressed="true"] { background:var(--forest); color:#fff; border-color:var(--forest); }
.updated { margin-inline-start:auto; color:var(--muted); font-size:13px; }
.order { background:var(--paper); border:1px solid var(--line); border-radius:16px; padding:16px 18px; margin-bottom:12px; display:grid; grid-template-columns:1fr auto; gap:6px 16px; }
.order.is-new { border-inline-start:5px solid var(--new); }
.o-head { display:flex; gap:10px; align-items:center; flex-wrap:wrap; }
.o-no { font-weight:700; font-size:17px; }
.o-time { color:var(--muted); font-size:13px; }
.pill { font-size:12px; font-weight:700; padding:2px 10px; border-radius:999px; color:#fff; }
.pill.new { background:var(--new); } .pill.confirmed { background:var(--confirmed); } .pill.delivered { background:var(--delivered); } .pill.cancelled { background:var(--cancelled); }
.o-cust { font-weight:600; }
.o-meta { color:var(--muted); font-size:14px; }
.o-items { margin:6px 0 0; padding:0; list-style:none; font-size:14px; }
.o-items li { display:flex; justify-content:space-between; gap:12px; border-bottom:1px dashed var(--line); padding:3px 0; max-width:420px; }
.o-notes { background:var(--sage); border-radius:10px; padding:6px 10px; font-size:14px; margin-top:6px; }
.o-side { text-align:end; display:grid; gap:8px; align-content:start; justify-items:end; }
.o-total { font-size:22px; font-weight:700; color:var(--forest); font-variant-numeric:tabular-nums; }
.o-actions { display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end; }
.o-actions a { text-decoration:none; }
.wa { background:#1f8f4e; }
select.status { border:1px solid var(--line); border-radius:10px; padding:6px 8px; background:#fff; }
.empty { text-align:center; color:var(--muted); padding:48px 0; }
@media (max-width:720px) {
  .stats { grid-template-columns:1fr 1fr; }
  .order { grid-template-columns:1fr; }
  .o-side { text-align:start; justify-items:start; }
  .o-actions { justify-content:flex-start; }
}
</style>
</head>
<body>
<header><div class="wrap"><div class="brand">My Marino cool<small>Orders</small></div><button class="btn light" id="logout" hidden>Log out</button></div></header>

<form id="login" hidden>
  <h1>Admin login</h1>
  <p>Enter your password to see your orders.</p>
  <input type="password" id="pw" autocomplete="current-password" required aria-label="Password" placeholder="Password">
  <button class="btn" type="submit">Log in</button>
  <p class="err" id="login-err" role="alert"></p>
</form>

<main class="wrap" id="dash" hidden>
  <div class="stats">
    <div class="stat"><b id="s-new">0</b><span>New orders to confirm</span></div>
    <div class="stat"><b id="s-today">0</b><span>Orders today</span></div>
    <div class="stat"><b id="s-open">0</b><span>Open orders value (EGP)</span></div>
    <div class="stat"><b id="s-rev">0</b><span>Delivered revenue (EGP)</span></div>
  </div>
  <div class="bar" role="group" aria-label="Filter by status">
    <button class="tab" data-f="" aria-pressed="true">All</button>
    <button class="tab" data-f="new" aria-pressed="false">New</button>
    <button class="tab" data-f="confirmed" aria-pressed="false">Confirmed</button>
    <button class="tab" data-f="delivered" aria-pressed="false">Delivered</button>
    <button class="tab" data-f="cancelled" aria-pressed="false">Cancelled</button>
    <span class="updated" id="updated"></span>
  </div>
  <div id="list"></div>
</main>

<script>
(function () {
  var LABEL = { new: 'New', confirmed: 'Confirmed', delivered: 'Delivered', cancelled: 'Cancelled' };
  // Delivery areas are stored in Arabic; show them in English.
  var AREA = { 'الشيخ زايد و6 أكتوبر': 'Sheikh Zayed & 6th of October', 'باقي القاهرة والجيزة': 'Rest of Cairo & Giza' };
  var filter = '';
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function money(v) { return v == null ? 'To confirm' : 'EGP ' + Number(v).toLocaleString('en-US'); }
  function when(iso) {
    var d = new Date(iso);
    return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
  }
  function egPhone(p) { var d = String(p).replace(/\\D/g, ''); if (d.indexOf('0') === 0) d = '2' + d; return d; }

  function show(which) { $('login').hidden = which !== 'login'; $('dash').hidden = which !== 'dash'; $('logout').hidden = which !== 'dash'; }

  function render(data) {
    var c = data.counts || {};
    $('s-new').textContent = c.new_count || 0;
    $('s-today').textContent = c.today_count || 0;
    $('s-open').textContent = Number(c.open_value || 0).toLocaleString('en-US');
    $('s-rev').textContent = Number(c.delivered_revenue || 0).toLocaleString('en-US');
    var list = $('list');
    list.textContent = '';
    if (!data.orders.length) { list.appendChild(el('p', 'empty', 'No orders here yet.')); return; }
    data.orders.forEach(function (o) {
      var card = el('article', 'order' + (o.status === 'new' ? ' is-new' : ''));
      var main = el('div');
      var head = el('div', 'o-head');
      head.appendChild(el('span', 'o-no', '#' + o.id));
      head.appendChild(el('span', 'pill ' + o.status, LABEL[o.status]));
      head.appendChild(el('span', 'o-time', when(o.created_at)));
      main.appendChild(head);
      main.appendChild(el('div', 'o-cust', o.name + ' · ' + o.phone));
      main.appendChild(el('div', 'o-meta', (AREA[o.area] || o.area) + ' — ' + o.address));
      var ul = el('ul', 'o-items');
      o.items.forEach(function (i) {
        var li = el('li');
        li.appendChild(el('span', null, (i.name_en || i.name_ar) + ' × ' + i.qty));
        li.appendChild(el('span', null, money(i.line)));
        ul.appendChild(li);
      });
      var dl = el('li'); dl.appendChild(el('span', null, 'Delivery')); dl.appendChild(el('span', null, money(o.delivery))); ul.appendChild(dl);
      main.appendChild(ul);
      if (o.notes) main.appendChild(el('div', 'o-notes', 'Notes: ' + o.notes));
      card.appendChild(main);

      var side = el('div', 'o-side');
      side.appendChild(el('div', 'o-total', money(o.total)));
      var acts = el('div', 'o-actions');
      var wa = el('a', 'btn wa', 'WhatsApp');
      wa.href = 'https://wa.me/' + egPhone(o.phone) + '?text=' + encodeURIComponent('Hello ' + o.name + ', this is My Marino Cool about your order #' + o.id + '.');
      wa.target = '_blank'; wa.rel = 'noopener';
      var call = el('a', 'btn ghost', 'Call'); call.href = 'tel:' + o.phone;
      acts.appendChild(wa); acts.appendChild(call);
      side.appendChild(acts);
      var sel = el('select', 'status'); sel.setAttribute('aria-label', 'Status of order ' + o.id);
      Object.keys(LABEL).forEach(function (k) { var op = el('option', null, LABEL[k]); op.value = k; if (k === o.status) op.selected = true; sel.appendChild(op); });
      sel.addEventListener('change', function () {
        sel.disabled = true;
        fetch('/api/orders/' + o.id + '/status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: sel.value }) })
          .then(function (r) { if (r.status === 401) { show('login'); return; } return load(); })
          .finally(function () { sel.disabled = false; });
      });
      side.appendChild(sel);
      card.appendChild(side);
      list.appendChild(card);
    });
  }

  function load() {
    return fetch('/api/orders' + (filter ? '?status=' + filter : ''), { cache: 'no-store' })
      .then(function (r) {
        if (r.status === 401) { show('login'); return null; }
        return r.json();
      })
      .then(function (data) {
        if (!data) return;
        show('dash');
        render(data);
        $('updated').textContent = 'Updated ' + new Date().toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });
      })
      .catch(function () { $('updated').textContent = 'No connection, retrying…'; });
  }

  $('login').addEventListener('submit', function (e) {
    e.preventDefault();
    $('login-err').textContent = '';
    fetch('/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: $('pw').value }) })
      .then(function (r) {
        if (r.ok) { $('pw').value = ''; return load(); }
        $('login-err').textContent = r.status === 503 ? 'The admin password has not been set yet.' : 'Wrong password.';
      });
  });
  $('logout').addEventListener('click', function () { fetch('/logout', { method: 'POST' }).then(function () { show('login'); }); });
  document.querySelectorAll('.tab').forEach(function (b) {
    b.addEventListener('click', function () {
      filter = b.getAttribute('data-f');
      document.querySelectorAll('.tab').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      load();
    });
  });

  load();
  setInterval(function () { if (!$('dash').hidden && !document.hidden) load(); }, 30000);
})();
</script>
</body>
</html>`;
