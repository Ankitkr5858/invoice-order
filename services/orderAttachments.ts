import { supabase } from './supabase';
import type { OrderAttachment } from '../types';

const BUCKET = 'order-attachments';

function getSessionId(): string {
  const key = 'latifi_erp_session_id';
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  localStorage.setItem(key, id);
  return id;
}

function safeFileName(name: string) {
  return name.replace(/[^\w.\-]+/g, '_');
}

export function canUseStorage(): boolean {
  return !!supabase;
}

export async function uploadOrderImage(file: File): Promise<OrderAttachment> {
  if (!supabase) throw new Error('Supabase not configured');
  if (!file.type.startsWith('image/')) throw new Error('Only image files are supported');

  const sessionId = getSessionId();
  const path = `drafts/${sessionId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeFileName(file.name)}`;

  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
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

  return {
    id: Math.random().toString(36).slice(2, 10),
    name: file.name,
    url,
    storagePath: path,
  };
}

export async function deleteOrderImage(storagePath?: string): Promise<void> {
  if (!supabase) return;
  if (!storagePath) return;
  const { error } = await supabase.storage.from(BUCKET).remove([storagePath]);
  if (error) throw error;
}

