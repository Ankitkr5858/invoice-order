-- Fix media_assets so "Replace" updates the same row and default images don't duplicate.
-- Run this ONCE in Supabase SQL editor (safe to re-run).

-- 0) Drop any existing UNIQUE constraints first (otherwise normalization may fail)
do $$
declare
  c_name text;
begin
  for c_name in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'media_assets'
      and c.contype = 'u'
  loop
    execute format('alter table public.media_assets drop constraint if exists %I', c_name);
  end loop;
end $$;

-- 1) Ensure shade_code is never NULL (use '' for default)
alter table if exists public.media_assets
  alter column shade_code set default '';

-- Normalize shade_code (NULL -> '', trim spaces)
update public.media_assets
set shade_code = coalesce(btrim(shade_code), '')
where shade_code is null or shade_code <> btrim(shade_code);

alter table if exists public.media_assets
  alter column shade_code set not null;

-- 2) Remove duplicates (keep the newest per product_id + shade_code)
with ranked as (
  select
    id,
    row_number() over (
      partition by product_id, shade_code
      order by (updated_at is not null) desc, updated_at desc, created_at desc
    ) as rn
  from public.media_assets
)
delete from public.media_assets
where id in (select id from ranked where rn > 1);

-- 3) Ensure unique constraint exists on (product_id, shade_code)
do $$
begin
  -- Re-check duplicates before adding constraint (defensive)
  if exists (
    select 1
    from public.media_assets
    group by product_id, shade_code
    having count(*) > 1
  ) then
    raise exception 'Duplicates still exist in media_assets for (product_id, shade_code). Please re-run step 2.';
  end if;

  -- Add the canonical unique constraint
  alter table public.media_assets
    add constraint media_assets_product_id_shade_code_key unique (product_id, shade_code);
end $$;

-- 4) Refresh PostgREST schema cache
notify pgrst, 'reload schema';

