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

export type LabelSheetSkips = Record<number, number[]>;
export type LabelSheetPage = { position: number; image: string }[];

export function validSheetSkips(value: unknown, capacity: number): number[] {
  if (!Array.isArray(value)) return [];
  const positions = value.filter(position => Number.isInteger(position) && position >= 0 && position < capacity);
  return [...new Set<number>(positions)].sort((a, b) => a - b).slice(0, Math.max(0, capacity - 1));
}

/** Positions are zero-based and restart at the top-left of each sheet. */
export function labelSheetPages(images: string[], capacity: number, fill: boolean, skips: LabelSheetSkips = {}): LabelSheetPage[] {
  if (capacity < 1) return [];
  const pages: LabelSheetPage[] = [];
  let next = 0;
  while (next < images.length) {
    const skipped = new Set(validSheetSkips(skips[pages.length], capacity));
    const page: LabelSheetPage = [];
    for (let position = 0; position < capacity && next < images.length; position++) {
      if (skipped.has(position)) continue;
      page.push({ position, image: images[next] });
      if (!fill) next++;
    }
    if (fill) next++;
    pages.push(page);
  }
  return pages;
}
