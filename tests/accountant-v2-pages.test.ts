import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse, compileScript } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as Vue from 'vue';
import { renderToString } from '@vue/server-renderer';
import { createRouter, createMemoryHistory } from 'vue-router';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import { accountantSections } from '../apps/finance/utils/accountant-navigation';

const errors: string[] = [];
let currentView = 'account-details';
Object.assign(globalThis, Vue, {
  useAccountantApi: () => ({ companyId: Vue.ref('test-company'), get: async () => ({ data: [], accounts: [], parties: [], projects: [], company: { currency: 'INR' } }) }),
  useCompanyScope: () => ({ companyId: Vue.ref('test-company'), companyName: () => 'Test company' }),
  useSelectedAccounts: () => ({ get: async () => ({ defaults: {} }), refresh: async () => ({ defaults: {} }) }),
  useAfterSalesFeature: () => ({ enabled: Vue.ref(false), isEnabled: () => false, ready: Promise.resolve(), load: async () => {} }),
  useNuxtApp: () => ({ $auth: { session: Vue.ref({ role: 'manager' }) } }),
  useAuth: () => ({ session: Vue.ref({ role: 'manager' }) }),
  useStaffPermission: async () => Object.assign(() => false, { shared: () => false }),
  useToast: () => ({ add() {} }),
  useRoute: () => ({ path: `/accountant/${currentView}`, params: { view: currentView }, meta: {}, query: {} }),
  useRouter: () => ({ push() {} }),
});
mkdirSync('.cache/accountant-pages', { recursive: true });
// The preserved-name fixture predates app layers. Use the generated current paths.
const sourceFiles: string[] = JSON.parse(readFileSync('docs/generated/page-map.json', 'utf8')).files;
const componentFiles: Record<string, string> = Object.fromEntries(sourceFiles
  .filter(file => /\/Accountant[^/]*\.vue$/.test(file) || file.includes('/components/Accountant/'))
  .map(file => [file.includes('/components/Accountant/') ? 'Accountant' + basename(file, '.vue') : basename(file, '.vue'), file]));
const propsByFile: Record<string, Record<string, unknown>> = {
  'Directory.vue': { kind: 'contacts' },
  'ErpConnection.vue': { companyId: 'test-company' },
  'PartyEntryActions.vue': { companyId: 'test-company', party: { id: 'test-party', kind: 'client', label: 'Test party' } },
};
for (const [name, filename] of Object.entries(componentFiles).filter(([name]) => name.startsWith('Accountant'))) {
  const file = name === 'AccountantManagementPage' ? name + '.vue' : name.slice('Accountant'.length) + '.vue';
  let source = readFileSync(filename, 'utf8');
  source = source.replace("from '~/apps/finance/utils/accountant-navigation'", `from '${pathToFileURL(resolve('apps/finance/utils/accountant-navigation.ts')).href}'`);
  source = source.replace(/import DataTable from .*?;/, 'const DataTable = { template: "<table><slot /></table>" };');
  source = source.replace(/from (['"])(\.\.?\/[^'"]+)\1/g, (_match, quote, path) => `from ${quote}${pathToFileURL(resolve(dirname(filename), path)).href}${quote}`);
  const { descriptor, errors: parseErrors } = parse(source, { filename: file });
  assert.deepEqual(parseErrors, [], file);
  const script = compileScript(descriptor, { id: file, inlineTemplate: true });
  const output = ts.transpileModule(script.content, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }, reportDiagnostics: true });
  assert.equal(output.diagnostics?.length || 0, 0, file);
  const path = resolve('.cache/accountant-pages', file + '.mjs');
  writeFileSync(path, output.outputText);
  const component = (await import(pathToFileURL(path).href)).default;
  const views = file === 'AccountantManagementPage.vue'
    // Dedicated pages are selected before ManagementPage in apps/finance/pages/accountant/[view].vue.
    ? accountantSections.flatMap(s => s.links.map(([path]) => path)).filter(v => !['year-end-closing', 'chart-of-accounts', 'money', 'ecommerce', 'manual-journals', 'account-transfers', 'account-transactions', 'party-accounts', 'contacts', 'projects'].includes(v))
    : ['account-details'];
  for (currentView of views) {
    const app = Vue.createSSRApp(component, propsByFile[file] || {});
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:view', component }] });
    app.use(router);
    await router.push(`/${currentView}`);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    app.use(VueQueryPlugin, { queryClient });
    app.config.warnHandler = () => {};
    app.config.errorHandler = error => { errors.push(`${file}/${currentView}: ${String(error)}`); };
    await renderToString(app);
    queryClient.clear();
  }
}
assert.deepEqual(errors, []);
console.log('Accountant Vue templates compile and all management views render without setup errors.');
