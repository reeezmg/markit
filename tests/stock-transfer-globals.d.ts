declare global {
  function useRequestFetch(): (url: string, options?: any) => Promise<any>;
  function definePageMeta(value: Record<string, unknown>): void;
  function requireAuthSession(event: import('h3').H3Event): Promise<{ data: { id: string; companyId: string } }>;
}
export {};
