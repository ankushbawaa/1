import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { OrderActivityLogRecord } from '../types';

export async function recordOrderActivity(params: {
  orderId: string;
  orderNumber: string;
  action: OrderActivityLogRecord['action'];
  title: string;
  detail: string;
  performedBy: string;
}): Promise<string | null> {
  try {
    const nowIso = new Date().toISOString();
    const docRef = await addDoc(collection(db, 'orderActivities'), {
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      action: params.action,
      title: params.title.slice(0, 100),
      detail: params.detail.slice(0, 400),
      performedBy: params.performedBy.slice(0, 120),
      timestampIso: nowIso,
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (err) {
    console.error('Failed to record order activity:', err);
    return null;
  }
}

export async function fetchOrderActivities(
  orderId: string
): Promise<OrderActivityLogRecord[]> {
  try {
    const q = query(
      collection(db, 'orderActivities'),
      where('orderId', '==', orderId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<OrderActivityLogRecord, 'id'>),
    }));
  } catch (err) {
    // Fallback query if composite index is pending
    try {
      const fallbackQ = query(
        collection(db, 'orderActivities'),
        where('orderId', '==', orderId),
        limit(50)
      );
      const snap = await getDocs(fallbackQ);
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OrderActivityLogRecord, 'id'>),
      }));
      return list.sort((a, b) => (b.timestampIso || '').localeCompare(a.timestampIso || ''));
    } catch {
      return [];
    }
  }
}

export async function fetchRecentActivities(
  maxCount = 60
): Promise<OrderActivityLogRecord[]> {
  try {
    const q = query(
      collection(db, 'orderActivities'),
      orderBy('createdAt', 'desc'),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<OrderActivityLogRecord, 'id'>),
    }));
  } catch {
    return [];
  }
}
