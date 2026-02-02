import type { InvoiceExtract } from '../types';
import { requireSupabase } from './supabase';

export interface InvoiceRowSummary {
  id: string;
  pi_no: string;
  pi_date: string | null;
  grand_total: number | null;
  created_at: string;
}

export interface InvoiceWithItemsRow {
  invoice: any;
  items: any[];
}

export async function listInvoices(limit = 25): Promise<InvoiceRowSummary[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('invoices')
    .select('id,pi_no,pi_date,grand_total,created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as InvoiceRowSummary[];
}

export async function getInvoiceWithItems(invoiceId: string): Promise<InvoiceWithItemsRow> {
  const supabase = requireSupabase();
  const { data: invoice, error: invErr } = await supabase
    .from('invoices')
    .select('*')
    .eq('id', invoiceId)
    .single();
  if (invErr) throw invErr;

  const { data: items, error: itemsErr } = await supabase
    .from('invoice_items')
    .select('*')
    .eq('invoice_id', invoiceId)
    .order('line_no', { ascending: true });
  if (itemsErr) throw itemsErr;

  return { invoice, items: items ?? [] };
}

export async function saveInvoiceExtract(extract: InvoiceExtract): Promise<string> {
  if (!extract.piNo) throw new Error('PI No missing in parsed invoice; cannot save.');

  const supabase = requireSupabase();

  const invoicePayload = {
    pi_no: extract.piNo,
    pi_date: extract.piDate,
    reverse_charge: extract.reverseCharge,
    place_of_supply: extract.placeOfSupply,

    seller_name: extract.seller.name,
    seller_gstin: extract.seller.gstin,
    seller_contact: extract.seller.contact,
    seller_email: extract.seller.email,
    seller_website: extract.seller.website,
    seller_address: extract.seller.address,
    seller_state: extract.seller.state,
    seller_state_code: extract.seller.stateCode,

    bill_to_name: extract.billTo.name,
    bill_to_address: extract.billTo.address,
    bill_to_gstin: extract.billTo.gstin,
    bill_to_contact: extract.billTo.contact,
    bill_to_state: extract.billTo.state,
    bill_to_state_code: extract.billTo.stateCode,

    ship_to_name: extract.shipTo.name,
    ship_to_address: extract.shipTo.address,
    ship_to_gstin: extract.shipTo.gstin,
    ship_to_contact: extract.shipTo.contact,
    ship_to_state: extract.shipTo.state,
    ship_to_state_code: extract.shipTo.stateCode,

    total_qty: extract.totals.totalQty,
    net_taxable_amount: extract.totals.netTaxableAmount,
    igst: extract.totals.igst,
    grand_total: extract.totals.grandTotal,

    raw_text: extract.rawText,
  };

  const { data: saved, error: saveErr } = await supabase
    .from('invoices')
    .upsert(invoicePayload, { onConflict: 'pi_no' })
    .select('id')
    .single();
  if (saveErr) throw saveErr;

  const invoiceId = saved.id as string;

  // Replace line items (idempotent save).
  const { error: delErr } = await supabase.from('invoice_items').delete().eq('invoice_id', invoiceId);
  if (delErr) throw delErr;

  if (extract.items.length) {
    const itemsPayload = extract.items.map(it => ({
      invoice_id: invoiceId,
      line_no: it.lineNo,
      product_description: it.description,
      hsn: it.hsn,
      quantity: it.quantity,
      unit: it.unit,
      rate: it.rate,
      gst_percent: it.gstPercent,
      taxable_value: it.taxableValue,
    }));
    const { error: insErr } = await supabase.from('invoice_items').insert(itemsPayload);
    if (insErr) throw insErr;
  }

  return invoiceId;
}

