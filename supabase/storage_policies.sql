-- Supabase Storage policies for PUBLIC buckets used by this app.
-- Run this in Supabase SQL editor AFTER creating the buckets.
--
-- Buckets expected:
-- 1) order-attachments (public)  - photos attached to orders
-- Media library files are also stored inside `order-attachments` under `media/...` paths.
--
-- NOTE: Postgres does NOT support "create policy if not exists", so we use DO blocks.

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'public read order attachments'
  ) then
    create policy "public read order attachments"
    on storage.objects for select
    using (bucket_id = 'order-attachments');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'public upload order attachments'
  ) then
    create policy "public upload order attachments"
    on storage.objects for insert
    with check (bucket_id = 'order-attachments');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'public delete order attachments'
  ) then
    create policy "public delete order attachments"
    on storage.objects for delete
    using (bucket_id = 'order-attachments');
  end if;
end $$;

