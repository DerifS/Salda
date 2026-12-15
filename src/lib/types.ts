export interface Venue {
  id: string;
  slug: string;
  name: string;
  pey_bank_account_id?: string | null;
  pey_bank_status?: string | null;
  bank_clabe_last4?: string | null;
}

export interface MenuItem {
  id: string;
  venue_id: string;
  name: string;
  category: string;
  price_cents: number;
  is_active: boolean;
}

export interface RestaurantTable {
  id: string;
  venue_id: string;
  table_number: string;
  label: string;
  active_bill_id: string | null;
}

export interface Bill {
  id: string;
  venue_id: string;
  table_id: string | null;
  short_code: string | null;
  title: string;
  status: 'OPEN' | 'SETTLED' | 'CLOSED';
  is_total_only: boolean;
  tip_cents: number;
  created_at: string;
}

export interface BillItem {
  id: string;
  bill_id: string;
  name: string;
  amount_cents: number;
  split_label: string | null;
  split_group_id: string | null;
  status: 'AVAILABLE' | 'RESERVED' | 'PAID';
  payment_id: string | null;
  paid_by: string | null;
  payment_method: 'CODI' | 'CASH' | null;
  reserved_by: string | null;
  reserved_until: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  bill_id: string;
  payer_name: string;
  method: 'CODI_QR' | 'CODI_PN' | 'CASH';
  subtotal_cents: number;
  tip_cents: number;
  total_cents: number;
  status: 'PENDING' | 'PAID' | 'CANCELLED' | 'EXPIRED';
  pey_transaction_id: string | null;
  pey_qr_string: string | null;
  expires_at: string | null;
  paid_at: string | null;
  created_at: string;
}

export function formatMxn(cents: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
  }).format(cents / 100);
}