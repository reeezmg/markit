import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';

/** Register the existing page-wise feature folders within a local Nuxt layer. */
export function appLayer(metaUrl: string) {
  const root = fileURLToPath(new URL('.', metaUrl));
  return {
    components: [
      { path: resolve(root, 'components') },
      { path: resolve(root, 'features'), pattern: '**/components/**/*.vue', pathPrefix: false },
    ].filter(directory => existsSync(directory.path)),
    imports: { dirs: [resolve(root, 'stores'), resolve(root, 'features/**/composables'), resolve(root, 'features/**/utils')] },
    nitro: { imports: { dirs: [resolve(root, 'server/features/**/*')] } },
  };
}
