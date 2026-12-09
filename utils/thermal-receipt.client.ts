import jsPDF from "jspdf";
import JsBarcode from "jsbarcode";
import { loadPrintTemplate } from './load-print-template.client';
import { createTemplatePDF } from '../apps/erp/features/print-design/shared/utils/print-template-renderer.client';
import { billDocumentLines } from '../apps/erp/features/erp/billing/shared/utils/invoice-flow';
import { receiptSummary } from './receipt-summary';

function formatCouponDiscount(coupon: any) {
  if (!coupon) return "";
  if (coupon.type === "PERCENTAGE") {
    const max = coupon.maxDiscountAmount ? ` max ${Number(coupon.maxDiscountAmount).toFixed(2)}` : "";
    return `${Number(coupon.discountValue || 0).toFixed(2)}% off${max}`;
  }
  if (coupon.type === "FLAT") {
    return `${Number(coupon.discountValue || 0).toFixed(2)} off`;
  }
  return "Gift coupon";
}

function createBarcodeDataUrl(value: string) {
  const canvas = document.createElement("canvas");
  JsBarcode(canvas, value, {
    format: "CODE128",
    width: 2,
    height: 45,
    displayValue: true,
    font: "monospace",
    fontSize: 14,
    margin: 4,
  });
  return canvas.toDataURL("image/png");
}

