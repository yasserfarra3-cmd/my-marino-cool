# CLAUDE.md — My Marino Cool

Instructions for Claude working on this project. The owner edits the site only by asking Claude, so do the full job
(edit → check → publish → verify live) and explain results in plain, non-technical language.

## What this is

A small Egyptian hair-care shop with two live sites on Cloudflare (free plan), sharing one D1 database:

| Site | URL | Deployed from |
|---|---|---|
| Shop (customers, Arabic first + English switch) | https://mymarinocool.pages.dev | Cloudflare **Pages** project `mymarinocool`, run from `pages/` |
| Admin (owner only, password, English only) | https://my-marino-cool-admin.mymarinocool.workers.dev | **Worker** `my-marino-cool-admin`, run from `admin/` |
| Old shop link (301-forwards to the shop, still accepts `/api/orders`) | https://my-marino-cool.mymarinocool.workers.dev | **Worker** `my-marino-cool`, run from the repo root |

D1 database: `my-marino-cool-orders` (id in the wrangler files). Table defined in `schema.sql`.

## How an order flows

1. Customer adds products to the cart (`site.js`, browser `localStorage` key `mmc-cart`), checks out on `order.html`.
2. `order.html` POSTs to `/api/orders` → `pages/functions/api/orders.js` → `src/orders.js` `createOrder()`.
   Prices and delivery fees are recomputed on the server from `prices.json` — never trust browser prices.
3. The order is inserted into D1 and the customer sees the "Order successful" screen with the order number.
4. `notifyOwner()` sends an English WhatsApp alert via **Green-API** to `order_alerts_to` in `prices.json`
   (secret `GREENAPI_TOKEN`; id/url are plain vars in `pages/wrangler.jsonc` and `wrangler.jsonc`).
   Meta Cloud API and CallMeBot code paths also exist but are not configured.
5. The admin site lists orders and changes status (`new`, `confirmed`, `delivered`, `cancelled`).

## Files

- `my-marino-cool-site/` — the shop's static files (served by Pages).
  - `prices.json` — **single source** for product prices, sizes, bundle, delivery areas/fees, `whatsapp` (customer
    chat button) and `order_alerts_to` (who gets order alerts). Price `null` = "ask for price".
  - `index.html`, `products.html`, `offers.html`, `order.html`, `about.html`, `404.html`.
  - `styles.css` (design tokens at the top), `lang.css` (language switch), `site.js` (cart, prices, WhatsApp button).
  - `images/<product-id>.jpg` — product photos, **600×800 (3:4) JPG**, named by product id from `prices.json`.
- `pages/functions/api/orders.js` + `pages/wrangler.jsonc` — Pages Function and config for the shop.
- `src/orders.js` — shared order logic (validation, pricing, D1 insert, WhatsApp alerts). Used by both the shop and the old link.
- `src/worker.js` + `wrangler.jsonc` — the old-link Worker.
- `admin/src/worker.js` — the whole admin site (API + login + the HTML page as a template string). `admin/wrangler.jsonc`.

## Rules

- **Bilingual text**: every visible shop text is written twice — `<span class="ar">…</span><span class="en">…</span>`.
  Change both. The shop is RTL Arabic by default. Customer-facing Arabic uses Egyptian colloquial, addressing women ("ـي" forms).
- **Admin site and owner WhatsApp alerts are English only** — the owner does not read Arabic.
- **Prices**: change them only in `prices.json`. Hard-coded prices in the HTML are fallbacks that `site.js` overwrites;
  keep them in sync anyway. If a crossed-out "was" price is shown, it must equal the real sum of single prices.
- **Claims**: products are EDA-registered **cosmetics** (notification numbers in `products.html`). Never call them
  "medically licensed", never promise to cure anything; use "helps …" wording.
- **Secrets never go in files or git**: `ADMIN_PASSWORD` (admin Worker), `GREENAPI_TOKEN` (shop Pages project and old-link
  Worker) live only in the Cloudflare dashboard. Don't print, ask for, or type them; the owner adds them in the dashboard.
- Customer data (names, phones, addresses) is personal data — don't paste it into chats, logs or commits.
- Don't delete orders or change the database schema without the owner's explicit OK.
- Keep pages working at phone width (most customers use phones); no horizontal scroll.

## Publish

Needs Node.js and `npx wrangler login` to the Cloudflare account that owns the sites.

```bash
cd pages && npx wrangler pages deploy --branch main --force    # shop (anything in my-marino-cool-site/, pages/, src/orders.js)
cd admin && npx wrangler deploy                                  # admin site
npx wrangler deploy                                              # old link (repo root; also after src/orders.js changes)
```

`--force` on `pages deploy` is required: it keeps the shop on classic Cloudflare Pages.
`src/orders.js` is used by both the shop and the old link — after changing it, publish both.

## Verify after publishing

- Open https://mymarinocool.pages.dev and the changed page; check phone width too.
- Test an order only if the order flow changed, and tell the owner first: every test order creates a real order number
  and sends a WhatsApp alert. Name test orders "TEST" and ask the owner to cancel them in the admin page.
- Preview locally without publishing: `python -m http.server 8787 --directory my-marino-cool-site`
  (the order button needs the live API, so checkout won't save locally).

## Git

Commit each finished change with a clear message and push to GitHub so the owner and others stay in sync.
