/* VYNEX/admin/doc-pdf.js — builds a branded A4 PDF for a price outline (quotation) or an invoice.
   Layout: services are grouped into named sections (e.g. SEO Optimization, Domain Integration); every item has one price
   (no quantity column) and the total cost sits at the bottom.
   Runs entirely in the browser with the bundled pdf-lib (admin/vendor/pdf-lib.min.js). Nothing is uploaded anywhere.
   window.VDoc.calc(doc)                         -> {subtotal, discount, tax (always 0: no VAT), total, paid, balance, payNow, payCustom}
   payNow = doc.amount_to_pay when the admin entered one, otherwise 50% of the total cost (never more than the balance).
   window.VDoc.build(doc, settings, company, logo) -> Promise<Uint8Array>  (logo = Uint8Array of a PNG, optional)
   Only the standard PDF font (Helvetica) is used, so characters outside Latin-1 are simplified (see clean()). */
(function () {
  const P = window.PDFLib;

  /* ---------- money ---------- */
  const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const DEPOSIT_PCT = 50;   // an invoice asks for this share of the total cost unless the admin enters an exact amount
  function calc(d) {
    const items = Array.isArray(d.items) ? d.items : [];
    const subtotal = r2(items.reduce((t, it) => t + (Number(it.qty) || 0) * (Number(it.unit_price) || 0), 0));
    let discount = d.discount_type === "percent" ? subtotal * Math.min(100, Number(d.discount_value) || 0) / 100 : Number(d.discount_value) || 0;
    discount = r2(Math.min(Math.max(discount, 0), subtotal));
    const tax = 0;                                   // VAT is not charged: totals are the sum of the prices less any discount
    const total = r2(subtotal - discount);
    const paid = r2(Number(d.amount_paid) || 0);
    const balance = r2(Math.max(0, total - paid));
    // amount the client must pay now: what the admin entered, otherwise 50% of the total cost; never more than what is still owed
    const entered = Number(d.amount_to_pay);
    const custom = d.amount_to_pay != null && d.amount_to_pay !== "" && entered > 0;
    const payNow = r2(Math.min(custom ? entered : total * DEPOSIT_PCT / 100, balance));
    return { subtotal, discount, tax, total, paid, balance, payNow, payCustom: custom };
  }
  const num = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (n, cur) => `${cur || "KES"} ${num(n)}`;
  const qtyText = (q) => String(Number(q) || 0);
  const dateText = (iso) => {
    if (!iso) return "";
    const d = new Date(String(iso).slice(0, 10) + "T00:00:00");
    return isNaN(d) ? "" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  };

  /* ---------- text helpers ---------- */
  // Helvetica (WinAnsi) cannot draw every character; replace common ones, drop the rest so PDF creation never fails.
  const MAP = { "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "…": "...", "•": "-", " ": " ", "→": "->", "✓": "v", "€": "EUR", "·": "-" };
  function clean(s) {
    return String(s == null ? "" : s).replace(/\r\n?/g, "\n").replace(/[‘’“”–—…• →✓€·]/g, (c) => MAP[c])
      .replace(/\t/g, " ").replace(/[^\n\x20-\x7E\xA1-\xFF]/g, "?");
  }
  function wrap(text, font, size, maxW) {
    const out = [];
    clean(text).split("\n").forEach((para) => {
      if (!para.trim()) { out.push(""); return; }
      let line = "";
      para.split(" ").forEach((word) => {
        // break words that are wider than the column (long URLs, etc.)
        while (font.widthOfTextAtSize(word, size) > maxW) {
          let cut = word.length; while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > maxW) cut--;
          if (line) { out.push(line); line = ""; }
          out.push(word.slice(0, cut)); word = word.slice(cut);
        }
        const test = line ? line + " " + word : word;
        if (!line || font.widthOfTextAtSize(test, size) <= maxW) line = test; else { out.push(line); line = word; }
      });
      out.push(line);
    });
    return out;
  }

  const hex = (h) => P.rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
  const COL = { ink: hex("#111827"), mute: hex("#6b7280"), line: hex("#e5e7eb"), band: hex("#0b1230"), accent: hex("#2f6bff"), gold: hex("#ff9f1a"), soft: hex("#f3f6ff"), ok: hex("#059669"), bad: hex("#dc2626"), white: hex("#ffffff"), border: hex("#dbe2f3"), lilac: hex("#aab6ee"), shadow: hex("#e3e8f6") };

  const STATUS_LABEL = { draft: "DRAFT", sent: "SENT", accepted: "ACCEPTED", declined: "DECLINED", unpaid: "UNPAID", partial: "PARTLY PAID", paid: "PAID", void: "VOID" };

  /* ---------- contact details: always the ones the admin saved in Company Information ---------- */
  const digitsOf = (v) => String(v || "").replace(/\D/g, "");
  function waText(v) {            // the WhatsApp box accepts a number or a wa.me link: print it as a phone number
    v = String(v || "").trim();
    const m = v.match(/wa\.me\/\+?(\d+)/i) || v.match(/[?&]phone=\+?(\d+)/i);
    if (m) return "+" + m[1];
    return /^https?:\/\//i.test(v) ? "" : v;
  }
  function contactItems(settings, company) {
    const phones = [company.phone, company.phone_secondary].map((x) => String(x || "").trim()).filter(Boolean);
    const wa = waText(company.whatsapp), sameAsPhone = wa && phones.some((p) => digitsOf(p).slice(-9) === digitsOf(wa).slice(-9));
    const items = [];
    if (company.location) items.push(["LOCATION", company.location]);
    if (settings.address) items.push(["ADDRESS", settings.address]);
    if (phones.length) items.push([sameAsPhone ? "CALL / WHATSAPP" : "CALL", phones.join("\n")]);
    if (wa && !sameAsPhone) items.push(["WHATSAPP", wa]);
    if (company.email) items.push(["EMAIL", company.email]);
    if (settings.tax_pin) items.push(["TAX PIN", settings.tax_pin]);
    return items;
  }
  // PNG or JPEG bytes -> embedded image (anything else, such as WebP, is skipped so the PDF still works)
  async function embedLogo(pdf, bytes) {
    if (!bytes || bytes.length < 4) return null;
    try {
      if (bytes[0] === 0x89 && bytes[1] === 0x50) return await pdf.embedPng(bytes);
      if (bytes[0] === 0xff && bytes[1] === 0xd8) return await pdf.embedJpg(bytes);
    } catch (e) { /* fall through */ }
    return null;
  }

  async function build(doc, settings, company, logoBytes) {
    settings = settings || {}; company = company || {};
    const isInv = doc.doc_type === "invoice";
    const t = calc(doc);
    const cur = doc.currency || "KES";
    const pdf = await P.PDFDocument.create();
    const F = await pdf.embedFont(P.StandardFonts.Helvetica), B = await pdf.embedFont(P.StandardFonts.HelveticaBold);
    pdf.setTitle(`${isInv ? "Invoice" : "Price Outline"} ${doc.doc_number || ""}`.trim());
    pdf.setAuthor(clean(settings.business_name || company.name || "VYNEX Web Solutions"));
    pdf.setCreator("VYNEX Admin");
    const logo = await embedLogo(pdf, logoBytes);

    const W = 595.28, H = 841.89, M = 40, CW = W - M * 2, BOTTOM = 62;
    let page, y;
    const pages = [];
    const text = (s, x, yy, o = {}) => page.drawText(clean(s), { x, y: yy, size: o.size || 9.5, font: o.bold ? B : F, color: o.color || COL.ink, rotate: o.rotate, maxWidth: o.maxWidth });
    const right = (s, xr, yy, o = {}) => { const f = o.bold ? B : F, sz = o.size || 9.5, c = clean(s); text(c, xr - f.widthOfTextAtSize(c, sz), yy, o); };
    const rect = (x, yy, w, h, color) => page.drawRectangle({ x, y: yy, width: w, height: h, color });
    const hline = (yy, color = COL.line, x1 = M, x2 = W - M, th = 0.7) => page.drawLine({ start: { x: x1, y: yy }, end: { x: x2, y: yy }, thickness: th, color });
    // rounded rectangle, (x, yb) = bottom-left corner
    const rrect = (x, yb, w, h, r, color, border) => {
      const d = `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
      page.drawSvgPath(d, { x, y: yb + h, color, borderColor: border, borderWidth: border ? 0.8 : 0 });
    };
    const bizName = settings.business_name || company.name || "VYNEX Web Solutions";
    const docTitle = isInv ? "INVOICE" : "PRICE OUTLINE";

    const BAND = 100;
    function newPage(continued) {
      page = pdf.addPage([W, H]); pages.push(page);
      if (!continued) {
        rect(0, H - 6, W * 0.62, 6, COL.accent); rect(W * 0.62, H - 6, W * 0.38, 6, COL.gold);
        y = H - BAND - 30;
      } else {
        rect(0, H - 34, W, 34, COL.band); rect(0, H - 3, W, 3, COL.gold);
        text(`${docTitle} ${doc.doc_number || ""}`, M, H - 22, { bold: true, size: 10, color: COL.white });
        right(bizName, W - M, H - 22, { size: 9, color: COL.lilac });
        y = H - 34 - 30;
      }
    }
    const ensure = (h) => { if (y - h < BOTTOM) newPage(true); };

    /* ---------- header: free logo + business name + contact on the left, title and amount card on the right ---------- */
    newPage(false);
    let hx = M;
    if (logo) {   // the logo sits directly on the page, not inside a box
      const sc = Math.min(110 / logo.width, 54 / logo.height), lw = logo.width * sc, lh = logo.height * sc;
      page.drawImage(logo, { x: M, y: H - 24 - lh, width: lw, height: lh });
      hx = M + lw + 14;
    }
    const nameTop = H - 24 - 54 / 2 - 2;   // vertically centred on the logo area
    let nsz = 18; while (nsz > 12 && B.widthOfTextAtSize(clean(bizName), nsz) > CW - 110 - 230) nsz -= 1;
    text(bizName, hx, company.tagline ? nameTop + 2 : nameTop - 6, { bold: true, size: nsz, color: COL.band });
    if (company.tagline) text(wrap(company.tagline, F, 8.5, 190)[0] || "", hx, nameTop - 13, { size: 8.5, color: COL.mute });
    const stLabel = isInv && ["partial", "paid", "void"].includes(doc.status) ? STATUS_LABEL[doc.status] : null;   // draft / sent / unpaid are not printed on client copies
    right(docTitle, W - M, H - 42, { bold: true, size: isInv ? 28 : 24, color: COL.accent });
    right("No. " + (doc.doc_number || "(on save)"), W - M, H - 58, { size: 9.5, color: COL.mute, bold: true });
    if (stLabel) {
      const sc = ({ paid: COL.ok, void: COL.bad, partial: COL.gold })[doc.status], sw = B.widthOfTextAtSize(stLabel, 8) + 16;
      rrect(W - M - sw - B.widthOfTextAtSize("No. " + (doc.doc_number || "(on save)"), 9.5) - 12, H - 62, sw, 15, 7.5, sc);
      text(stLabel, W - M - sw - B.widthOfTextAtSize("No. " + (doc.doc_number || "(on save)"), 9.5) - 12 + 8, H - 57.5, { bold: true, size: 8, color: COL.white });
    }

    // card: exact amount to pay (invoice) / total estimate (price outline)
    let cardBottom;
    {
      const cw = 214, ch = 62, cx = W - M - cw, cy = H - 70 - ch; cardBottom = cy;
      const settled = isInv && doc.status !== "void" && t.total > 0 && t.balance === 0, none = isInv && (settled || t.payNow <= 0);
      rrect(cx + 1.5, cy - 2.5, cw, ch, 9, COL.shadow); rrect(cx, cy, cw, ch, 9, COL.band); rect(cx + 0.4, cy + 9, 4.5, ch - 18, COL.gold);
      const label = isInv ? (settled ? "PAID IN FULL" : none ? "NO PAYMENT DUE" : "AMOUNT TO PAY NOW") : "TOTAL ESTIMATE";
      text(label, cx + 16, cy + ch - 17, { bold: true, size: 7.8, color: COL.gold });
      const big = isInv ? (none ? 0 : t.payNow) : t.total;
      text(money(big, cur), cx + 16, cy + ch - 39, { bold: true, size: 18, color: COL.white });
      let sub = "";
      if (isInv && !none) {
        const how = t.payCustom ? "Amount requested" : t.paid > 0 && t.payNow === t.balance ? "Remaining balance" : `${DEPOSIT_PCT}% of the total cost`;
        sub = [how, doc.due_date ? "due " + dateText(doc.due_date) : ""].filter(Boolean).join("  -  ");
      } else if (!isInv) {
        const dur = String(doc.terms || "").trim(); sub = dur && dur.length <= 40 ? "Estimated duration: " + dur : "Duration to be confirmed";
      }
      if (sub) text(sub, cx + 16, cy + 9, { size: 7.8, color: COL.lilac });
    }

    /* ---------- contact details (company information saved by the admin), under the logo ---------- */
    const items = contactItems(settings, company);
    let cy2 = H - 24 - 54 - 18;
    if (items.length) {
      const colW = (CW - 226) / 2;
      for (let r = 0; r < items.length; r += 2) {
        let rh = 0;
        items.slice(r, r + 2).forEach(([k, v], i) => {
          const cx = M + i * colW, lines = wrap(v, F, 8.5, colW - 10).slice(0, 2);
          text(k, cx, cy2, { bold: true, size: 6.8, color: COL.accent });
          lines.forEach((l, li) => text(l, cx, cy2 - 11 - li * 10.5, { size: 8.5, color: COL.ink }));
          rh = Math.max(rh, 14 + lines.length * 10.5);
        });
        cy2 -= rh + 5;
      }
    }
    y = Math.min(cy2, cardBottom - 8) - 8;
    hline(y + 4, COL.border); y -= 16;

    /* ---------- HOW TO PAY: big, highlighted and right under the header so nobody misses it ---------- */
    const settledInv = isInv && (doc.status === "void" || (t.total > 0 && t.balance === 0));
    if (isInv && !settledInv && String(doc.payment_details || "").trim()) {
      const rowsP = clean(doc.payment_details).split("\n").map((l) => l.trim()).filter(Boolean).flatMap((l) => {
        const i = l.indexOf(":"), hasLabel = i > 0 && i < 28;
        return hasLabel ? [{ label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() }] : wrap(l, B, 11, CW - 60).map((x) => ({ label: "", value: x }));
      });
      const two = rowsP.length > 3, perCol = two ? Math.ceil(rowsP.length / 2) : rowsP.length, colWp = (CW - 44) / (two ? 2 : 1);
      const bh = 38 + perCol * 17 + 2;
      ensure(bh + 16);
      rrect(M, y - bh, CW, bh, 9, hex("#fff7e8"), hex("#f2c97d")); rect(M + 0.4, y - bh + 10, 5, bh - 20, COL.gold);
      text("HOW TO PAY", M + 20, y - 20, { bold: true, size: 9.5, color: hex("#b45f06") });
      right("Use " + (doc.doc_number || "the invoice number") + " as your payment reference", W - M - 16, y - 20, { size: 8.3, color: COL.mute });
      rowsP.forEach((r, i) => {
        const col = two ? Math.floor(i / perCol) : 0, row = i - col * perCol, px = M + 20 + col * colWp, py = y - 42 - row * 17;
        if (r.label) {
          text(r.label + ":", px, py, { size: 9, color: COL.mute });
          const lw = F.widthOfTextAtSize(clean(r.label) + ":", 9) + 6;
          text(r.value, px + lw, py - 0.5, { bold: true, size: 11.5, color: COL.band, maxWidth: colWp - lw - 6 });
        } else text(r.value, px, py - 0.5, { bold: true, size: 11.5, color: COL.band });
      });
      y -= bh + 14;
    }

    /* ---------- key facts ---------- */
    const SH = 42;
    rrect(M, y - SH, CW, SH, 8, COL.soft, COL.border); rect(M + 0.4, y - SH + 9, 4.5, SH - 18, COL.accent);
    const durationText = (String(doc.terms || "").trim().length <= 40 && String(doc.terms || "").trim()) || "To be confirmed";
    const facts = isInv
      ? [["INVOICE NO.", doc.doc_number || "(on save)"], ["ISSUE DATE", dateText(doc.issue_date)]]
      : [["OUTLINE NO.", doc.doc_number || "(on save)"], ["ESTIMATED DURATION", durationText]];
    if (isInv && doc.due_date) facts.push(["DUE DATE", dateText(doc.due_date)]);
    facts.push(["TOTAL COST", money(t.total, cur)]);
    const fw = (CW - 20) / facts.length;
    facts.forEach(([k, v], i) => {
      const fx = M + 20 + i * fw, last = i === facts.length - 1;
      text(k, fx, y - 18, { bold: true, size: 7.2, color: COL.mute });
      text(v, fx, y - 35, { bold: true, size: last ? 11 : 10, color: last ? COL.accent : COL.ink });
    });
    y -= SH + 14;

    /* ---------- client + project cards ---------- */
    {
      const hasProj = !!doc.project_title, cardW = hasProj ? (CW - 12) / 2 : CW, inner = cardW - 28;
      const cl = [];
      if (doc.client_company) cl.push(doc.client_company);
      if (doc.client_address) cl.push(...wrap(doc.client_address, F, 9, inner));
      if (doc.client_phone) cl.push("Tel: " + doc.client_phone);
      if (doc.client_email) cl.push(doc.client_email);
      const pj = hasProj ? wrap(doc.project_title, B, 11, inner) : [];
      const hL = 18 + 16 + cl.length * 11.5 + 14, hR = 18 + 14 + pj.length * 13 + 12, ch = Math.max(hL, hasProj ? hR : 0, 64);
      ensure(ch + 10);
      rrect(M, y - ch, cardW, ch, 8, COL.white, COL.border);
      text(isInv ? "BILLED TO" : "PREPARED FOR", M + 14, y - 17, { bold: true, size: 7.5, color: COL.accent });
      text(doc.client_name || "", M + 14, y - 33, { bold: true, size: 11.5, maxWidth: inner });
      cl.forEach((l, i) => text(l, M + 14, y - 47 - i * 11.5, { size: 9, color: COL.mute }));
      if (hasProj) {
        const px = M + cardW + 12;
        rrect(px, y - ch, cardW, ch, 8, COL.white, COL.border);
        text("PROJECT", px + 14, y - 17, { bold: true, size: 7.5, color: COL.accent });
        pj.forEach((l, i) => text(l, px + 14, y - 33 - i * 13, { bold: true, size: 11 }));
      }
      y -= ch + 18;
    }

    /* ---------- services, grouped in sections; one price per item ---------- */
    const cDesc = M + 18, cPrice = M + CW - 14, descW = CW - 18 - 140;
    function tableHead() {
      rrect(M, y - 8, CW, 24, 6, COL.band);
      text("SERVICES & DELIVERABLES", cDesc - 4, y + 0.5, { bold: true, size: 8.5, color: COL.white });
      right(`PRICE (${cur})`, cPrice, y + 0.5, { bold: true, size: 8.5, color: COL.white });
      y -= 30;
    }
    tableHead();
    const lineItems = (doc.items || []).filter((it) => (it.description || "").trim() || Number(it.unit_price));
    const amountOf = (it) => (Number(it.qty) || 0) * (Number(it.unit_price) || 0);
    const groups = [];
    lineItems.forEach((it) => {
      const name = clean(it.section || "").trim();
      let g = groups[groups.length - 1];
      if (!g || g.name !== name) { g = { name, items: [] }; groups.push(g); }
      g.items.push(it);
    });
    const named = groups.some((g) => g.name);
    if (!lineItems.length) { text("No items added.", cDesc, y - 4, { size: 9, color: COL.mute }); y -= 22; }

    groups.forEach((g, gi) => {
      if (named) {
        if (y - 70 < BOTTOM) { newPage(true); tableHead(); }
        rrect(M, y - 8, CW, 24, 5, COL.soft); rect(M, y - 8, 3.5, 24, COL.accent);
        text(`${gi + 1}.  ${g.name || "Other"}`, cDesc - 4, y + 0.5, { bold: true, size: 10.5, color: COL.band });
        if (g.items.length > 1) right(num(g.items.reduce((s, it) => s + amountOf(it), 0)), cPrice, y + 0.5, { bold: true, size: 10, color: COL.accent });
        y -= 28;
      }
      g.items.forEach((it, ii) => {
        const title = wrap(it.description || "", B, 9.5, descW), det = it.details ? wrap(it.details, F, 8.5, descW) : [];
        const qty = Number(it.qty) || 0, qnote = qty !== 1 ? `${qtyText(qty)} x ${num(it.unit_price || 0)}` : "";
        const h = title.length * 12 + det.length * 10.5 + 12;
        if (y - h < BOTTOM) { newPage(true); tableHead(); }
        const top = y;
        page.drawCircle({ x: M + (named ? 10 : 7), y: top + 3, size: 1.9, color: COL.accent });
        title.forEach((l) => { text(l, cDesc, y, { bold: true, size: 9.5 }); y -= 12; });
        det.forEach((l) => { text(l, cDesc, y + 1, { size: 8.5, color: COL.mute }); y -= 10.5; });
        right(num(amountOf(it)), cPrice, top, { size: 10, bold: true });
        if (qnote) right(qnote, cPrice, top - 11, { size: 7.5, color: COL.mute });
        y -= 3; hline(y, COL.line); y -= 10;
      });
      y -= named ? 6 : 0;
    });

    /* ---------- totals (right) with payment details / notes beside them (left) ---------- */
    const rows = [["Subtotal", money(t.subtotal, cur)]];
    if (t.discount > 0) rows.push([doc.discount_type === "percent" ? `Discount (${Number(doc.discount_value)}%)` : "Discount", "- " + money(t.discount, cur)]);
    const LW = CW - 270, LIN = LW - 28;
    // left card: how to pay (invoice, while something is still owed) or the notes (price outline)
    let leftTitle = "", leftBody = "", notesUsed = false, termsUsed = false;
    if (!isInv && String(doc.notes || "").trim()) { leftTitle = "NOTES"; leftBody = doc.notes; notesUsed = true; }
    else if (isInv && String(doc.terms || "").trim()) { leftTitle = "TERMS & CONDITIONS"; leftBody = doc.terms; termsUsed = true; }
    let leftLines = leftBody ? wrap(leftBody, F, 9, LIN) : [];
    let leftH = leftLines.length ? 18 + 16 + leftLines.length * 11.5 + 8 : 0;
    if (leftH > 230) { leftLines = []; leftH = 0; leftTitle = ""; notesUsed = false; termsUsed = false; }   // too long for a side card: print it full-width below instead
    ensure(Math.max(rows.length * 16 + (isInv ? 108 + (t.paid > 0 ? 24 : 0) : 56), leftH) + 6);
    y -= 6;
    const tx = M + CW - 250, totalsTop = y;
    rows.forEach(([k, v]) => { text(k, tx, y, { size: 9.5, color: COL.mute }); right(v, M + CW - 12, y, { size: 9.5 }); y -= 16; });
    y -= 18;
    const bar = (label, val, o = {}) => {
      rrect(tx - 12, y - 12, CW - (tx - M) + 12, 34, 7, o.bg || COL.band); rect(tx - 12, y - 4, 4.5, 18, o.stripe || COL.gold);
      text(label, tx, y + 1, { bold: true, size: o.ls || 10.5, color: o.fg || COL.white });
      right(val, M + CW - 12, y + 1, { bold: true, size: o.vs || 12.5, color: o.fg || COL.white });
      y -= 36;
    };
    bar("TOTAL COST", money(t.total, cur));
    if (isInv && t.paid > 0) { text("Amount paid", tx, y + 2, { size: 9.5, color: COL.mute }); right("- " + money(t.paid, cur), M + CW - 12, y + 2, { size: 9.5, color: COL.ok }); y -= 24; }
    if (isInv) {
      const owing = t.balance > 0;
      bar("BALANCE DUE", money(t.balance, cur), { bg: owing ? COL.soft : hex("#ecfdf5"), fg: owing ? COL.band : COL.ok, stripe: owing ? COL.accent : COL.ok, ls: 10, vs: 11.5 });
      if (t.payNow > 0) bar("PAY NOW", money(t.payNow, cur), { bg: COL.gold, fg: COL.band, stripe: COL.band, ls: 11, vs: 13.5 });
      if (doc.status === "paid" || (t.total > 0 && t.balance === 0)) page.drawText("PAID", { x: M + 30, y: totalsTop - 60, size: 52, font: B, color: COL.ok, opacity: 0.25, rotate: P.degrees(12) });
    }
    if (doc.status === "void") page.drawText("VOID", { x: M + 30, y: totalsTop - 60, size: 52, font: B, color: COL.bad, opacity: 0.25, rotate: P.degrees(12) });
    if (leftLines.length) {
      rrect(M, totalsTop + 8 - leftH, LW, leftH, 8, COL.soft, COL.border); rect(M + 0.4, totalsTop + 8 - leftH + 9, 4.5, leftH - 18, COL.accent);
      text(leftTitle, M + 16, totalsTop - 8, { bold: true, size: 7.5, color: COL.accent });
      leftLines.forEach((l, i) => text(l, M + 16, totalsTop - 24 - i * 11.5, { size: 9 }));
      y = Math.min(y, totalsTop + 8 - leftH - 8);
    }

    /* ---------- remaining notes / terms, full width ---------- */
    function block(title, body) {
      if (!body || !String(body).trim()) return;
      const lines = wrap(body, F, 8.8, CW - 16);
      ensure(8 + 15 + 11.5 + 4);
      y -= 8; rect(M, y - 3, 3, 13, COL.accent); text(title, M + 10, y, { bold: true, size: 8, color: COL.accent }); y -= 15;
      lines.forEach((l) => { ensure(14); text(l, M + 10, y, { size: 8.8, color: COL.ink }); y -= 11.5; });
      y -= 4;
    }
    if (!notesUsed) block("NOTES", doc.notes);
    if (isInv) {   // a price outline is pricing only: no payment instructions or terms
      if (!termsUsed) block("TERMS & CONDITIONS", doc.terms);
    }

    if (!isInv) {
      ensure(60);
      y -= 14;
      rrect(M, y - 44, CW, 54, 8, COL.soft, COL.border); rect(M + 0.4, y - 35, 4.5, 36, COL.gold);
      text("We look forward to working with you.", M + 18, y - 8, { bold: true, size: 12, color: COL.band });
      text("Thank you for considering " + bizName + ". We would love to bring this project to life for you.", M + 18, y - 26, { size: 9.2, color: COL.mute, maxWidth: CW - 36 });
      y -= 54;
    }

    /* ---------- footer on every page ---------- */
    const total = pages.length;
    const wa = waText(company.whatsapp);
    const footContact = [bizName, company.email, company.phone, wa && digitsOf(wa).slice(-9) !== digitsOf(company.phone).slice(-9) ? "WhatsApp " + wa : "", company.location].filter(Boolean).join("   |   ");
    pages.forEach((pg, i) => {
      pg.drawLine({ start: { x: M, y: 50 }, end: { x: W - M, y: 50 }, thickness: 0.7, color: COL.line });
      const foot = clean(settings.footer_note || "");
      if (foot) pg.drawText(foot, { x: M, y: 37, size: 8.5, font: F, color: COL.mute, maxWidth: CW - 120 });
      const pn = `Page ${i + 1} of ${total}`;
      pg.drawText(pn, { x: W - M - F.widthOfTextAtSize(pn, 8.5), y: 37, size: 8.5, font: F, color: COL.mute });
      pg.drawRectangle({ x: 0, y: 0, width: W, height: 24, color: COL.band }); pg.drawRectangle({ x: 0, y: 24, width: W * 0.62, height: 1.6, color: COL.accent }); pg.drawRectangle({ x: W * 0.62, y: 24, width: W * 0.38, height: 1.6, color: COL.gold });
      let fs = 7.5, ft = clean(footContact); while (fs > 6 && F.widthOfTextAtSize(ft, fs) > CW) fs -= 0.25;
      pg.drawText(ft, { x: M, y: 9, size: fs, font: F, color: COL.white, maxWidth: CW });
    });

    return pdf.save();
  }

  window.VDoc = { calc, build, money, num, dateText, clean };
})();