export async function createThermalReceiptPDF(data: any) {
  if (typeof window === "undefined") throw new Error('Receipt PDFs must be generated in the browser');
  const template = data.printTemplate === undefined ? await loadPrintTemplate('receipt', data.companyId) : data.printTemplate;
  if (template) return createTemplatePDF(template, data);

  const pageWidth = 127; // 5-inch thermal width

  // Estimate dynamic height based on wrapped text
  const estimateHeightPerEntry = (entry: any, doc: any) => {
    const descLines = doc.splitTextToSize(entry.description || "", 30);
    return 12 + descLines.length * 5; // approx per item row
  };

  // Temporary doc for calculating wrapped lines
  const tempDoc = new jsPDF({ unit: "mm" });
  const itemHeight = data.entries.reduce(
    (sum: number, item: any) => sum + estimateHeightPerEntry(item, tempDoc),
    0
  );

  const headerHeight = 90;
  const generatedCoupons = Array.isArray(data.generatedCoupons) ? data.generatedCoupons : [];
  const invoiceLines = billDocumentLines(data);
  const footerHeight = 90 + generatedCoupons.length * 48 + invoiceLines.reduce((sum,line)=>sum+tempDoc.splitTextToSize(line,110).length*6,0);
  const finalHeight = headerHeight + itemHeight + footerHeight;

  const summary = receiptSummary(data);


  // Now create final PDF
  const doc = new jsPDF({
    unit: "mm",
    format: [pageWidth, finalHeight],
  });

  doc.setFont("courier", "normal");

  let y = 10;

  const line = () => {
    doc.setLineWidth(0.2);
    doc.line(5, y, pageWidth - 5, y);
  };

  const txt = (t: any, x = 5, size = 10, bold = false) => {
    doc.setFontSize(size);
    doc.setFont("courier", bold ? "bold" : "normal");
    doc.text(String(t), x, y);
    y += 5;
  };

  const center = (t: any, size = 12, bold = false) => {
    doc.setFontSize(size);
    doc.setFont("courier", bold ? "bold" : "normal");
    doc.text(String(t), pageWidth / 2, y, { align: "center" });
    y += 5;
  };

  // ---------------------- HEADER ----------------------
  center(data.companyName, 14, true);

  const addressLine = [
    data.companyAddress?.street,
    data.companyAddress?.locality,
    data.companyAddress?.city,
    data.companyAddress?.state,
    data.companyAddress?.pincode,
  ]
    .map((v: any) => (v ?? "").toString().trim())
    .filter(Boolean)
    .join(", ");

  if (addressLine) {
    doc.setFontSize(10);
    doc.setFont("courier", "normal");
    // splitTextToSize wraps on word boundaries (won't break a word mid-way)
    const addressLines = doc.splitTextToSize(addressLine, pageWidth - 10);
    addressLines.forEach((l: string) => center(l, 10));
  }

  if (data.gstin) center(`GSTIN: ${data.gstin}`);

  y += 2;
  line();
  y += 5;

  // ---------------------- BILL INFO ----------------------
  txt(`Invoice: ${data.invoiceNumber}`);
  txt(`Date: ${new Date(data.date).toLocaleString()}`);
  txt(`Payment Method: ${data.paymentMethod}`);
  if (data.clientName){
      txt(`Client Name: ${data.clientName}`);
      txt(`Client Phone: ${data.clientPhone}`);
  }
  if (Number(data.availablePoints || 0) > 0) {
    txt(`Total Points Available: ${data.availablePoints}`);
  }


  line();
  y += 5;

  // ---------------------- TABLE HEADERS ----------------------
  doc.setFont("courier", "bold");
  doc.text("SL", 5, y);
  doc.text("DESCRIPTION", 15, y);
  doc.text("QTY", 50, y);
  doc.text("MRP", 65, y);

  doc.text("DISC", 85, y);
    doc.text("TAX", 102, y);


  y += 5;
  doc.text("HSN", 85, y);
    doc.text("T.VALUE", 102, y);

  y += 6;
  doc.setFont("courier", "normal");

  // ---------------------- ITEM ROWS WITH WRAPPED DESCRIPTION ----------------------
  data.entries.forEach((item: any, i: number) => {
    const rowStartY = y;

    // Wrap description to fit its column width
    const descLines = doc.splitTextToSize(item.description || "", 30);

    // Line 1: SL, first desc line, QTY, MRP, DISC, TAX
    doc.text(String(i + 1), 5, y);
    doc.text(descLines[0], 15, y);
    doc.text(String(item.qty), 50, y);
    doc.text(String(item.mrp), 65, y);
    doc.text(String(item.discount || 0), 85, y);
    doc.text(`${item.tax}%`, 102, y);
    y += 5;

    // Remaining description lines — each on its own line
    for (let j = 1; j < descLines.length; j++) {
      doc.text(descLines[j], 15, y);
      y += 5;
    }

    // HSN + VALUE row
    doc.text(String(item.hsn || ""), 85, y);
    doc.text(String(item.value || 0), 102, y);
    y += 5;

    // Always add a blank gap between items so next item never shares a line
    y += 3;
  });

  y += 2;
  line();
  y += 5;

  // ---------------------- TOTALS ----------------------
const totalQty = data.entries.reduce((sum: number, item: any) => sum + (Number(item.qty) || 0), 0);
const totalMrp = data.entries.reduce((sum: number, item: any) => sum + (Number(item.mrp) || 0), 0);
const totalDiscount = data.entries.reduce((sum: number, item: any) => sum + (Number(item.discount) || 0), 0);
const totalValue = data.entries.reduce((sum: number, item: any) => sum + (Number(item.value) || 0), 0);

// When printing, ensure we call toFixed on numbers
doc.text(String(totalQty), 50, y);
doc.text(Number(totalMrp).toFixed(2), 65, y);
doc.text(Number(totalDiscount).toFixed(2), 85, y);
doc.text(Number(totalValue).toFixed(2), 102, y);

  y += 4;
  line();
  y += 5;

  doc.text(
    `DISC/ROUND OFF(+/-): ${summary.discountText}`,
    pageWidth / 2,
    y,
    { align: "center" }
  );
  y += 7;

  // ---------------------- GRAND TOTAL ----------------------
  doc.setFontSize(16);
  doc.setFont("courier", "bold");
  doc.text(
    `GRAND TOTAL: ${data.grandTotal}`,
    pageWidth / 2,
    y + 7,
    { align: "center" }
  );
  y += 15;

  for (const line of invoiceLines) {
    const lines=doc.splitTextToSize(line,pageWidth-10);
    doc.setFontSize(10);doc.text(lines,5,y);y+=lines.length*5;
  }

  if (Number(data.redeemedPoints || 0) > 0) {
    center(`Points Redeemed: ${data.redeemedPoints}`, 10, true);
  }
  if (Number(data.couponValue || 0) > 0) {
    center(`Coupon Discount: ${Number(data.couponValue).toFixed(2)}`, 10, true);
  }

  // ---------------------- SAVINGS ----------------------
  doc.setFontSize(12);
  doc.setFont("courier", "bold");
  doc.rect(5, y, pageWidth - 10, 10);
const saving = summary.savings.toFixed(2);

doc.text(`YOUR SAVING: ${saving}`, pageWidth / 2, y + 7, {
  align: "center",
});
  y += 15;

  // ---------------------- TAX SUMMARY TABLE (boxed, below savings) ----------------------
  const taxGroups: Record<number, number> = {};
  data.entries.forEach((item: any) => {
    const rate = Number(item.tax || 0);
    if (!rate) return;
    taxGroups[rate] = (taxGroups[rate] || 0) + Number(item.tvalue || 0);
  });
  const taxRates = Object.keys(taxGroups).map(Number).sort((a, b) => a - b);
  if (taxRates.length > 0) {
    const col = { tax: 8, sgst: 38, cgst: 73, total: 105 };
    const rowH = 6;
    const tableRows = taxRates.length;
    const tableH = rowH * (1 + tableRows) + 8; // header row + data rows + padding
    doc.setLineWidth(0.9);
    doc.rect(5, y, pageWidth - 10, tableH);
    y += 5;
    doc.setFont("courier", "bold");
    doc.setFontSize(9);
    doc.text("TAX%", col.tax, y);
    doc.text("SGST", col.sgst, y);
    doc.text("CGST", col.cgst, y);
    doc.text("TOTAL", col.total, y);
    y += 3;
    doc.setLineWidth(0.2);
    doc.line(5, y, pageWidth - 5, y);
    y += rowH - 1;
    doc.setFont("courier", "normal");
    taxRates.forEach((rate) => {
      const lineVal = taxGroups[rate];
      const taxAmt = data.isTaxIncluded
        ? lineVal - lineVal / (1 + rate / 100)
        : lineVal * (rate / 100);
      const half = taxAmt / 2;
      doc.text(`${rate}%`, col.tax, y);
      doc.text(half.toFixed(2), col.sgst, y);
      doc.text(half.toFixed(2), col.cgst, y);
      doc.text(taxAmt.toFixed(2), col.total, y);
      y += rowH;
    });
    y += 5;
  }

  // ---------------------- FOOTER ----------------------
  doc.setFont("courier", "normal");
  doc.setFontSize(11);
if (data.thankYouNote){
  center(data.thankYouNote);
}
if (data.returnPolicy){
  center(data.returnPolicy);
}
if(data.refundPolicy){
    center(data.refundPolicy);
  }
  if (data.phone){
    center(`Customer care: ${data.phone || ""}`);
  }

  if (generatedCoupons.length) {
    y += 4;
    line();
    y += 6;
    center("COUPON EARNED", 13, true);

    for (const coupon of generatedCoupons) {
      const couponNumber = coupon.code || coupon.couponNumber || coupon.id || "";
      center(couponNumber, 16, true);
      center(coupon.code || "", 10, true);
      center(formatCouponDiscount(coupon), 10);
      if (coupon.minOrderValue) center(`Min order: ${Number(coupon.minOrderValue).toFixed(2)}`, 9);
      if (coupon.endDate) center(`Valid till: ${new Date(coupon.endDate).toLocaleDateString()}`, 9);

      const barcode = createBarcodeDataUrl(couponNumber);
      doc.addImage(barcode, "PNG", 20, y, pageWidth - 40, 22);
      y += 28;
      line();
      y += 6;
    }
  }
  

  return doc;
}

export async function generateThermalReceiptPDF(data: any, filename = "receipt.pdf") {
  const pdf = await createThermalReceiptPDF(data);
  pdf.save(filename);
}

