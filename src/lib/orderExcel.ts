import * as XLSX from 'xlsx';
import { OrderRecord } from '../types';

export const EXCEL_COLUMNS = [
  'Serial Number',
  'Order Date',
  'Order Time',
  'Order ID',
  'Customer Name',
  'Customer Mobile Number',
  'Customer Email',
  'Customer Billing Address',
  'Customer Shipping Address',
  'Product Name',
  'Product Quantity',
  'Product SKU',
  'Order Amount',
  'Payment Status',
  'Invoice Generated',
  'Invoice Email Sent',
  'Order Processing Status',
  'Packing Status',
  'Dispatch Status',
  'Courier Partner',
  'AWB / Tracking Number',
  'Dispatch Date',
  'Tracking Link',
  'Delivery Status',
  'Delivery Date',
  'Remarks',
] as const;

export interface OrderRowData {
  serial: number;
  dateStr: string;
  timeStr: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  billingAddress: string;
  shippingAddress: string;
  productNames: string;
  productQuantities: string;
  productSkus: string;
  orderAmount: number;
  paymentStatus: string;
  invoiceGenerated: string;
  invoiceEmailSent: string;
  processingStatus: string;
  packingStatus: string;
  dispatchStatus: string;
  courierPartner: string;
  awbNumber: string;
  dispatchDate: string;
  trackingLink: string;
  deliveryStatus: string;
  deliveryDate: string;
  remarks: string;
}

export function formatOrderToExcelRow(order: OrderRecord, serial: number): OrderRowData {
  let dateObj = new Date();
  if (order.createdAt) {
    try {
      dateObj = order.createdAt.toDate();
    } catch {
      // Keep fallback
    }
  }

  const dateStr = dateObj.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeStr = dateObj.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const billingAddr = [
    order.billingAddress || order.deliveryAddress,
    order.billingCity || order.city,
    order.billingState || order.shippingState,
    order.billingPostalCode || order.postalCode,
  ]
    .filter(Boolean)
    .join(', ');

  const shippingAddr = [
    order.deliveryAddress,
    order.city,
    order.shippingState,
    order.postalCode,
  ]
    .filter(Boolean)
    .join(', ');

  const productNames = (order.items || [])
    .map((i) => `${i.productName} (${i.finish})`)
    .join('; ');
  const productQuantities = (order.items || [])
    .map((i) => `${i.quantity}`)
    .join('; ');
  const productSkus = (order.items || [])
    .map((i) => i.productId.toUpperCase())
    .join('; ');

  const isPaid = order.paymentStatus === 'paid' || order.status === 'payment_verified';
  const hasInvoice = Boolean(order.invoiceNumber || order.invoiceId);
  const emailSent = order.invoiceEmailSent
    ? `✓ Sent (${order.invoiceEmailSentAt || 'Yes'})`
    : order.invoiceEmailStatus === 'failed'
    ? '✕ Failed'
    : '⧗ Pending';

  const isPacked = Boolean(order.packed);
  const isDispatched = order.status === 'dispatched' || order.status === 'out_for_delivery' || order.status === 'delivered';
  const isDelivered = order.status === 'delivered';

  return {
    serial,
    dateStr,
    timeStr,
    orderNumber: order.orderNumber,
    customerName: order.customerName || 'Guest',
    customerPhone: order.customerPhone || '—',
    customerEmail: order.customerEmail || '—',
    billingAddress: billingAddr,
    shippingAddress: shippingAddr,
    productNames,
    productQuantities,
    productSkus,
    orderAmount: Math.round(order.totalAmount || 0),
    paymentStatus: isPaid ? '✓ Paid' : `⧗ ${order.paymentStatus || 'Pending'}`,
    invoiceGenerated: hasInvoice ? `✓ Yes (${order.invoiceNumber || 'Generated'})` : '⧗ Pending',
    invoiceEmailSent: emailSent,
    processingStatus: order.processingStatus || (isDelivered ? 'Delivered' : isDispatched ? 'Dispatched' : isPacked ? 'Packed' : isPaid ? 'Confirmed' : 'Pending'),
    packingStatus: isPacked ? '✓ Packed' : '⧗ Pending',
    dispatchStatus: isDispatched ? '✓ Dispatched' : '⧗ Pending',
    courierPartner: order.courierName || '—',
    awbNumber: order.awbNumber || '—',
    dispatchDate: order.dispatchDate || (order.dispatchedAt ? order.dispatchedAt.toDate().toLocaleDateString('en-IN') : '—'),
    trackingLink: order.trackingUrl || (order.awbNumber ? `https://track.delhivery.com/p/${encodeURIComponent(order.awbNumber)}` : '—'),
    deliveryStatus: isDelivered ? '✓ Delivered' : order.status === 'cancelled' ? '✕ Cancelled' : '⧗ In Transit',
    deliveryDate: order.deliveryDate || (order.deliveredAt ? order.deliveredAt.toDate().toLocaleDateString('en-IN') : '—'),
    remarks: order.adminRemarks || order.notes || '',
  };
}

