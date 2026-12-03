import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = normalize(join(fileURLToPath(new URL('..', import.meta.url))));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const server = createServer(async (request, response) => { try { const relative = request.url === '/' ? 'index.html' : request.url.replace(/^\//, ''); const file = normalize(join(root, relative)); if (!file.startsWith(root)) throw new Error('forbidden'); const data = await readFile(file); response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }); response.end(data); } catch { response.writeHead(404); response.end('Not found'); } });
const port = Number(process.env.PORT || 5500); server.listen(port, '127.0.0.1', () => console.log(`IoT Motion Lab: http://127.0.0.1:${port}/`));
