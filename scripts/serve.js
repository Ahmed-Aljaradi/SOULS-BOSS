import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf', '.json': 'application/json', '.mp3': 'audio/mpeg' };
const port = Number(process.env.PORT ?? 4173);
createServer((request, response) => {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    // Keep local Web Audio requests out of browser download managers' media filters.
    const audio = /^\/audio-data\/([a-z]+)$/.exec(pathname);
    const path = audio ? `/assets/audio/${audio[1]}.mp3` : pathname === '/' ? '/index.html' : pathname;
    const file = resolve(base, '.' + decodeURIComponent(path));
    if (!file.startsWith(base + sep) || !statSync(file).isFile()) throw new Error('Missing file');
    const type = audio ? 'application/x-souls-boss-audio' : mime[extname(file)];
    response.writeHead(200, { 'Content-Type': type ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log('SOULS BOSS · http://127.0.0.1:' + port));
