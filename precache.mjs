import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const all = readdirSync('dist', { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => (f.parentPath + '/' + f.name).replaceAll('\\', '/').slice(4)).filter(f => !/_headers|robots|sw\.js/.test(f)).sort();
const h = createHash('sha256'); for (const f of all) h.update(f).update(readFileSync('dist' + f));
const files = all.map(f => f === '/index.html' ? '/' : f.replace(/\.html$/, ''));
writeFileSync('dist/sw.js', readFileSync('src/sw.js', 'utf8').replace('__NAME__', 'techroute-' + h.digest('hex').slice(0, 10)).replace('__FILES__', JSON.stringify(files)));
console.log(files.length, 'files cached for offline');
