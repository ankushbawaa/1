import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { NotificationEventKey, NotificationSettings } from '../types';

export interface DispatchNotificationInput {
  event: NotificationEventKey;
  orderNumber: string;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  whatsappOptIn?: boolean;
  totalAmount?: number;
  statusLabel: string;
  awbNumber?: string;
  courierName?: string;
  itemsSummary?: string;
  trackingUrl?: string;
  settings?: NotificationSettings | null;
}

interface DispatchChannelResult {
  channel: 'email' | 'whatsapp';
  recipient: string;
  status: 'sent' | 'failed' | 'skipped' | 'not_configured';
  detail: string;
}

export async function dispatchOrderNotification(
  input: DispatchNotificationInput
): Promise<DispatchChannelResult[]> {
  try {
    const res = await fetch('/api/notifications/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: input.event,
        orderNumber: input.orderNumber,
        customerName: input.customerName,
        customerEmail: input.customerEmail || '',
        customerPhone: input.customerPhone,
        whatsappOptIn: Boolean(input.whatsappOptIn),
        totalAmount: input.totalAmount ?? 0,
        statusLabel: input.statusLabel,
        awbNumber: input.awbNumber || '',
        courierName: input.courierName || '',
        itemsSummary: input.itemsSummary || '',
        trackingUrl:
          input.trackingUrl || `${window.location.origin}/#track-order`,
        emailEnabled: input.settings ? input.settings.emailEnabled : true,
        whatsappEnabled: input.settings ? input.settings.whatsappEnabled : true,
        eventEnabled: input.settings
          ? Boolean(input.settings.events[input.event])
          : true,
      }),
    });

    if (!res.ok) return [];
    const data = (await res.json()) as { results?: DispatchChannelResult[] };
    const results = Array.isArray(data.results) ? data.results : [];

    // Persist audit history for admin dashboard (non-blocking)
    const nowIso = new Date().toISOString();
    await Promise.all(
      results.map((r) =>
        addDoc(collection(db, 'notificationLogs'), {
          orderNumber: input.orderNumber,
          event: input.event,
          channel: r.channel,
          recipient: r.recipient.slice(0, 120),
          status: r.status,
          detail: r.detail.slice(0, 220),
          createdAtIso: nowIso,
          createdAt: serverTimestamp(),
        }).catch(() => undefined)
      )
    );

    return results;
  } catch {
    return [];
  }
}
