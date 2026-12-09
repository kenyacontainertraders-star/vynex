/* VYNEX/admin/documents.js — price outlines (quotations) and invoices.
   Create, edit, download as PDF and share with clients. Admin-only; data lives in public.documents (see
   backend/migrations/014-documents.sql). Business name, payment details and terms come from
   "Document settings"; phone / email / WhatsApp / location come from Company Info, so nothing is fixed in the code. */
VA.onReady(() => {
  const db = VA.db, $ = (id) => document.getElementById(id), esc = VA.esc;
  const TYPE = { quotation: "Price outline", invoice: "Invoice" };
  const STATUSES = { quotation: ["draft", "sent", "accepted", "declined"], invoice: ["draft", "unpaid", "partial", "paid", "void"] };
  const NICE = { draft: "Draft", sent: "Sent", accepted: "Accepted", declined: "Declined", unpaid: "Unpaid", partial: "Partly paid", paid: "Paid", void: "Void", overdue: "Overdue" };
  const CURRENCIES = ["KES", "USD", "EUR", "GBP", "UGX", "TZS"];
  const EAT = 3 * 3600 * 1000;
  const today = () => new Date(Date.now() + EAT).toISOString().slice(0, 10);          // today's date in Nairobi
  const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const money = (n, c) => VDoc.money(n, c);
  const DEFAULTS = { business_name: "VYNEX Web Solutions", tax_pin: "", address: "", payment_details: "", quotation_terms: "", invoice_terms: "", footer_note: "Thank you for choosing us.", default_currency: "KES", quote_valid_days: 14, invoice_due_days: 7 };

  /* ---------------------------------------------------------------- payment methods
     The admin picks ONE way to pay per invoice (Bank, M-Pesa Send Money, Paybill or Till) so only that method is printed.
     Document settings keeps the details of every method in document_settings.payment_details (stored as JSON text, so no
     database change is needed). Each invoice stores just the printed lines ("Label: value") in documents.payment_details,
     which is exactly what doc-pdf.js already prints. Old plain-text payment details keep working (shown as "Custom"). */
  const PAY = {
    bank:    { label: "Bank transfer",           fields: [["bank_name", "Bank", "Bank name"], ["bank_account_name", "Account name", "Account name"], ["bank_account_no", "Account No", "Account number"], ["bank_branch", "Branch", "Branch (optional)"]] },
    send:    { label: "M-Pesa Send Money",       fields: [["send_phone", "Send Money to", "Phone number, e.g. 07xx xxx xxx"], ["send_name", "Name", "Registered name"]] },
    paybill: { label: "M-Pesa Paybill",          fields: [["paybill_no", "Paybill No", "Paybill number"], ["paybill_account", "Account", "Account name / number"]] },
    till:    { label: "M-Pesa Till (Buy Goods)", fields: [["till_no", "Till No", "Till number"], ["till_name", "Till name", "Till name (optional)"]] }
  };
  const PAY_KEYS = Object.keys(PAY);
  function parsePay(raw) {                       // settings.payment_details -> { default, bank_name, ..., legacy }
    const s = String(raw || "").trim(); if (!s) return {};
    try { const o = JSON.parse(s); if (o && typeof o === "object" && o.v === 2) return o; } catch (e) { /* plain text from before */ }
    return { legacy: s };
  }
  function payLines(key, o) {                    // method + values -> the "Label: value" lines printed on the invoice
    const m = PAY[key]; if (!m) return "";
    return m.fields.map(([name, label]) => { const v = String(o[name] || "").trim(); return v ? `${label}: ${v}` : ""; }).filter(Boolean).join("\n");
  }
  function defaultPayText() {                    // what a NEW invoice starts with: the default method from Document settings
    const p = parsePay(settings.payment_details);
    if (p.legacy) return p.legacy;
    const first = PAY_KEYS.find((k) => payLines(k, p));
    const key = PAY[p.default] && payLines(p.default, p) ? p.default : first;
    return key ? payLines(key, p) : "";
  }
  const hasPayDetails = () => !!defaultPayText();
  function packPay(d) {                          // Document settings form -> text stored in document_settings.payment_details
    const o = { v: 2, default: (PAY_KEYS.find((k) => PAY[k].label === d.pay_default)) || "paybill" };
    PAY_KEYS.forEach((k) => PAY[k].fields.forEach(([name]) => { if (String(d[name] || "").trim()) o[name] = String(d[name]).trim(); }));
    if (PAY_KEYS.some((k) => payLines(k, o))) return JSON.stringify(o);
    return String(d.pay_legacy || "").trim() || null;      // nothing filled in: keep the old plain text, if there was any
  }

  let docs = [], settings = { ...DEFAULTS }, company = {}, logoBytes = null, logoSrc = "", tableMissing = false;

  /* ---------------------------------------------------------------- loading */
  async function loadSettings() {
    const [s, c] = await Promise.all([
      db.from("document_settings").select("*").eq("id", 1).maybeSingle(),
      db.from("company_settings").select("*").limit(1).maybeSingle()
    ]);
    settings = { ...DEFAULTS, ...(s.data || {}) };
    company = c.data || {};
    // logo: the one uploaded in Company Information, otherwise the default images/logo.png (the PDF also works without a logo)
    const src = String(company.logo_url || "").trim() || "images/logo.png";
    if (src !== logoSrc || !logoBytes) {
      logoBytes = null; logoSrc = src;
      for (const u of src === "images/logo.png" ? [src] : [src, "images/logo.png"]) {
        try { const r = await fetch(u); if (r.ok) { logoBytes = new Uint8Array(await r.arrayBuffer()); break; } } catch (e) { /* try the next one */ }
      }
    }
  }
  async function load() {
    const { data, error } = await db.from("documents").select("*").order("created_at", { ascending: false });
    if (error) {
      tableMissing = true;
      $("rows").innerHTML = `<tr><td colspan="6" class="empty">Could not load: ${esc(error.message)}<br><small>Run backend/migrations/014-documents.sql in the Supabase SQL Editor first.</small></td></tr>`;
      return;
    }
    tableMissing = false; docs = data; render();
  }
  async function reloadAll() { await Promise.all([loadSettings(), load()]); render(); }

  /* ---------------------------------------------------------------- status helpers */
  const isOverdue = (d) => d.doc_type === "invoice" && ["unpaid", "partial"].includes(d.status) && d.due_date && d.due_date < today() && VDoc.calc(d).balance > 0;
  function badge(d) {
    const k = isOverdue(d) ? "overdue" : d.status;
    const cls = { accepted: "ok", paid: "ok", unpaid: "warn", partial: "warn", overdue: "bad", declined: "bad", void: "bad", sent: "info", draft: "muted" }[k] || "muted";
    return `<span class="badge ${cls}">${esc(NICE[k] || k)}</span>`;
  }
  const deriveInvoiceStatus = (d) => {
    if (d.doc_type !== "invoice" || !["unpaid", "partial", "paid"].includes(d.status)) return d.status;
    const t = VDoc.calc(d);
    return t.total > 0 && t.paid >= t.total ? "paid" : t.paid > 0 ? "partial" : "unpaid";
  };

  /* ---------------------------------------------------------------- list */
  function render() {
    const q = $("q").value.trim().toLowerCase(), ft = $("ft").value, fs = $("fs").value;
    const rows = docs.filter((d) => {
      const hay = [d.doc_number, d.client_name, d.client_company, d.project_title, d.client_phone, d.client_email].join(" ").toLowerCase();
      const st = isOverdue(d) ? "overdue" : d.status;
      return (!q || hay.includes(q)) && (!ft || d.doc_type === ft) && (!fs || st === fs);
    });

    const qs = docs.filter((d) => d.doc_type === "quotation"), is = docs.filter((d) => d.doc_type === "invoice" && d.status !== "void" && d.status !== "draft");
    $("sQ").textContent = qs.length; $("sQOpen").textContent = qs.filter((d) => d.status === "sent").length;
    $("sI").textContent = docs.filter((d) => d.doc_type === "invoice").length;
    $("sUnpaid").textContent = is.filter((d) => VDoc.calc(d).balance > 0).length;
    const cur = settings.default_currency || "KES";
    $("sOwed").textContent = money(is.reduce((t, d) => t + VDoc.calc(d).balance, 0), cur);
    $("sRecv").textContent = money(is.reduce((t, d) => t + Math.min(VDoc.calc(d).paid, VDoc.calc(d).total), 0), cur);

    const al = $("setupAlert"), warn = [];
    if (!tableMissing && !hasPayDetails()) warn.push("Add your Bank / M-Pesa (Send Money, Paybill or Till) payment details in <b>Document settings</b> so you can pick one on every invoice.");
    const od = docs.filter(isOverdue);
    if (od.length) warn.push(`<b>${od.length} overdue invoice${od.length === 1 ? "" : "s"}</b>: ${od.map((d) => esc(d.doc_number + " (" + d.client_name + ")")).join(", ")}.`);
    al.hidden = !warn.length; al.innerHTML = warn.join("<br>");

    $("rows").innerHTML = rows.length ? rows.map((d) => {
      const i = docs.indexOf(d), t = VDoc.calc(d), inv = d.doc_type === "invoice";
      return `<tr>
        <td class="left-cell"><b>${esc(d.doc_number || "")}</b><small>${TYPE[d.doc_type]}</small></td>
        <td><b>${esc(d.client_name)}</b>${d.client_company ? `<small>${esc(d.client_company)}</small>` : ""}${d.project_title ? `<small>${esc(d.project_title)}</small>` : ""}</td>
        <td>${esc(VDoc.dateText(d.issue_date))}<small>${d.due_date ? (inv ? "Due " : "Valid until ") + esc(VDoc.dateText(d.due_date)) : ""}</small></td>
        <td>${esc(money(t.total, d.currency))}${inv && t.paid > 0 ? `<small class="${t.balance ? "money-bad" : ""}">${t.balance ? "Balance " + esc(money(t.balance, d.currency)) : "Fully paid"}</small>` : ""}</td>
        <td>${badge(d)}</td>
        <td><div class="btn-row">
          <button class="btn btn-primary btn-sm" data-act="pdf" data-i="${i}">Download PDF</button>
          <button class="btn btn-wa btn-sm" data-act="share" data-i="${i}">Share</button>
          <button class="btn btn-ghost btn-sm" data-act="edit" data-i="${i}">Edit</button>
          <select class="more" data-act="more" data-i="${i}" aria-label="More actions">
            <option value="">More…</option><option value="preview">Preview PDF</option><option value="print">Print</option><option value="dup">Duplicate</option>
            ${inv ? '<option value="pay">Record payment</option>' : '<option value="toinv">Convert to invoice</option>'}
            ${STATUSES[d.doc_type].filter((s) => s !== d.status).map((s) => `<option value="st:${s}">Mark as ${NICE[s].toLowerCase()}</option>`).join("")}
            <option value="del">Delete</option>
          </select>
        </div></td></tr>`;
    }).join("") : `<tr><td colspan="6" class="empty">${docs.length ? "Nothing matches your search." : "No documents yet. Click “+ Price outline” or “+ Invoice” to create your first one."}</td></tr>`;
  }
  ["q", "ft", "fs"].forEach((id) => $(id).addEventListener("input", render));

  /* ---------------------------------------------------------------- PDF + sharing helpers */
  const fileName = (d) => (d.doc_number + " " + (d.client_name || "")).replace(/[^A-Za-z0-9 _-]+/g, "").trim().replace(/\s+/g, " ") + ".pdf";
  async function pdfBlob(d) { const bytes = await VDoc.build(d, settings, company, logoBytes); return new Blob([bytes], { type: "application/pdf" }); }
  function saveBlob(blob, name) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  async function download(d) {
    try { saveBlob(await pdfBlob(d), fileName(d)); VA.toast("PDF downloaded: " + fileName(d)); } catch (e) { console.error(e); VA.toast("Could not create the PDF: " + (e.message || e), "err"); }
  }
  async function preview(d) {
    const w = window.open("", "_blank");
    try { const url = URL.createObjectURL(await pdfBlob(d)); if (w) w.location = url; else saveBlob(await pdfBlob(d), fileName(d)); }
    catch (e) { if (w) w.close(); VA.toast("Could not create the PDF: " + (e.message || e), "err"); }
  }
  const digits = (p) => { let d = String(p || "").replace(/\D/g, ""); if (d.startsWith("00")) d = d.slice(2); else if (d.startsWith("0")) d = "254" + d.slice(1); else if (/^[17]\d{8}$/.test(d)) d = "254" + d; return d; };
  const subjectFor = (d) => `${TYPE[d.doc_type]} ${d.doc_number}${d.project_title ? " - " + d.project_title : ""} | ${settings.business_name || company.name || ""}`;

  // print: opens the browser's print dialog for the PDF (falls back to a new tab if the browser cannot print it in place)
  async function printDoc(d, blob) {
    try {
      blob = blob || await pdfBlob(d);
      const url = URL.createObjectURL(blob), f = document.createElement("iframe");
      f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
      f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.open(url, "_blank"); } };
      f.src = url; document.body.appendChild(f);
      setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 180000);
    } catch (e) { console.error(e); VA.toast("Could not print: " + (e.message || e), "err"); }
  }

  // Share sends the PDF file itself (no typed message). On phones and most modern browsers "Share PDF" opens the share sheet with
  // the file attached; on browsers that cannot share files, WhatsApp / Email download the PDF first so you can attach it.
  async function openShare(d) {
    const m = VA.modal(`Share ${TYPE[d.doc_type].toLowerCase()} ${d.doc_number}`, `
      <div class="doc-grid">
        <div class="field"><label for="shPhone">Client WhatsApp / phone</label><input id="shPhone" type="tel" value="${esc(d.client_phone || "")}" placeholder="07XX XXX XXX"></div>
        <div class="field"><label for="shEmail">Client email</label><input id="shEmail" type="email" value="${esc(d.client_email || "")}" placeholder="client@email.com"></div>
      </div>
      ${d.status === "draft" ? `<label class="check" style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="shMark" checked> Mark as ${d.doc_type === "invoice" ? "unpaid (issued)" : "sent"} after sharing</label>` : ""}
      <div class="share-grid">
        <button class="btn btn-primary" id="shNative" disabled hidden>Share PDF…</button>
        <button class="btn btn-wa" id="shWa" disabled>WhatsApp</button>
        <button class="btn btn-ghost" id="shGm" disabled>Email (Gmail)</button>
        <button class="btn btn-ghost" id="shMail" disabled>Email app</button>
        <button class="btn btn-ghost" id="shPrint" disabled>Print</button>
        <button class="btn btn-ghost" id="shDl" disabled>Download PDF</button>
        <button class="btn btn-ghost" id="shView" disabled>Preview PDF</button>
      </div>
      <p class="hint" id="shHint">Preparing the PDF…</p>
      <div class="modal-actions"><button class="btn btn-ghost" id="shClose">Close</button></div>`);
    m.body.closest(".modal").classList.add("doc-modal");
    const g = (id) => m.body.querySelector("#" + id);
    g("shClose").onclick = m.close;
    let blob = null;
    const markSent = async () => {
      const cb = g("shMark"); if (!cb || !cb.checked || d.status !== "draft") return;
      const next = d.doc_type === "invoice" ? "unpaid" : "sent";
      const { error } = await db.from("documents").update({ status: next }).eq("id", d.id);
      if (!error) { d.status = next; render(); const c = g("shMark"); if (c) c.closest("label").remove(); }
    };
    try { blob = await pdfBlob(d); } catch (e) { g("shHint").textContent = "Could not create the PDF: " + (e.message || e); return; }
    m.body.querySelectorAll("button[disabled]").forEach((b) => (b.disabled = false));
    const file = new File([blob], fileName(d), { type: "application/pdf" });
    const canFile = !!(navigator.canShare && navigator.share && navigator.canShare({ files: [file] }));
    g("shNative").hidden = !canFile;
    g("shHint").textContent = canFile
      ? "“Share PDF…” sends the PDF file itself — pick WhatsApp, Email or any app and it is attached automatically."
      : "This browser cannot attach files by itself: WhatsApp and Email download the PDF first — then attach the downloaded file.";

    g("shNative").onclick = async () => {
      try { await navigator.share({ files: [file], title: subjectFor(d) }); await markSent(); } catch (e) { if (e && e.name !== "AbortError") VA.toast("Sharing failed: " + (e.message || e), "err"); }
    };
    g("shDl").onclick = () => { saveBlob(blob, fileName(d)); VA.toast("PDF downloaded"); };
    g("shView").onclick = () => { const w = window.open(URL.createObjectURL(blob), "_blank"); if (!w) saveBlob(blob, fileName(d)); };
    g("shPrint").onclick = () => printDoc(d, blob);
    g("shWa").onclick = async () => {
      if (canFile) return g("shNative").click();
      const n = digits(g("shPhone").value);
      saveBlob(blob, fileName(d)); VA.toast("PDF downloaded — attach it in the WhatsApp chat");
      window.open("https://wa.me/" + n, "_blank", "noopener"); await markSent();
    };
    g("shGm").onclick = async () => {
      const to = g("shEmail").value.trim();
      saveBlob(blob, fileName(d)); VA.toast("PDF downloaded — attach it to the email");
      window.open("https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(to) + "&su=" + encodeURIComponent(subjectFor(d)), "_blank", "noopener"); await markSent();
    };
    g("shMail").onclick = async () => {
      const to = g("shEmail").value.trim();
      saveBlob(blob, fileName(d)); VA.toast("PDF downloaded — attach it to the email");
      location.href = "mailto:" + encodeURIComponent(to).replace(/%40/g, "@") + "?subject=" + encodeURIComponent(subjectFor(d)); await markSent();
    };
  }

  /* ---------------------------------------------------------------- editor */
  const blankItem = (section = "") => ({ section, description: "", details: "", qty: 1, unit_price: 0 });
  const SECTION_IDEAS = ["Website Design & Development", "SEO Optimization", "Domain Integration", "Domain & Hosting", "Email & Integrations", "Branding & Graphics", "Maintenance & Support", "Training"];
  const SERVICE_IDEAS = ["Custom website design", "On-page SEO setup", "Google Business Profile setup", "Domain registration", "Domain integration & DNS setup", "Web hosting (1 year)", "Business email setup", "WhatsApp chat integration", "M-Pesa payment integration", "Monthly maintenance"];
  // older documents used quantity x unit price: fold that into one price so the totals stay exactly the same
  const flatten = (items) => (items || []).map((it) => { const q = Number(it.qty); const k = isNaN(q) ? 1 : q; return { ...it, section: it.section || "", qty: 1, unit_price: Math.round(k * (Number(it.unit_price) || 0) * 100) / 100 }; });
  function groupItems(items) {
    const out = [];
    items.forEach((it) => { const name = String(it.section || "").trim(); let g = out[out.length - 1]; if (!g || g.name !== name) { g = { name, items: [] }; out.push(g); } g.items.push(it); });
    return out.length ? out : [{ name: "", items: [blankItem()] }];
  }
  function newDoc(type, prefill = {}) {
    const t = today(), inv = type === "invoice";
    return {
      doc_type: type, status: inv ? "unpaid" : "draft", client_name: "", client_company: "", client_email: "", client_phone: "", client_address: "",
      project_title: "", issue_date: t, due_date: addDays(t, inv ? Number(settings.invoice_due_days) : Number(settings.quote_valid_days)),
      currency: settings.default_currency || "KES", items: [blankItem()], discount_type: "amount", discount_value: 0,
      tax_label: "VAT", tax_rate: 0, amount_paid: 0, amount_to_pay: null,   // no VAT; amount_to_pay empty = 50% of the total
      notes: "", terms: inv ? (settings.invoice_terms || "") : "", payment_details: defaultPayText(), ...prefill
    };
  }

  function openEditor(existing, type, prefill) {
    const d = existing ? JSON.parse(JSON.stringify(existing)) : newDoc(type, prefill);
    const inv = d.doc_type === "invoice";
    d.items = Array.isArray(d.items) && d.items.length ? flatten(d.items) : [blankItem()];
    const clients = [...new Map(docs.map((x) => [x.client_name, x])).values()];
    // which payment method is this invoice using? (match its printed lines against the saved methods; anything else is "custom")
    const payVals = parsePay(settings.payment_details), payText = String(d.payment_details || "").trim();
    const payStart = !inv ? "none" : !payText ? "none" : PAY_KEYS.find((k) => payLines(k, payVals) === payText) || "custom";
    const m = VA.modal(existing ? `Edit ${TYPE[d.doc_type].toLowerCase()} ${d.doc_number}` : `New ${TYPE[d.doc_type].toLowerCase()}`, `
      <form id="docForm" novalidate>
        <div class="doc-grid">
          <div class="sec-title">Client</div>
          <div class="field"><label for="e_client_name">Client name *</label><input id="e_client_name" type="text" list="clientList" value="${esc(d.client_name)}" autocomplete="off"></div>
          <div class="field"><label for="e_client_company">Business / company</label><input id="e_client_company" type="text" value="${esc(d.client_company || "")}"></div>
          <div class="field"><label for="e_client_phone">Phone / WhatsApp</label><input id="e_client_phone" type="tel" value="${esc(d.client_phone || "")}"></div>
          <div class="field"><label for="e_client_email">Email</label><input id="e_client_email" type="email" value="${esc(d.client_email || "")}"></div>
          <div class="field full"><label for="e_client_address">Address</label><input id="e_client_address" type="text" value="${esc(d.client_address || "")}"></div>
          <datalist id="clientList">${clients.map((c) => `<option value="${esc(c.client_name)}"></option>`).join("")}</datalist>

          <div class="sec-title">Details</div>
          <div class="field full"><label for="e_project_title">Project / description</label><input id="e_project_title" type="text" value="${esc(d.project_title || "")}" placeholder="e.g. Business website with M-Pesa payments"></div>
          ${inv ? `<div class="field"><label for="e_issue_date">Issue date</label><input id="e_issue_date" type="date" value="${esc(d.issue_date || "")}"></div>
          <div class="field"><label for="e_due_date">Due date</label><input id="e_due_date" type="date" value="${esc(d.due_date || "")}"></div>`
          : `<div class="field full"><label for="e_duration">Estimated duration</label><input id="e_duration" type="text" maxlength="40" value="${esc(d.terms && d.terms.length <= 40 ? d.terms : "")}" placeholder="e.g. 3 - 4 weeks"><small>Shown at the top of the outline instead of dates.</small></div>`}
          <div class="field"><label for="e_currency">Currency</label><select id="e_currency">${CURRENCIES.map((c) => `<option ${c === d.currency ? "selected" : ""}>${c}</option>`).join("")}</select></div>
          <div class="field"><label for="e_status">Status</label><select id="e_status">${STATUSES[d.doc_type].map((s) => `<option value="${s}" ${s === d.status ? "selected" : ""}>${NICE[s]}</option>`).join("")}</select></div>

          <div class="sec-title">Services &amp; prices</div>
          <p class="hint" style="grid-column:1/-1;margin:-4px 0 0">Group the work into sections (e.g. SEO Optimization, Domain Integration), then give every item its price. The total cost is worked out at the bottom.</p>
          <div class="items-edit">
            <div id="itemsBox"></div>
            <div><button type="button" class="btn btn-primary btn-sm" id="addSection">+ Add section</button></div>
          </div>
          <datalist id="secList">${SECTION_IDEAS.map((x) => `<option value="${esc(x)}"></option>`).join("")}</datalist>
          <datalist id="svcList">${SERVICE_IDEAS.map((x) => `<option value="${esc(x)}"></option>`).join("")}</datalist>

          <div class="field"><label for="e_discount_type">Discount</label>
            <div class="mini-row"><select id="e_discount_type"><option value="amount" ${d.discount_type === "amount" ? "selected" : ""}>Amount</option><option value="percent" ${d.discount_type === "percent" ? "selected" : ""}>Percent (%)</option></select>
            <input id="e_discount_value" type="number" min="0" step="0.01" value="${Number(d.discount_value) || 0}"></div></div>
          ${inv ? `<div class="field"><label for="e_amount_paid">Amount already paid</label><input id="e_amount_paid" type="number" min="0" step="0.01" value="${Number(d.amount_paid) || 0}"></div>
          <div class="field"><label for="e_amount_to_pay">Amount the client must pay now</label><input id="e_amount_to_pay" type="number" min="0" step="0.01" value="${Number(d.amount_to_pay) > 0 ? Number(d.amount_to_pay) : ""}" placeholder="Auto: 50% of the total"><small>Printed top right on the invoice. Leave empty to ask for 50% of the total cost.</small></div>` : ""}
          <div class="totals-box" id="totals"></div>

          <div class="sec-title">${inv ? "Notes &amp; terms" : "Notes"}</div>
          <div class="field full"><label for="e_notes">Notes to the client (optional)</label><textarea id="e_notes">${esc(d.notes || "")}</textarea></div>
          ${inv ? `<div class="field full"><label for="e_pay_method">How the client pays</label>
            <select id="e_pay_method">${PAY_KEYS.map((k) => `<option value="${k}" ${k === payStart ? "selected" : ""}>${esc(PAY[k].label)}</option>`).join("")}<option value="custom" ${payStart === "custom" ? "selected" : ""}>Custom (type your own)</option><option value="none" ${payStart === "none" ? "selected" : ""}>Don't show payment details</option></select>
            <small>Only the method you pick is printed on the invoice, which saves space.</small></div>
          ${PAY_KEYS.map((k) => `<div class="pay-box" data-pay="${k}" style="grid-column:1/-1;display:${payStart === k ? "grid" : "none"}">${PAY[k].fields.map(([name, , ph]) => `<div class="field"><label for="e_${name}">${esc(ph.replace(/,.*$/, ""))}</label><input id="e_${name}" type="text" value="${esc(payVals[name] || "")}" placeholder="${esc(ph)}"></div>`).join("")}</div>`).join("")}
          <div class="field full pay-box" data-pay="custom" style="display:${payStart === "custom" ? "block" : "none"}"><label for="e_payment_details">Payment details (one line each, e.g. Paybill No: 123456)</label><textarea id="e_payment_details">${esc(payStart === "custom" ? d.payment_details || "" : "")}</textarea></div>
          <div class="field full"><label for="e_terms">Terms &amp; conditions</label><textarea id="e_terms" style="min-height:110px">${esc(d.terms || "")}</textarea></div>` : ""}
        </div>
        <p class="status" id="docStatus"></p>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="docCancel">Cancel</button>
          <button type="submit" class="btn btn-ghost" id="docSave">Save</button>
          <button type="button" class="btn btn-primary" id="docSaveDl">Save &amp; download PDF</button>
        </div>
      </form>`);
    m.body.closest(".modal").classList.add("doc-modal");
    const g = (id) => m.body.querySelector("#" + id), val = (id) => (g("e_" + id) ? g("e_" + id).value : "");
    const box = g("itemsBox");

    const itemHtml = (it) => `<div class="item-row">
      <div class="it-desc"><input class="it-d" type="text" list="svcList" placeholder="Item / service, e.g. On-page SEO setup" value="${esc(it.description || "")}"><textarea class="it-x" placeholder="Details (optional) — shown in smaller text under the item">${esc(it.details || "")}</textarea></div>
      <input class="it-p" type="number" min="0" step="0.01" value="${Number(it.unit_price) || 0}" aria-label="Price">
      <button type="button" class="it-del" aria-label="Remove item">✕</button></div>`;
    const secHtml = (gr) => `<div class="sec-block">
      <div class="sec-head"><input class="sec-name" type="text" list="secList" placeholder="Section name, e.g. SEO Optimization" value="${esc(gr.name)}" aria-label="Section name"><span class="sec-sub">0.00</span><button type="button" class="sec-del" aria-label="Remove section">Remove section</button></div>
      <div class="item-head"><span>Item</span><span>Price</span><span></span></div>
      <div class="sec-items">${gr.items.map(itemHtml).join("")}</div>
      <button type="button" class="btn btn-ghost btn-sm sec-add">+ Add item</button></div>`;
    box.innerHTML = groupItems(d.items).map(secHtml).join("");

    function readItems() {
      const out = [];
      box.querySelectorAll(".sec-block").forEach((sb) => {
        const section = sb.querySelector(".sec-name").value.trim();
        sb.querySelectorAll(".item-row").forEach((r) => out.push({ section, description: r.querySelector(".it-d").value.trim(), details: r.querySelector(".it-x").value.trim(), qty: 1, unit_price: Number(r.querySelector(".it-p").value) || 0 }));
      });
      return out;
    }
    function readPay() {                         // the lines of the ONE chosen method
      const k = val("pay_method");
      if (!inv || k === "none" || !k) return "";
      if (k === "custom") return val("payment_details").trim();
      const o = {}; PAY[k].fields.forEach(([name]) => { o[name] = val(name); });
      return payLines(k, o);
    }
    if (inv) g("e_pay_method").addEventListener("change", () => {      // show only the fields of the chosen method
      const k = val("pay_method");
      m.body.querySelectorAll(".pay-box").forEach((b) => { b.style.display = b.dataset.pay === k ? (b.tagName === "DIV" && b.classList.contains("full") ? "block" : "grid") : "none"; });
    });
    function read() {
      return {
        ...d, client_name: val("client_name").trim(), client_company: val("client_company").trim(), client_phone: val("client_phone").trim(), client_email: val("client_email").trim(),
        client_address: val("client_address").trim(), project_title: val("project_title").trim(), issue_date: val("issue_date") || today(), due_date: inv ? (val("due_date") || null) : null,
        currency: val("currency"), status: val("status"), items: readItems(), discount_type: val("discount_type"), discount_value: Number(val("discount_value")) || 0,
        tax_label: "VAT", tax_rate: 0, amount_paid: inv ? Number(val("amount_paid")) || 0 : 0,
        amount_to_pay: inv && val("amount_to_pay") !== "" && Number(val("amount_to_pay")) > 0 ? Math.round(Number(val("amount_to_pay")) * 100) / 100 : null,
        notes: val("notes").trim(), payment_details: readPay(), terms: inv ? val("terms").trim() : val("duration").trim()   // for price outlines the "terms" column holds the estimated duration
      };
    }
    function refresh(derive = true) {
      const cur = val("currency");
      box.querySelectorAll(".sec-block").forEach((sb) => { let sub = 0; sb.querySelectorAll(".it-p").forEach((i) => { sub += Number(i.value) || 0; }); sb.querySelector(".sec-sub").textContent = VDoc.num(sub); });
      const cur_d = read(), t = VDoc.calc(cur_d);
      g("totals").innerHTML = `<div><span>Subtotal</span><span>${esc(money(t.subtotal, cur))}</span></div>` +
        (t.discount ? `<div><span>Discount</span><span>- ${esc(money(t.discount, cur))}</span></div>` : "") +
        `<div class="grand"><span>Total cost</span><span>${esc(money(t.total, cur))}</span></div>` +
        (inv ? `<div><span>Paid</span><span>${esc(money(t.paid, cur))}</span></div><div><span>Balance due</span><span>${esc(money(t.balance, cur))}</span></div><div class="due"><span>Amount to pay now${t.payCustom ? "" : " (50%)"}</span><span>${esc(money(t.payNow, cur))}</span></div>` : "");
      if (inv && g("e_amount_to_pay")) g("e_amount_to_pay").placeholder = "Auto: " + VDoc.num(t.total * 0.5);
      // keep an unpaid / partial / paid invoice status in step with what has been paid
      if (derive && inv && ["unpaid", "partial", "paid"].includes(val("status"))) g("e_status").value = deriveInvoiceStatus(cur_d);
    }
    m.body.addEventListener("input", () => refresh());
    m.body.addEventListener("change", (e) => {
      if (inv && e.target.id === "e_status") {                  // choosing "Paid" means the whole invoice has been paid
        if (val("status") === "paid") g("e_amount_paid").value = VDoc.calc(read()).total;
        return refresh(false);
      }
      refresh();
    });
    g("addSection").onclick = () => { box.insertAdjacentHTML("beforeend", secHtml({ name: "", items: [blankItem()] })); refresh(); box.lastElementChild.querySelector(".sec-name").focus(); };
    box.addEventListener("click", (e) => {
      const sb = e.target.closest(".sec-block"); if (!sb) return;
      const list = sb.querySelector(".sec-items");
      if (e.target.closest(".sec-add")) { list.insertAdjacentHTML("beforeend", itemHtml(blankItem())); refresh(); list.lastElementChild.querySelector(".it-d").focus(); return; }
      if (e.target.closest(".sec-del")) {
        if (box.children.length > 1) sb.remove(); else { sb.querySelector(".sec-name").value = ""; list.innerHTML = itemHtml(blankItem()); }
        refresh(); return;
      }
      if (e.target.closest(".it-del")) {
        const row = e.target.closest(".item-row");
        if (list.children.length > 1) row.remove(); else { row.querySelector(".it-d").value = ""; row.querySelector(".it-x").value = ""; row.querySelector(".it-p").value = 0; }
        refresh();
      }
    });
    // picking an existing client fills the other client fields
    g("e_client_name").addEventListener("change", () => {
      const c = clients.find((x) => x.client_name.toLowerCase() === val("client_name").trim().toLowerCase()); if (!c) return;
      [["client_company"], ["client_phone"], ["client_email"], ["client_address"]].forEach(([k]) => { if (!val(k) && c[k]) g("e_" + k).value = c[k]; });
    });
    g("docCancel").onclick = m.close;
    refresh();

    async function save(andDownload) {
      const st = g("docStatus"); st.className = "status"; st.textContent = "";
      const row = read();
      if (row.client_name.length < 2) { st.className = "status err"; st.textContent = "Please enter the client's name."; return; }
      row.items = row.items.filter((it) => it.description || it.unit_price);
      if (!row.items.length) { st.className = "status err"; st.textContent = "Add at least one item with a description."; return; }
      if (row.items.some((it) => !it.description)) { st.className = "status err"; st.textContent = "Every item needs a description."; return; }
      if (inv && row.amount_to_pay != null && row.amount_to_pay > VDoc.calc({ ...row, amount_paid: 0 }).total) { st.className = "status err"; st.textContent = "The amount to pay now cannot be more than the total cost."; return; }
      row.status = deriveInvoiceStatus(row);
      const t = VDoc.calc(row);
      const payload = {
        doc_type: row.doc_type, status: row.status, client_name: row.client_name, client_company: row.client_company || null, client_email: row.client_email || null,
        client_phone: row.client_phone || null, client_address: row.client_address || null, project_title: row.project_title || null, issue_date: row.issue_date, due_date: row.due_date,
        currency: row.currency, items: row.items, discount_type: row.discount_type, discount_value: row.discount_value, tax_label: "VAT", tax_rate: 0,
        subtotal: t.subtotal, discount_total: t.discount, tax_total: 0, total: t.total, amount_paid: row.amount_paid, amount_to_pay: inv ? row.amount_to_pay : null,
        notes: row.notes || null, terms: row.terms || null, payment_details: row.payment_details || null
      };
      if (!existing) { if (d.related_quote_id) payload.related_quote_id = d.related_quote_id; if (d.quote_request_id) payload.quote_request_id = d.quote_request_id; }
      const btns = m.body.querySelectorAll(".modal-actions button"); btns.forEach((b) => (b.disabled = true)); st.textContent = "Saving…";
      const res = existing ? await db.from("documents").update(payload).eq("id", existing.id).select().single() : await db.from("documents").insert(payload).select().single();
      if (res.error) {
        btns.forEach((b) => (b.disabled = false)); st.className = "status err";
        st.textContent = /permission denied|row-level security|42501/i.test(res.error.message) ? "Access denied by the database. Run backend/migrations/014-documents.sql in the Supabase SQL Editor, then sign out and in again."
          : /amount_to_pay/i.test(res.error.message) ? "The database needs one more step: run backend/migrations/015-invoice-payment-amount.sql in the Supabase SQL Editor, then try again." : res.error.message;
        return;
      }
      m.close(); VA.toast(`${TYPE[row.doc_type]} ${res.data.doc_number} saved`);
      await load();
      if (andDownload) await download(res.data);
    }
    g("docForm").addEventListener("submit", (e) => { e.preventDefault(); save(false); });
    g("docSaveDl").onclick = () => save(true);
  }

  /* ---------------------------------------------------------------- row actions */
  async function convertToInvoice(q) {
    const t = today();
    const payload = {
      doc_type: "invoice", status: "unpaid", client_name: q.client_name, client_company: q.client_company, client_email: q.client_email, client_phone: q.client_phone, client_address: q.client_address,
      project_title: q.project_title, issue_date: t, due_date: addDays(t, Number(settings.invoice_due_days) || 7), currency: q.currency, items: q.items, discount_type: q.discount_type,
      discount_value: q.discount_value, tax_label: "VAT", tax_rate: 0, subtotal: q.subtotal, discount_total: q.discount_total, tax_total: 0, total: q.total, amount_paid: 0, amount_to_pay: null,
      notes: q.notes, terms: settings.invoice_terms || null, payment_details: defaultPayText() || q.payment_details || null, related_quote_id: q.id, quote_request_id: q.quote_request_id || null
    };
    const { data, error } = await db.from("documents").insert(payload).select().single();
    if (error) return VA.toast("Could not create the invoice: " + error.message, "err");
    if (q.status !== "accepted") await db.from("documents").update({ status: "accepted" }).eq("id", q.id);
    VA.toast(`Invoice ${data.doc_number} created from ${q.doc_number}`); await load();
    openEditor(docs.find((x) => x.id === data.id) || data);
  }
  function recordPayment(d) {
    const t = VDoc.calc(d);
    const m = VA.modal("Record a payment — " + d.doc_number, `
      <div class="detail-row"><b>Total</b><span>${esc(money(t.total, d.currency))}</span></div>
      <div class="detail-row"><b>Paid so far</b><span>${esc(money(t.paid, d.currency))}</span></div>
      <div class="detail-row"><b>Balance</b><span>${esc(money(t.balance, d.currency))}</span></div>
      <div class="doc-grid" style="margin-top:14px"><div class="field full"><label for="payAmt">Amount received now (${esc(d.currency)})</label><input id="payAmt" type="number" min="0" step="0.01" value="${t.balance}"></div></div>
      <p class="status" id="payStatus"></p>
      <div class="modal-actions"><button class="btn btn-ghost" id="payCancel">Cancel</button><button class="btn btn-primary" id="paySave">Save payment</button></div>`);
    m.body.querySelector("#payCancel").onclick = m.close;
    m.body.querySelector("#paySave").onclick = async () => {
      const add = Number(m.body.querySelector("#payAmt").value);
      if (!(add > 0)) { const s = m.body.querySelector("#payStatus"); s.className = "status err"; s.textContent = "Enter an amount above 0."; return; }
      const next = { ...d, amount_paid: VDoc.calc(d).paid + add, status: ["draft", "void"].includes(d.status) ? "unpaid" : d.status };
      next.status = deriveInvoiceStatus(next);
      const { error } = await db.from("documents").update({ amount_paid: next.amount_paid, status: next.status }).eq("id", d.id);
      if (error) return VA.toast(error.message, "err");
      m.close(); VA.toast("Payment recorded"); load();
    };
  }
  $("rows").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]"); if (!b) return;
    const d = docs[Number(b.dataset.i)]; if (!d) return;
    if (b.dataset.act === "pdf") download(d); else if (b.dataset.act === "share") openShare(d); else if (b.dataset.act === "edit") openEditor(d);
  });
  $("rows").addEventListener("change", async (e) => {
    const s = e.target.closest("select[data-act=more]"); if (!s) return;
    const d = docs[Number(s.dataset.i)], v = s.value; s.value = ""; if (!d || !v) return;
    if (v === "preview") return preview(d);
    if (v === "print") return printDoc(d);
    if (v === "pay") return recordPayment(d);
    if (v === "toinv") return convertToInvoice(d);
    if (v === "dup") { const c = { ...d }; ["id", "doc_number", "created_at", "updated_at", "related_quote_id", "quote_request_id"].forEach((k) => delete c[k]); return openEditor(null, d.doc_type, { ...c, status: d.doc_type === "invoice" ? "unpaid" : "draft", issue_date: today(), amount_paid: 0, amount_to_pay: null, due_date: addDays(today(), d.doc_type === "invoice" ? Number(settings.invoice_due_days) : Number(settings.quote_valid_days)) }); }
    if (v.startsWith("st:")) {
      const next = { ...d, status: v.slice(3) };
      const patch = { status: next.status };
      if (d.doc_type === "invoice" && next.status === "paid") patch.amount_paid = VDoc.calc(d).total;   // marking paid = fully paid
      const { error } = await db.from("documents").update(patch).eq("id", d.id);
      if (error) return VA.toast(error.message, "err"); VA.toast("Status updated"); return load();
    }
    if (v === "del") {
      if (!confirm(`Delete ${TYPE[d.doc_type].toLowerCase()} ${d.doc_number} for ${d.client_name}? This cannot be undone.`)) return;
      const { error } = await db.from("documents").delete().eq("id", d.id);
      if (error) return VA.toast(error.message, "err"); VA.toast("Deleted"); load();
    }
  });

  /* ---------------------------------------------------------------- settings */
  $("setBtn").onclick = () => {
    const p = parsePay(settings.payment_details);
    const dkey = PAY[p.default] ? p.default : "paybill";
    VA.openForm({
    title: "Document settings",
    values: { ...settings, pay_default: PAY[dkey].label, pay_legacy: p.legacy || "", ...p },
    fields: [
      { type: "heading", label: "Business details on every document (phone, email, WhatsApp and location come from Company Info)" },
      { name: "business_name", label: "Business name", required: true, wide: true },
      { name: "tax_pin", label: "Tax PIN (optional)", help: "e.g. your KRA PIN. Printed in the letterhead when filled in." },
      { name: "address", label: "Address (optional)", type: "textarea", help: "Postal or physical address shown under your business name." },
      { type: "heading", label: "Money defaults (no VAT is charged on documents)" },
      { name: "default_currency", label: "Default currency", type: "select", options: CURRENCIES },
      { name: "quote_valid_days", label: "Price outline valid for (days)", type: "number" },
      { name: "invoice_due_days", label: "Invoice due after (days)", type: "number" },
      { type: "heading", label: "Payment details (on each invoice you pick ONE method, and only that one is printed)" },
      { name: "pay_default", label: "Method pre-selected on new invoices", type: "select", options: PAY_KEYS.map((k) => PAY[k].label) },
      ...PAY_KEYS.flatMap((k) => [{ type: "heading", label: PAY[k].label }, ...PAY[k].fields.map(([name, , ph]) => ({ name, label: ph }))]),
      ...(p.legacy ? [{ type: "heading", label: "Old payment text (still used until you save a method above and pick it on an invoice)" }, { name: "pay_legacy", label: "Old payment text", type: "textarea" }] : []),
      { type: "heading", label: "Default wording" },
      { name: "quotation_terms", label: "Price outline terms", type: "textarea" },
      { name: "invoice_terms", label: "Invoice terms", type: "textarea" },
      { name: "footer_note", label: "Footer message", help: "Shown at the bottom of every page." }
    ],
    onSubmit: async (d) => {
      const row = {
        id: 1, business_name: d.business_name || "VYNEX Web Solutions", tax_pin: d.tax_pin || null, address: d.address || null, payment_details: packPay(d),
        quotation_terms: d.quotation_terms || null, invoice_terms: d.invoice_terms || null, footer_note: d.footer_note || null, default_currency: d.default_currency || "KES",
        tax_label: "VAT", default_tax_rate: 0,
        quote_valid_days: Math.max(1, Math.round(Number(d.quote_valid_days) || 14)), invoice_due_days: Math.max(0, Math.round(Number(d.invoice_due_days) || 7))
      };
      const { error } = await db.from("document_settings").upsert(row);
      if (error) throw error;
      VA.toast("Settings saved"); await reloadAll();
    }
    });
  };

  $("addQ").onclick = () => openEditor(null, "quotation");
  $("addI").onclick = () => openEditor(null, "invoice");

  /* ---------------------------------------------------------------- start (+ links from quote requests) */
  (async () => {
    await reloadAll();
    const qs = new URLSearchParams(location.search), qid = qs.get("quote"), make = qs.get("new");
    if (qid) {
      const { data } = await db.from("quote_requests").select("*").eq("id", qid).maybeSingle();
      if (data) {
        const text = String(data.requirements || "").replace(/^\[(?:Project|Contact):[^\]]*\]\s*/gm, "").trim();
        const proj = (String(data.requirements || "").match(/^\[Project:\s*([^|\]]+)/m) || [])[1];
        openEditor(null, "quotation", {
          client_name: data.name || "", client_email: data.email || "", client_phone: data.phone || "", quote_request_id: data.id,
          project_title: data.service || (proj || "").trim() || "",
          items: [{ section: "Project", description: data.service || (proj || "").trim() || "Project", details: text.slice(0, 600), qty: 1, unit_price: 0 }],
          notes: [data.budget ? `Client budget: ${data.budget}` : "", data.timeline ? `Preferred timeline: ${data.timeline}` : ""].filter(Boolean).join("\n")
        });
      }
    } else if (make === "invoice" || make === "quotation") openEditor(null, make);
    if (qid || make) history.replaceState(null, "", location.pathname);
  })();
});
