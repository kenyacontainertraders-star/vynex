# ADMIN GUIDE

Open `https://YOUR-SITE/admin/` and sign in with the administrator account you created.

## Dashboard
Totals for projects (published/draft), services, inquiries, pending quote requests and a recent-activity list.

## Portfolio
- **Add Project**: name, category, short + full description, cover image, screenshots (select many at once), technologies (comma separated), features (one per line), completion info, live URL, Featured, Published.
- **Published** projects appear on the public portfolio immediately; **Unpublish** hides them again.
- **Featured** projects appear on the homepage (up to 3 newest).
- Screenshots: reorder with ◀ ▶, tick **Watermark** per image, **Remove** to delete.
- The public site shows a **View Live Project** button when a live URL is set (opens in a new tab).

## Services
Add, edit, delete, publish/hide, upload an image, and reorder with ↑ ↓. Until you add services, the website shows its built-in default list.

## Testimonials
Add only real testimonials from real clients. Nothing shows until you tick **Published**.

## Inquiries and Quote Requests
View details (name, contact info, requirements), set status **pending / answered / completed**, reply by email, or delete.

## Media
Upload many images, choose a folder, copy the public URL, delete.

## Company Information
Name, tagline, description, About text, mission, vision, email, phones, WhatsApp, location, social links, optional logo. The header, footer, contact pages and About page update automatically. Empty social links are hidden in the footer.

## Settings
- Watermark on/off, opacity, size, position (with live preview).
- Change your password.

## Security notes
- Only users listed in `admin_profiles` can sign in.
- Public visitors can only read published content and submit forms.
- Keep your password private; turn off public sign-ups in Supabase.


## Contact & social icons
Admin → **Company Info → Contact & social links**. Fill in Call, WhatsApp, Email, Instagram, TikTok and X.
Each icon on the website opens exactly what you enter (phone dialler, WhatsApp chat, email app, or the profile link). An empty box hides that icon.
One-time setup for the TikTok box: run `backend/migrations/010-contact-links.sql` in Supabase → SQL Editor.

## Price outlines & invoices
Admin → **Outlines & Invoices**. Create a price outline (quotation) or an invoice for a client, download it as a branded PDF and share it.

**One-time setup:** run `backend/migrations/014-documents.sql`, then `backend/migrations/015-invoice-payment-amount.sql`, in Supabase → SQL Editor → Run. Then open **Document settings** and fill in your business name, address/tax PIN (optional), payment details (M-Pesa Paybill/Till, bank) and your standard terms. No VAT is charged: totals are the item prices less any discount. Phone, email, WhatsApp and location are taken from **Company Info**, so change them there and every new PDF follows.

**Day to day**
- **+ Price outline / + Invoice** — enter the client, add items (description and price) and an optional discount, then **Save** or **Save & download PDF**. Numbers (QUO-2026-0001, INV-2026-0001…) are assigned automatically.
- **Amount to pay now (invoices):** type the exact amount the client must pay in **Amount the client must pay now**. It is printed in a box at the top right of the invoice, next to your business name, and in the share message. Leave it empty and the invoice automatically asks for **50% of the total cost**. Edit the invoice at any time to change it; it never shows more than what is still owed.
- **Quote Requests → View → Create price outline** fills in the client and project from the website request.
- **More… → Convert to invoice** turns an accepted price outline into an invoice. **Record payment** adds money received; the invoice becomes *Partly paid* / *Paid* automatically and shows a PAID stamp on the PDF.
- **How to pay:** the payment details from Document settings (or edited on the invoice) are printed in a highlighted box at the top of every unpaid invoice, with the invoice number as the payment reference. Write one item per line, e.g. `M-Pesa Paybill: 400200`, so the label and value are laid out clearly. The box is hidden once the invoice is fully paid.
- **Download PDF** saves the document. **Share** sends the PDF file itself, not a typed message: **Share PDF…** opens your device's share sheet with the file attached (WhatsApp, email, Drive…). Where the browser cannot attach files, WhatsApp and Email download the PDF first and you attach it. **Print** (in the Share window and under **More…**) opens the print dialog.
- **Contact details on the PDFs** (location, phone numbers, WhatsApp, email and the logo) always come from **Company Info**, so update them there and every new PDF follows. Postal address and tax PIN come from **Document settings**.
- Only administrators can see these documents. Nothing is public and nothing is uploaded: the PDF is created in your browser.
