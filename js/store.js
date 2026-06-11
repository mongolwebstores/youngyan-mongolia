/* ============================================================
   YOUNGYAN MONGOLIA — store engine
   Shared by all storefront pages + admin dashboard.
   Data lives in localStorage:
     yy_cart   {productId: qty}
     yy_orders [order, ...]
     yy_stock  number — boxes remaining (first carton = 68)
   ============================================================ */

const YY = (() => {
  const PRODUCTS = [
    {
      id: "solo",
      name: "Youngyan Капсул — Гарааны багц",
      en: "The Starter Ritual · 1 box",
      sub: "1 хайрцаг · 7 хоног · 14 капсул (өдөр/шөнө)",
      price: 129000,
      boxes: 1,
      img: "images/box-single.jpg",
      ribbon: "Эхлэх ёслол",
      desc: "7 алхамт арьс арчилгаа — нэг капсульд. Хуанчи (Astragalus) ургамлын ханд бүхий өдөр/шөнийн 14 капсул. Өвлийн хуурай агаарт арьсны хамгаалалтыг сэргээнэ.",
    },
    {
      id: "duo",
      name: "Хосын багц — 2 хайрцаг",
      en: "The Devotion Set · 2 boxes",
      sub: "2 хайрцаг · 14 хоног · 28 капсул",
      price: 239000,
      boxes: 2,
      img: "images/box-duo.jpg",
      ribbon: "Хамгийн эрэлттэй",
      desc: "Хоёр долоо хоногийн бүрэн зан үйл. Нэг хайрцгийг ₮119,500-аар — дангаар авахаас ₮19,000 хэмнэнэ. Арьсны бодит өөрчлөлт 14 хоногоос эхэлдэг.",
    },
    {
      id: "quad",
      name: "Өвлийн бүрэн курс — 4 хайрцаг",
      en: "The Winter Reserve · 4 boxes",
      sub: "4 хайрцаг · 28 хоног · 56 капсул",
      price: 429000,
      boxes: 4,
      img: "images/box-quad.jpg",
      ribbon: "Хамгийн хэмнэлттэй",
      desc: "Бүтэн сарын өвлийн хамгаалалт. Нэг хайрцаг ₮107,250 — ₮87,000 хэмнэлт. Улаанбаатарт үнэгүй хүргэлт.",
    },
  ];

  const STEPS = [
    { n: "01", t: "Тос арилгагч", e: "Makeup Remover" },
    { n: "02", t: "Нүүр угаагч", e: "Cleanser" },
    { n: "03", t: "Тонер", e: "Toner" },
    { n: "04", t: "Ийлдэс", e: "Serum" },
    { n: "05", t: "Нүдний крем", e: "Eye Cream" },
    { n: "06", t: "Нүүрний крем", e: "Facial Cream" },
    { n: "07", t: "Хамгаалалт · Праймер", e: "UV Defense & Primer" },
  ];

  const STOCK_INITIAL = 68; // first carton, per master prompt §1
  const STOCK_REORDER_AT = 20; // ~30% — reorder trigger, master prompt §2C

  /* ---------- storage helpers ---------- */
  const read = (k, fallback) => {
    try { return JSON.parse(localStorage.getItem(k)) ?? fallback; }
    catch { return fallback; }
  };
  const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  const product = (id) => PRODUCTS.find((p) => p.id === id);
  const money = (n) => "₮" + n.toLocaleString("en-US");

  /* ---------- cart ---------- */
  const cart = () => read("yy_cart", {});
  const cartCount = () => Object.values(cart()).reduce((a, b) => a + b, 0);
  const cartTotal = () =>
    Object.entries(cart()).reduce((sum, [id, q]) => sum + product(id).price * q, 0);
  const cartBoxes = () =>
    Object.entries(cart()).reduce((sum, [id, q]) => sum + product(id).boxes * q, 0);

  function addToCart(id, qty = 1) {
    const c = cart();
    c[id] = (c[id] || 0) + qty;
    write("yy_cart", c);
    refreshCartBadge();
    toast("Сагсанд нэмэгдлээ ✓");
  }
  function setQty(id, qty) {
    const c = cart();
    if (qty <= 0) delete c[id];
    else c[id] = qty;
    write("yy_cart", c);
    refreshCartBadge();
  }
  function clearCart() { write("yy_cart", {}); refreshCartBadge(); }

  /* ---------- inventory (in boxes) ---------- */
  const stock = () => read("yy_stock", STOCK_INITIAL);
  const setStock = (n) => write("yy_stock", n);

  /* ---------- orders ---------- */
  const orders = () => read("yy_orders", []);

  function placeOrder(customer) {
    const c = cart();
    if (!Object.keys(c).length) return { ok: false, err: "Сагс хоосон байна." };
    const boxes = cartBoxes();
    if (boxes > stock())
      return { ok: false, err: "Уучлаарай, нөөц хүрэлцэхгүй байна. Бид тантай холбогдоно." };

    const all = orders();
    const no = "YY-" + String(1001 + all.length);
    const order = {
      no,
      ts: Date.now(),
      customer, // {name, phone, district, address, note}
      pay: customer.pay, // cod | qpay | bank
      items: Object.entries(c).map(([id, q]) => {
        const p = product(id);
        return { id, name: p.name, qty: q, price: p.price, boxes: p.boxes };
      }),
      total: cartTotal(),
      boxes,
      status: "new", // new → confirmed → shipping → delivered | refused | cancelled
      restocked: false,
    };
    all.unshift(order);
    write("yy_orders", all);
    setStock(stock() - boxes);
    clearCart();
    return { ok: true, order };
  }

  function updateOrderStatus(no, status) {
    const all = orders();
    const o = all.find((x) => x.no === no);
    if (!o) return;
    const wasActive = !["refused", "cancelled"].includes(o.status);
    const nowInactive = ["refused", "cancelled"].includes(status);
    o.status = status;
    // COD refusal / cancellation returns boxes to stock exactly once
    if (wasActive && nowInactive && !o.restocked) {
      o.restocked = true;
      setStock(stock() + o.boxes);
    }
    if (!nowInactive && o.restocked) {
      o.restocked = false;
      setStock(stock() - o.boxes);
    }
    write("yy_orders", all);
  }

  /* ---------- chrome (header / footer / toast) ---------- */
  function renderHeader(active) {
    const el = document.getElementById("site-header");
    if (!el) return;
    el.className = "site-header";
    el.innerHTML = `
      <div class="wrap bar">
        <a class="logo" href="index.html">
          <img class="mark" src="images/mark.png" alt="Youngyan" />
          <span class="logo-text">
            <span class="name">YOUNG<b>YAN</b></span>
            <span class="tag">Mongolia · Капсул арчилгаа</span>
          </span>
        </a>
        <nav class="nav">
          <a href="index.html" class="${active === "home" ? "active" : ""}">Нүүр</a>
          <a href="shop.html" class="${active === "shop" ? "active" : ""}">Дэлгүүр</a>
          <a href="index.html#ritual">Ёслол</a>
          <a href="index.html#faq">Асуулт</a>
          <a href="checkout.html" class="cart-link">Сагс <span class="count" id="cart-count">0</span></a>
        </nav>
      </div>`;
    refreshCartBadge();
  }

  function renderFooter() {
    const el = document.getElementById("site-footer");
    if (!el) return;
    el.className = "site-footer";
    el.innerHTML = `
      <div class="wrap">
        <div class="cols">
          <div>
            <h4>Youngyan Mongolia</h4>
            <p>7 алхамт арьс арчилгаа — нэг капсульд. Хуанчи ургамлын хандтай, өдөр/шөнийн капсул арчилгааг Монголдоо анхлан.</p>
            <p class="en-sub">The luxury capsule skincare ritual.</p>
          </div>
          <div>
            <h4>Холбоо барих</h4>
            <a href="mailto:khatungoomn@gmail.com">khatungoomn@gmail.com</a>
            <a href="#">Facebook · Instagram · TikTok</a>
            <p>Улаанбаатар, Монгол улс</p>
          </div>
          <div>
            <h4>Үйлчилгээ</h4>
            <p>Хүргэлт: УБ 24–48 цаг</p>
            <p>Төлбөр: Бэлнээр (COD) · QPay · Шилжүүлэг</p>
            <p>Буцаалт: задлаагүй бол 7 хоногт</p>
          </div>
        </div>
        <div class="fine">
          <span>© 2026 Youngyan Mongolia. Бүх эрх хуулиар хамгаалагдсан.</span>
          <a href="admin.html" style="display:inline">Удирдлага</a>
        </div>
      </div>`;
  }

  function refreshCartBadge() {
    const el = document.getElementById("cart-count");
    if (el) el.textContent = cartCount();
  }

  function toast(msg) {
    let t = document.getElementById("toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "toast";
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove("show"), 2400);
  }

  return {
    PRODUCTS, STEPS, STOCK_INITIAL, STOCK_REORDER_AT,
    product, money,
    cart, cartCount, cartTotal, cartBoxes, addToCart, setQty, clearCart,
    stock, setStock, orders, placeOrder, updateOrderStatus,
    renderHeader, renderFooter, toast,
  };
})();
