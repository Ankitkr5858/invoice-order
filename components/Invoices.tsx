import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Database, FileUp, Loader2, RefreshCw, Save, Search } from 'lucide-react';
import type { InvoiceExtract } from '../types';
import { extractPdfText } from '../services/pdfText';
import { parseLatifiPerformaInvoice } from '../services/invoiceParser';
import { listInvoices, saveInvoiceExtract, getInvoiceWithItems, type InvoiceRowSummary } from '../services/invoicesDb';
import { supabase } from '../services/supabase';

const money = (n: number | null | undefined) =>
  typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—';

const Invoices: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [extract, setExtract] = useState<InvoiceExtract | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const [isLoadingList, setIsLoadingList] = useState(false);
  const [invoices, setInvoices] = useState<InvoiceRowSummary[]>([]);
  const [search, setSearch] = useState('');

  const supabaseReady = !!supabase;

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter(i => i.pi_no.toLowerCase().includes(q));
  }, [invoices, search]);

  const refreshList = async () => {
    if (!supabaseReady) return;
    setIsLoadingList(true);
    try {
      setInvoices(await listInvoices(50));
    } finally {
      setIsLoadingList(false);
    }
  };

  useEffect(() => {
    refreshList().catch(console.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabaseReady]);

  const onPick = () => fileInputRef.current?.click();

  const onFile = async (file: File) => {
    setParseError(null);
    setSaveMsg(null);
    setIsParsing(true);
    try {
      const text = await extractPdfText(file);
      const parsed = parseLatifiPerformaInvoice(text);
      setExtract(parsed);
      if (!parsed.piNo || parsed.items.length === 0) {
        setParseError('Parsed the PDF, but PI No or line-items are missing. Check the PDF text layer (it may be scanned).');
      }
    } catch (e: any) {
      console.error(e);
      setParseError(e?.message ?? 'Failed to parse PDF.');
      setExtract(null);
    } finally {
      setIsParsing(false);
    }
  };

  const onSave = async () => {
    if (!extract) return;
    setIsSaving(true);
    setSaveMsg(null);
    try {
      const id = await saveInvoiceExtract(extract);
      setSaveMsg(`Saved to database (id: ${id})`);
      await refreshList();
    } catch (e: any) {
      console.error(e);
      setSaveMsg(e?.message ?? 'Save failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const onLoad = async (invoiceId: string) => {
    setSaveMsg(null);
    setParseError(null);
    setIsParsing(true);
    try {
      const { invoice, items } = await getInvoiceWithItems(invoiceId);
      const loaded: InvoiceExtract = {
        piNo: invoice.pi_no ?? null,
        piDate: invoice.pi_date ?? null,
        piDateHuman: invoice.pi_date ? new Date(invoice.pi_date).toDateString() : null,
        reverseCharge: invoice.reverse_charge ?? null,
        placeOfSupply: invoice.place_of_supply ?? null,
        seller: {
          name: invoice.seller_name ?? '',
          gstin: invoice.seller_gstin ?? '',
          contact: invoice.seller_contact ?? '',
          email: invoice.seller_email ?? '',
          website: invoice.seller_website ?? '',
          address: invoice.seller_address ?? '',
          state: invoice.seller_state ?? '',
          stateCode: invoice.seller_state_code ?? '',
        },
        billTo: {
          name: invoice.bill_to_name ?? '',
          address: invoice.bill_to_address ?? '',
          gstin: invoice.bill_to_gstin ?? '',
          contact: invoice.bill_to_contact ?? '',
          state: invoice.bill_to_state ?? '',
          stateCode: invoice.bill_to_state_code ?? '',
        },
        shipTo: {
          name: invoice.ship_to_name ?? '',
          address: invoice.ship_to_address ?? '',
          gstin: invoice.ship_to_gstin ?? '',
          contact: invoice.ship_to_contact ?? '',
          state: invoice.ship_to_state ?? '',
          stateCode: invoice.ship_to_state_code ?? '',
        },
        items: (items ?? []).map((it: any) => ({
          lineNo: it.line_no,
          description: it.product_description,
          hsn: it.hsn ?? '',
          quantity: Number(it.quantity ?? 0),
          unit: it.unit ?? '',
          rate: Number(it.rate ?? 0),
          gstPercent: Number(it.gst_percent ?? 0),
          taxableValue: Number(it.taxable_value ?? 0),
        })),
        totals: {
          totalQty: invoice.total_qty != null ? Number(invoice.total_qty) : null,
          netTaxableAmount: invoice.net_taxable_amount != null ? Number(invoice.net_taxable_amount) : null,
          igst: invoice.igst != null ? Number(invoice.igst) : null,
          grandTotal: invoice.grand_total != null ? Number(invoice.grand_total) : null,
        },
        rawText: invoice.raw_text ?? '',
      };
      setExtract(loaded);
    } catch (e: any) {
      console.error(e);
      setParseError(e?.message ?? 'Failed to load invoice.');
    } finally {
      setIsParsing(false);
    }
  };

  return (
    <div className="space-y-6">
      {!supabaseReady && (
        <div className="bg-amber-50 border-l-4 border-amber-400 p-4 rounded-r-xl">
          <div className="flex items-center gap-3">
            <Database className="text-amber-700" size={20} />
            <p className="text-sm text-amber-800 font-bold">
              Supabase not configured. Set <span className="font-black">VITE_SUPABASE_URL</span> and <span className="font-black">VITE_SUPABASE_ANON_KEY</span> to enable saving & listing invoices.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upload + Parsed Header */}
        <div className="lg:col-span-2 space-y-6">
          <div
            className="bg-white border-2 border-dashed border-gray-200 rounded-2xl p-8 flex flex-col items-center justify-center gap-3 hover:border-blue-400 transition-colors cursor-pointer"
            onClick={onPick}
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept=".pdf"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
              }}
            />
            {isParsing ? (
              <>
                <Loader2 size={32} className="text-blue-600 animate-spin" />
                <p className="text-sm font-black text-blue-600 animate-pulse">READING & PARSING PDF...</p>
              </>
            ) : (
              <>
                <div className="p-3 bg-gray-50 rounded-full text-blue-600">
                  <FileUp size={24} />
                </div>
                <div className="text-center">
                  <p className="text-sm font-black text-gray-900">UPLOAD INVOICE PDF (PI)</p>
                  <p className="text-xs text-gray-500 font-bold mt-1">We’ll auto-extract PI No, dates, parties, totals, and all line-items.</p>
                </div>
              </>
            )}
          </div>

          {parseError && (
            <div className="bg-red-50 border border-red-100 text-red-700 p-4 rounded-xl text-sm font-bold">
              {parseError}
            </div>
          )}

          {extract && (
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-6 py-5 border-b border-gray-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div>
                  <div className="text-xs font-black text-gray-400 uppercase tracking-widest">Performa Invoice</div>
                  <div className="text-xl font-black text-gray-900">{extract.piNo ?? '—'}</div>
                  <div className="text-sm text-gray-500 font-bold">
                    PI Date: <span className="text-gray-900">{extract.piDateHuman ?? extract.piDate ?? '—'}</span>
                    {extract.placeOfSupply ? <span className="ml-3 text-gray-400">•</span> : null}
                    {extract.placeOfSupply ? <span className="ml-3">Place of Supply: <span className="text-gray-900">{extract.placeOfSupply}</span></span> : null}
                  </div>
                </div>

                <div className="flex gap-3">
                  <button
                    onClick={onSave}
                    disabled={!supabaseReady || isSaving || !extract.piNo}
                    className="px-5 py-2.5 bg-slate-900 text-white font-black rounded-xl hover:bg-black transition-all shadow-xl disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
                  >
                    {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                    SAVE TO DB
                  </button>
                  <button
                    onClick={() => setExtract(null)}
                    className="px-5 py-2.5 bg-white text-gray-700 font-black rounded-xl border-2 border-gray-100 hover:border-gray-300 transition-all"
                  >
                    CLEAR
                  </button>
                </div>
              </div>

              {saveMsg && (
                <div className="px-6 py-3 bg-emerald-50 text-emerald-800 text-sm font-bold border-b border-emerald-100">
                  {saveMsg}
                </div>
              )}

              <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-gray-50 rounded-xl p-4 border border-gray-100">
                  <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Bill To</div>
                  <div className="text-sm font-black text-gray-900 mt-1">{extract.billTo.name || '—'}</div>
                  <div className="text-xs text-gray-600 font-bold mt-1">{extract.billTo.address || '—'}</div>
                  <div className="text-xs text-gray-500 font-bold mt-2">
                    GSTIN: <span className="text-gray-900">{extract.billTo.gstin || '—'}</span>
                  </div>
                </div>
                <div className="bg-gray-50 rounded-xl p-4 border border-gray-100">
                  <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Ship To</div>
                  <div className="text-sm font-black text-gray-900 mt-1">{extract.shipTo.name || '—'}</div>
                  <div className="text-xs text-gray-600 font-bold mt-1">{extract.shipTo.address || '—'}</div>
                  <div className="text-xs text-gray-500 font-bold mt-2">
                    GSTIN: <span className="text-gray-900">{extract.shipTo.gstin || '—'}</span>
                  </div>
                </div>
              </div>

              <div className="px-6 pb-6">
                <div className="overflow-x-auto bg-white border border-gray-100 rounded-xl">
                  <table className="w-full text-left">
                    <thead className="bg-gray-50 text-gray-500 text-xs font-black border-b border-gray-100 uppercase tracking-wider">
                      <tr>
                        <th className="px-4 py-3">S.No</th>
                        <th className="px-4 py-3">Product Description</th>
                        <th className="px-4 py-3">HSN</th>
                        <th className="px-4 py-3">Qty</th>
                        <th className="px-4 py-3">Rate</th>
                        <th className="px-4 py-3">GST%</th>
                        <th className="px-4 py-3 text-right">Taxable Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {extract.items.map((it) => (
                        <tr key={it.lineNo} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-black text-gray-900">{it.lineNo}</td>
                          <td className="px-4 py-3 font-bold text-gray-800">{it.description}</td>
                          <td className="px-4 py-3 font-bold text-gray-700">{it.hsn}</td>
                          <td className="px-4 py-3 font-black text-gray-900">{it.quantity} <span className="text-gray-400 font-bold">{it.unit}</span></td>
                          <td className="px-4 py-3 font-bold text-gray-800">{money(it.rate)}</td>
                          <td className="px-4 py-3 font-bold text-gray-800">{money(it.gstPercent)}</td>
                          <td className="px-4 py-3 text-right font-black text-gray-900">{money(it.taxableValue)}</td>
                        </tr>
                      ))}
                      {extract.items.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-6 py-10 text-center text-gray-400 font-bold">
                            No line-items detected.
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot className="bg-gray-50 border-t border-gray-100">
                      <tr>
                        <td colSpan={3} className="px-4 py-3 text-xs font-black text-gray-500 uppercase tracking-wider">Totals</td>
                        <td className="px-4 py-3 font-black text-gray-900">{extract.totals.totalQty ?? '—'}</td>
                        <td colSpan={2} className="px-4 py-3 text-xs font-black text-gray-500 uppercase tracking-wider">Net Taxable</td>
                        <td className="px-4 py-3 text-right font-black text-gray-900">{money(extract.totals.netTaxableAmount)}</td>
                      </tr>
                      <tr>
                        <td colSpan={6} className="px-4 py-3 text-xs font-black text-gray-500 uppercase tracking-wider">IGST</td>
                        <td className="px-4 py-3 text-right font-black text-gray-900">{money(extract.totals.igst)}</td>
                      </tr>
                      <tr>
                        <td colSpan={6} className="px-4 py-3 text-xs font-black text-gray-500 uppercase tracking-wider">Grand Total</td>
                        <td className="px-4 py-3 text-right font-black text-gray-900">{money(extract.totals.grandTotal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Saved invoices list */}
        <div className="space-y-4">
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <div className="text-xs font-black text-gray-400 uppercase tracking-widest">Database</div>
                <div className="text-lg font-black text-gray-900">Saved Invoices</div>
              </div>
              <button
                onClick={refreshList}
                disabled={!supabaseReady || isLoadingList}
                className="p-2 rounded-xl hover:bg-gray-50 text-gray-700 disabled:opacity-40"
                title="Refresh"
              >
                <RefreshCw size={18} className={isLoadingList ? 'animate-spin' : ''} />
              </button>
            </div>

            <div className="p-4 border-b border-gray-100">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                <input
                  className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-600 text-sm font-bold"
                  placeholder="Search PI No..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="divide-y divide-gray-50">
              {!supabaseReady && (
                <div className="p-5 text-sm text-gray-400 font-bold">Connect Supabase to see saved invoices.</div>
              )}
              {supabaseReady && filteredInvoices.length === 0 && (
                <div className="p-5 text-sm text-gray-400 font-bold">No invoices saved yet.</div>
              )}
              {supabaseReady && filteredInvoices.map(inv => (
                <button
                  key={inv.id}
                  onClick={() => onLoad(inv.id)}
                  className="w-full text-left p-4 hover:bg-gray-50 transition-colors"
                >
                  <div className="font-black text-gray-900">{inv.pi_no}</div>
                  <div className="text-xs text-gray-500 font-bold">
                    {inv.pi_date ?? '—'} <span className="text-gray-300 mx-2">•</span> Total: <span className="text-gray-900">{money(inv.grand_total)}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Invoices;

