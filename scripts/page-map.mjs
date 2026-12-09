import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { parse } from '@vue/compiler-sfc';

const sourceRoots = ['pages', 'components', 'composables', 'utils', 'features', 'server/api', 'server/utils', 'server/features', 'layouts', 'stores', 'plugins', 'middleware', 'services', 'types', 'data', 'lib/api', 'auth/composables', 'auth/plugins', 'auth/server/api', 'auth/server/utils'];
const codeExtension = /\.(?:vue|ts|js|mjs)$/;
const posix = value => value.replaceAll('\\', '/');
const sorted = values => [...new Set(values)].sort();
const layerPrefix = file => file.match(/^apps\/[^/]+\//)?.[0] || '';
const logicalFile = file => file.replace(/^apps\/[^/]+\//, '');

export function pageIdentity(file, files) {
  const value = logicalFile(file).replace(/^pages\//, '').replace(/\.vue$/, '');
  if (['login', 'register', 'forgot-password'].includes(value)) return `auth/${value}`;
  if (value === 'index') return 'home/index';
  if (!value.includes('/')) return `${value}/${[...files].some(p => logicalFile(p).startsWith(`pages/${value}/`)) ? 'shell' : 'index'}`;
  return value;
}

export function routePattern(file) {
  return '/' + logicalFile(file).replace(/^pages\//, '').replace(/\.vue$/, '').replace(/(^|\/)index$/, '')
    .replace(/\[\.\.\.([^\]]+)\]/g, ':$1(.*)*').replace(/\[\[([^\]]+)\]\]/g, ':$1?').replace(/\[([^\]]+)\]/g, ':$1');
}

function declarations(ast) {
  const names = [];
  for (const node of ast.statements) {
    if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
      names.push(...node.exportClause.elements.map(item => item.name.text));
    }
    if (!node.modifiers?.some(item => item.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (node.name && ts.isIdentifier(node.name)) names.push(node.name.text);
    if (ts.isVariableStatement(node)) for (const item of node.declarationList.declarations) if (ts.isIdentifier(item.name)) names.push(item.name.text);
  }
  return names;
}

function componentName(file) {
  file = logicalFile(file);
  const filename = path.posix.basename(file).replace(/\.(?:client|server)\.vue$|\.vue$/, '');
  if (file.startsWith('features/')) return filename;
  const prefix = file.replace(/^components\//, '').split('/').slice(0, -1).join('-');
  const pascal = text => text.split(/[-_/]/).filter(Boolean).map(part => part[0].toUpperCase() + part.slice(1)).join('');
  const base = pascal(filename), parent = pascal(prefix);
  return base.startsWith(parent) ? base : parent + base;
}

function routeMatches(pattern, reference) {
  const expected = pattern.split('/'), actual = reference.split('/');
  for (let i = 0; i < expected.length; i++) {
    if (expected[i].startsWith(':') && expected[i].endsWith('*')) return true;
    if (actual[i] === undefined) return false;
    if (!expected[i].startsWith(':') && !actual[i].startsWith(':') && expected[i] !== actual[i]) return false;
  }
  return expected.length === actual.length;
}

export function buildPageMap(root) {
  const sources = new Map();
  function walk(directory) {
    const absolute = path.join(root, directory);
    if (!fs.existsSync(absolute)) return;
    for (const entry of fs.readdirSync(absolute, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      const file = `${directory}/${entry.name}`;
      if (entry.isDirectory()) walk(file);
      else if (codeExtension.test(file)) sources.set(file, fs.readFileSync(path.join(root, file), 'utf8'));
    }
  }
  sourceRoots.forEach(walk);
  const apps = path.join(root, 'apps');
  if (fs.existsSync(apps)) for (const entry of fs.readdirSync(apps, { withFileTypes: true })) {
    if (!entry.isDirectory() || !fs.existsSync(path.join(apps, entry.name, 'nuxt.config.ts'))) continue;
    for (const directory of ['pages', 'features', 'components', 'composables', 'utils', 'stores', 'plugins', 'middleware', 'server/api', 'server/features', 'server/utils']) walk(`apps/${entry.name}/${directory}`);
  }
  if (fs.existsSync(path.join(root, 'app.vue'))) sources.set('app.vue', fs.readFileSync(path.join(root, 'app.vue'), 'utf8'));
  const fileNames = new Set(sources.keys());
  function resolve(from, value) {
    value = value.split('?')[0];
    let target = value.startsWith('~/') || value.startsWith('@/') ? value.slice(2)
      : value.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(from), value)) : null;
    if (!target) return null;
    const candidates = [target, target + '.ts', target + '.js', target + '.vue', target + '/index.ts', target + '/index.vue'];
    if (target.endsWith('.js')) candidates.push(target.slice(0, -3) + '.ts');
    for (const candidate of candidates) if (fileNames.has(candidate)) return candidate;
    for (const candidate of candidates) {
      const absolute = path.resolve(root, candidate);
      if (absolute.startsWith(path.resolve(root) + path.sep) && fs.existsSync(absolute) && fs.statSync(absolute).isFile()) return candidate;
    }
    return null;
  }
  const asts = new Map(), templates = new Map(), components = new Map(), externalBlocks = new Map();
  const clientSymbols = new Map(), serverSymbols = new Map();
  function addSymbol(table, name, file) { const set = table.get(name) || new Set(); set.add(file); table.set(name, set); }
  for (const [file, text] of sources) {
    let script = text;
    if (file.endsWith('.vue')) {
      const descriptor = parse(text, { filename: file }).descriptor;
      script = [descriptor.script?.content, descriptor.scriptSetup?.content].filter(Boolean).join('\n');
      templates.set(file, descriptor.template?.content || '');
      externalBlocks.set(file, [descriptor.script, descriptor.scriptSetup, descriptor.template, ...descriptor.styles, ...descriptor.customBlocks].filter(block => block?.src).map(block => block.src));
      if (file.startsWith('components/') || /\/components\//.test(file)) components.set(componentName(file).replaceAll('-', '').toLowerCase(), file);
    }
    const ast = ts.createSourceFile(file, script, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    asts.set(file, ast);
    const logical = logicalFile(file);
    if (/^(?:composables|utils|stores)\//.test(logical) || /^features\/.+\/(?:composables|utils)\//.test(logical)) for (const name of declarations(ast)) addSymbol(clientSymbols, name, file);
    if (/^(?:server\/utils|server\/features|auth\/server\/utils)\//.test(logical)) for (const name of declarations(ast)) addSymbol(serverSymbols, name, file);
  }
  const edges = new Map(), apiReferences = new Map(), unresolvedImports = [];
  const unique = (table, name) => table.get(name)?.size === 1 ? [...table.get(name)][0] : null;
  for (const [file, ast] of asts) {
    const dependencies = new Set(), references = new Set();
    for (const reference of externalBlocks.get(file) || []) {
      const target = resolve(file, reference);
      if (target) dependencies.add(target);
      else if (reference.startsWith('.') || reference.startsWith('~/') || reference.startsWith('@/')) unresolvedImports.push({ file, import: reference });
    }
    const symbols = /^(?:auth\/)?server\//.test(logicalFile(file)) ? serverSymbols : clientSymbols;
    const addSymbolDependency = name => { const target = unique(symbols, name); if (target) dependencies.add(target); };
    function visit(node) {
      const module = (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier;
      if (module && ts.isStringLiteral(module)) {
        const target = resolve(file, module.text);
        if (target) dependencies.add(target);
        else if (module.text.startsWith('.') || module.text.startsWith('~/') || module.text.startsWith('@/')) {
          let absolute = module.text.startsWith('.') ? path.resolve(root, path.posix.dirname(file), module.text) : path.join(root, module.text.slice(2));
          if (!['', '.ts', '.js', '.json', '.vue', '/index.ts', '/index.js'].some(suffix => fs.existsSync(absolute + suffix))) unresolvedImports.push({ file, import: module.text });
        }
        if ((module.text === '#imports' || module.text === '#components') && ts.isImportDeclaration(node) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
          for (const item of node.importClause.namedBindings.elements) {
            const name = item.propertyName?.text || item.name.text;
            if (module.text === '#imports') addSymbolDependency(name);
            else { const component = components.get(name.replaceAll('-', '').toLowerCase()); if (component) dependencies.add(component); }
          }
        }
      }
      if (ts.isIdentifier(node)) {
        const parent = node.parent;
        if (!(ts.isPropertyAccessExpression(parent) && parent.name === node) && !(ts.isPropertyAssignment(parent) && parent.name === node) && !(ts.isVariableDeclaration(parent) && parent.name === node)) addSymbolDependency(node.text);
      }
      if (ts.isStringLiteralLike(node) && node.text.startsWith('/api/')) references.add(node.text.split('?')[0]);
      if (ts.isTemplateExpression(node) && node.head.text.startsWith('/api/')) references.add((node.head.text + node.templateSpans.map(item => ':dynamic' + item.literal.text).join('')).split('?')[0]);
      ts.forEachChild(node, visit);
    }
    visit(ast);
    const template = templates.get(file) || '';
    for (const match of template.matchAll(/<([A-Za-z][A-Za-z0-9_-]*)/g)) { const target = components.get(match[1].replaceAll('-', '').toLowerCase()); if (target) dependencies.add(target); }
    for (const name of template.match(/[A-Za-z_$][\w$]*/g) || []) addSymbolDependency(name);
    dependencies.delete(file);
    edges.set(file, sorted(dependencies)); apiReferences.set(file, sorted(references));
  }
  function closure(start) { const result = new Set(), pending = [...start]; while (pending.length) { const file = pending.pop(); if (result.has(file)) continue; result.add(file); pending.push(...edges.get(file) || []); } return sorted(result); }
  const apis = [...sources.keys()].filter(file => /^(?:server|auth\/server)\/api\//.test(logicalFile(file))).sort().map(file => {
    const method = file.match(/\.(get|post|put|patch|delete|head|options)\.(?:ts|js)$/)?.[1].toUpperCase() || 'ANY';
    const url = '/api/' + logicalFile(file).replace(/^(?:server|auth\/server)\/api\//, '').replace(/\.(get|post|put|patch|delete|head|options)\.(?:ts|js)$/, '.ts').replace(/\.(?:ts|js)$/, '').replace(/(^|\/)index$/, '')
      .replace(/\[\.\.\.([^\]]*)\]/g, (_, name) => `:${name || 'path'}*`).replace(/\[([^\]]+)\]/g, ':$1');
    return { file, path: url, method, dependencies: closure([file]).filter(item => item !== file) };
  });
  const routeFiles = new Map([...fileNames].filter(file => logicalFile(file).startsWith('pages/') && file.endsWith('.vue')).map(file => [logicalFile(file), file]));
  if (routeFiles.size !== [...fileNames].filter(file => logicalFile(file).startsWith('pages/') && file.endsWith('.vue')).length) throw Error('Duplicate page source across app layers.');
  const pages = [...routeFiles.values()].sort().map(file => {
    const id = pageIdentity(file, fileNames), dependencies = closure([file]).filter(item => item !== file);
    const references = sorted([file, ...dependencies].flatMap(item => apiReferences.get(item) || []));
    const handlers = apis.filter(api => references.some(ref => routeMatches(api.path, ref)));
    const relative = logicalFile(file).slice(6).split('/'), shells = [];
    for (let i = 1; i < relative.length; i++) { const candidate = routeFiles.get('pages/' + relative.slice(0, i).join('/') + '.vue'); if (candidate) shells.push(candidate); }
    return { id, app: layerPrefix(file).split('/')[1] || 'host', path: routePattern(file), routeEntry: file, featureDirectory: `${layerPrefix(file)}features/${id}`, shell: /<NuxtPage\b/.test(templates.get(file) || ''), parentShells: shells,
      directDependencies: edges.get(file) || [], frontendDependencies: dependencies, apiReferences: references, apiHandlers: handlers.map(api => api.file), serverDependencies: sorted(handlers.flatMap(api => api.dependencies)) };
  });
  const ownership = {};
  for (const page of pages) for (const file of [page.routeEntry, ...page.frontendDependencies, ...page.apiHandlers, ...page.serverDependencies]) (ownership[file] ||= []).push(page.id);
  for (const file of Object.keys(ownership)) ownership[file] = sorted(ownership[file]);
  return { version: 1, description: 'Static source dependency map. API references are candidates, not runtime coverage or permission grants. Shared modules can expose operations a particular screen never invokes. Dynamic URL construction and generated model endpoints require source inspection.', counts: { pages: pages.length, apiHandlers: apis.length, sourceFiles: sources.size }, pages, apis, ownership,
    unresolvedImports: unresolvedImports.sort((a, b) => a.file.localeCompare(b.file) || a.import.localeCompare(b.import)), files: [...fileNames].sort() };
}

function link(from, target, label = target) { return `[${label}](<${posix(path.posix.relative(path.posix.dirname(from), target))}>)`; }
function table(from, files, map) {
  if (!files.length) return '_No static references found._\n';
  return '| File | Used by pages |\n|---|---|\n' + files.map(file => `| ${link(from, file)} | ${map.ownership[file]?.length || 0} |`).join('\n') + '\n';
}

export function renderPageDocs(map) {
  const output = new Map();
  const json = 'docs/generated/page-map.json';
  output.set(json, JSON.stringify(map, null, 2) + '\n');
  // App-scoped navigation uses the same inventory, so docs:pages:check also
  // detects stale route/API lists after adding or moving an internal app page.
  for (const app of sorted(map.pages.map(page => page.app))) {
    const file = app === 'host' ? 'docs/shared/PAGES.md' : `docs/apps/${app}/PAGES.md`;
    const pages = map.pages.filter(page => page.app === app);
    const apis = map.apis.filter(api => app === 'host'
      ? !api.file.startsWith('apps/')
      : api.file.startsWith(`apps/${app}/`));
    output.set(file, `# ${app === 'host' ? 'Shared host' : app} pages and API handlers\n\n` +
      'Generated by `npm run docs:pages`. Check with `npm run docs:pages:check`; edit source and regenerate.\n\n' +
      `Read ${link(file, app === 'host' ? 'docs/shared/README.md' : `docs/apps/${app}/README.md`, 'the ownership guide')} for behavior and boundaries. These are internal Storetools pages, not mobile applications.\n\n` +
      '| URL pattern | Page source | File guide | Kind |\n|---|---|---|---|\n' +
      pages.map(page => `| \`${page.path}\` | ${link(file, page.routeEntry)} | ${link(file, `${page.featureDirectory}/README.md`, page.id)} | ${page.shell ? 'Section shell' : 'Screen / redirect'} |`).join('\n') +
      '\n\n## Owned API handler files\n\n| Method | URL pattern | Source |\n|---|---|---|\n' +
      apis.map(api => `| ${api.method} | \`${api.path}\` | ${link(file, api.file)} |`).join('\n') +
      '\n\nHandler ownership is a source boundary. A page may also call shared or other-app handlers; use its file guide for candidate dependencies. Static references do not prove runtime calls, permissions, complete operation coverage or request/response contracts.\n');
  }
  for (const page of map.pages) {
    const file = `${page.featureDirectory}/README.md`;
    const index = page.app === 'host' ? 'docs/shared/PAGES.md' : `docs/apps/${page.app}/PAGES.md`;
    output.set(file, `# ${page.id}\n\nGenerated by \`npm run docs:pages\`. Edit source files and regenerate; do not edit this inventory by hand.\n\n` +
      `- URL pattern: \`${page.path}\`\n- Route entry: ${link(file, page.routeEntry)}\n- Role: ${page.shell ? 'section shell containing NuxtPage' : 'screen or redirect'}\n- Parent shells: ${page.parentShells.length ? page.parentShells.map(shell => link(file, shell)).join(', ') : 'none'}\n- Owner inventory: ${link(file, index)}\n\n` +
      '## Direct page dependencies\n\n' + table(file, page.directDependencies, map) + '\n## Frontend dependency closure\n\n' + table(file, page.frontendDependencies, map) +
      '\n## API references in those sources\n\n' + (page.apiReferences.length ? page.apiReferences.map(ref => `- \`${ref}\``).join('\n') + '\n' : '_No static API URL references found. Generated hooks and dynamic URLs may still make requests._\n') +
      '\n## Candidate API handlers\n\n' + table(file, page.apiHandlers, map) + '\n## Server dependency closure of those handlers\n\n' + table(file, page.serverDependencies, map) +
      '\nThese are static source relationships, including shared code. They are not a list of permissions or a complete API contract. Consult the owning architecture topic and the handler for authorization, inputs and outputs.\n');
  }
  const groups = new Map();
  for (const source of map.files) {
    let group;
    if (logicalFile(source).startsWith('features/')) group = source.replace(/\/(?:components|composables|utils)\/.*$/, '');
    else if (logicalFile(source).startsWith('server/features/')) group = path.posix.dirname(source);
    else continue;
    const files = groups.get(group) || []; files.push(source); groups.set(group, files);
  }
  for (const [directory, files] of groups) {
    const file = `${directory}/README.md`;
    if (output.has(file)) continue;
    const users = sorted(files.flatMap(source => map.ownership[source] || []));
    output.set(file, `# ${directory}\n\nGenerated by \`npm run docs:pages\`. This directory groups related code; usage is inferred from static source dependencies.\n\n` + table(file, files, map) +
      '\n## Page guides using these sources\n\n' + (users.length ? users.map(id => `- ${link(file, `${map.pages.find(page => page.id === id).featureDirectory}/README.md`, id)}`).join('\n') + '\n' : '_No page dependency path found. Sources may serve background jobs, dynamic dispatch, or other consumers._\n') + `\nSee ${link(file, 'docs/ARCH-INDEX.md', 'the documentation index')}.\n`);
  }
  return output;
}

export function writePageMap(root, { check = false } = {}) {
  const map = buildPageMap(root), output = renderPageDocs(map), stale = [];
  for (const [file, text] of output) {
    const target = path.join(root, file);
    if (check) { if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== text) stale.push(file); }
    else { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, text); }
  }
  if (stale.length) throw Error(`Page map is stale (${stale.length} files). Run npm run docs:pages. First: ${stale[0]}`);
  console.log(`Page map ${check ? 'verified' : 'generated'}: ${map.counts.pages} pages, ${map.counts.apiHandlers} API handlers, ${output.size} documentation files.`);
  if (map.unresolvedImports.length) console.log(`Unresolved local imports: ${map.unresolvedImports.length}; inspect docs/generated/page-map.json.`);
  return map;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writePageMap(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), { check: process.argv.includes('--check') });
}
