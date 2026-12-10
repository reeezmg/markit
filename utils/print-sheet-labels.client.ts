import { loadLabelVariables } from './load-label-variables.client';
import { sheetCell, sheetLayout } from './label-sheet';
import type { PrintTemplate } from '../apps/erp/features/print-design/shared/utils/print-templates';
import { renderPrintTemplate, printSheetDocument } from '../apps/erp/features/print-design/shared/utils/print-template-renderer.client';

export async function printSheetLabels(items: any[], template: PrintTemplate) {
  if (!items.length) throw new Error('Select a product label to print.');
  const settings = template.labelSheet!;
  const layout = sheetLayout(settings, template);
  const { width, height, label, capacity } = layout;
  if (!capacity) throw new Error('No label fits on the sheet.');
  const images = new Map<string, string>();
  const pages: string[] = [];
  let cells: string[] = [];
  function finishPage() {
    const labels = cells.map((image, index) => {
      const { x, y } = sheetCell(settings, layout, index);
      return `<img src="${image}" alt="Product label" style="left:${x}mm;top:${y}mm">`;
    });
    pages.push('<section>' + labels.join('') + '</section>');
    cells = [];
  }
  for (const item of await loadLabelVariables(items, template)) {
    const key = JSON.stringify(item);
    let image = images.get(key);
    if (image && settings.fill) continue;
    if (!image) {
      const rendered = await renderPrintTemplate(template, item);
      image = rendered.canvas.toDataURL('image/png');
      images.set(key, image);
    }
    if (settings.fill) cells = Array(capacity).fill(image);
    else cells.push(image);
    if (cells.length === capacity) finishPage();
  }
  if (cells.length) finishPage();
  const css = `
    @page { size: ${width}mm ${height}mm; margin: 0 }
    body { margin: 0 }
    section { position: relative; width: ${width}mm; height: ${height}mm; break-inside: avoid }
    section + section { break-before: page }
    img { position: absolute; display: block; width: ${label.width}mm; height: ${label.height}mm }
  `;
  return printSheetDocument('Print product labels', `<!doctype html><html><head><style>${css}</style></head><body>${pages.join('')}</body></html>`);
}

export async function createLabelSheetPDF(template: PrintTemplate, data: any) {
  const settings = template.labelSheet!;
  const layout = sheetLayout(settings, template);
  if (!layout.capacity) throw new Error('No label fits on the sheet.');
  const rendered = await renderPrintTemplate(template, data);
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: [layout.width, layout.height], orientation: layout.width > layout.height ? 'landscape' : 'portrait' });
  const image = rendered.canvas.toDataURL('image/png');
  for (let index = 0; index < layout.capacity; index++) {
    const { x, y } = sheetCell(settings, layout, index);
    pdf.addImage(image, 'PNG', x, y, template.width, template.height, 'label');
  }
  return pdf;
}

export async function downloadLabelSheetPDF(template: PrintTemplate, data: any) {
  const pdf = await createLabelSheetPDF(template, data);
  pdf.save('label-sheet-sample.pdf');
}
