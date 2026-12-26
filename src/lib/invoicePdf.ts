import { jsPDF } from 'jspdf';
import { BOUTIQUE_LOGO_SRC } from '../data/products';
import { InvoiceRecord, formatINRDec } from '../types';

async function loadImageAsDataUrl(src: string): Promise<string | null> {
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to load logo'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function buildInvoicePdfDoc(invoice: InvoiceRecord, logoDataUrl: string | null): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;
  let y = 44;

  // Obsidian top rule
  doc.setFillColor(20, 19, 17);
  doc.rect(0, 0, pageWidth, 8, 'F');

  // Logo + Seller Identity
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'JPEG', margin, y, 42, 42);
    } catch {
      // Ignore if image format unsupported
    }
  }
  const textX = logoDataUrl ? margin + 54 : margin;
  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(20, 19, 17);
  doc.text(invoice.sellerName || 'Bawa & Co.', textX, y + 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(138, 109, 59);
  doc.text('MAISON AURELLE ATELIER', textX, y + 32);

  // Invoice Title (Strictly Tax Invoice only when GST-registered)
  const docHeading =
    invoice.invoiceType === 'tax_invoice' && invoice.isGstRegistered && invoice.sellerGstin
      ? 'TAX INVOICE'
      : 'BILL OF SUPPLY';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(20, 19, 17);
  doc.text(docHeading, pageWidth - margin, y + 16, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 85, 78);
  doc.text(`Invoice No: ${invoice.invoiceNumber}`, pageWidth - margin, y + 31, { align: 'right' });
  doc.text(`Order ID: ${invoice.orderNumber}`, pageWidth - margin, y + 44, { align: 'right' });
  const issuedDate = new Date(invoice.issuedAtIso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  doc.text(`Invoice Date: ${issuedDate}`, pageWidth - margin, y + 57, { align: 'right' });

  y += 74;
  doc.setDrawColor(221, 216, 207);
  doc.line(margin, y, pageWidth - margin, y);
  y += 18;

  // Seller details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(138, 109, 59);
  doc.text('SOLD BY', margin, y);
  y += 13;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(20, 19, 17);
  doc.text(invoice.sellerName || 'Bawa & Co.', margin, y);
  y += 12;
  const sellerLines = [
    invoice.sellerAddress,
    [invoice.sellerCity, invoice.sellerState, invoice.sellerPostalCode].filter(Boolean).join(', '),
    invoice.sellerPhone ? `Phone: ${invoice.sellerPhone}` : '',
    invoice.sellerEmail ? `Email: ${invoice.sellerEmail}` : '',
    invoice.isGstRegistered && invoice.sellerGstin ? `GSTIN: ${invoice.sellerGstin}` : 'Status: Non-GST Registered / Bill of Supply',
  ].filter(Boolean);

  doc.setTextColor(90, 85, 78);
  doc.setFontSize(8.5);
  for (const line of sellerLines) {
    const wrapped = doc.splitTextToSize(line, contentWidth * 0.45);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 11;
  }

  // Billing & Shipping columns aligned right side
  const col2X = margin + contentWidth * 0.52;
  let ry = 136;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(138, 109, 59);
  doc.text('BILLING & SHIPPING TO', col2X, ry);
  ry += 13;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(20, 19, 17);
  doc.text(invoice.customerName, col2X, ry);
  ry += 12;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 85, 78);

  const shipFull = [
    invoice.shippingAddress,
    [invoice.shippingCity, invoice.shippingState, invoice.shippingPostalCode].filter(Boolean).join(', '),
  ]
    .filter(Boolean)
    .join(', ');
  const billFull = [
    invoice.billingAddress || invoice.shippingAddress,
    [
      invoice.billingCity || invoice.shippingCity,
      invoice.billingState || invoice.shippingState,
      invoice.billingPostalCode || invoice.shippingPostalCode,
    ]
      .filter(Boolean)
      .join(', '),
  ]
    .filter(Boolean)
    .join(', ');

  const shipWrapped = doc.splitTextToSize(`Ship: ${shipFull}`, contentWidth * 0.48);
  doc.text(shipWrapped, col2X, ry);
  ry += shipWrapped.length * 11;

  if (billFull !== shipFull) {
    const billWrapped = doc.splitTextToSize(`Bill: ${billFull}`, contentWidth * 0.48);
    doc.text(billWrapped, col2X, ry);
    ry += billWrapped.length * 11;
  }
  doc.text(`Phone: ${invoice.customerPhone}`, col2X, ry);
  ry += 11;
  if (invoice.customerEmail) {
    doc.text(`Email: ${invoice.customerEmail}`, col2X, ry);
    ry += 11;
  }

  y = Math.max(y, ry) + 20;

  // Table header
  doc.setFillColor(248, 246, 241);
  doc.rect(margin, y, contentWidth, 24, 'F');
  doc.setDrawColor(221, 216, 207);
  doc.rect(margin, y, contentWidth, 24, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(20, 19, 17);

  const cols = {
    item: margin + 8,
    hsn: margin + 208,
    qty: margin + 266,
    rate: margin + 305,
    taxable: margin + 365,
    gst: margin + 430,
    total: pageWidth - margin - 8,
  };

  doc.text('ITEM & FINISH', cols.item, y + 15);
  doc.text('HSN', cols.hsn, y + 15);
  doc.text('QTY', cols.qty, y + 15);
  doc.text('RATE', cols.rate, y + 15);
  doc.text('TAXABLE', cols.taxable, y + 15);
  doc.text('GST', cols.gst, y + 15);
  doc.text('TOTAL', cols.total, y + 15, { align: 'right' });

  y += 24;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);

  for (const line of invoice.items) {
    const label = line.variantLabel || line.finish;
    const skuPart = line.variantSku ? ` [SKU: ${line.variantSku}]` : '';
    const nameText = `${line.productName} (${label})${skuPart}`;
    const nameWrapped = doc.splitTextToSize(nameText, 190);
    const rowH = Math.max(24, nameWrapped.length * 11 + 10);

    doc.setDrawColor(235, 231, 224);
    doc.line(margin, y + rowH, pageWidth - margin, y + rowH);

    doc.setTextColor(20, 19, 17);
    doc.text(nameWrapped, cols.item, y + 14);
    doc.setTextColor(90, 85, 78);
    doc.text(line.hsnCode || '-', cols.hsn, y + 14);
    doc.text(String(line.quantity), cols.qty + 4, y + 14);
    doc.text(formatINRDec(line.unitPrice), cols.rate, y + 14);
    doc.text(formatINRDec(line.taxableValue), cols.taxable, y + 14);
    doc.text(
      invoice.isGstRegistered && line.gstRate > 0 ? `${line.gstRate}%` : '—',
      cols.gst,
      y + 14
    );
    doc.setTextColor(20, 19, 17);
    doc.text(formatINRDec(line.lineTotal), cols.total, y + 14, { align: 'right' });

    y += rowH;
    if (y > 700) {
      doc.addPage();
      y = 48;
    }
  }

  y += 20;

  // Totals block (right side)
  const labelX = pageWidth - margin - 210;
  const valX = pageWidth - margin - 8;

  const drawTotalRow = (label: string, value: string, bold = false, accent = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 8.5);
    doc.setTextColor(accent ? 43 : 20, accent ? 93 : 19, accent ? 58 : 17);
    doc.text(label, labelX, y);
    doc.text(value, valX, y, { align: 'right' });
    y += bold ? 18 : 14;
  };

  drawTotalRow('Items Subtotal', formatINRDec(invoice.subtotal));
  if (invoice.discountAmount > 0) {
    drawTotalRow(
      `Discount${invoice.discountCode ? ` (${invoice.discountCode})` : ''}`,
      `- ${formatINRDec(invoice.discountAmount)}`,
      false,
      true
    );
  }
  drawTotalRow(
    'Shipping Charge',
    invoice.shippingFee === 0 ? 'Free (Rs. 0.00)' : formatINRDec(invoice.shippingFee)
  );
  if (invoice.giftPackFee > 0) {
    drawTotalRow('Gift Keepsake Packaging', formatINRDec(invoice.giftPackFee));
  }

  if (invoice.isGstRegistered && invoice.totalGst > 0) {
    doc.setDrawColor(221, 216, 207);
    doc.line(labelX, y - 4, valX, y - 4);
    y += 8;
    drawTotalRow('Taxable Value', formatINRDec(invoice.totalTaxableValue));
    if (invoice.interState) {
      drawTotalRow('IGST', formatINRDec(invoice.totalIgst));
    } else {
      drawTotalRow('CGST', formatINRDec(invoice.totalCgst));
      drawTotalRow('SGST', formatINRDec(invoice.totalSgst));
    }
    drawTotalRow('Total GST', formatINRDec(invoice.totalGst));
  }

  doc.setDrawColor(20, 19, 17);
  doc.line(labelX, y - 2, valX, y - 2);
  y += 12;
  drawTotalRow('Grand Total (Payable)', formatINRDec(invoice.grandTotal), true);

  // Payment status box (left side near bottom)
  const payY = Math.max(y - 78, 430);
  doc.setDrawColor(221, 216, 207);
  doc.setFillColor(248, 246, 241);
  doc.rect(margin, payY, contentWidth * 0.48, 72, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(138, 109, 59);
  doc.text('PAYMENT SUMMARY', margin + 10, payY + 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(20, 19, 17);
  doc.text(
    `Method: ${invoice.paymentMethod === 'razorpay' ? 'Razorpay Online' : 'Cash on Delivery'}`,
    margin + 10,
    payY + 32
  );
  const statusLabel =
    invoice.paymentStatus === 'paid'
      ? 'Paid (Verified)'
      : invoice.paymentStatus === 'refunded'
        ? 'Refunded'
        : invoice.paymentStatus === 'failed'
          ? 'Payment Failed'
          : invoice.paymentMethod === 'cod'
            ? 'Payment Due on Delivery'
            : 'Pending Confirmation';
  doc.text(`Status: ${statusLabel}`, margin + 10, payY + 46);
  if (invoice.paymentRef) {
    doc.text(`Payment Ref: ${invoice.paymentRef}`, margin + 10, payY + 60);
  }

  // Footer
  const footerY = doc.internal.pageSize.getHeight() - 48;
  doc.setDrawColor(221, 216, 207);
  doc.line(margin, footerY - 12, pageWidth - margin, footerY - 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(118, 112, 103);
  doc.text(
    'This is a computer-generated invoice from Bawa & Co. and does not require a physical signature.',
    pageWidth / 2,
    footerY,
    { align: 'center' }
  );
  doc.text(
    'Thank you for supporting handcrafted Indian artistry.',
    pageWidth / 2,
    footerY + 12,
    { align: 'center' }
  );

  return doc;
}

export async function generateInvoicePdfBlob(invoice: InvoiceRecord): Promise<Blob> {
  const logoDataUrl = await loadImageAsDataUrl(BOUTIQUE_LOGO_SRC);
  const doc = buildInvoicePdfDoc(invoice, logoDataUrl);
  return doc.output('blob');
}

export async function downloadInvoicePdf(invoice: InvoiceRecord): Promise<void> {
  const logoDataUrl = await loadImageAsDataUrl(BOUTIQUE_LOGO_SRC);
  const doc = buildInvoicePdfDoc(invoice, logoDataUrl);
  const safeName = invoice.invoiceNumber.replace(/[^a-zA-Z0-9\-_]/g, '_');
  doc.save(`BawaAndCo-Invoice-${safeName}.pdf`);
}

export async function printInvoicePdf(invoice: InvoiceRecord): Promise<void> {
  const logoDataUrl = await loadImageAsDataUrl(BOUTIQUE_LOGO_SRC);
  const doc = buildInvoicePdfDoc(invoice, logoDataUrl);
  doc.autoPrint();
  try {
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    frame.src = url;
    document.body.appendChild(frame);
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        doc.save(`BawaAndCo-Invoice-${invoice.invoiceNumber.replace(/[^a-zA-Z0-9\-_]/g, '_')}.pdf`);
      }
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
        frame.remove();
      }, 60_000);
    };
  } catch {
    doc.save(`BawaAndCo-Invoice-${invoice.invoiceNumber.replace(/[^a-zA-Z0-9\-_]/g, '_')}.pdf`);
  }
}
