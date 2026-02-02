-- Latifi ERP V2 - Invoice storage (Performa Invoice / PI)
-- Run this in Supabase SQL editor.

create extension if not exists pgcrypto;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  pi_no text not null unique,
  pi_date date null,
  reverse_charge text null,
  place_of_supply text null,

  seller_name text null,
  seller_gstin text null,
  seller_contact text null,
  seller_email text null,
  seller_website text null,
  seller_address text null,
  seller_state text null,
  seller_state_code text null,

  bill_to_name text null,
  bill_to_address text null,
  bill_to_gstin text null,
  bill_to_contact text null,
  bill_to_state text null,
  bill_to_state_code text null,

  ship_to_name text null,
  ship_to_address text null,
  ship_to_gstin text null,
  ship_to_contact text null,
  ship_to_state text null,
  ship_to_state_code text null,

  total_qty numeric null,
  net_taxable_amount numeric null,
  igst numeric null,
  grand_total numeric null,

  raw_text text null
);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,

  line_no int not null,
  product_description text not null,
  hsn text null,
  quantity numeric null,
  unit text null,
  rate numeric null,
  gst_percent numeric null,
  taxable_value numeric null,

  unique (invoice_id, line_no)
);

create index if not exists invoice_items_invoice_id_idx on public.invoice_items(invoice_id);

-- Media library: map product + (optional) shade/code to a public image URL
create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz null,
  product_id text not null,
  product_name text not null,
  -- IMPORTANT: use '' for default image; do NOT allow NULL (NULL breaks uniqueness).
  shade_code text not null default '',
  url text not null,
  storage_path text not null,
  unique (product_id, shade_code)
);

create index if not exists media_assets_product_idx on public.media_assets(product_id);

