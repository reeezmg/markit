import type { PrintTemplate } from './print-templates';
import { maxSheetWidth, maxSheetHeight, sheetPaper } from '../../../../../../utils/label-sheet';

export const receiptRollSizes = [
  { label: '58 mm roll / 48 mm printable', width: 48 },
  { label: '58 mm printable', width: 58 },
  { label: '80 mm roll / 72 mm printable', width: 72 },
  { label: '80 mm printable', width: 80 },
];
export const receiptPaperSizes = [
  ...receiptRollSizes,
  ...Object.entries(sheetPaper).map(([name, [width, height]]) => ({
    label: `${name === 'B5' ? 'ISO B5' : name} sheet (${width} x ${height} mm)`,
    width,
    height,
  })),
];
export const labelPaperSizes = [[40, 30], [50, 25], [50, 30], [50, 38], [60, 40], [80, 50], [100, 150]]
  .map(([width, height]) => ({ label: `${width} x ${height} mm`, width, height }));

/** Resize geometry, not the preview image. Receipt content still grows vertically. */
export function resizePrintPaper(template: PrintTemplate, width: number, height = template.height, useSheet?: boolean | 'Custom'): PrintTemplate {
  const presets = Object.keys(sheetPaper) as (keyof typeof sheetPaper)[];
  if (useSheet === undefined && template.kind === 'receipt' && width > 100 && height === template.height) {
    const preset = presets.find(size => sheetPaper[size][0] === width);
    if (preset) height = sheetPaper[preset][1];
  }
  const preset = presets.find(size => sheetPaper[size][0] === width && sheetPaper[size][1] === height);
  const paperSize = template.kind === 'receipt' && (useSheet ?? !!preset) ? (useSheet === 'Custom' ? 'Custom' : preset ?? 'Custom') : undefined;
  if (!Number.isFinite(width) || width < 25 || width > (paperSize ? maxSheetWidth : 100) || !Number.isFinite(height) || height < 15 || height > (paperSize ? maxSheetHeight : template.kind === 'receipt' ? 297 : 150)) throw new Error('Enter dimensions within the available paper size range.');
  const sx = width / template.width;
  const sy = template.kind === 'label' ? height / template.height : 1;
  const fontScale = Math.min(sx, sy);
  return { ...template, width, height, paperSize, elements: template.elements.map(e => {
    const fontSize = Math.max(6, Math.min(32, e.fontSize * fontScale));
    const w = Math.min(template.kind === 'label' ? 100 : width, width, Math.max(2, e.width * sx));
    const h = Math.min(100, height, Math.max(2, e.height * sy, ['text', 'field'].includes(e.type) ? fontSize * 25.4 / 72 * 1.12 : 0));
    return { ...e, x: Math.max(0, Math.min(width - w, e.x * sx)), y: template.kind === 'label' ? Math.max(0, Math.min(height - h, e.y * sy)) : e.y,
      width: w, height: template.kind === 'label' ? h : e.height, fontSize };
  }) };
}
