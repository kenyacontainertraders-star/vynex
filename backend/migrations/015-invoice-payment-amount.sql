-- 015-invoice-payment-amount.sql
-- 1) Invoices can state the exact amount the client must pay now (printed top right on the PDF).
--    NULL = the admin did not enter one, so the PDF asks for 50% of the total cost.
-- 2) VAT is no longer charged: every existing document is reset to no tax and its stored total is recalculated.
-- Safe to run more than once. Requires 014-documents.sql.
--
-- Run this whole file in Supabase > SQL Editor > New query > Run.

alter table public.documents
  add column if not exists amount_to_pay numeric(14,2) check (amount_to_pay is null or amount_to_pay >= 0);

update public.documents
   set tax_rate = 0, tax_total = 0, total = greatest(subtotal - discount_total, 0)
 where tax_rate <> 0 or tax_total <> 0;

update public.document_settings set default_tax_rate = 0 where default_tax_rate <> 0;
