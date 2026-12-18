import { classicReceiptTemplate, standardLabelTemplate, type PrintTemplate } from '../apps/erp/features/print-design/shared/utils/print-templates';
import { resizePrintPaper } from '../apps/erp/features/print-design/shared/utils/print-paper';
import { printSheetReceipt } from '../apps/erp/features/print-design/shared/utils/print-template-renderer.client';
import { defaultLabelSheet, sheetPaper } from './label-sheet';
import { printSheetLabels } from './print-sheet-labels.client';

export function printNormalReceipt(data: any, selected: PrintTemplate | null) {
  const template = selected ?? classicReceiptTemplate();
  return printSheetReceipt(resizePrintPaper(template, ...sheetPaper.A4, true), data);
}

export function normalLabelSheet(size: string, selected: PrintTemplate | null) {
  let template = selected ?? standardLabelTemplate();
  if (!selected && /^50x25\s*mm$/i.test(size)) template = resizePrintPaper(template, 50, 25);
  return { ...template, labelSheet: template.labelSheet ?? { ...defaultLabelSheet } };
}

export function printNormalLabels(items: any[], size: string, selected: PrintTemplate | null) {
  return printSheetLabels(items, normalLabelSheet(size, selected));
}
