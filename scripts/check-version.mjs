// Release guard (npm run version:check / CI): the version from package.json
// must be recorded as a release heading in CHANGELOG.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
const version = String(pkg.version || '');
const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const entry = new RegExp(`^## \\[${escaped}\\]`, 'm');

if (!version || !entry.test(changelog)) {
  console.error(`CHANGELOG.md has no release heading for package version ${version || '(missing)'}`);
  process.exit(1);
}
console.log(`Version ${version} is recorded in CHANGELOG.md`);
