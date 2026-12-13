/* Shop Counter: register, stock, supplier orders and reports. Everything stays on this device (IndexedDB). */
(() => {
  const $ = (s) => document.querySelector(s);
  const demo = new URLSearchParams(location.search).has("demo");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const usd = (c) => c === null || c === undefined ? "–" : (c < 0 ? "-$" : "$") + (Math.abs(c) / 100).toFixed(2);
  const plain = (c) => c === null || c === undefined ? "" : (c / 100).toFixed(2);
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(t.h); t.h = setTimeout(() => t.classList.remove("on"), 2600); };

  /* ---------- storage ---------- */
  const STORES = ["items", "sales", "moves", "meta"];
  let db, items = [], sales = [], moves = [], cfg = { shop: "", tax: null };
  let cart = [], cat = "", pending = null, tab = "sell";
  const open = () => new Promise((ok, no) => {
    const r = indexedDB.open(demo ? "shop-counter-demo" : "shop-counter", 1);
    r.onupgradeneeded = () => {
      ["items", "sales", "moves"].forEach((s) => r.result.createObjectStore(s, { keyPath: "id" }));
      r.result.createObjectStore("meta");
    };
    r.onsuccess = () => { db = r.result; ok(); };
    r.onerror = () => no(r.error);
  });
  // One transaction per action, so a sale and its stock change save together or not at all.
  const write = (fn) => new Promise((ok, no) => {
    const t = db.transaction(STORES, "readwrite"), s = Object.fromEntries(STORES.map((n) => [n, t.objectStore(n)]));
    t.oncomplete = () => ok();
    t.onabort = t.onerror = () => no(t.error || new Error("could not save"));
    fn(s);
  });
  const read = (n, fn) => new Promise((ok, no) => { const r = fn(db.transaction(n).objectStore(n)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const changeQty = (s, id, delta, more) => {
    const g = s.items.get(id);
    g.onsuccess = () => { const i = g.result; if (!i) return; i.qty += delta; if (more) more(i); s.items.put(i); };
  };
  const move = (s, itemId, type, delta) => s.moves.put({ id: uid(), at: Date.now(), itemId, type, delta });
  async function load() {
    [items, sales, moves] = await Promise.all(["items", "sales", "moves"].map((n) => read(n, (s) => s.getAll())));
    cfg = (await read("meta", (s) => s.get("cfg"))) || { shop: "", tax: null };
    items.sort((a, b) => a.name.localeCompare(b.name));
    sales.sort((a, b) => b.at - a.at);
    draw();
  }
  const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); toast("That didn't work: " + e.message); } };

  /* ---------- tabs ---------- */
  function draw() {
    document.querySelectorAll("main").forEach((m) => { m.hidden = m.id !== tab; });
    document.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === tab));
    $("#shop").textContent = cfg.shop || "Shop Counter";
    $("#lowCount").textContent = items.filter(Core.isLow).length || "";
    ({ sell: drawSell, stock: drawStock, order: drawOrder, report: drawReport, setup: drawSetup })[tab]();
  }
  $("nav").onclick = (e) => {
    const b = e.target.closest("[data-tab]"); if (!b) return;
    tab = b.dataset.tab; draw();
    if (tab === "sell") $("#find").focus();
  };

  /* ---------- dialogs ---------- */
  const dlg = $("#dlg"), cancel = `<button type="button" data-close>Cancel</button>`;
  function dialog(html, submit) {
    dlg.innerHTML = `<form>${html}</form>`;
    const f = dlg.querySelector("form");
    let busy = false;
    f.onsubmit = async (e) => {
      e.preventDefault(); if (busy) return; busy = true; // a double tap must not save twice
      try { if (await submit(f) !== false) dlg.close(); } catch (x) { console.error(x); toast("Not saved: " + x.message); }
      busy = false;
    };
    f.querySelector("[data-close]").onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
    return f;
  }

  /* ---------- sell ---------- */
  const match = (i, q) => !q || [i.name, i.size, i.cat, i.sku, i.barcode, i.supplier].join(" ").toLowerCase().includes(q.toLowerCase());
  const inCart = (id) => cart.filter((l) => l.itemId === id).reduce((n, l) => n + l.qty, 0);
  function drawSell() {
    const cats = [...new Set(items.map((i) => i.cat).filter(Boolean))].sort();
    if (!cats.includes(cat)) cat = "";
    $("#cats").innerHTML = ["", ...cats].map((c) => `<button data-c="${esc(c)}" class="${c === cat ? "on" : ""}">${esc(c || "All")}</button>`).join("") + `<button data-other>Other item</button>`;
    const q = $("#find").value.trim();
    $("#tiles").innerHTML = items.filter((i) => (!cat || i.cat === cat) && match(i, q)).slice(0, 120).map((i) => {
      const left = i.qty - inCart(i.id);
      return `<button data-id="${esc(i.id)}">${esc(i.name)}<small>${esc(i.size)}${i.adult ? " · 21+" : ""}</small>
        <span>${i.price === null ? "No price" : usd(i.price)}<small class="${left <= (i.par ?? 0) ? "low" : ""}">${left} left</small></span></button>`;
    }).join("") || (items.length ? "<p>No item matches.</p>" : "<p>No stock yet. Bring in a count from Setup, or add items in Stock.</p>");
    $("#lines").innerHTML = cart.map((l, n) => `<div class="line"><b>${esc(l.name)}</b><b>${usd(l.price * l.qty)}</b>
      <span class="sub">${esc(l.size)} ${usd(l.price)} each${l.adult ? " · 21+" : ""}</span>
      <span class="step"><button data-n="${n}" data-d="-1" aria-label="One less ${esc(l.name)}">−</button>${l.qty}<button data-n="${n}" data-d="1" aria-label="One more ${esc(l.name)}">+</button></span></div>`).join("")
      || "<p>Scan or tap an item to start a sale.</p>";
    const t = Core.totals(cart, cfg.tax);
    $("#totals").innerHTML = `<div><span>Subtotal</span><span>${usd(t.sub)}</span></div>
      <div><span>Tax${cfg.tax === null ? " (usual rate not set)" : ""}</span><span>${usd(t.tax)}</span></div>
      <div class="sum"><span>Total</span><span>${usd(t.total)}</span></div>`;
    ["#payCash", "#payCard", "#clearSale"].forEach((b) => { $(b).disabled = !cart.length; });
  }
  function add(i) {
    if (i.price === null) { toast("Set a price first"); return editItem(i.id); }
    const l = cart.find((x) => x.itemId === i.id);
    if (l) l.qty++;
    else cart.push({ itemId: i.id, name: i.name, size: i.size, cat: i.cat, price: i.price, cost: i.cost, rate: i.rate, adult: !!i.adult, qty: 1 });
    if (i.qty - inCart(i.id) < 0) toast("More sold than counted. Check the shelf later.");
    drawSell();
  }
  $("#tiles").onclick = (e) => { const b = e.target.closest("[data-id]"); if (b) add(items.find((i) => i.id === b.dataset.id)); };
  $("#cats").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.other !== undefined) return otherItem();
    cat = b.dataset.c; drawSell();
  };
  $("#lines").onclick = (e) => {
    const b = e.target.closest("[data-d]"); if (!b) return;
    const l = cart[+b.dataset.n]; l.qty += +b.dataset.d;
    if (l.qty < 1) cart.splice(+b.dataset.n, 1);
    drawSell();
  };
  $("#find").oninput = () => drawSell();
  $("#find").onkeydown = (e) => { // a USB barcode scanner types the code, then Enter
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = e.target.value.trim(); if (!q) return;
    const exact = items.filter((i) => (i.barcode && Core.code(i.barcode) === Core.code(q)) || (i.sku && i.sku.toLowerCase() === q.toLowerCase()));
    const list = exact.length ? exact : /^\d{8,}$/.test(q) ? [] : items.filter((i) => match(i, q));
    if (list.length === 1) { e.target.value = ""; add(list[0]); }
    else { toast(list.length ? "More than one match. Tap the right one." : "Not in the stock list: " + q); e.target.select(); }
  };
  $("#clearSale").onclick = () => { cart = []; drawSell(); };

  const otherItem = () => dialog(`<h2>Other item</h2>
    <div class="grid"><label>What is it?<input name="what" required maxlength="60"></label><label>Price<input name="price" inputmode="decimal" required></label></div>
    <label class="check"><input type="checkbox" name="adult">21+ item</label>
    <div class="row"><button class="go">Add to sale</button>${cancel}</div>`, (f) => {
    const price = Core.cents(f.price.value);
    if (price === null) { toast("Enter a price like 4.99"); return false; }
    cart.push({ itemId: null, name: f.what.value.trim(), size: "", cat: "", price, cost: null, rate: null, adult: f.adult.checked, qty: 1 });
    drawSell();
  });

  function checkout(pay) {
    const t = Core.totals(cart, cfg.tax), adult = cart.some((l) => l.adult), cash = pay === "cash";
    const f = dialog(`<h2>${cash ? "Cash sale" : "Card sale"}</h2><p class="big">${usd(t.total)}</p>
      ${cash ? `<label>Cash received<input name="tender" inputmode="decimal" value="${plain(t.total)}"></label><p class="split"><span>Change</span><b id="change">$0.00</b></p>`
        : "<p>Charge this amount on the card terminal. Save the sale once the terminal says approved.</p>"}
      ${adult ? `<label class="check warn"><input type="checkbox" name="idok" required>ID checked, customer is 21 or older</label>` : ""}
      <div class="row"><button class="go">${cash ? "Save sale" : "Approved, save sale"}</button>${cancel}</div>`, async () => {
      const tender = cash ? Core.cents(f.tender.value) : t.total;
      if (tender === null || tender < t.total) { toast("Cash received is less than the total"); return false; }
      const sale = { id: uid(), at: Date.now(), lines: cart.map((l) => ({ ...l, rate: l.rate ?? cfg.tax ?? 0 })), ...t, pay, tender, change: tender - t.total, idChecked: adult, voided: null };
      await write((s) => { s.sales.put(sale); sale.lines.forEach((l) => l.itemId && changeQty(s, l.itemId, -l.qty)); });
      cart = []; $("#find").value = ""; await load();
      toast(sale.change ? `Saved. Change ${usd(sale.change)}` : "Sale saved");
    });
    if (cash) {
      f.tender.oninput = () => { const c = Core.cents(f.tender.value); $("#change").textContent = c === null || c < t.total ? "Not enough" : usd(c - t.total); };
      f.tender.select();
    }
  }
  $("#payCash").onclick = () => checkout("cash");
  $("#payCard").onclick = () => checkout("card");

  /* ---------- stock ---------- */
  function drawStock() {
    const q = $("#stockFind").value.trim(), v = $("#stockView").value, low = (i) => i.par !== null && i.qty <= i.par;
    const list = items.filter((i) => match(i, q) && (v === "all" || (v === "low" && low(i)) || (v === "nopar" && i.par === null) || (v === "noprice" && i.price === null)));
    $("#stockTable").innerHTML = `<thead><tr><th>Item</th><th>Supplier</th><th class="n">Price</th><th class="n">Cost</th><th class="n">Reorder at</th><th class="n">In stock</th><th></th></tr></thead><tbody>`
      + (list.map((i) => `<tr><td><b>${esc(i.name)}</b><br><span class="sub">${esc([i.size, i.cat].filter(Boolean).join(" · "))}</span></td>
        <td>${esc(i.supplier || "–")}</td><td class="n">${usd(i.price)}</td><td class="n">${usd(i.cost)}</td><td class="n">${i.par ?? "–"}</td>
        <td class="n ${low(i) ? "low" : ""}">${i.qty}</td><td><button data-edit="${esc(i.id)}" aria-label="Edit ${esc(i.name)}">Edit</button></td></tr>`).join("") || `<tr><td colspan="7">Nothing to show.</td></tr>`) + "</tbody>";
  }
  $("#stockFind").oninput = $("#stockView").onchange = () => drawStock();
  $("#addItem").onclick = () => editItem();
  $("#stockTable").onclick = (e) => { const b = e.target.closest("[data-edit]"); if (b) editItem(b.dataset.edit); };

  function editItem(id) {
    const i = items.find((x) => x.id === id) || { name: "", size: "", cat: "", supplier: "", sku: "", barcode: "", price: null, cost: null, qty: 0, par: null, reorder: null, rate: null, adult: false, onOrder: 0 };
    const t = (n, l, v, m = "text") => `<label>${l}<input name="${n}" value="${esc(v)}" inputmode="${m}"></label>`;
    dialog(`<h2>${id ? "Edit item" : "Add item"}</h2><div class="grid">
      ${t("item", "Name", i.name)}${t("size", "Size", i.size)}${t("cat", "Category", i.cat)}${t("supplier", "Supplier", i.supplier)}
      ${t("price", "Price", plain(i.price), "decimal")}${t("cost", "What the shop pays", plain(i.cost), "decimal")}
      ${t("qty", "In stock", i.qty, "numeric")}${t("par", "Reorder at", i.par ?? "", "numeric")}${t("reorder", "Pack size to order", i.reorder ?? "", "numeric")}
      ${t("rate", "Own tax rate %", i.rate ?? "", "decimal")}${t("barcode", "Barcode", i.barcode, "numeric")}${t("sku", "SKU", i.sku)}</div>
      <label class="check"><input type="checkbox" name="adult" ${i.adult ? "checked" : ""}>21+ item, ask for ID</label>
      <div class="row"><button class="go">Save item</button>${cancel}</div>`, async (f) => {
      const e = f.elements, g = (n) => e[n].value.trim();
      if (!g("item")) { toast("Add a name"); return false; }
      for (const [n, parse, label] of [["price", Core.cents, "Price"], ["cost", Core.cents, "Cost"], ["qty", Core.whole, "In stock"], ["par", Core.whole, "Reorder at"], ["reorder", Core.whole, "Pack size"], ["rate", Core.num, "Tax rate"]]) {
        const v = parse(g(n));
        if (g(n) && (v === null || (n !== "qty" && v < 0))) { toast(`${label} is not a valid number`); return false; }
      }
      const next = { name: g("item"), size: g("size"), cat: g("cat"), supplier: g("supplier"), sku: g("sku"), barcode: g("barcode"),
        price: Core.cents(g("price")), cost: Core.cents(g("cost")), par: Core.whole(g("par")), reorder: Core.whole(g("reorder")), rate: Core.num(g("rate")), adult: e.adult.checked };
      const diff = (Core.whole(g("qty")) ?? 0) - i.qty, itemId = id || uid();
      await write((s) => {
        if (id) changeQty(s, id, diff, (o) => Object.assign(o, next));
        else s.items.put({ ...i, ...next, id: itemId, qty: diff });
        if (diff) move(s, itemId, "adjust", diff);
      });
      await load(); toast("Item saved");
    });
  }

  /* ---------- order ---------- */
  const bySupplier = (list) => {
    const m = new Map();
    list.forEach((i) => { const k = i.supplier || "No supplier set"; m.set(k, [...(m.get(k) || []), i]); });
    return [...m].sort((a, b) => a[0].localeCompare(b[0]));
  };
  function drawOrder() {
    const low = bySupplier(items.filter(Core.isLow)), coming = items.filter((i) => i.onOrder > 0), nopar = items.filter((i) => i.par === null).length;
    $("#orderBody").innerHTML = (low.map(([name, list], n) => {
      const sum = list.reduce((a, i) => a + (i.cost || 0) * Core.suggest(i), 0), known = list.every((i) => i.cost !== null);
      return `<section><h2>${esc(name)}</h2><div class="scroll"><table><thead><tr><th>Item</th><th class="n">In stock</th><th class="n">Reorder at</th><th class="n">Order</th></tr></thead><tbody>
        ${list.map((i) => `<tr><td>${esc(i.name)} <span class="sub">${esc(i.size)}</span></td><td class="n low">${i.qty}</td><td class="n">${i.par}</td>
          <td class="n"><input data-oq="${esc(i.id)}" data-g="${n}" type="number" min="0" step="1" value="${Core.suggest(i)}" aria-label="Order quantity for ${esc(i.name)}"></td></tr>`).join("")}
        </tbody></table></div><p class="fine">Suggested order: about ${usd(sum)}${known ? "" : ", not counting items with no cost"}.</p>
        <div class="row" style="margin:12px 0 0"><button class="go" data-ordered="${n}">Mark as ordered</button><button data-copy="${n}">Copy list</button></div></section>`;
    }).join("") || "<section><h2>Nothing to order</h2><p>Every item with a reorder level is above it.</p></section>")
      + (coming.length ? `<section><h2>On the way</h2><div class="scroll"><table><tbody>${coming.map((i) => `<tr><td>${esc(i.name)} <span class="sub">${esc(i.size)}</span></td><td>${esc(i.supplier)}</td><td class="n">${i.onOrder}</td><td class="n"><button data-got="${esc(i.id)}" aria-label="Receive ${esc(i.name)}">Receive</button></td></tr>`).join("")}</tbody></table></div></section>` : "")
      + (nopar ? `<p class="warn">${nopar} items have no reorder level, so they never show up here. Set one in Stock.</p>` : "");
  }
  $("#orderBody").onclick = guard(async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.got) {
      const i = items.find((x) => x.id === b.dataset.got);
      dialog(`<h2>Receive ${esc(i.name)}</h2><label>How many arrived?<input name="n" inputmode="numeric" value="${i.onOrder}"></label>
        <p class="fine">Ordered: ${i.onOrder}. Anything short comes off the order, and is suggested again if stock is low.</p>
        <div class="row"><button class="go">Add to stock</button>${cancel}</div>`, async (f) => {
        const n = Core.whole(f.n.value);
        if (n === null || n < 0) { toast("Enter how many arrived"); return false; }
        await write((s) => { changeQty(s, i.id, n, (o) => { o.onOrder = 0; }); if (n) move(s, i.id, "receive", n); });
        await load(); toast("Stock updated");
      });
      return;
    }
    const g = b.dataset.ordered ?? b.dataset.copy; if (g === undefined) return;
    const rows = [...document.querySelectorAll(`[data-g="${g}"]`)].map((x) => ({ i: items.find((y) => y.id === x.dataset.oq), q: Core.whole(x.value) || 0 })).filter((r) => r.q > 0);
    if (!rows.length) return toast("Every quantity is 0");
    if (b.dataset.copy !== undefined) {
      await navigator.clipboard.writeText(`Order${cfg.shop ? " for " + cfg.shop : ""}\n` + rows.map((r) => `${r.q} x ${r.i.name}${r.i.size ? ", " + r.i.size : ""}`).join("\n"));
      return toast("List copied");
    }
    await write((s) => rows.forEach((r) => changeQty(s, r.i.id, 0, (o) => { o.onOrder = (o.onOrder || 0) + r.q; })));
    await load(); toast("Moved to On the way");
  });

  /* ---------- report ---------- */
  const since = (days) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - days + 1); return +d; };
  function drawReport() {
    const days = +$("#range").value, from = since(days), r = Core.report(sales, items, from), shown = sales.filter((s) => s.at >= from);
    const counts = moves.filter((m) => m.type === "count" && m.at >= from), units = counts.reduce((a, m) => a + m.delta, 0);
    const value = counts.reduce((a, m) => a + m.delta * (items.find((i) => i.id === m.itemId)?.cost || 0), 0);
    const fact = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
    const when = (t) => new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    $("#reportBody").innerHTML = `<section><dl class="facts">${fact("Sales before tax", usd(r.sub))}${fact("Tax collected", usd(r.tax))}${fact("Cash taken", usd(r.cash))}${fact("Card taken", usd(r.card))}${fact("Number of sales", r.count)}${fact("Profit before bills", r.costed ? usd(r.profit) : "–")}</dl>
      <p class="fine">${r.sub ? `Profit covers the ${Math.round(r.costed / r.sub * 100)}% of sales where the item's cost is known.` : "No sales in this period."}${counts.length ? ` Recounts changed stock by ${units > 0 ? "+" : ""}${units} units, ${usd(value)} at cost.` : ""}</p></section>
    <div class="two"><section><h2>Top sellers</h2><table><tbody>${r.top.map((t) => `<tr><td>${esc(t.name)} <span class="sub">${esc(t.size)}</span></td><td class="n">${t.qty}</td><td class="n">${usd(t.amt)}</td></tr>`).join("") || "<tr><td>No sales yet.</td></tr>"}</tbody></table></section>
    <section><h2>In stock, not sold</h2>${days < 30 ? `<p class="fine">Use 30 days for a fair look.</p>` : ""}<table><tbody>${r.idle.slice(0, 10).map((i) => `<tr><td>${esc(i.name)} <span class="sub">${esc(i.size)}</span></td><td class="n">${i.qty}</td><td class="n">${i.cost === null ? "–" : usd(i.cost * i.qty)}</td></tr>`).join("") || "<tr><td>Everything in stock sold at least once.</td></tr>"}</tbody></table></section></div>
    <section><h2>Sales</h2><div class="scroll"><table><tbody>${shown.slice(0, 50).map((s) => `<tr><td>${when(s.at)}</td><td>${esc(s.lines.map((l) => `${l.qty} ${l.name}`).join(", "))}</td><td>${esc(s.pay)}</td><td class="n">${usd(s.total)}</td><td class="n">${s.voided ? "Voided" : `<button data-void="${esc(s.id)}">Void</button>`}</td></tr>`).join("") || "<tr><td>No sales yet.</td></tr>"}</tbody></table></div>
      ${shown.length > 50 ? `<p class="fine">Showing the latest 50 of ${shown.length}. The CSV has them all.</p>` : ""}</section>`;
  }
  $("#range").onchange = () => drawReport();
  $("#reportBody").onclick = (e) => {
    const b = e.target.closest("[data-void]"); if (!b) return;
    const sale = sales.find((s) => s.id === b.dataset.void);
    dialog(`<h2>Void this sale?</h2><p>${usd(sale.total)}, ${esc(sale.pay)}. The items go back into stock. ${sale.pay === "card" ? "Refund the card on the terminal yourself." : "Hand the cash back."}</p>
      <div class="row"><button class="go">Void sale</button><button type="button" data-close>Keep sale</button></div>`, async () => {
      await write((s) => {
        const g = s.sales.get(sale.id);
        g.onsuccess = () => {
          if (g.result.voided) return; // already voided in another tab
          s.sales.put({ ...g.result, voided: Date.now() });
          sale.lines.forEach((l) => l.itemId && changeQty(s, l.itemId, l.qty));
        };
      });
      await load(); toast("Sale voided");
    });
  };

  /* ---------- files ---------- */
  const day = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const slug = () => (cfg.shop || "shop").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "shop";
  const save = (name, text, type) => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  $("#salesCsv").onclick = () => save(`${slug()}-sales-${day()}.csv`, Core.csv([
    ["sale", "date", "item", "size", "qty", "price each", "line total before tax", "tax rate %", "paid by", "sale total with tax", "voided"],
    ...sales.filter((s) => s.at >= since(+$("#range").value)).flatMap((s) => s.lines.map((l) => [s.id, new Date(s.at).toISOString(), l.name, l.size, l.qty, plain(l.price), plain(l.price * l.qty), l.rate, s.pay, plain(s.total), s.voided ? "yes" : ""]))
  ]), "text/csv");
  $("#stockCsv").onclick = () => save(`${slug()}-stock-${day()}.csv`, Core.csv([
    ["Item Name", "Variation Name", "SKU", "GTIN (barcode)", "Category", "Supplier", "Price", "Unit Cost", "Current Quantity", "Stock Alert Count", "Reorder Qty", "Age Restricted 21+", "Tax Rate %"],
    ...items.map((i) => [i.name, i.size, i.sku, i.barcode, i.cat, i.supplier, plain(i.price), plain(i.cost), i.qty, i.par, i.reorder, i.adult ? "Y" : "N", i.rate])
  ]), "text/csv");
  $("#backup").onclick = () => save(`${slug()}-counter-backup-${day()}.json`, JSON.stringify({ kind: "shop-counter", version: 1, cfg, items, sales, moves }), "application/json");

  const replace = async (d) => {
    await write((s) => { STORES.forEach((n) => s[n].clear()); ["items", "sales", "moves"].forEach((n) => d[n].forEach((x) => s[n].put(x))); s.meta.put(d.cfg, "cfg"); });
    cart = []; pending = null; await load();
  };
  const numOrNull = (v) => v === null || v === undefined || Number.isFinite(v);
  const validBackup = (d) => d && d.kind === "shop-counter" && d.cfg && [d.items, d.sales, d.moves].every(Array.isArray) && numOrNull(d.cfg.tax)
    && d.items.every((i) => i.id && Number.isFinite(i.qty) && [i.price, i.cost, i.par, i.reorder, i.rate, i.onOrder].every(numOrNull))
    && d.sales.every((s) => s.id && Number.isFinite(s.at) && Array.isArray(s.lines) && [s.sub, s.tax, s.total].every(Number.isFinite) && s.lines.every((l) => Number.isFinite(l.qty) && Number.isFinite(l.price)))
    && d.moves.every((m) => m.id && Number.isFinite(m.delta));
  $("#restoreFile").onchange = guard(async (e) => {
    const file = e.target.files[0]; if (!file) return;
    const text = await file.text(); e.target.value = "";
    let d = null; try { d = JSON.parse(text); } catch { /* handled below */ }
    if (!validBackup(d)) return toast("That is not a Shop Counter backup");
    dialog(`<h2>Replace everything here?</h2><p>This device has ${items.length} items and ${sales.length} sales. The backup has ${d.items.length} items and ${d.sales.length} sales.</p>
      <div class="row"><button class="go">Replace with backup</button>${cancel}</div>`, async () => { await replace(d); toast("Backup restored"); });
  });

  /* ---------- setup and import ---------- */
  function drawSetup() {
    $("#shopForm").shop.value = cfg.shop; $("#shopForm").tax.value = cfg.tax ?? ""; $("#demoLink").hidden = demo;
    drawImport();
  }
  function drawImport() {
    const p = pending;
    if (!p) { $("#importPreview").innerHTML = ""; return; }
    const net = p.diffs.reduce((a, d) => a + d.diff, 0), val = p.diffs.reduce((a, d) => a + d.diff * (d.item.cost || 0), 0);
    $("#importPreview").innerHTML = `<h2 style="margin-top:16px">${esc(p.file)}</h2>
      <p>${p.fresh.length} new items, ${p.matched.length} already here, ${p.diffs.length} with a different count.</p>
      ${p.diffs.length ? `<div class="scroll"><table><thead><tr><th>Item</th><th class="n">Should be</th><th class="n">Counted</th><th class="n">Difference</th></tr></thead><tbody>
        ${[...p.diffs].sort((a, b) => a.diff - b.diff).map((d) => `<tr><td>${esc(d.item.name)} <span class="sub">${esc(d.item.size)}</span></td><td class="n">${d.expected}</td><td class="n">${d.counted}</td><td class="n ${d.diff < 0 ? "low" : ""}">${d.diff > 0 ? "+" : ""}${d.diff}</td></tr>`).join("")}
        </tbody></table></div><p><b>Net ${net > 0 ? "+" : ""}${net} units, ${usd(val)} at cost.</b></p>` : ""}
      ${p.missing.length && p.matched.length ? `<p class="warn">${p.missing.length} items here are not in this file. Their counts stay as they are.</p>` : ""}
      <div class="row">${p.diffs.length ? `<button class="go" data-imp="count">Use the new counts</button><button data-imp="keep">Keep my counts, bring in the rest</button>` : `<button class="go" data-imp="keep">Bring in</button>`}<button data-imp="no">Cancel</button></div>`;
  }
  $("#shopForm").onsubmit = guard(async (e) => {
    e.preventDefault();
    const f = $("#shopForm"), raw = f.tax.value.trim(), tax = Core.num(raw);
    if (raw && (tax === null || tax < 0 || tax > 50)) return toast("Tax should be a percent, like 10.25");
    await write((s) => s.meta.put({ ...cfg, shop: f.shop.value.trim(), tax }, "cfg"));
    await load(); toast("Saved");
  });
  $("#importFile").onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { const text = await file.text(); pending = { ...Core.compare(items, Core.readImport(text, file.name)), file: file.name }; }
    catch (x) { pending = null; toast(x instanceof SyntaxError ? "That file can't be read" : x.message); }
    e.target.value = ""; drawImport();
  };
  $("#importPreview").onclick = guard(async (e) => {
    const how = e.target.dataset.imp; if (!how) return;
    const p = pending; pending = null;
    if (how === "no") return drawImport();
    await write((s) => {
      p.fresh.forEach((i) => s.items.put({ ...i, id: uid(), qty: i.qty ?? 0, adult: !!i.adult, onOrder: 0 }));
      p.matched.forEach((m) => {
        const d = how === "count" && m.in.qty !== null ? m.in.qty - m.old.qty : 0;
        changeQty(s, m.old.id, d, (o) => Object.assign(o, Core.merge(o, m.in)));
        if (d) move(s, m.old.id, "count", d);
      });
    });
    await load(); toast("Stock updated");
  });

  /* ---------- sample shop (made-up items, suppliers and sales) ---------- */
  function sample() {
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    // name | size | category | supplier | price | cost | in stock | reorder at | pack | 21+
    const its = `Lager 12-pack|12 oz cans|Beer|Lakeside Beverage|15.99|11.20|9|8|12|1
Pale ale 6-pack|12 oz cans|Beer|Lakeside Beverage|11.49|7.90|5|6|12|1
Red blend|750 ml|Wine|Lakeside Beverage|12.99|8.10|14|4|6|1
Prosecco|750 ml|Wine|Lakeside Beverage|14.99|9.40|11|4|6|1
Cola|20 oz|Cold drinks|City Wholesale|2.49|1.15|31|24|24|0
Sparkling water|1 L|Cold drinks|City Wholesale|1.99|0.85|12|12|12|0
Iced tea|23 oz|Cold drinks|City Wholesale|1.49|0.70|40|12|24|0
Bag of ice|10 lb|Cold drinks|North Ice|3.99|1.60|7|10|30|0
Potato chips|Family size|Snacks|City Wholesale|4.99|2.90|22|8|24|0
Trail mix|6 oz|Snacks|City Wholesale|5.49|3.10|18|4|12|0
Chocolate bar|1.5 oz|Snacks|City Wholesale|1.79|0.95|44|24|36|0
Large eggs|Dozen|Grocery|Farm Direct|4.49|3.05|4|6|12|0
Whole milk|Half gallon|Grocery|Farm Direct|3.79|2.60|8|6|10|0
Sliced bread|20 oz|Grocery|City Wholesale|3.49|2.10|9|5|10|0
Pasta sauce|24 oz|Grocery|City Wholesale|4.29|2.55|16|4|12|0
Paper towels|2 rolls|Home|City Wholesale|5.99|3.80|13|4|12|0
Cocktail umbrellas|144 pack|Home|City Wholesale|6.99|3.20|21|2|12|0`.split("\n").map((r, n) => {
      const [name, size, c, supplier, p, co, q, par, re, a] = r.trim().split("|");
      return { id: "s" + n, name, size, cat: c, supplier, sku: "DEMO-" + (n + 1), barcode: String(990000000001 + n), price: Core.cents(p), cost: Core.cents(co), qty: +q, par: +par, reorder: +re, rate: null, adult: a === "1", onOrder: 0 };
    });
    const past = [], pool = its.slice(0, -1); // the umbrellas never sell, so the slow-mover list has something to show
    for (let d = 29; d >= 0; d--) for (let n = 0, k = 9 + Math.floor(rnd() * 9); n < k; n++) {
      const at = new Date(); at.setDate(at.getDate() - d); at.setHours(9 + Math.floor(rnd() * 12), Math.floor(rnd() * 60), 0, 0);
      const m = new Map(), size = 1 + Math.floor(rnd() * 3);
      for (let l = 0; l < size; l++) m.set(pool[Math.floor(rnd() * rnd() * pool.length)], 1 + Math.floor(rnd() * 1.4));
      const lines = [...m].map(([i, qty]) => ({ itemId: i.id, name: i.name, size: i.size, cat: i.cat, price: i.price, cost: i.cost, rate: 10, adult: i.adult, qty }));
      const t = Core.totals(lines, 10), pay = rnd() < .35 ? "cash" : "card";
      if (+at <= Date.now()) past.push({ id: `d${d}-${n}`, at: +at, lines, ...t, pay, tender: t.total, change: 0, idChecked: lines.some((l) => l.adult), voided: null });
    }
    return { cfg: { shop: "Corner Store (sample)", tax: 10 }, items: its, sales: past, moves: [] };
  }
  $("#demoReset").onclick = guard(async () => { await replace(sample()); toast("Sample reset"); });

  (async () => {
    try { await open(); } catch {
      document.body.innerHTML = "<main><h2>Storage is blocked</h2><p>Shop Counter needs browser storage. Turn off private browsing and reload.</p></main>"; return;
    }
    if (!demo && navigator.storage && navigator.storage.persist) navigator.storage.persist();
    $("#demoBar").hidden = !demo;
    if (demo) $("#range").value = "7"; // so the sample doesn't open on an empty day
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
    await load();
    if (demo && !items.length) await replace(sample());
    $("#find").focus();
  })();
})();
