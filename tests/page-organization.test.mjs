import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import ts from 'typescript';
import { parse, compileTemplate } from '@vue/compiler-sfc';
import { buildPageMap, pageIdentity, routePattern, renderPageDocs } from '../scripts/page-map.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const contract = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/page-organization-contract.json'), 'utf8'));
const prepared = path.join(root, process.env.MARKIT_E2E_BUILD_DIR || '.nuxt-page-organization');
const map = buildPageMap(root);
const logicalFile = file => file?.replace(/^apps\/[^/]+\//, '');

function metadata(text, file) {
  const descriptor = parse(text, { filename: file }).descriptor;
  const script = [descriptor.script?.content, descriptor.scriptSetup?.content].filter(Boolean).join('\n');
  const ast = ts.createSourceFile(file, script, ts.ScriptTarget.Latest, true);
  const calls = [];
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['definePageMeta', 'defineRouteRules'].includes(node.expression.text)) calls.push(node.getText(ast).replaceAll('\r\n', '\n'));
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return crypto.createHash('sha256').update(calls.join('\n')).digest('hex');
}

test('existing route entry filenames and page metadata survive the file moves', () => {
  const pages = new Set(map.pages.map(page => logicalFile(page.routeEntry)));
  for (const [file, expected] of Object.entries(contract.pages)) {
    assert.ok(pages.has(file), `Missing route entry: ${file}`);
    const actual = map.pages.find(page => logicalFile(page.routeEntry) === file).routeEntry;
    assert.equal(metadata(fs.readFileSync(path.join(root, actual), 'utf8'), actual), expected.metadata, `Changed route metadata: ${file}`);
  }
  assert.equal(pageIdentity('apps/erp/pages/erp.vue', pages), 'erp/shell');
  assert.equal(pageIdentity('apps/erp/pages/products/index.vue', pages), 'products/index');
  assert.equal(routePattern('apps/erp/pages/products/edit/[id].vue'), '/products/edit/:id');
  assert.equal(routePattern('pages/files/[...segments].vue'), '/files/:segments(.*)*');
});

test('Nuxt registers the established component names from their new locations', () => {
  assert.ok(fs.existsSync(path.join(prepared, 'components.d.ts')), 'Run Nuxt prepare with MARKIT_E2E_BUILD_DIR=.nuxt-page-organization first.');
  const text = fs.readFileSync(path.join(prepared, 'components.d.ts'), 'utf8');
  const components = new Map([...text.matchAll(/'([^']+)': typeof import\("\.\.\/([^"\n]+)"\)/g)].map(match => [match[1], match[2]]));
  for (const [name, file] of Object.entries(contract.components)) assert.equal(logicalFile(components.get(name)), file, `Component registration changed: ${name}`);
});

test('Nuxt preserves client auto-import exports after moving page helpers', () => {
  const file = path.join(prepared, 'imports.d.ts');
  assert.ok(fs.existsSync(file), 'Run Nuxt prepare with MARKIT_E2E_BUILD_DIR=.nuxt-page-organization first.');
  const ast = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const exports = new Map();
  for (const node of ast.statements) {
    if (!ts.isExportDeclaration(node) || !node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier) || !node.exportClause || !ts.isNamedExports(node.exportClause)) continue;
    let source = path.relative(root, path.resolve(prepared, node.moduleSpecifier.text)).replaceAll('\\', '/');
    if (!/\.(?:ts|js)$/.test(source)) source += '.ts';
    for (const item of node.exportClause.elements) exports.set(item.name.text, source);
  }
  for (const [name, source] of Object.entries(contract.autoImports)) assert.equal(logicalFile(exports.get(name)), source, `Auto-import changed: ${name}`);
});

test('Nuxt resolves the same URLs, nested routes, names and API methods across app layers', () => {
  const baseline = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/app-layer-routing.json'), 'utf8'));
  const actual = JSON.parse(fs.readFileSync(path.join(prepared, 'app-organization.json'), 'utf8'));
  const normalize = rows => rows.map(row => ({ ...row, file: logicalFile(row.file) }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const preserve = (current, previous, label) => {
    const registered = new Set(normalize(current).map(row => JSON.stringify(row)));
    for (const row of normalize(previous)) assert.ok(registered.has(JSON.stringify(row)), `${label} changed: ${row.file} ${row.path}`);
  };
  // New screens/endpoints are allowed; existing contracts must survive refactors.
  preserve(actual.routes, baseline.routes, 'Resolved Nuxt page route');
  preserve(actual.apis, baseline.apis, 'Registered Nitro API route');
  assert.equal(new Set(actual.apis.map(api => `${api.method} ${api.path}`)).size, actual.apis.length, 'An API is registered more than once');
  const apiPattern = value => value.replace(/\*\*(?::([\w]+))?/g, (_, name) => `:${name || 'path'}*`);
  for (const api of map.apis) {
    const registered = actual.apis.find(item => item.file === api.file);
    assert.ok(registered, `API inventory includes an unregistered handler: ${api.file}`);
    assert.equal(api.path, apiPattern(registered.path), `API documentation URL differs from Nitro: ${api.file}`);
    assert.equal(api.method, registered.method, `API documentation method differs from Nitro: ${api.file}`);
  }
});

test('route and component SFCs retain valid script and template syntax', () => {
  const files = map.files.filter(file => file.endsWith('.vue'));
  for (const file of files) {
    const result = parse(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file });
    assert.deepEqual(result.errors, [], file);
    for (const block of [result.descriptor.script, result.descriptor.scriptSetup, result.descriptor.template, ...result.descriptor.styles, ...result.descriptor.customBlocks].filter(block => block?.src)) {
      const source = block.src.startsWith('~/') || block.src.startsWith('@/') ? path.join(root, block.src.slice(2)) : block.src.startsWith('.') ? path.resolve(root, path.dirname(file), block.src) : null;
      if (source) assert.ok(fs.existsSync(source), `Missing external Vue block ${block.src} in ${file}`);
    }
    for (const script of [result.descriptor.script, result.descriptor.scriptSetup].filter(Boolean)) {
      const ast = ts.createSourceFile(file, script.content, ts.ScriptTarget.Latest, true, script.lang === 'tsx' ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      assert.deepEqual(ast.parseDiagnostics.map(item => ts.flattenDiagnosticMessageText(item.messageText, '\n')), [], file);
    }
    if (result.descriptor.template) {
      const template = compileTemplate({ source: result.descriptor.template.content, filename: file, id: 'page-organization', compilerOptions: { mode: 'module' } });
      assert.deepEqual(template.errors, [], file);
    }
  }
});

test('local imports resolve and every page guide links existing source files', () => {
  assert.deepEqual(map.unresolvedImports, []);
  for (const page of map.pages) {
    for (const file of [page.routeEntry, ...page.parentShells, ...page.frontendDependencies, ...page.apiHandlers, ...page.serverDependencies]) assert.ok(fs.existsSync(path.join(root, file)), `Missing ${file} for ${page.id}`);
  }
  const output = renderPageDocs(map);
  for (const page of map.pages) assert.ok(output.has(`${page.featureDirectory}/README.md`));
  assert.ok(output.has('docs/generated/page-map.json'));
  assert.ok(output.has('docs/shared/PAGES.md'));
  assert.ok(!output.has('docs/pages/PAGE-INDEX.md'));
  for (const app of new Set(map.pages.map(page => page.app).filter(app => app !== 'host'))) {
    assert.ok(output.has(`docs/apps/${app}/PAGES.md`), `Missing ${app} route inventory`);
  }
});
