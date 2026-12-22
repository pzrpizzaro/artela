// Post-build: inject precache list into sw.js, report gzip sizes, emit dist-esp/ (gzipped files for LittleFS).
import { readdirSync, readFileSync, writeFileSync, statSync, mkdirSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const dist = new URL('../dist/', import.meta.url).pathname;
const esp = new URL('../dist-esp/', import.meta.url).pathname;
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
let files = walk(dist).filter((f) => !f.endsWith('sw.js'));
const rel = files.map((f) => './' + relative(dist, f).replace(/\\/g, '/'));
const hash = createHash('sha1');
for (const f of files) hash.update(readFileSync(f));
const version = hash.digest('hex').slice(0, 10);
const swPath = join(dist, 'sw.js');
let sw = readFileSync(swPath, 'utf8').replace('__VERSION__', version);
sw = `self.__PRECACHE = ${JSON.stringify(['./', ...rel.filter((r) => !r.endsWith('.png') || r.includes('192'))])};\n` + sw;
writeFileSync(swPath, sw);
files = walk(dist);
rmSync(esp, { recursive: true, force: true });
let raw = 0;
let gz = 0;
const rows = [];
for (const f of files) {
  const buf = readFileSync(f);
  const g = gzipSync(buf, { level: 9 });
  raw += buf.length;
  gz += g.length;
  rows.push([relative(dist, f), buf.length, g.length]);
  const out = join(esp, relative(dist, f) + '.gz');
  mkdirSync(join(out, '..'), { recursive: true });
  writeFileSync(out, g);
}
rows.sort((a, b) => b[2] - a[2]);
for (const [n, r, g] of rows) console.log(`${n.padEnd(40)} ${(r / 1024).toFixed(1).padStart(8)} KB  gz ${(g / 1024).toFixed(1).padStart(7)} KB`);
console.log(`TOTAL raw ${(raw / 1024).toFixed(1)} KB, gzip ${(gz / 1024).toFixed(1)} KB (budget 600 KB) -> ${gz < 600 * 1024 ? 'OK' : 'OVER BUDGET'}`);
console.log(`dist-esp/ written (gzipped, for LittleFS). SW version ${version}`);
if (gz >= 600 * 1024) process.exit(1);
