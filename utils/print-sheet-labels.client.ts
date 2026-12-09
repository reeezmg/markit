import { loadLabelVariables } from './load-label-variables.client';
import { sheetCell, sheetLayout } from './label-sheet';
import type { PrintTemplate } from '../apps/erp/features/print-design/shared/utils/print-templates';
import { renderPrintTemplate, printSheetDocument } from '../apps/erp/features/print-design/shared/utils/print-template-renderer.client';

export async function printSheetLabels(items: any[], template: PrintTemplate) {
  if (!items.length) throw new Error('Select a product label to print.');
  const settings = template.labelSheet!;
  const { width, height, label, columns, capacity } = sheetLayout(settings, template);
  if (!capacity) throw new Error('No label fits on the sheet.');
  const images = new Map<string, string>();
  const pages: string[] = [];
  let cells: string[] = [];
  function finishPage() {
    pages.push('<section>' + cells.join('') + '</section>');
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
    const cell = `<img src="${image}" alt="Product label">`;
    if (settings.fill) cells = Array(capacity).fill(cell);
    else cells.push(cell);
    if (cells.length === capacity) finishPage();
  }
  if (cells.length) finishPage();
  const css = `
    @page { size: ${width}mm ${height}mm; margin: 0 }
    body { margin: 0 }
    section { box-sizing: border-box; width: ${width}mm; height: ${height}mm;
      padding: ${settings.top}mm ${settings.right}mm ${settings.bottom}mm ${settings.left}mm;
      display: grid; grid-template-columns: repeat(${columns}, ${label.width}mm);
      grid-auto-rows: ${label.height}mm; gap: ${settings.gapY}mm ${settings.gapX}mm;
      align-content: start; justify-content: start; break-inside: avoid }
    section + section { break-before: page }
    img { display: block; width: ${label.width}mm; height: ${label.height}mm }
  `;
  return printSheetDocument('Print product labels', `<!doctype html><html><head><style>${css}</style></head><body>${pages.join('')}</body></html>`);
}

export async function downloadLabelSheetPDF(template: PrintTemplate, data: any) {
  const settings = template.labelSheet!;
  const layout = sheetLayout(settings, template);
  if (!layout.capacity) throw new Error('No label fits on the sheet.');
  const rendered = await renderPrintTemplate(template, data);
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: [layout.width, layout.height] });
  const image = rendered.canvas.toDataURL('image/png');
  for (let index = 0; index < layout.capacity; index++) {
    const { x, y } = sheetCell(settings, layout, index);
    pdf.addImage(image, 'PNG', x, y, template.width, template.height, 'label');
  }
  pdf.save('label-sheet-sample.pdf');
}
