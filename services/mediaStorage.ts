import { supabase } from './supabase';

// We reuse the existing public bucket to avoid requiring multiple buckets.
// Media files are stored under `media/...` paths inside this bucket.
const BUCKET = 'order-attachments';

function safeFileName(name: string) {
  return name.replace(/[^\w.\-]+/g, '_');
}

export async function uploadMediaImage(file: File, productId: string, shadeCode?: string | null) {
  if (!supabase) throw new Error('Supabase not configured');
  if (!file.type.startsWith('image/')) throw new Error('Only image files are supported');

  // Deterministic path so "Replace" overwrites the same object instead of creating a new one.
  const shadePart = ((shadeCode ?? '') || 'default').replace(/[^\w.\-]+/g, '_').slice(0, 50);
  const path = `media/products/${productId}/${shadePart}/image`;

  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: true, // replace is allowed at storage path level
    contentType: file.type,
  });
  if (upErr) {
    const msg = String((upErr as any)?.message ?? upErr);
    if (msg.toLowerCase().includes('row-level security')) {
      throw new Error(
        "Storage upload blocked by RLS policy. In Supabase SQL editor, run `supabase/storage_policies.sql` and ensure the bucket `order-attachments` is PUBLIC."
      );
    }
    throw upErr;
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  const url = data.publicUrl;
  if (!url) throw new Error('Failed to generate public URL for uploaded file');

  return { url, storagePath: path };
}

export async function deleteMediaImage(storagePath?: string | null) {
  if (!supabase) return;
  if (!storagePath) return;
  const { error } = await supabase.storage.from(BUCKET).remove([storagePath]);
  if (error) throw error;
}

