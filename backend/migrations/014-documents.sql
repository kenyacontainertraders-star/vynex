-- 014-documents.sql
-- ADMIN-ONLY price outlines (quotations) and invoices that you create, download as PDF and share with clients.
-- Nothing here is readable by the public: only administrators (public.is_admin()) can see or change it.
-- Requires public.is_admin() and public.touch_updated_at() from the earlier migrations. Safe to run more than once.
--
-- Run this whole file in Supabase > SQL Editor > New query > Run.

-- 1) Your document settings (one row): business details, payment instructions, default terms, tax and numbering.
create table if not exists public.document_settings (
  id                 int primary key default 1 check (id = 1),
  business_name      text not null default 'VYNEX Web Solutions',
  tax_pin            text,                       -- e.g. your KRA PIN, printed on documents if filled in
  address            text,                       -- postal / physical address printed under the business name
  payment_details    text,                       -- M-Pesa till / paybill / bank details printed on invoices
  quotation_terms    text,
  invoice_terms      text,
  footer_note        text default 'Thank you for choosing us.',
  default_currency   text not null default 'KES',
  tax_label          text not null default 'VAT',
  default_tax_rate   numeric(5,2) not null default 0 check (default_tax_rate between 0 and 100),
  quote_valid_days   int not null default 14 check (quote_valid_days between 1 and 365),
  invoice_due_days   int not null default 7  check (invoice_due_days between 0 and 365),
  updated_at         timestamptz not null default now()
);
insert into public.document_settings (id, quotation_terms, invoice_terms)
values (1,
  E'1. This price outline is an estimate based on the information provided and is valid until the date shown.\n2. Work starts once the quotation is accepted and the agreed deposit is received.\n3. Anything outside the listed scope will be quoted separately.',
  E'1. Payment is due by the due date shown on this invoice.\n2. Please use the invoice number as your payment reference.\n3. Delivery of final files, domain or hosting access may be withheld until the invoice is paid in full.')
on conflict (id) do nothing;

-- 2) The documents themselves.
create table if not exists public.documents (
  id               uuid primary key default gen_random_uuid(),
  doc_type         text not null check (doc_type in ('quotation','invoice')),
  doc_number       text unique,                  -- filled automatically, e.g. QUO-2026-0001 / INV-2026-0001
  status           text not null default 'draft'
                     check (status in ('draft','sent','accepted','declined','unpaid','partial','paid','void')),

  client_name      text not null check (char_length(client_name) between 2 and 160),
  client_company   text,
  client_email     text,
  client_phone     text,
  client_address   text,

  project_title    text,
  issue_date       date not null default (now() at time zone 'Africa/Nairobi')::date,
  due_date         date,                         -- "valid until" for a quotation, "due" for an invoice
  currency         text not null default 'KES',

  items            jsonb not null default '[]'::jsonb,   -- [{description, details, qty, unit_price}]
  discount_type    text not null default 'amount' check (discount_type in ('amount','percent')),
  discount_value   numeric(12,2) not null default 0 check (discount_value >= 0),
  tax_label        text not null default 'VAT',
  tax_rate         numeric(5,2) not null default 0 check (tax_rate between 0 and 100),

  subtotal         numeric(14,2) not null default 0,
  discount_total   numeric(14,2) not null default 0,
  tax_total        numeric(14,2) not null default 0,
  total            numeric(14,2) not null default 0 check (total >= 0),
  amount_paid      numeric(14,2) not null default 0 check (amount_paid >= 0),

  notes            text,
  terms            text,
  payment_details  text,
  related_quote_id uuid references public.documents(id) on delete set null,
  quote_request_id uuid,                         -- the website quote request this came from (if any)

  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists documents_type_created_idx on public.documents (doc_type, created_at desc);
create index if not exists documents_client_idx on public.documents (client_name);

-- 3) Automatic numbering: QUO-<year>-0001, INV-<year>-0001 ... (never repeats, even with two admins saving at once)
create table if not exists public.document_counters (
  doc_type text not null,
  yr       int  not null,
  last_no  int  not null default 0,
  primary key (doc_type, yr)
);

create or replace function public.set_document_number()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_year   int;
  v_next   int;
  v_prefix text;
begin
  if new.doc_number is null or new.doc_number = '' then
    v_year := extract(year from new.issue_date)::int;
    -- variable names differ from the column names (yr, last_no) so Postgres never reports "column reference is ambiguous"
    insert into public.document_counters as dc (doc_type, yr, last_no)
      values (new.doc_type, v_year, 1)
      on conflict on constraint document_counters_pkey
      do update set last_no = dc.last_no + 1
      returning dc.last_no into v_next;
    v_prefix := case new.doc_type when 'quotation' then 'QUO' else 'INV' end;
    new.doc_number := v_prefix || '-' || v_year || '-' || lpad(v_next::text, 4, '0');
  end if;
  return new;
end $$;
drop trigger if exists trg_documents_number on public.documents;
create trigger trg_documents_number before insert on public.documents
  for each row execute function public.set_document_number();

drop trigger if exists trg_documents_updated on public.documents;
create trigger trg_documents_updated before update on public.documents
  for each row execute function public.touch_updated_at();
drop trigger if exists trg_document_settings_updated on public.document_settings;
create trigger trg_document_settings_updated before update on public.document_settings
  for each row execute function public.touch_updated_at();

-- 4) Security: administrators only. No policy for anon = the public can never read or write these tables.
alter table public.documents          enable row level security;
alter table public.document_settings  enable row level security;
alter table public.document_counters  enable row level security;
revoke all on public.documents, public.document_settings, public.document_counters from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.documents, public.document_settings to authenticated;
grant execute on function public.is_admin() to authenticated;

drop policy if exists "documents admin all" on public.documents;
create policy "documents admin all" on public.documents for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "document settings admin all" on public.document_settings;
create policy "document settings admin all" on public.document_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- document_counters has no policy on purpose: only the numbering trigger (security definer) touches it.
