export interface ProductLabelRow {
  id: string;
  companyId: string;
  company?: { name: string } | null;
  name: string;
  brand?: { name: string } | null;
  category?: { name: string } | null;
  subcategory?: { name: string } | null;
  variants?: {
    name: string;
    code?: string | null;
    sprice: number;
    dprice?: number | null;
    sizeLabel?: string | null;
    items?: { id: string; barcode?: string | null; size?: string | null; qty?: number | null }[];
  }[];
}

interface ProductLabel {
  itemId: string;
  companyId: string;
  barcode: string;
  code: string;
  shopname: string;
  productName: string;
  brand: string;
  name: string;
  variantName: string;
  sprice: number;
  dprice?: number | null;
  size?: string | null;
  sizeLabel?: string | null;
}

export interface ProductLabelJob {
  companyId: string;
  companyName: string;
  labels: ProductLabel[];
}

export function productLabelRowKey(row: ProductLabelRow) {
  return `${row.companyId}:${row.id}`;
}

export function productLabelJobs(products: ProductLabelRow[]): ProductLabelJob[] {
  const jobs = new Map<string, ProductLabelJob>();
  for (const product of products) {
    const labels = (product.variants ?? []).flatMap(variant => (variant.items ?? []).flatMap(item => {
      const qty = item.qty ?? 0;
      if (qty <= 0) return [];
      const label: ProductLabel = {
        itemId: item.id,
        companyId: product.companyId,
        barcode: item.barcode ?? '',
        code: variant.code ?? '',
        shopname: product.company?.name ?? '',
        productName: product.name || product.category?.name || '',
        brand: product.brand?.name || product.subcategory?.name || '',
        name: variant.name,
        variantName: variant.name,
        sprice: variant.sprice,
        ...(variant.sprice !== variant.dprice && { dprice: variant.dprice }),
        size: item.size,
        sizeLabel: variant.sizeLabel,
      };
      return Array.from({ length: qty }, () => label);
    }));
    if (!labels.length) continue;
    const existing = jobs.get(product.companyId);
    if (existing) {
      for (const label of labels) existing.labels.push(label);
    } else {
      jobs.set(product.companyId, {
        companyId: product.companyId,
        companyName: product.company?.name ?? product.companyId,
        labels,
      });
    }
  }
  return [...jobs.values()];
}
