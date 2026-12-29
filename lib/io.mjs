import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const hash = data => createHash('sha256').update(data).digest('hex');
export const limit = 1024 * 1024;
export const decode = bytes => new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(bytes);

export function requireThat(ok, message) {
  if (!ok) throw Error(message);
}

export function slug(value) {
  requireThat(typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,62}$/.test(value) &&
    !/^(con|prn|aux|nul|com\d|lpt\d)$/.test(value), 'Invalid slug');
  return value;
}

// Walk every component before reading, including on Windows.
export function safe(relative, directory = false, max = limit) {
  const parts = relative.replaceAll('\\', '/').replace(/^\.\//, '').split('/');
  let path = root;
  for (const [i, part] of parts.entries()) {
    requireThat(/^[\w.-][\w .-]*$/.test(part) && !/[. ]$/.test(part), 'Unsafe path');
    path = join(path, part);
    const stat = lstatSync(path);
    requireThat(!stat.isSymbolicLink() && (directory || i < parts.length - 1
      ? stat.isDirectory() : stat.isFile() && stat.nlink === 1 && stat.size <= max),
    'Unsafe or oversized path: ' + relative);
  }
  return path;
}

export const read = (file, max) => decode(readFileSync(safe(file, false, max)));
export const names = dir => readdirSync(safe(dir, true)).sort();
export const json = (file) => JSON.parse(read(file, 8192));
