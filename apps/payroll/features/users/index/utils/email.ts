/** Account emails have one canonical spelling across auth and staff management. */
export function normalizeEmail(value: unknown): string {
    return typeof value === 'string' ? value.trim().toLowerCase() : '';
}
