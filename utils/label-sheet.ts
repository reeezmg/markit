import { z } from 'zod';

export const sheetPaper = { A4: [210, 297], A5: [148, 210], B5: [176, 250], Letter: [216, 279] } as const;
export const maxSheetWidth = 300;
export const maxSheetHeight = 420;
export const spacingFields = {
  left: 'Left margin', right: 'Right margin', top: 'Top margin', bottom: 'Bottom margin',
  gapX: 'Gap between columns', gapY: 'Gap between rows',
} as const;
const spacing = z.number().finite().min(0).max(297);
const sheetSpacing = z.object({
  left: spacing, right: spacing, top: spacing, bottom: spacing,
  gapX: spacing, gapY: spacing, fill: z.boolean(),
});
export const labelSheetSchema = z.union([
  sheetSpacing.extend({ output: z.enum(['A4', 'A5', 'B5', 'Letter']) }),
  sheetSpacing.extend({
    output: z.literal('Custom'),
    width: z.number().min(25).max(maxSheetWidth),
    height: z.number().min(15).max(maxSheetHeight),
  }),
]);
export type LabelSheet = z.infer<typeof labelSheetSchema>;
export const defaultLabelSheet: LabelSheet = {
  output: 'A4', left: 5, right: 5, top: 5, bottom: 5, gapX: 2, gapY: 2, fill: false,
};

export function sheetLayout(settings: LabelSheet, label: { width: number; height: number }) {
  const [width, height] = settings.output === 'Custom' ? [settings.width, settings.height] : sheetPaper[settings.output];
  const columns = Math.max(0, Math.floor((width - settings.left - settings.right + settings.gapX + 1e-9) / (label.width + settings.gapX)));
  const rows = Math.max(0, Math.floor((height - settings.top - settings.bottom + settings.gapY + 1e-9) / (label.height + settings.gapY)));
  return { width, height, label, columns, rows, capacity: columns * rows };
}

export function sheetCell(settings: LabelSheet, layout: ReturnType<typeof sheetLayout>, index: number) {
  return {
    x: settings.left + (index % layout.columns) * (layout.label.width + settings.gapX),
    y: settings.top + Math.floor(index / layout.columns) * (layout.label.height + settings.gapY),
  };
}
