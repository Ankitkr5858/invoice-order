
import React, { useEffect, useMemo, useState, useRef } from 'react';
import { Plus, Search, Filter, Edit2, Trash2, Eye, X, FileUp, Loader2, Sparkles, Paperclip, Image as ImageIcon } from 'lucide-react';
import { Order, OrderAttachment, OrderPriority, OrderStatus, Product, Customer } from '../types';
import { MOCK_CUSTOMERS, MOCK_PRODUCTS, STATUS_COLORS } from '../constants';
import { parsePurchaseOrder } from '../services/gemini';
import { useToast } from './ToastProvider';
import { canUseStorage, deleteOrderImage, uploadOrderImage } from '../services/orderAttachments';
import { listMediaAssets } from '../services/mediaDb';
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

type ExtractedLineItem = {
  productName: string;
  shade: string;
  quantity: number;
  unit: string;
};

interface OrdersProps {
  orders: Order[];
  onAddOrder: (order: Order) => void;
  onUpdateOrder: (order: Order) => void;
  onDeleteOrder: (id: string) => void;
}

const Orders: React.FC<OrdersProps> = ({ orders, onAddOrder, onUpdateOrder, onDeleteOrder }) => {
  const toast = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [expandedClients, setExpandedClients] = useState<Record<string, boolean>>({});
  const [filters, setFilters] = useState<{
    status: 'All' | OrderStatus;
    priority: 'All' | OrderPriority;
    customerId: 'All' | string;
    productId: 'All' | string;
    delayedOnly: boolean;
  }>({
    status: 'All',
    priority: 'All',
    customerId: 'All',
    productId: 'All',
    delayedOnly: false,
  });

  const PAGE_SIZE = 15;
  const [page, setPage] = useState(1);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [customers, setCustomers] = useState<Customer[]>(() => {
    const saved = localStorage.getItem('latifi_erp_customers');
    if (!saved) return MOCK_CUSTOMERS;
    try {
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : MOCK_CUSTOMERS;
    } catch {
      return MOCK_CUSTOMERS;
    }
  });
  const [products, setProducts] = useState<Product[]>(() => {
    const saved = localStorage.getItem('latifi_erp_products');
    if (!saved) return MOCK_PRODUCTS;
    try {
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : MOCK_PRODUCTS;
    } catch {
      return MOCK_PRODUCTS;
    }
  });
  const [lastUploadedFileName, setLastUploadedFileName] = useState<string>('');
  const [entryMode, setEntryMode] = useState<'upload' | 'manual'>('upload');
  const [mediaIndex, setMediaIndex] = useState<Record<string, string>>({});
  const [lightbox, setLightbox] = useState<{ src: string; alt?: string } | null>(null);

  const [formData, setFormData] = useState<Partial<Order>>({
    orderNo: `ORD-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`,
    orderDate: new Date().toISOString().split('T')[0],
    deliveryDate: '',
    customerId: '',
    productId: '',
    shade: '',
    quantity: 0,
    unit: 'Kg',
    priority: 'Medium',
    attachments: [],
    remarks: '',
    status: OrderStatus.NEW
  });

  const activeOrders = orders.filter(o => o.status !== OrderStatus.CLOSED);
  const isManualEnabled = !!editingOrder || entryMode === 'manual';
  const customerOptions = uniqueByName(customers);
  const productOptions = uniqueByName(products);

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activeOrders.filter(o => {
      const customerName = customers.find(c => c.id === o.customerId)?.name ?? '';
      const productName = products.find(p => p.id === o.productId)?.name ?? '';

      const matchesSearch =
        !q ||
        o.orderNo.toLowerCase().includes(q) ||
        o.shade.toLowerCase().includes(q) ||
        customerName.toLowerCase().includes(q) ||
        productName.toLowerCase().includes(q);

      const matchesStatus = filters.status === 'All' ? true : o.status === filters.status;
      const matchesPriority = filters.priority === 'All' ? true : o.priority === filters.priority;
      const matchesCustomer = filters.customerId === 'All' ? true : o.customerId === filters.customerId;
      const matchesProduct = filters.productId === 'All' ? true : o.productId === filters.productId;
      const matchesDelayed = filters.delayedOnly ? !!o.isDelayed : true;

      return matchesSearch && matchesStatus && matchesPriority && matchesCustomer && matchesProduct && matchesDelayed;
    });
  }, [activeOrders, customers, products, filters, searchTerm]);

  const STATUS_BAR: Record<OrderStatus, string> = {
    [OrderStatus.NEW]: 'bg-blue-500',
    [OrderStatus.RM_CHECK]: 'bg-yellow-500',
    [OrderStatus.DYE_OUT]: 'bg-purple-500',
    [OrderStatus.DYE_IN]: 'bg-indigo-500',
    [OrderStatus.PROCESSING]: 'bg-orange-500',
    [OrderStatus.PACKAGING]: 'bg-teal-500',
    [OrderStatus.DISPATCH]: 'bg-green-500',
    [OrderStatus.CLOSED]: 'bg-gray-500',
  };

  type ClientGroup = {
    customerId: string;
    customerName: string;
    orders: Order[];
    firstIndex: number;
    totalsByUnit: Record<string, number>;
    processedByUnit: Record<string, number>; // status != NEW
    remainingByUnit: Record<string, number>; // status == NEW
    statusCounts: Record<OrderStatus, number>;
    totalOrders: number;
    newCount: number;
    processedCount: number; // not NEW and not CLOSED
  };

  const clientGroups = useMemo<ClientGroup[]>(() => {
    const map = new Map<string, ClientGroup>();
    filteredOrders.forEach((o, idx) => {
      const customerName = customers.find(c => c.id === o.customerId)?.name ?? 'Unknown';
      const existing = map.get(o.customerId);
      const init: ClientGroup = existing ?? {
        customerId: o.customerId,
        customerName,
        orders: [],
        firstIndex: idx,
        totalsByUnit: {},
        processedByUnit: {},
        remainingByUnit: {},
        statusCounts: {
          [OrderStatus.NEW]: 0,
          [OrderStatus.RM_CHECK]: 0,
          [OrderStatus.DYE_OUT]: 0,
          [OrderStatus.DYE_IN]: 0,
          [OrderStatus.PROCESSING]: 0,
          [OrderStatus.PACKAGING]: 0,
          [OrderStatus.DISPATCH]: 0,
          [OrderStatus.CLOSED]: 0,
        },
        totalOrders: 0,
        newCount: 0,
        processedCount: 0,
      };

      init.orders.push(o);
      init.firstIndex = Math.min(init.firstIndex, idx);
      init.totalOrders += 1;
      init.statusCounts[o.status] = (init.statusCounts[o.status] ?? 0) + 1;
      if (o.status === OrderStatus.NEW) init.newCount += 1;
      if (o.status !== OrderStatus.NEW && o.status !== OrderStatus.CLOSED) init.processedCount += 1;

      const unit = (o.unit || '').trim() || 'Qty';
      const qty = Number(o.quantity || 0);
      const q = Number.isFinite(qty) ? qty : 0;
      init.totalsByUnit[unit] = (init.totalsByUnit[unit] ?? 0) + q;
      if (o.status === OrderStatus.NEW) {
        init.remainingByUnit[unit] = (init.remainingByUnit[unit] ?? 0) + q;
      } else {
        init.processedByUnit[unit] = (init.processedByUnit[unit] ?? 0) + q;
      }

      map.set(o.customerId, init);
    });

    // Sort by first occurrence so newly imported batches (prepended) appear first.
    return Array.from(map.values()).sort((a, b) => a.firstIndex - b.firstIndex);
  }, [filteredOrders, customers]);

  const totalPages = Math.max(1, Math.ceil(clientGroups.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pageGroups = clientGroups.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, filters.status, filters.priority, filters.customerId, filters.productId, filters.delayedOnly]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useEffect(() => {
    localStorage.setItem('latifi_erp_customers', JSON.stringify(customers));
  }, [customers]);

  useEffect(() => {
    localStorage.setItem('latifi_erp_products', JSON.stringify(products));
  }, [products]);

  useEffect(() => {
    // Load media map from Supabase (product_id|shade_code -> url), used to show images per product.
    if (!canUseStorage()) return;
    (async () => {
      try {
        const rows = await listMediaAssets(500);
        const next: Record<string, string> = {};
        for (const r of rows) {
          const code = (r.shade_code ?? '').toLowerCase();
          next[`${r.product_id}|${code}`] = r.url;
          if (!code) next[`${r.product_id}|`] = r.url; // default
        }
        setMediaIndex(next);
      } catch (e) {
        console.error(e);
      }
    })();
  }, []);

  const getMediaUrl = (productId: string, shade: string) => {
    const code = (shade || '').toLowerCase();
    return mediaIndex[`${productId}|${code}`] ?? mediaIndex[`${productId}|`] ?? '';
  };

  const toggleClient = (customerId: string) => {
    setExpandedClients(prev => ({ ...prev, [customerId]: !prev[customerId] }));
  };

  const ensureCustomer = (name: string) => {
    const cleaned = name?.trim();
    if (!cleaned) return '';
    const key = normalizeName(cleaned);
    const matched = customers.find(c => normalizeName(c.name) === key);
    if (matched) return matched.id;
    const id = `cust-ai-${Math.random().toString(36).slice(2, 10)}`;
    setCustomers(prev => [{ id, name: cleaned.trim().replace(/\s+/g, ' '), contact: '' }, ...prev]);
    return id;
  };

  const ensureProduct = (name: string) => {
    const cleaned = name?.trim();
    if (!cleaned) return '';
    const key = normalizeName(cleaned);
    const matched = products.find(p => normalizeName(p.name) === key);
    if (matched) return matched.id;
    const id = `prod-ai-${Math.random().toString(36).slice(2, 10)}`;
    setProducts(prev => [{ id, name: cleaned.trim().replace(/\s+/g, ' '), category: 'Imported' }, ...prev]);
    return id;
  };

  const normalizeUnit = (u: string) => {
    const unit = (u || '').trim();
    if (unit.toUpperCase() === 'KGS') return 'Kg';
    if (unit.toUpperCase() === 'KG') return 'Kg';
    if (unit.toLowerCase() === 'kg') return 'Kg';
    return unit || 'Kg';
  };

  const toIsoDateOrEmpty = (value: string) => {
    const s = (value || '').trim();
    if (!s) return '';
    // accept already-iso yyyy-mm-dd
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(s);
    if (Number.isFinite(d.getTime())) return d.toISOString().slice(0, 10);
    return '';
  };

  const addDaysIso = (iso: string, days: number) => {
    const base = iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso) : new Date();
    base.setDate(base.getDate() + days);
    return base.toISOString().slice(0, 10);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingOrder) {
      onUpdateOrder({ ...editingOrder, ...formData } as Order);
    } else {
      onAddOrder({ ...formData, id: Math.random().toString(36).substr(2, 9) } as Order);
      toast.success('Order saved', String(formData.orderNo ?? 'New order'));
    }
    setIsModalOpen(false);
    setEditingOrder(null);
  };

  const handleAddAttachments = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files).filter(f => f.type.startsWith('image/'));
    if (list.length === 0) return;

    const MAX_MB = 5;
    const oversized = list.find(f => f.size > MAX_MB * 1024 * 1024);
    if (oversized) {
      toast.error('Image too large', `Max ${MAX_MB}MB per file. (${oversized.name})`);
      return;
    }

    const toDataUrl = (file: File) =>
      new Promise<OrderAttachment>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.onload = () =>
          resolve({
            id: Math.random().toString(36).slice(2, 10),
            name: file.name,
            dataUrl: String(reader.result || ''),
          });
        reader.readAsDataURL(file);
      });

    try {
      const attachments = canUseStorage()
        ? await Promise.all(list.map(uploadOrderImage))
        : await Promise.all(list.map(toDataUrl));

      setFormData(prev => ({
        ...prev,
        attachments: [...(prev.attachments ?? []), ...attachments],
      }));
      toast.success('Images added', `${attachments.length} file(s)`);
    } catch (e: any) {
      toast.error('Image upload failed', e?.message ?? 'Please try again.');
    }
  };

  const removeAttachment = (id: string) => {
    const attachment = (formData.attachments ?? []).find(a => a.id === id);
    setFormData(prev => ({
      ...prev,
      attachments: (prev.attachments ?? []).filter(a => a.id !== id),
    }));
    deleteOrderImage(attachment?.storagePath).catch(err => {
      console.error(err);
      toast.error('Failed to delete from storage', 'Removed locally only.');
    });
  };

  const handleEdit = (order: Order) => {
    setEditingOrder(order);
    setFormData(order);
    setEntryMode('manual');
    setIsModalOpen(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsExtracting(true);
    try {
      setLastUploadedFileName(file.name);
      const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.onload = () => {
          const result = reader.result as string;
          const part = result?.split(',')?.[1];
          if (!part) reject(new Error("Invalid file data"));
          else resolve(part);
        };
        reader.readAsDataURL(file);
      });

        const data = await parsePurchaseOrder(base64, file.type);
        
      const lineItems: ExtractedLineItem[] = Array.isArray(data.lineItems)
        ? data.lineItems.map((it: any) => ({
            productName: String(it?.productName ?? ''),
            shade: String(it?.shade ?? ''),
            quantity: Number(it?.quantity ?? 0),
            unit: String(it?.unit ?? ''),
          }))
        : [];

      const cleanedItems = lineItems
        .filter(it => (it.productName || it.shade) && Number.isFinite(it.quantity))
        .map(it => ({
          ...it,
          unit: normalizeUnit(it.unit),
        }));

      const customerIdFromAI = ensureCustomer(String(data.customerName ?? ''));

      if (!customerIdFromAI) {
        throw new Error("Could not detect Customer name from file.");
      }
      if (cleanedItems.length === 0) {
        throw new Error("No line-items detected in the file.");
      }

      // Auto-import ALL items as orders and close modal (upload mode).
      const orderDate = toIsoDateOrEmpty(String(data.orderDate ?? '')) || new Date().toISOString().slice(0, 10);
      const deliveryDate = toIsoDateOrEmpty(String(data.deliveryDate ?? '')) || addDaysIso(orderDate, 7);
      const baseNo = `ORD-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`;

      const importedOrders: Order[] = cleanedItems.map((it, idx) => {
        const productId = ensureProduct(it.productName);
        return {
          id: Math.random().toString(36).substr(2, 9),
          orderNo: `${baseNo}-${String(idx + 1).padStart(2, '0')}`,
          orderDate,
          customerId: customerIdFromAI,
          productId,
          shade: it.shade,
          quantity: Number(it.quantity || 0),
          unit: normalizeUnit(it.unit),
          deliveryDate,
          status: OrderStatus.NEW,
          priority: 'Medium',
          remarks: `Imported from file: ${file.name}`,
          attachments: [],
          isDelayed: false,
        } as Order;
      });

      // Prepend as a batch while preserving item order (01..N at the top).
      for (let i = importedOrders.length - 1; i >= 0; i--) {
        onAddOrder(importedOrders[i]);
      }

      toast.success('Imported orders', `${cleanedItems.length} items from ${file.name}`);
      setIsModalOpen(false);
      setEditingOrder(null);
    } catch (err) {
      console.error(err);
      const message =
        err instanceof Error ? err.message : "Failed to extract PO details. Please fill manually.";
      alert(message.includes("API Key") ? "Gemini API key missing. Set GEMINI_API_KEY in .env.local" : message);
    } finally {
      setIsExtracting(false);
      // allow re-uploading the same file
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
        <div className="relative w-full sm:w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
          <input
            type="text"
            placeholder="Search orders, shades..."
            className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none bg-white text-gray-900"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setShowFilters(v => !v)}
            className="bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-lg flex items-center gap-2 hover:border-gray-300 transition-colors shadow-sm w-full sm:w-auto justify-center font-black"
          >
            <Filter size={18} />
            Filters
          </button>
        <button 
          onClick={() => { 
            setFormData({
              orderNo: `ORD-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`,
              orderDate: new Date().toISOString().split('T')[0],
              deliveryDate: '',
              customerId: '',
              productId: '',
              shade: '',
              quantity: 0,
              unit: 'Kg',
              priority: 'Medium',
              attachments: [],
              remarks: '',
              status: OrderStatus.NEW
            });
            setLastUploadedFileName('');
            setEntryMode('upload');
            setEditingOrder(null); 
            setIsModalOpen(true); 
          }}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 hover:bg-blue-700 transition-colors shadow-sm w-full sm:w-auto justify-center font-bold"
        >
          <Plus size={20} />
          New Order
        </button>
      </div>
      </div>

      {showFilters && (
        <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-4">
          <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-end justify-between">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 w-full">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Status</label>
                <select
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg font-bold"
                  value={filters.status}
                  onChange={e => setFilters(prev => ({ ...prev, status: e.target.value as any }))}
                >
                  <option value="All">All</option>
                  {Object.values(OrderStatus).filter(s => s !== OrderStatus.CLOSED).map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Priority</label>
                <select
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg font-bold"
                  value={filters.priority}
                  onChange={e => setFilters(prev => ({ ...prev, priority: e.target.value as any }))}
                >
                  <option value="All">All</option>
                  {(['High', 'Medium', 'Low'] as const).map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Customer</label>
                <select
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg font-bold"
                  value={filters.customerId}
                  onChange={e => setFilters(prev => ({ ...prev, customerId: e.target.value as any }))}
                >
                  <option value="All">All</option>
                  {customerOptions.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Product</label>
                <select
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg font-bold"
                  value={filters.productId}
                  onChange={e => setFilters(prev => ({ ...prev, productId: e.target.value as any }))}
                >
                  <option value="All">All</option>
                  {productOptions.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Delayed</label>
                <button
                  type="button"
                  onClick={() => setFilters(prev => ({ ...prev, delayedOnly: !prev.delayedOnly }))}
                  className={`w-full px-3 py-2 rounded-lg font-black border transition-colors ${
                    filters.delayedOnly ? 'bg-red-50 text-red-700 border-red-200' : 'bg-white text-gray-700 border-gray-200'
                  }`}
                >
                  {filters.delayedOnly ? 'Only Delayed' : 'All'}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setFilters({ status: 'All', priority: 'All', customerId: 'All', productId: 'All', delayedOnly: false })}
              className="px-4 py-2 rounded-lg border border-gray-200 hover:border-gray-300 text-gray-700 font-black"
            >
              Reset
            </button>
          </div>
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-gray-50 text-gray-500 text-sm font-semibold border-b border-gray-100 uppercase tracking-wider">
              <tr>
                <th className="px-6 py-4">Client</th>
                <th className="px-6 py-4">Totals</th>
                <th className="px-6 py-4">Progress</th>
                <th className="px-6 py-4">Status Mix</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {pageGroups.map(group => {
                const qtySummary = Object.entries(group.totalsByUnit)
                  .map(([unit, qty]) => `${qty} ${unit}`)
                  .join(' + ');
        const processedSummary = Object.entries(group.processedByUnit)
          .filter(([, qty]) => qty > 0)
          .map(([unit, qty]) => `${qty} ${unit}`)
          .join(' + ');
        const remainingSummary = Object.entries(group.remainingByUnit)
          .filter(([, qty]) => qty > 0)
          .map(([unit, qty]) => `${qty} ${unit}`)
          .join(' + ');
                const total = group.totalOrders;
                const hasNew = group.newCount > 0;
                const isExpanded = !!expandedClients[group.customerId];
                const rowAccent = hasNew ? 'border-l-4 border-blue-500' : 'border-l-4 border-transparent';

                const stageOrder: OrderStatus[] = [
                  OrderStatus.NEW,
                  OrderStatus.RM_CHECK,
                  OrderStatus.DYE_OUT,
                  OrderStatus.DYE_IN,
                  OrderStatus.PROCESSING,
                  OrderStatus.PACKAGING,
                  OrderStatus.DISPATCH,
                ];

                return (
                  <React.Fragment key={group.customerId}>
                    <tr
                      className={`hover:bg-gray-50 transition-colors cursor-pointer ${rowAccent}`}
                      onClick={() => toggleClient(group.customerId)}
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-start gap-3">
                          <div className="mt-1 w-6 h-6 rounded-lg bg-gray-100 text-gray-600 font-black flex items-center justify-center">
                            {isExpanded ? '−' : '+'}
                          </div>
                          <div className="min-w-0">
                            <div className="font-black text-gray-900 truncate">{group.customerName}</div>
                            <div className="text-xs text-gray-500 font-bold uppercase tracking-tight">
                              {total} order(s)
                              {hasNew ? <span className="ml-2 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100 text-[10px] font-black tracking-widest uppercase">NEW {group.newCount}</span> : null}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <div className="text-sm font-black text-gray-900">{qtySummary || '—'}</div>
                        <div className="text-xs text-gray-500 font-bold mt-1">
                          Processed: <span className="text-gray-900">{group.processedCount}</span> / {total}
                        </div>
                        <div className="mt-2 grid grid-cols-1 gap-1">
                          <div className="text-xs font-bold text-gray-500">
                            Processed Qty: <span className="text-gray-900">{processedSummary || '0'}</span>
                          </div>
                          <div className="text-xs font-bold text-gray-500">
                            Remaining Qty: <span className="text-gray-900">{remainingSummary || '0'}</span>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <div className="w-64 max-w-[50vw]">
                          <div className="h-2 rounded-full bg-gray-100 overflow-hidden flex">
                            {stageOrder.map(st => {
                              const cnt = group.statusCounts[st] ?? 0;
                              if (!cnt) return null;
                              const w = Math.max(2, Math.round((cnt / total) * 100));
                              return <div key={st} className={`${STATUS_BAR[st]} h-2`} style={{ width: `${w}%` }} />;
                            })}
                          </div>
                          <div className="mt-2 flex items-center gap-2 text-[10px] font-black text-gray-400 uppercase tracking-widest">
                            <span className={hasNew ? 'text-blue-600' : ''}>New {group.newCount}</span>
                            <span className="text-gray-300">•</span>
                            <span>Other {total - group.newCount}</span>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <div className="flex flex-wrap gap-2">
                          {stageOrder.filter(s => (group.statusCounts[s] ?? 0) > 0).slice(0, 3).map(s => (
                            <span key={s} className={`px-2 py-1 rounded-full text-[10px] font-black uppercase border tracking-widest ${STATUS_COLORS[s]}`}>
                              {s.split(' ').pop()} {group.statusCounts[s]}
                            </span>
                          ))}
                          {stageOrder.filter(s => (group.statusCounts[s] ?? 0) > 0).length > 3 && (
                            <span className="px-2 py-1 rounded-full text-[10px] font-black uppercase border tracking-widest bg-gray-50 text-gray-600 border-gray-100">
                              +{stageOrder.filter(s => (group.statusCounts[s] ?? 0) > 0).length - 3} more
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-6 py-4 text-right">
                        <span className="text-xs font-black text-blue-600">{isExpanded ? 'Collapse' : 'Expand'}</span>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-white">
                        <td colSpan={5} className="px-6 py-4">
                          <div className="overflow-x-auto border border-gray-100 rounded-xl">
                            <table className="w-full text-left">
                              <thead className="bg-gray-50 text-gray-500 text-[10px] font-black uppercase tracking-widest border-b border-gray-100">
                                <tr>
                                  <th className="px-4 py-3">Order</th>
                                  <th className="px-4 py-3">Product / Shade</th>
                                  <th className="px-4 py-3">Qty</th>
                                  <th className="px-4 py-3">Dates</th>
                                  <th className="px-4 py-3">Status</th>
                                  <th className="px-4 py-3 text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-50">
                                {group.orders.map(order => (
                <tr key={order.id} className="hover:bg-gray-50 transition-colors group">
                                    <td className="px-4 py-3">
                    <div className="font-black text-gray-900">{order.orderNo}</div>
                                      <div className="mt-1 flex items-center gap-2">
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest border ${
                                          order.priority === 'High'
                                            ? 'bg-red-50 text-red-700 border-red-100'
                                            : order.priority === 'Medium'
                                              ? 'bg-amber-50 text-amber-800 border-amber-100'
                                              : 'bg-emerald-50 text-emerald-800 border-emerald-100'
                                        }`}>
                                          {order.priority}
                                        </span>
                                        {(order.attachments?.length ?? 0) > 0 && (
                                          <span className="inline-flex items-center gap-1 text-[10px] font-black text-gray-500 bg-gray-50 border border-gray-100 rounded-full px-2 py-0.5">
                                            <Paperclip size={12} />
                                            {order.attachments?.length}
                                          </span>
                                        )}
                    </div>
                  </td>
                                    <td className="px-4 py-3">
                                      <div className="flex items-center gap-3">
                                        {getMediaUrl(order.productId, order.shade) ? (
                                          <img
                                            src={getMediaUrl(order.productId, order.shade)}
                                            alt="product"
                                            className="w-9 h-9 rounded-xl object-cover border border-gray-100 bg-gray-50"
                                            role="button"
                                            tabIndex={0}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setLightbox({ src: getMediaUrl(order.productId, order.shade), alt: `${products.find(p => p.id === order.productId)?.name || 'Product'} - ${order.shade}` });
                                            }}
                                          />
                                        ) : (
                                          <div className="w-9 h-9 rounded-xl border border-dashed border-gray-200 bg-gray-50 flex items-center justify-center text-gray-300">
                                            <ImageIcon size={16} />
                                          </div>
                                        )}
                                        <div className="min-w-0">
                                          <div className="text-sm font-bold text-gray-800 truncate">{products.find(p => p.id === order.productId)?.name || 'N/A'}</div>
                    <div className="text-xs text-blue-600 font-black uppercase tracking-widest mt-0.5">{order.shade}</div>
                                        </div>
                                      </div>
                  </td>
                                    <td className="px-4 py-3">
                    <div className="text-sm font-black text-gray-900">{order.quantity} <span className="text-gray-400 font-bold">{order.unit}</span></div>
                  </td>
                                    <td className="px-4 py-3">
                    <div className="text-[10px] font-bold text-gray-400 uppercase">Inv: {order.orderDate}</div>
                    <div className={`text-xs font-black ${order.isDelayed ? 'text-red-600' : 'text-gray-900'}`}>
                      Del: {order.deliveryDate}
                    </div>
                  </td>
                                    <td className="px-4 py-3">
                    <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase border tracking-widest ${STATUS_COLORS[order.status]}`}>
                      {order.status}
                    </span>
                  </td>
                                    <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => handleEdit(order)} className="p-2 hover:bg-blue-50 text-blue-600 rounded-lg transition-colors">
                        <Edit2 size={16} />
                      </button>
                      <button onClick={() => onDeleteOrder(order.id)} className="p-2 hover:bg-red-50 text-red-600 rounded-lg transition-colors">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}

              {pageGroups.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-400 italic">No orders found</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="text-sm text-gray-500 font-bold">
          Showing <span className="text-gray-900">{clientGroups.length === 0 ? 0 : (pageSafe - 1) * PAGE_SIZE + 1}</span>–
          <span className="text-gray-900">{Math.min(pageSafe * PAGE_SIZE, clientGroups.length)}</span> of{' '}
          <span className="text-gray-900">{clientGroups.length}</span> clients
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={pageSafe <= 1}
            className="px-3 py-2 rounded-lg border border-gray-200 text-gray-700 font-black disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Prev
          </button>
          <div className="px-3 py-2 rounded-lg bg-gray-50 border border-gray-100 text-gray-700 font-black">
            {pageSafe} / {totalPages}
          </div>
          <button
            type="button"
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={pageSafe >= totalPages}
            className="px-3 py-2 rounded-lg border border-gray-200 text-gray-700 font-black disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next
          </button>
        </div>
      </div>

      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          alt={lightbox.alt}
          onClose={() => setLightbox(null)}
        />
      )}

      {/* Order Modal - Reversed Colors: White BG, Black Text */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden animate-in zoom-in duration-200 border border-gray-100">
            <div className="px-8 py-5 border-b border-gray-100 flex justify-between items-center bg-white sticky top-0 z-10">
              <h3 className="text-xl font-black text-gray-900 tracking-tight">{editingOrder ? 'EDIT ORDER' : 'CREATE NEW ORDER'}</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-900 transition-colors p-1"><X size={24} /></button>
            </div>
            
            <form onSubmit={handleSubmit} className="p-8 bg-white overflow-y-auto max-h-[calc(90vh-76px)]">
              {/* Upload OR Manual toggle */}
              {!editingOrder && (
                <div className="mb-6 flex items-center justify-between gap-3">
                  <div className="inline-flex bg-gray-100 rounded-xl p-1 border border-gray-200">
                    <button
                      type="button"
                      onClick={() => setEntryMode('upload')}
                      className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-colors ${
                        entryMode === 'upload' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
                      }`}
                    >
                      Upload
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntryMode('manual')}
                      className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-colors ${
                        entryMode === 'manual' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
                      }`}
                    >
                      Manual
                    </button>
                  </div>
                  <p className="text-xs text-gray-400 font-bold hidden sm:block">
                    Choose <span className="font-black text-gray-600">one</span>: Upload <span className="font-black text-gray-600">OR</span> Manual
                  </p>
                </div>
              )}

              {/* Upload Section */}
              {!editingOrder && entryMode === 'upload' && (
                <div className="mb-8 p-6 border-2 border-dashed border-gray-200 rounded-xl bg-gray-50 flex flex-col items-center justify-center gap-3 group hover:border-blue-400 transition-colors cursor-pointer relative"
                     onClick={() => fileInputRef.current?.click()}>
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    className="hidden" 
                    accept=".pdf,image/*" 
                    onChange={handleFileUpload}
                  />
                  {isExtracting ? (
                    <div className="flex flex-col items-center gap-2">
                      <Loader2 size={32} className="text-blue-600 animate-spin" />
                      <p className="text-sm font-black text-blue-600 animate-pulse">EXTRACTING DETAILS...</p>
                    </div>
                  ) : (
                    <>
                      <div className="p-3 bg-white rounded-full shadow-sm text-blue-600 group-hover:scale-110 transition-transform">
                        <FileUp size={24} />
                      </div>
                      <div className="text-center">
                        <p className="text-sm font-black text-gray-900">UPLOAD PURCHASE ORDER (PDF/IMAGE)</p>
                        <p className="text-xs text-gray-500 font-bold mt-1">Upload will import all rows automatically and close this modal.</p>
                      </div>
                    </>
                  )}
                  <div className="absolute top-2 right-2">
                    <Sparkles size={16} className="text-blue-500 opacity-50" />
                  </div>
                </div>
              )}

              {/* OR separator */}
              {!editingOrder && (
                <div className="mb-8 flex items-center gap-4">
                  <div className="h-px flex-1 bg-gray-100" />
                  <span className="text-[10px] font-black text-gray-400 uppercase tracking-[0.3em]">OR</span>
                  <div className="h-px flex-1 bg-gray-100" />
                </div>
              )}

              {!editingOrder && entryMode !== 'manual' && (
                <div className="mb-6 p-4 bg-gray-50 border border-gray-100 rounded-xl text-sm text-gray-600 font-bold">
                  Switch to <span className="font-black text-gray-900">Manual</span> to fill the form below.
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Customer</label>
                  <select 
                    required
                    disabled={!isManualEnabled}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white"
                    value={formData.customerId}
                    onChange={e => setFormData({ ...formData, customerId: e.target.value })}
                  >
                    <option value="">Select Customer</option>
                    {customerOptions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Product</label>
                  <select 
                    required
                    disabled={!isManualEnabled}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white"
                    value={formData.productId}
                    onChange={e => setFormData({ ...formData, productId: e.target.value })}
                  >
                    <option value="">Select Product</option>
                    {productOptions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Shade / Color</label>
                  <input 
                    required
                    disabled={!isManualEnabled}
                    type="text"
                    placeholder="e.g. Royal Blue"
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white placeholder:text-gray-300"
                    value={formData.shade}
                    onChange={e => setFormData({ ...formData, shade: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Quantity</label>
                    <input 
                      required
                      disabled={!isManualEnabled}
                      type="number"
                      className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white"
                      value={formData.quantity}
                      onChange={e => setFormData({ ...formData, quantity: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Unit</label>
                    <select 
                      disabled={!isManualEnabled}
                      className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white"
                      value={formData.unit}
                      onChange={e => setFormData({ ...formData, unit: e.target.value })}
                    >
                      <option value="Kg">Kg</option>
                      <option value="Mtrs">Mtrs</option>
                      <option value="Pieces">Pieces</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Delivery Date</label>
                  <input 
                    disabled={!isManualEnabled}
                    type="date"
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white"
                    value={formData.deliveryDate}
                    onChange={e => setFormData({ ...formData, deliveryDate: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Priority</label>
                  <select
                    disabled={!isManualEnabled}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white"
                    value={formData.priority as any}
                    onChange={e => setFormData({ ...formData, priority: e.target.value as any })}
                  >
                    {(['High', 'Medium', 'Low'] as const).map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Initial Status</label>
                  <select 
                    disabled={!isManualEnabled}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white"
                    value={formData.status}
                    onChange={e => setFormData({ ...formData, status: e.target.value as OrderStatus })}
                  >
                    {Object.values(OrderStatus).map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              {/* Attachments */}
              <div className="mt-6 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Photos</label>
                  <span className="text-[10px] font-black text-gray-400">
                    {(formData.attachments?.length ?? 0)} file(s)
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <label className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border-2 font-black text-xs uppercase tracking-widest cursor-pointer transition-colors ${
                    isManualEnabled ? 'bg-white border-gray-100 hover:border-gray-300 text-gray-800' : 'bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed'
                  }`}>
                    <ImageIcon size={16} />
                    Upload Photos
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*"
                      multiple
                      disabled={!isManualEnabled}
                      onChange={(e) => {
                        handleAddAttachments(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <p className="text-xs text-gray-400 font-bold">
                    {canUseStorage() ? 'Stored in Supabase Storage.' : 'Stored locally (no Supabase configured).'}
                  </p>
                </div>

                {(formData.attachments?.length ?? 0) > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 mt-3">
                    {(formData.attachments ?? []).map(att => (
                      <div key={att.id} className="relative group border border-gray-100 rounded-xl overflow-hidden bg-gray-50">
                        <img src={att.url ?? att.dataUrl} alt={att.name} className="w-full h-20 object-cover" />
                        <button
                          type="button"
                          onClick={() => removeAttachment(att.id)}
                          className="absolute top-2 right-2 bg-white/90 border border-gray-200 rounded-lg px-2 py-1 text-[10px] font-black text-gray-700 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="mt-6 space-y-2">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Special Remarks</label>
                <textarea 
                  disabled={!isManualEnabled}
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-gray-900 font-bold bg-white placeholder:text-gray-300"
                  rows={2}
                  placeholder="Additional instructions..."
                  value={formData.remarks}
                  onChange={e => setFormData({ ...formData, remarks: e.target.value })}
                />
              </div>
              <div className="mt-8 flex justify-end gap-3">
                <button 
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-6 py-3 text-gray-500 font-black uppercase tracking-widest hover:text-gray-900 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  disabled={!isManualEnabled}
                  className="px-10 py-3 bg-slate-900 text-white font-black uppercase tracking-widest rounded-xl hover:bg-black transition-all shadow-xl active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {editingOrder ? 'UPDATE' : 'SAVE ORDER'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Orders;

