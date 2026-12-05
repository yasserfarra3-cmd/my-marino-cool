/* Shared by every page: fills in prices from prices.json and adds the WhatsApp chat button.
   Prices and the WhatsApp number live only in prices.json. */
(function () {
  function t(ar, en) { return '<span class="ar">' + ar + '</span><span class="en">' + en + '</span>'; }

  // ---------- Cart (localStorage "mmc-cart": { productId: qty }) ----------
  function readCart() { try { return JSON.parse(localStorage.getItem('mmc-cart') || '{}') || {}; } catch (e) { return {}; } }
  function cartCount() { var c = readCart(), n = 0; for (var k in c) n += Number(c[k]) || 0; return n; }
  function refresh() {
    var n = cartCount();
    document.querySelectorAll('[data-cart-count]').forEach(function (el) {
      el.textContent = n;
      el.hidden = n === 0;
    });
  }
  window.MMCCart = { refresh: refresh };
  refresh();
  window.addEventListener('storage', function (e) { if (e.key === 'mmc-cart') refresh(); });

  var toastTimer;
  function toast(html) {
    var el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      (document.getElementById('app') || document.body).appendChild(el);
    }
    el.innerHTML = html;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3500);
  }

  // "Add to order" buttons (links to order.html?add=<id>) add to the cart and stay on the page.
  // On the order page itself the product list is the cart, so the link is left alone there.
  if (!/order(\.html)?$/.test(location.pathname)) {
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href*="order.html?add="]');
      if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
      var id = new URL(a.href, location.href).searchParams.get('add');
      if (!id) return;
      e.preventDefault();
      var c = readCart();
      c[id] = Math.min(50, (Number(c[id]) || 0) + 1);
      try { localStorage.setItem('mmc-cart', JSON.stringify(c)); } catch (err) { location.href = a.href; return; }
      refresh();
      var name = (a.closest('.item, .product') || document).querySelector('h3');
      toast('<span>' + t('اتضاف للسلة', 'Added to cart') + (name ? ': <b>' + name.textContent + '</b>' : '') + '</span>' +
            '<a class="cta gold" href="order.html">' + t('إتمام الطلب', 'Checkout') + '</a>');
    });
  }

  fetch('/prices.json', { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); })
    .then(function (P) {
      var byId = {};
      P.products.forEach(function (p) { byId[p.id] = p; });
      byId.bundle = P.bundle;

      // <span data-price-id="shampoo"></span> shows that product's price.
      document.querySelectorAll('[data-price-id]').forEach(function (el) {
        var p = byId[el.getAttribute('data-price-id')];
        if (!p) return;
        el.innerHTML = p.price == null
          ? t('اسأل عن السعر', 'Ask for price')
          : t(p.price + ' ج.م', 'EGP ' + p.price);
        el.classList.add('ready');
      });

      if (!P.whatsapp || document.querySelector('.wa-float')) return;
      var a = document.createElement('a');
      a.className = 'wa-float';
      a.href = 'https://wa.me/' + P.whatsapp + '?text=' + encodeURIComponent('أهلاً My Marino Cool، عندي استفسار عن المنتجات');
      a.target = '_blank';
      a.rel = 'noopener';
      a.setAttribute('aria-label', 'WhatsApp');
      a.innerHTML =
        '<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3zm0 23.6a10.6 10.6 0 0 1-5.4-1.5l-.4-.2-3.9 1 1-3.8-.3-.4A10.6 10.6 0 1 1 16 26.6zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1a8.7 8.7 0 0 1-4.3-3.8c-.3-.6.3-.5.9-1.7.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.9.4 3.7 3.7 0 0 0-1.1 2.7 6.5 6.5 0 0 0 1.4 3.4 14.6 14.6 0 0 0 5.6 5c2.1.9 2.9 1 4 .8a3.4 3.4 0 0 0 2.2-1.6 2.8 2.8 0 0 0 .2-1.6c-.1-.2-.3-.3-.6-.4z"/></svg>' +
        t('اسألنا على واتساب', 'Chat on WhatsApp');
      // Inside #app so the language switch applies to its label.
      (document.getElementById('app') || document.body).appendChild(a);
    })
    .catch(function () { /* prices stay as written in the page */ });
})();
