// Prints the current application version and commit (npm run version:show).
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { versionString } = require('../server/version.js');
console.log(versionString());
