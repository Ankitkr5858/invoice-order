import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, RefreshCw, Search, Trash2, UploadCloud } from 'lucide-react';
import { supabase } from '../services/supabase';
import { listMediaAssets, upsertMediaAsset, deleteMediaAsset, type MediaAssetRow } from '../services/mediaDb';
import { deleteMediaImage, uploadMediaImage } from '../services/mediaStorage';
import { useToast } from './ToastProvider';
import type { Product } from '../types';
import ImageLightbox from './ImageLightbox';

function normalizeName(name: string) {
  return (name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function uniqueByName<T extends { id: string; name: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const it of items) {
    const key = normalizeName(it.name);
    if (!key) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

function loadProducts(): Product[] {
  const saved = localStorage.getItem('latifi_erp_products');
  if (!saved) return [];
  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveProducts(products: Product[]) {
  localStorage.setItem('latifi_erp_products', JSON.stringify(products));
}

export default function Media() {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [lightbox, setLightbox] = useState<{ src: string; alt?: string } | null>(null);

  const [assets, setAssets] = useState<MediaAssetRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState('');

  const [products, setProducts] = useState<Product[]>(() => loadProducts());
  const productOptions = useMemo(() => uniqueByName(products), [products]);
  const [productId, setProductId] = useState('');
  const [productName, setProductName] = useState('');
  const [shadeCode, setShadeCode] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  const supabaseReady = !!supabase;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return assets;
    return assets.filter(a =>
      a.product_name.toLowerCase().includes(q) ||
      (a.shade_code ?? '').toLowerCase().includes(q)
    );
  }, [assets, search]);

  const refresh = async () => {
    if (!supabaseReady) return;
    setIsLoading(true);
    try {
      setAssets(await listMediaAssets(300));
    } catch (e: any) {
      console.error(e);
      const msg = String(e?.message ?? e ?? '');
      if (msg.includes('media_assets') && msg.toLowerCase().includes('schema cache')) {
        toast.error(
          'Media table missing',
          "Run `supabase/schema.sql` (creates `public.media_assets`), then run `NOTIFY pgrst, 'reload schema';` in Supabase SQL editor and refresh."
        );
      } else {
        toast.error('Failed to load media', msg || 'Check Supabase config.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refresh().catch(console.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabaseReady]);

  useEffect(() => {
    saveProducts(products);
  }, [products]);

  const ensureProduct = (name: string) => {
    const cleaned = name.trim().replace(/\s+/g, ' ');
    if (!cleaned) return '';
    const key = normalizeName(cleaned);
    const existing = products.find(p => normalizeName(p.name) === key);
    if (existing) return existing.id;
    const id = `prod-media-${Math.random().toString(36).slice(2, 10)}`;
    const next = [{ id, name: cleaned, category: 'Imported' }, ...products];
    setProducts(next);
    return id;
  };

  const onPick = () => fileRef.current?.click();

  const onFile = async (file: File) => {
    if (!supabaseReady) {
      toast.error('Supabase not configured', 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY');
      return;
    }
    const name = (productName || '').trim();
    const pid = productId || ensureProduct(name);
    if (!pid || !name) {
      toast.error('Missing details', 'Select or enter a Product first.');
      return;
    }

    setIsUploading(true);
    try {
      const uploaded = await uploadMediaImage(file, pid, shadeCode.trim() || null);
      await upsertMediaAsset({
        product_id: pid,
        product_name: name,
        shade_code: shadeCode.trim() || '',
        url: uploaded.url,
        storage_path: uploaded.storagePath,
      });
      toast.success('Media saved', 'Image uploaded and linked.');
      await refresh();
    } catch (e: any) {
      console.error(e);
      toast.error('Upload failed', e?.message ?? 'Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const onReplace = async (asset: MediaAssetRow, file: File) => {
    setIsUploading(true);
    try {
      // Deterministic path => upload overwrites same storage object.
      const uploaded = await uploadMediaImage(file, asset.product_id, asset.shade_code);
      await upsertMediaAsset({
        product_id: asset.product_id,
        product_name: asset.product_name,
        shade_code: asset.shade_code,
        url: uploaded.url,
        storage_path: uploaded.storagePath,
      });
      toast.success('Replaced', 'Image updated.');
      await refresh();
    } catch (e: any) {
      console.error(e);
      toast.error('Replace failed', e?.message ?? 'Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const onDelete = async (asset: MediaAssetRow) => {
    if (!confirm('Delete this media entry?')) return;
    try {
      await deleteMediaImage(asset.storage_path).catch(() => {});
      await deleteMediaAsset(asset.id);
      toast.info('Deleted', 'Media removed.');
      await refresh();
    } catch (e: any) {
      console.error(e);
      toast.error('Delete failed', e?.message ?? 'Please try again.');
    }
  };

  return (
    <div className="space-y-6">
      {!supabaseReady && (
        <div className="bg-amber-50 border-l-4 border-amber-400 p-4 rounded-r-xl">
          <div className="flex items-center gap-3">
            <ImageIcon className="text-amber-700" size={20} />
            <p className="text-sm text-amber-800 font-bold">
              Supabase not configured. Set <span className="font-black">VITE_SUPABASE_URL</span> and <span className="font-black">VITE_SUPABASE_ANON_KEY</span>.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upload panel */}
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="text-xs font-black text-gray-400 uppercase tracking-widest">Media Library</div>
              <div className="text-lg font-black text-gray-900">Upload / Replace</div>
            </div>
            <button
              onClick={refresh}
              disabled={!supabaseReady || isLoading}
              className="p-2 rounded-xl hover:bg-gray-50 text-gray-700 disabled:opacity-40"
              title="Refresh"
            >
              <RefreshCw size={18} className={isLoading ? 'animate-spin' : ''} />
            </button>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Product</label>
              <select
                className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white"
                value={productId}
                onChange={(e) => {
                  const id = e.target.value;
                  setProductId(id);
                  const p = products.find(x => x.id === id);
                  if (p) setProductName(p.name);
                }}
              >
                <option value="">Select Product (optional)</option>
                {productOptions.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <input
                className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white"
                placeholder="Or type product name (will auto-create)"
                value={productName}
                onChange={(e) => {
                  setProductName(e.target.value);
                  setProductId('');
                }}
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Shade/Code (optional)</label>
              <input
                className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white"
                placeholder="e.g. RCRY 9a"
                value={shadeCode}
                onChange={(e) => setShadeCode(e.target.value)}
              />
              <p className="text-xs text-gray-400 font-bold">If set, this image will match that exact code first.</p>
            </div>

            <div>
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onFile(f);
                  e.target.value = '';
                }}
              />
              <button
                onClick={onPick}
                disabled={!supabaseReady || isUploading}
                className="w-full px-5 py-3 bg-slate-900 text-white font-black rounded-xl hover:bg-black transition-all shadow-xl disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isUploading ? <Loader2 size={18} className="animate-spin" /> : <UploadCloud size={18} />}
                UPLOAD IMAGE
              </button>
            </div>
          </div>
        </div>

        {/* List */}
        <div className="lg:col-span-2 bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-100">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-sm font-bold"
                placeholder="Search product / shade..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="divide-y divide-gray-50">
            {!supabaseReady && (
              <div className="p-6 text-sm text-gray-400 font-bold">Connect Supabase to manage media.</div>
            )}
            {supabaseReady && filtered.length === 0 && (
              <div className="p-6 text-sm text-gray-400 font-bold">No media yet.</div>
            )}
            {supabaseReady && filtered.map(asset => (
              <div key={asset.id} className="p-4 flex items-center gap-4">
                <div className="w-20 h-16 bg-gray-50 border border-gray-100 rounded-xl overflow-hidden">
                  <img
                    src={asset.url}
                    alt={asset.product_name}
                    className="w-full h-full object-cover cursor-pointer"
                    onClick={() => setLightbox({ src: asset.url, alt: `${asset.product_name}${asset.shade_code ? ` - ${asset.shade_code}` : ''}` })}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-black text-gray-900 truncate">{asset.product_name}</div>
                  <div className="text-xs text-gray-500 font-bold">
                    {asset.shade_code ? `Shade/Code: ${asset.shade_code}` : 'Default image'}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="px-3 py-2 text-xs font-black rounded-xl border border-gray-200 hover:border-gray-400 cursor-pointer">
                    Replace
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onReplace(asset, f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    onClick={() => onDelete(asset)}
                    className="p-2 rounded-xl hover:bg-red-50 text-red-600"
                    title="Delete"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          alt={lightbox.alt}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}

