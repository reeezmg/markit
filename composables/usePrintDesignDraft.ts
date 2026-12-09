import type { PrintSettings } from '~/apps/erp/features/print-design/shared/utils/print-templates'
export interface PrintDesignDraft { settings: PrintSettings; saved: string; selectedId: string; returnTo: string }
export const usePrintDesignDraft = () => useState<Record<string, PrintDesignDraft>>('printer-design-drafts', () => ({}))
