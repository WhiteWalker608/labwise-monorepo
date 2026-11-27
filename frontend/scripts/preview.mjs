// Local production-bundle preview with media byte ranges matching Docker/Nginx.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const root = resolve('dist');
if (!existsSync(resolve(root, 'index.html'))) throw new Error('Run npm run build first');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg' };
const server = createServer((request, response) => {
  let path;
  try { path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
  catch { response.writeHead(400); response.end(); return; }
  let file = resolve(root, `.${path}`);
  if (!file.startsWith(root + sep) && file !== root) { response.writeHead(403); response.end(); return; }
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (path.startsWith('/demo-audio/')) { response.writeHead(404); response.end(); return; }
    file = resolve(root, 'index.html');
  }
  const size = statSync(file).size;
  const headers = { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
  const range = request.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  let start = 0, end = size - 1;
  if (range) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    if (start > end || start >= size) { response.writeHead(416, { 'Content-Range': `bytes */${size}` }); response.end(); return; }
    response.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` });
  } else response.writeHead(200, { ...headers, 'Content-Length': size });
  if (request.method === 'HEAD') response.end();
  else createReadStream(file, { start, end }).pipe(response);
});
server.listen(5174, '127.0.0.1', () => console.log('Labwise preview: http://localhost:5174 (backend: localhost:8787)'));
process.once('SIGTERM', () => { server.close(); server.closeAllConnections(); });
process.once('SIGINT', () => { server.close(); server.closeAllConnections(); });
