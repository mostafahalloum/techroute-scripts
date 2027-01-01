import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// After a build: lists the files the app needs offline and gives this version a name.
const builtFiles = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => (entry.parentPath + '/' + entry.name).replaceAll('\\', '/').slice(4))
  .filter((file) => !/_headers|robots|sw\.js/.test(file))
  .sort();
const hash = createHash('sha256');
for (const file of builtFiles) hash.update(file).update(readFileSync('dist' + file));
const cachedFiles = builtFiles.map((file) => (file === '/index.html' ? '/' : file.replace(/\.html$/, '')));
writeFileSync(
  'dist/sw.js',
  readFileSync('src/sw.js', 'utf8')
    .replace('__NAME__', 'techroute-' + hash.digest('hex').slice(0, 10))
    .replace('__FILES__', JSON.stringify(cachedFiles)),
);
console.log(cachedFiles.length, 'files cached for offline');
