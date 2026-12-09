const key = 'markit-system-printers';
export type SystemPrinters = { receipt: boolean; barcode: boolean };

export function getSystemPrinters(): SystemPrinters {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    return { receipt: saved?.receipt === true, barcode: saved?.barcode === true };
  } catch {
    return { receipt: false, barcode: false };
  }
}

export function saveSystemPrinters(value: SystemPrinters) {
  localStorage.setItem(key, JSON.stringify(value));
}
