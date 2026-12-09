import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const env = { ...process.env, MARKIT_E2E_BUILD_DIR: '.nuxt-page-organization', NUXT_TELEMETRY_DISABLED: '1' };
async function run(file, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [file, ...args], { cwd: root, env, stdio: 'inherit', windowsHide: true });
    child.once('error', reject);
    child.once('exit', code => resolve(code ?? 1));
  });
}
const prepared = await run(fileURLToPath(new URL('./prepare-app-organization.mjs', import.meta.url)), []);
process.exitCode = prepared || await run('--test', ['tests/page-organization.test.mjs']);