function deduplicateOrders(orders: OrderRecord[]): OrderRecord[] {
  const byNumber = new Map<string, OrderRecord>();
  orders.forEach((o) => {
    const key = (o.orderNumber || o.id).trim().toUpperCase();
    byNumber.set(key, o);
  });
  return Array.from(byNumber.values());
}

export function buildWorksheetFromOrders(orders: OrderRecord[]): XLSX.WorkSheet {
  const uniqueOrders = deduplicateOrders(orders);
  const rows = uniqueOrders.map((o, idx) => {
    const data = formatOrderToExcelRow(o, idx + 1);
    return [
      data.serial,
      data.dateStr,
      data.timeStr,
      data.orderNumber,
      data.customerName,
      data.customerPhone,
      data.customerEmail,
      data.billingAddress,
      data.shippingAddress,
      data.productNames,
      data.productQuantities,
      data.productSkus,
      data.orderAmount,
      data.paymentStatus,
      data.invoiceGenerated,
      data.invoiceEmailSent,
      data.processingStatus,
      data.packingStatus,
      data.dispatchStatus,
      data.courierPartner,
      data.awbNumber,
      data.dispatchDate,
      data.trackingLink,
      data.deliveryStatus,
      data.deliveryDate,
      data.remarks,
    ];
  });

  // Calculate sum total
  const totalAmount = uniqueOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const totalRow = [
    'TOTALS',
    `Orders: ${uniqueOrders.length}`,
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    Math.round(totalAmount),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
  ];

  const wsData = [Array.from(EXCEL_COLUMNS), ...rows, totalRow];
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Format Order Amount column (M) as INR currency & attach live SUM formula on TOTALS row
  const lastDataRow = rows.length + 1; // 1-indexed header is row 1
  const totalRowIndex = rows.length + 2;
  for (let r = 2; r <= lastDataRow; r += 1) {
    const cellRef = `M${r}`;
    if (ws[cellRef] && typeof ws[cellRef].v === 'number') {
      ws[cellRef].z = '₹#,##0';
    }
  }
  if (rows.length > 0) {
    ws[`M${totalRowIndex}`] = {
      t: 'n',
      f: `SUM(M2:M${lastDataRow})`,
      v: Math.round(totalAmount),
      z: '₹#,##0',
    };
  } else if (ws[`M${totalRowIndex}`]) {
    ws[`M${totalRowIndex}`].z = '₹#,##0';
  }

  // Column width calculations (auto-fit with safety bounds)
  const colWidths = [
    { wch: 8 },  // Serial
    { wch: 13 }, // Date
    { wch: 11 }, // Time
    { wch: 14 }, // Order ID
    { wch: 22 }, // Customer Name
    { wch: 15 }, // Phone
    { wch: 24 }, // Email
    { wch: 32 }, // Billing Address
    { wch: 32 }, // Shipping Address
    { wch: 34 }, // Products
    { wch: 10 }, // Qty
    { wch: 14 }, // SKU
    { wch: 14 }, // Amount
    { wch: 14 }, // Payment Status
    { wch: 22 }, // Invoice Generated
    { wch: 22 }, // Invoice Email
    { wch: 16 }, // Processing Status
    { wch: 14 }, // Packing Status
    { wch: 14 }, // Dispatch Status
    { wch: 16 }, // Courier
    { wch: 18 }, // AWB Number
    { wch: 14 }, // Dispatch Date
    { wch: 32 }, // Tracking Link
    { wch: 14 }, // Delivery Status
    { wch: 14 }, // Delivery Date
    { wch: 28 }, // Remarks
  ];
  ws['!cols'] = colWidths;

  // Row height hint for header row
  ws['!rows'] = [{ hpt: 24 }];

  // Auto-filter on header range (exclude totals row)
  const totalRows = wsData.length;
  if (totalRows > 1) {
    ws['!autofilter'] = { ref: `A1:Z${Math.max(2, totalRows - 1)}` };
  }

  // Freeze header row metadata
  (ws as Record<string, unknown>)['!views'] = [{ state: 'frozen', ySplit: 1 }];

  return ws;
}

