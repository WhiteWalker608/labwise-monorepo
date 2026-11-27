// Local production-bundle preview only. Docker/Nginx configuration belongs to Commit 4.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const root = resolve('dist');
if (!existsSync(resolve(root, 'index.html'))) throw new Error('Run npm run build first');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = createServer((request, response) => {
  let path;
  try { path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
  catch { response.writeHead(400); response.end(); return; }
  let file = resolve(root, `.${path}`);
  if (!file.startsWith(root + sep) && file !== root) { response.writeHead(403); response.end(); return; }
  if (!existsSync(file) || !statSync(file).isFile()) file = resolve(root, 'index.html');
  response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  createReadStream(file).pipe(response);
});
server.listen(5174, '127.0.0.1', () => console.log('Labwise preview: http://localhost:5174 (backend: localhost:8787)'));
process.once('SIGTERM', () => { server.close(); server.closeAllConnections(); });
process.once('SIGINT', () => { server.close(); server.closeAllConnections(); });
