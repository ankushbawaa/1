/**
 * Computes a deterministic SHA-256 hex digest for Order ID + 10-digit mobile lookups.
 * Prevents exposing private customer addresses to random Order ID probing.
 */
export async function computeOrderLookupKey(
  orderNumber: string,
  phoneDigits: string
): Promise<string> {
  const cleanOrder = orderNumber.trim().toUpperCase();
  const cleanPhone = phoneDigits.replace(/\D/g, '').slice(-10);
  const input = `bawa-lookup:${cleanOrder}:${cleanPhone}`;
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface LocalGuestOrderRef {
  orderId: string;
  orderNumber: string;
  phone10: string;
  lookupKey: string;
  invoiceNumber: string;
  invoiceId: string;
  createdAtIso: string;
}

const GUEST_ORDERS_KEY = 'bawa_guest_orders_v1';

export function readLocalGuestOrders(): LocalGuestOrderRef[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as LocalGuestOrderRef[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalGuestOrder(ref: LocalGuestOrderRef): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readLocalGuestOrders().filter(
      (item) => item.orderNumber !== ref.orderNumber
    );
    window.localStorage.setItem(
      GUEST_ORDERS_KEY,
      JSON.stringify([ref, ...existing].slice(0, 30))
    );
  } catch {
    // Ignore storage quota errors
  }
}
