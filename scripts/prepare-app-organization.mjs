import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadNuxt, buildNuxt, writeTypes } from '@nuxt/kit';
import { scanHandlers } from 'nitropack';

// Prepare metadata only: never start the server or execute an API handler.
const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.resolve(root, process.env.MARKIT_E2E_BUILD_DIR || '.nuxt-page-organization');
const relative = value => value ? path.relative(root, value).replaceAll('\\', '/') : value;
let routes = [], nitro;
const nuxt = await loadNuxt({ cwd: root, ready: false, overrides: { dev: false, _prepare: true, buildDir: output } });
nuxt.hook('pages:resolved', pages => {
  const flatten = (pages, parent = '') => pages.flatMap(page => {
    const url = page.path.startsWith('/') ? page.path : `${parent}/${page.path}`.replace(/\/+/g, '/');
    return [{ path: url, name: page.name, file: relative(page.file), meta: page.meta }, ...flatten(page.children || [], url)];
  });
  routes = flatten(pages);
});
nuxt.hook('nitro:init', value => { nitro = value; });
try {
  await nuxt.ready();
  await buildNuxt(nuxt);
  await writeTypes(nuxt);
  if (!nitro) throw Error('Nuxt did not initialize Nitro.');
  await scanHandlers(nitro);
  const apis = nitro.scannedHandlers.filter(handler => handler.route?.startsWith('/api/'))
    .map(handler => ({ path: handler.route, method: (handler.method || 'ANY').toUpperCase(), file: relative(handler.handler) }))
    .sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'app-organization.json'), JSON.stringify({ routes, apis }, null, 2) + '\n');
  console.log(`Prepared ${routes.length} route records and ${apis.length} API handlers.`);
} finally {
  await nuxt.close();
}
