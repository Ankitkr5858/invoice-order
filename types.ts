
export enum UserRole {
  ADMIN = 'Admin',
  MANAGER = 'Manager',
  STAFF = 'Staff',
  VIEWER = 'Viewer'
}

export interface User {
  id: string;
  username: string;
  role: UserRole;
  email: string;
}

export enum OrderStatus {
  NEW = 'New',
  RM_CHECK = 'Raw Material Check',
  DYE_OUT = 'Dye Out',
  DYE_IN = 'Dye In',
  PROCESSING = 'Processing',
  PACKAGING = 'Packaging',
  DISPATCH = 'Dispatch',
  CLOSED = 'Closed'
}

export type OrderPriority = 'High' | 'Medium' | 'Low';

export interface OrderAttachment {
  id: string;
  name: string;
  // Either local base64 (demo) or Supabase Storage URL.
  dataUrl?: string; // base64 data URL (image/*)
  url?: string; // public URL from Storage
  storagePath?: string; // path inside the bucket (used for deletion)
}

export interface MasterItem {
  id: string;
  name: string;
}

export interface Product extends MasterItem {
  category: string;
}

export interface Order {
  id: string;
  orderNo: string;
  orderDate: string;
  customerId: string;
  productId: string;
  shade: string;
  quantity: number;
  unit: string;
  deliveryDate: string;
  status: OrderStatus;
  priority: OrderPriority;
  remarks: string;
  attachments?: OrderAttachment[];
  statusHistory?: ProductionLog[]; // stage movement stamps
  isDelayed?: boolean;
}

export interface Customer extends MasterItem {
  contact: string;
}

export interface Vendor extends MasterItem {
  contact: string;
}

export interface ProductionLog {
  orderId: string;
  timestamp: string;
  status: OrderStatus;
  user: string;
  remarks: string;
}

export interface PartyDetails {
  name: string;
  address: string;
  gstin: string;
  contact: string;
  state: string;
  stateCode: string;
}

export interface InvoiceItem {
  lineNo: number;
  description: string;
  hsn: string;
  quantity: number;
  unit: string;
  rate: number;
  gstPercent: number;
  taxableValue: number;
}

export interface InvoiceTotals {
  totalQty: number | null;
  netTaxableAmount: number | null;
  igst: number | null;
  grandTotal: number | null;
}

export interface SellerDetails {
  name: string;
  gstin: string;
  contact: string;
  email: string;
  website: string;
  address: string;
  state: string;
  stateCode: string;
}

export interface InvoiceExtract {
  piNo: string | null;
  piDate: string | null; // ISO yyyy-mm-dd
  piDateHuman: string | null;
  reverseCharge: string | null;
  placeOfSupply: string | null;
  seller: SellerDetails;
  billTo: PartyDetails;
  shipTo: PartyDetails;
  items: InvoiceItem[];
  totals: InvoiceTotals;
  rawText: string;
}

