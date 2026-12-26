/* Stamps the script and stylesheet URLs in index.html with a hash of each file, so that a browser
 * never combines the page with cached files from another release. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 8);

export const stamp = (html, readFile = read) =>
  html.replace(/([\w./-]+\.(?:js|css))\?v=\w*/g, (_, file) => `${file}?v=${hash(readFile(file))}`);

if (import.meta.url === pathToFileURL(process.argv[1]).href)
  writeFileSync(new URL('index.html', root), stamp(read('index.html')));