/**
 * Groups orders by date key (YYYY-MM-DD)
 */
export function groupOrdersByDate(orders: OrderRecord[]): Record<string, OrderRecord[]> {
  const groups: Record<string, OrderRecord[]> = {};

  orders.forEach((order) => {
    let dateStr = 'Unknown-Date';
    if (order.createdAt) {
      try {
        const d = order.createdAt.toDate();
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        dateStr = `${y}-${m}-${day}`;
      } catch {
        // Fallback
      }
    }
    if (!groups[dateStr]) groups[dateStr] = [];
    groups[dateStr].push(order);
  });

  return groups;
}

/**
 * Downloads a complete Multi-Date Register Workbook
 * Creates a tab for each date plus a consolidated Master Sheet!
 */
export function exportDateWiseRegisterWorkbook(
  orders: OrderRecord[],
  options?: { workbookTitle?: string; selectedDateKey?: string }
): void {
  const wb = XLSX.utils.book_new();
  const dateGroups = groupOrdersByDate(orders);
  const sortedDates = Object.keys(dateGroups).sort().reverse();

  // If specific date requested, export that sheet first
  if (options?.selectedDateKey && dateGroups[options.selectedDateKey]) {
    const sheetOrders = dateGroups[options.selectedDateKey];
    const ws = buildWorksheetFromOrders(sheetOrders);
    const tabName = formatDateKeyToTabName(options.selectedDateKey);
    XLSX.utils.book_append_sheet(wb, ws, tabName.slice(0, 31));
  } else {
    // 1. Consolidated Master Register Tab
    const masterWs = buildWorksheetFromOrders(orders);
    XLSX.utils.book_append_sheet(wb, masterWs, 'Master Register');

    // 2. Individual daily sheets (up to top 15 recent days to avoid Excel tab limit)
    sortedDates.slice(0, 15).forEach((dateKey) => {
      const dayOrders = dateGroups[dateKey];
      const ws = buildWorksheetFromOrders(dayOrders);
      const tabName = formatDateKeyToTabName(dateKey);
      XLSX.utils.book_append_sheet(wb, ws, tabName.slice(0, 31));
    });
  }

  const filename = options?.selectedDateKey
    ? `BawaAndCo_Orders_${options.selectedDateKey}.xlsx`
    : `BawaAndCo_Order_Register_${new Date().toISOString().slice(0, 10)}.xlsx`;

  XLSX.writeFile(wb, filename);
}

/**
 * Helper to export filtered orders
 */
export function exportFilteredOrders(
  orders: OrderRecord[],
  filterType:
    | 'all'
    | 'today'
    | 'pending_dispatch'
    | 'delivered'
    | 'invoice_email_pending'
    | 'custom',
  customTitle?: string
): void {
  const wb = XLSX.utils.book_new();
  const ws = buildWorksheetFromOrders(orders);
  const sheetTitle = (customTitle || filterType.replace(/_/g, ' ')).slice(0, 31);
  XLSX.utils.book_append_sheet(wb, ws, sheetTitle);

  const dateSlug = new Date().toISOString().slice(0, 10);
  const filename = `BawaAndCo_${filterType}_${dateSlug}.xlsx`;
  XLSX.writeFile(wb, filename);
}

function formatDateKeyToTabName(dateKey: string): string {
  if (!dateKey || dateKey === 'Unknown-Date') return 'Other Orders';
  try {
    const [y, m, d] = dateKey.split('-');
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  } catch {
    return dateKey.slice(0, 15);
  }
}
