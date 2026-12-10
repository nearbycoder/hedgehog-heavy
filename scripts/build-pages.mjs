// Builds the GitHub Pages site: marketing page at the root, the game at /play/.
import { execSync } from 'node:child_process';
import { cpSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist-pages');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
execSync('npx vite build --outDir dist-pages/play --emptyOutDir', { cwd: root, stdio: 'inherit' });
cpSync(join(root, 'site'), out, { recursive: true });
cpSync(join(root, 'assets/icon.svg'), join(out, 'icon.svg'));
writeFileSync(join(out, '.nojekyll'), '');
console.log('Pages site built in dist-pages/');
