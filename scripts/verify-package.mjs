import { execSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const destination = resolve(root, '.package-check');
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
mkdirSync(destination, { recursive: true });
try {
  const output = execSync(`${npmCommand} pack --ignore-scripts --pack-destination "${destination}"`, { cwd: root, encoding: 'utf8' }).trim();
  if (!output.endsWith('.tgz')) throw new Error('npm pack no generó un tarball.');
  console.log(`Motion package OK: ${output.split(/\r?\n/).at(-1)}`);
} finally {
  rmSync(destination, { recursive: true, force: true });
}
