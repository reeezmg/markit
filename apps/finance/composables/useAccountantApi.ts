import { useQueryClient } from '@tanstack/vue-query';
import { computed, toValue, type MaybeRefOrGetter } from 'vue';

export function useAccountantApi(scopedCompany?: MaybeRefOrGetter<string>) {
  const scope = useCompanyScope();
  const companyId = scopedCompany === undefined ? scope.companyId : computed(() => toValue(scopedCompany));
  const toast = useToast();
  const queryClient = useQueryClient();
  const selectedAccounts = useSelectedAccounts();
  async function request<T = any>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: any, options?: any): Promise<T> {
    try {
      const requestCompanyId = companyId.value;
      if (method === 'GET' && path === '/account-settings/defaults') return await selectedAccounts.get(requestCompanyId) as T;
      const headers = scopedCompany === undefined ? options?.headers
        : { ...options?.headers, 'x-company-id': requestCompanyId, 'x-company-filter': requestCompanyId };
      const result = await scope.fetch<T>(`/api/accountant${path}`, { ...options, headers, method, ...(body === undefined ? {} : { body }) });
      if (method !== 'GET') await queryClient.invalidateQueries({ queryKey: ['accountant-v2', requestCompanyId] });
      if (method !== 'GET' && (path.startsWith('/account-settings/') || ['/erp','/erp/enable','/users','/users/enable','/ecommerce/settings','/ecommerce/enable'].includes(path))) await selectedAccounts.refresh(requestCompanyId);
      return result;
    } catch (error: any) {
      const message = error?.data?.statusMessage || error.message || 'The request could not be completed';
      // Every action, including management actions with no local catch, has visible feedback.
      toast.add({ title: 'Accountant request failed', description: message, color: 'red' });
      throw new Error(message);
    }
  }
  return {
    companyId,
    get: <T = any>(path: string, options?: any) => request<T>('GET', path, undefined, options),
    post: <T = any>(path: string, body?: any) => request<T>('POST', path, body),
    put: <T = any>(path: string, body?: any) => request<T>('PUT', path, body),
    patch: <T = any>(path: string, body?: any) => request<T>('PATCH', path, body),
    delete: <T = any>(path: string) => request<T>('DELETE', path),
  };
}
