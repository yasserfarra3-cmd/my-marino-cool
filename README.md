# My Marino Cool — shop and admin

Two websites on Cloudflare that share one orders database.

| Site | Address | Code in this repo |
|---|---|---|
| Shop (customers) | https://mymarinocool.pages.dev | `my-marino-cool-site/` (pages) + `pages/` (order saving) |
| Admin (owner only, password) | https://my-marino-cool-admin.mymarinocool.workers.dev | `admin/` |
| Old shop link (forwards to the shop) | https://my-marino-cool.mymarinocool.workers.dev | `src/worker.js` + `wrangler.jsonc` |

## What's where

```
my-marino-cool-site/    The shop's pages, styles, photos and prices
  index.html            Home page
  products.html         Products (descriptions, how to use, EDA numbers)
  offers.html           Full-set offer
  order.html            Cart and checkout ("Order successful" screen)
  about.html            About us
  404.html              Page-not-found
  prices.json           ← Prices, delivery fees, WhatsApp numbers. Edit prices HERE.
  styles.css, lang.css  Design and the Arabic/English switch
  site.js               Cart, price display, WhatsApp chat button
  images/               Product photos (600×800 JPG)
pages/                  Cloudflare Pages project for the shop
  functions/api/orders.js   Receives orders from the checkout
  wrangler.jsonc            Pages settings (database, Green-API id/url)
src/orders.js           Saves an order and sends the WhatsApp alert (shared code)
src/worker.js           Old link: forwards visitors to the shop
admin/                  Admin site (orders list, statuses) — its page is inside admin/src/worker.js
schema.sql              Orders table (already created; only needed for a brand-new database)
```

## Common edits

- **Change a price or delivery fee:** edit `my-marino-cool-site/prices.json`, then publish the shop.
- **Change text on a page:** edit the `.html` file. Every text is written twice:
  `<span class="ar">Arabic</span><span class="en">English</span>` — change both.
- **Change a product photo:** replace the file in `my-marino-cool-site/images/` with a 600×800 JPG of the same name.

## Publishing (needs Node.js and access to the Cloudflare account)

One-time setup on a new laptop:

```bash
npx wrangler login
```

Publish the **shop** (after editing anything in `my-marino-cool-site/`, `pages/` or `src/orders.js`):

```bash
cd pages
npx wrangler pages deploy --branch main --force
```

Publish the **admin site** (after editing `admin/`):

```bash
cd admin
npx wrangler deploy
```

Publish the **old link** (after editing `src/`; it also uses `src/orders.js`):

```bash
npx wrangler deploy
```

## Secrets (never put these in the files)

Stored in the Cloudflare dashboard only:

- `ADMIN_PASSWORD` on **my-marino-cool-admin** — the admin login.
- `GREENAPI_TOKEN` on **mymarinocool** (and **my-marino-cool**) — sends order alerts to WhatsApp.

WhatsApp alerts go to the number in `order_alerts_to` in `prices.json`, sent from the WhatsApp account linked in Green-API (green-api.com).
