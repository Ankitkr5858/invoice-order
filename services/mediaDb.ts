import type { OrderPriority } from '../types';
import { requireSupabase } from './supabase';

export type MediaAssetRow = {
  id: string;
  created_at: string;
  updated_at: string | null;
  product_id: string;
  product_name: string;
  shade_code: string;
  url: string;
  storage_path: string;
};

export async function listMediaAssets(limit = 200): Promise<MediaAssetRow[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('media_assets')
    .select('*')
    .order('updated_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as MediaAssetRow[];
}

export async function upsertMediaAsset(input: {
  product_id: string;
  product_name: string;
  shade_code?: string | null;
  url: string;
  storage_path: string;
}): Promise<MediaAssetRow> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('media_assets')
    .upsert(
      {
        product_id: input.product_id,
        product_name: input.product_name,
        // IMPORTANT: never store NULL here; use '' for default image.
        shade_code: (input.shade_code ?? '').trim(),
        url: input.url,
        storage_path: input.storage_path,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'product_id,shade_code' }
    )
    .select('*')
    .single();
  if (error) throw error;
  return data as MediaAssetRow;
}

export async function deleteMediaAsset(id: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('media_assets').delete().eq('id', id);
  if (error) throw error;
}

