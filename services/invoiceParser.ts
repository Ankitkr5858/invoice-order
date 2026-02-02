import type { InvoiceExtract, InvoiceItem, PartyDetails } from '../types';

function clean(s: string): string {
  return s.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim();
}

function parseMoney(value: string | undefined): number | null {
  if (!value) return null;
  const n = Number(value.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function parseDateLike(value: string | undefined): string | null {
  if (!value) return null;
  // Example: "17 Jan 2026"
  const d = new Date(value);
  if (Number.isFinite(d.getTime())) return d.toISOString().slice(0, 10);
  return null;
}

function findFirst(re: RegExp, text: string): string | null {
  const m = text.match(re);
  return m?.[1] ? clean(m[1]) : null;
}

function parseParty(block: string): PartyDetails {
  const name = findFirst(/Name:\s*([^\n]+?)(?:Address:|\n|$)/i, block) ?? '';
  const address = findFirst(/Address:\s*([^\n]+?)(?:GSTIN:|\n|$)/i, block) ?? '';
  const gstin = findFirst(/GSTIN:\s*([A-Z0-9]{10,20})/i, block) ?? '';
  const contact = findFirst(/Contact:\s*([0-9+\- ]{6,})/i, block) ?? '';
  const state = findFirst(/State:\s*([A-Za-z ]+)/i, block) ?? '';
  const stateCode = findFirst(/Code:\s*([0-9]{1,3})/i, block) ?? '';
  return { name, address, gstin, contact, state: clean(state), stateCode };
}

function tryParseItemLine(line: string): InvoiceItem | null {
  const normalized = clean(line.replace(/\|/g, ' '));
  if (!/^\d+\s+/.test(normalized)) return null;
  if (!/\b\d{6,10}\b/.test(normalized)) return null; // HSN-ish

  const tokens = normalized.split(' ').filter(Boolean);
  const lineNo = Number(tokens[0]);
  if (!Number.isFinite(lineNo)) return null;

  // Locate HSN (prefer 8 digits)
  let hsnIndex = tokens.findIndex((t, idx) => idx > 0 && /^\d{8}$/.test(t));
  if (hsnIndex === -1) hsnIndex = tokens.findIndex((t, idx) => idx > 0 && /^\d{6,10}$/.test(t));
  if (hsnIndex === -1) return null;
  const hsn = tokens[hsnIndex];

  const afterHsn = tokens.slice(hsnIndex + 1);
  const moneyLike = (t: string) => /^-?\d{1,3}(?:,\d{3})*(?:\.\d+)?$/.test(t) || /^-?\d+(?:\.\d+)?$/.test(t);
  const numbers = afterHsn.filter(moneyLike);
  if (numbers.length < 3) return null;

  const taxableValue = parseMoney(numbers[numbers.length - 1]);
  const gstPercent = parseMoney(numbers[numbers.length - 2]);
  const rate = parseMoney(numbers[numbers.length - 3]);
  if (taxableValue == null || gstPercent == null || rate == null) return null;

  // Quantity + unit are at the start of afterHsn (typically "2 KGS")
  const qty = parseMoney(afterHsn[0]);
  const unit = afterHsn[1] && !moneyLike(afterHsn[1]) ? afterHsn[1] : '';
  if (qty == null) return null;

  const description = clean(tokens.slice(1, hsnIndex).join(' '));
  if (!description) return null;

  return {
    lineNo,
    description,
    hsn,
    quantity: qty,
    unit,
    rate,
    gstPercent,
    taxableValue,
  };
}

export function parseLatifiPerformaInvoice(rawText: string): InvoiceExtract {
  const text = clean(rawText.replace(/\r/g, '\n')).replace(/\n+/g, '\n');

  const piNo = findFirst(/\bPI No:\s*([A-Z0-9\/\-]+)\b/i, text);
  const piDateHuman = findFirst(/\bPI Date:\s*([0-9]{1,2}\s+[A-Za-z]{3}\s+[0-9]{4})\b/i, text);
  const reverseCharge = findFirst(/\bReverse Charge:\s*([A-Z])\b/i, text);
  const placeOfSupply = findFirst(/\bPlace Of Supply:\s*([^\n]+?)\b(?:S\.?No\.|Bill to Party|Ship To Party|$)/i, text);

  const seller = {
    name: findFirst(/^\s*#?\s*([A-Z][A-Z0-9 &]+LLP)\s*$/m, text) ?? 'LATIFI SILK EXPORTS LLP',
    gstin: findFirst(/\bGSTIN:\s*([A-Z0-9]{10,20})\b/i, text) ?? '',
    contact: findFirst(/\bTel:\s*([0-9+\- ]{6,})\b/i, text) ?? '',
    email: findFirst(/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i, text) ?? '',
    website: findFirst(/\b(www\.[^\s]+)\b/i, text) ?? '',
    address: findFirst(/\bLATIFI SILK EXPORTS LLP\s+([^\n]+)\b/i, text) ?? '',
    state: findFirst(/\bState:\s*([A-Za-z ]+)\s+Code:\s*([0-9]{1,3})/i, text)?.split(' Code: ')[0] ?? '',
    stateCode: findFirst(/\bState:\s*[A-Za-z ]+\s+Code:\s*([0-9]{1,3})/i, text) ?? '',
  };

  const billToBlock = (() => {
    const m = text.match(/Bill to Party Name:\s*([\s\S]*?)\s*Ship To Party Name:/i);
    return m?.[1] ? clean(m[1]) : '';
  })();
  const shipToBlock = (() => {
    const m = text.match(/Ship To Party Name:\s*([\s\S]*?)\s*S\.No\./i);
    return m?.[1] ? clean(m[1]) : '';
  })();

  const billTo = billToBlock ? parseParty(`Name: ${billToBlock}`) : { name: '', address: '', gstin: '', contact: '', state: '', stateCode: '' };
  const shipTo = shipToBlock ? parseParty(`Name: ${shipToBlock}`) : { name: '', address: '', gstin: '', contact: '', state: '', stateCode: '' };

  const items: InvoiceItem[] = [];
  const lines = text.split('\n').map(clean).filter(Boolean);
  for (const line of lines) {
    const item = tryParseItemLine(line);
    if (item) items.push(item);
  }

  // Deduplicate by lineNo (PDF extraction sometimes duplicates lines)
  const uniqueItems = Array.from(
    new Map(items.map(it => [it.lineNo, it])).values()
  ).sort((a, b) => a.lineNo - b.lineNo);

  const netTaxableAmount =
    parseMoney(findFirst(/\bNet Taxable Amount\b[\s\S]{0,80}?(\d[\d,]*\.\d{2}|\d[\d,]*)\b/i, text) ?? undefined) ??
    parseMoney(findFirst(/\bNet Taxable Amount\b[\s\S]{0,80}?(\d[\d,]*)\b/i, text) ?? undefined);

  const igst = parseMoney(findFirst(/\bIGST\b[\s\S]{0,40}?(\d[\d,]*\.\d{2}|\d[\d,]*)\b/i, text) ?? undefined);
  const grandTotal = parseMoney(findFirst(/\bGrand Total\b[\s\S]{0,40}?(\d[\d,]*\.\d{2}|\d[\d,]*)\b/i, text) ?? undefined);

  const totalQty = (() => {
    const m = text.match(/\bTotal\b[\s\S]{0,120}?\b(\d+(?:\.\d+)?)\b[\s\S]{0,40}?\b(\d[\d,]*\.\d{2}|\d[\d,]*)\b/i);
    return m?.[1] ? parseMoney(m[1]) : null;
  })();

  return {
    piNo,
    piDate: parseDateLike(piDateHuman),
    piDateHuman,
    reverseCharge,
    placeOfSupply,
    seller,
    billTo,
    shipTo,
    items: uniqueItems,
    totals: {
      totalQty,
      netTaxableAmount,
      igst,
      grandTotal,
    },
    rawText,
  };
}

