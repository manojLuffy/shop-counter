/* Shop Counter: the sums and matching rules, no screen code. Money is whole cents. */
const Core = (() => {
  const cents = (v) => {
    const s = String(v ?? "").replace(/[$,\s]/g, "");
    return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Math.round(+s * 100) : null;
  };
  const num = (v) => { const s = String(v ?? "").replace(/,/g, "").trim(); return s !== "" && Number.isFinite(+s) ? +s : null; };
  const whole = (v) => { const n = num(v); return n === null ? null : Math.round(n); };
  // The same product can scan as UPC (12 digits) or EAN (13, with a leading 0).
  const code = (v) => String(v ?? "").trim().replace(/^0+(?=\d)/, "").toLowerCase();
  const key = (i) => `${i.name}|${i.size || ""}`.toLowerCase().replace(/\s+/g, " ").trim();

  // Tax is rounded once per rate, not per line.
  function totals(lines, defRate) {
    const by = new Map();
    let sub = 0, tax = 0;
    for (const l of lines) {
      const amt = l.price * l.qty, r = l.rate ?? defRate ?? 0;
      sub += amt; by.set(r, (by.get(r) || 0) + amt);
    }
    for (const [r, amt] of by) tax += Math.round(amt * r / 100);
    return { sub, tax, total: sub + tax };
  }

  const isLow = (i) => i.par !== null && i.par !== undefined && i.qty + (i.onOrder || 0) <= i.par;
  // Enough to get above the reorder level, in whole packs when a pack size is set.
  function suggest(i) {
    const have = i.qty + (i.onOrder || 0), need = i.par + 1 - have;
    if (need <= 0) return 0;
    return i.reorder > 0 ? i.reorder * Math.ceil(need / i.reorder) : Math.max(need, i.par * 2 - have);
  }

  function parseCsv(text) {
    const rows = [];
    let row = [], cell = "", q = false;
    text = text.replace(/^﻿/, "");
    for (let p = 0; p < text.length; p++) {
      const c = text[p];
      if (q) {
        if (c !== '"') cell += c;
        else if (text[p + 1] === '"') { cell += '"'; p++; }
        else q = false;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[p + 1] === "\n") p++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim()));
  }

  const NAMES = {
    name: ["item name", "name", "item"], size: ["variation name", "variation", "size"], brand: ["brand"], sku: ["sku"],
    barcode: ["gtin (barcode)", "gtin", "barcode", "upc"], cat: ["category", "categories", "reporting category"],
    supplier: ["supplier", "default vendor name", "vendor"], price: ["price"], cost: ["unit cost", "default unit cost", "cost"],
    qty: ["current quantity", "qty", "quantity", "stock"], par: ["stock alert count", "minimum", "par"],
    reorder: ["reorder qty", "reorder"], adult: ["age restricted 21+", "adult", "21+"], rate: ["tax rate %", "tax rate"]
  };
  const t = (v) => String(v ?? "").trim();
  const clean = (r) => ({
    name: [t(r.brand), t(r.name)].filter(Boolean).join(" "), size: t(r.size), sku: t(r.sku), barcode: t(r.barcode),
    cat: t(r.cat ?? r.category), supplier: t(r.supplier), price: cents(r.price), cost: cents(r.cost), qty: whole(r.qty),
    par: whole(r.par), reorder: whole(r.reorder), rate: num(r.rate),
    adult: t(r.adult) === "" ? null : /^(y|yes|true|1)$/i.test(t(r.adult))
  });

  function readImport(text, fileName) {
    if (/\.json$/i.test(fileName)) {
      const d = JSON.parse(text);
      if (d.kind === "shop-counter") throw new Error("That is a Shop Counter backup. Use Restore a backup instead.");
      if (d.public) throw new Error("That is the website copy, which has no real counts. Use the Shelf Count backup.");
      if (!Array.isArray(d.items)) throw new Error("No item list found in that file.");
      return d.items.map(clean).filter((i) => i.name);
    }
    const [head, ...rows] = parseCsv(text);
    if (!head) throw new Error("That file is empty.");
    const h = head.map((c) => c.trim().toLowerCase()), at = {};
    for (const [f, opts] of Object.entries(NAMES)) {
      const p = opts.map((o) => h.indexOf(o)).find((x) => x >= 0);
      if (p !== undefined) at[f] = p;
    }
    if (at.qty === undefined) { // some registers add the location to this column's name
      const hits = h.map((c, p) => c.startsWith("current quantity") ? p : -1).filter((p) => p >= 0);
      if (hits.length > 1) throw new Error("That file has stock for several locations. Keep one Current Quantity column.");
      if (hits.length) at.qty = hits[0];
    }
    if (at.name === undefined) throw new Error("No item name column found.");
    return rows.map((r) => clean(Object.fromEntries(Object.entries(at).map(([f, p]) => [f, r[p]])))).filter((i) => i.name);
  }

  // Match by barcode, then SKU, then name + size. The same item twice in a file: counts add up.
  function compare(items, incoming) {
    const maps = [new Map(), new Map(), new Map()];
    const keys = (i) => [i.barcode && code(i.barcode), i.sku && i.sku.toLowerCase(), key(i)];
    const index = (i, v) => keys(i).forEach((k, n) => { if (k && !maps[n].has(k)) maps[n].set(k, v); });
    const find = (i) => { const k = keys(i); for (let n = 0; n < 3; n++) if (k[n] && maps[n].has(k[n])) return maps[n].get(k[n]); };
    items.forEach((i) => index(i, { old: i, in: null }));
    // one shared entry per old item, whichever key finds it
    const fresh = [], matched = [];
    for (const i of incoming) {
      const hit = find(i);
      if (!hit) { const e = { old: null, in: { ...i } }; fresh.push(e); index(i, e); }
      else if (hit.in) { if (i.qty !== null) hit.in.qty = (hit.in.qty || 0) + i.qty; }
      else { hit.in = { ...i }; matched.push(hit); }
    }
    const diffs = matched.filter((e) => e.in.qty !== null && e.in.qty !== e.old.qty)
      .map((e) => ({ item: e.old, expected: e.old.qty, counted: e.in.qty, diff: e.in.qty - e.old.qty }));
    const hit = new Set(matched.map((e) => e.old.id));
    return { fresh: fresh.map((e) => e.in), matched, diffs, missing: items.filter((i) => !hit.has(i.id)) };
  }
  // A blank in the file never erases something already filled in.
  function merge(old, inc) {
    const o = { ...old };
    for (const f of ["size", "sku", "barcode", "cat", "supplier", "price", "cost", "par", "reorder", "adult", "rate"])
      if (inc[f] !== null && inc[f] !== undefined && inc[f] !== "") o[f] = inc[f];
    return o;
  }

  function report(sales, items, from) {
    const live = sales.filter((s) => !s.voided && s.at >= from), by = new Map();
    const r = { count: live.length, sub: 0, tax: 0, total: 0, cash: 0, card: 0, profit: 0, costed: 0 };
    for (const s of live) {
      r.sub += s.sub; r.tax += s.tax; r.total += s.total; r[s.pay] += s.total;
      for (const l of s.lines) {
        const amt = l.price * l.qty, k = l.itemId || "other:" + l.name;
        const e = by.get(k) || { name: l.name, size: l.size, qty: 0, amt: 0 };
        e.qty += l.qty; e.amt += amt; by.set(k, e);
        if (l.cost !== null && l.cost !== undefined) { r.profit += amt - l.cost * l.qty; r.costed += amt; }
      }
    }
    r.top = [...by.values()].sort((a, b) => b.amt - a.amt).slice(0, 10);
    r.idle = items.filter((i) => i.qty > 0 && !by.has(i.id)).sort((a, b) => b.qty * (b.cost || 0) - a.qty * (a.cost || 0));
    return r;
  }

  // Quote every cell, and stop spreadsheet apps running text as a formula.
  const csv = (rows) => rows.map((r) => r.map((v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  }).join(",")).join("\r\n");

  return { cents, num, whole, code, key, totals, isLow, suggest, parseCsv, readImport, compare, merge, report, csv };
})();
if (typeof module !== "undefined") module.exports = Core;
