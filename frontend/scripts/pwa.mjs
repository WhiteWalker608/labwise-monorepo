import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const target = 'dist/index.html';
if (!existsSync(target)) throw new Error('Run expo export -p web before PWA injection');
const manifest = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));
for (const icon of manifest.icons) {
  if (!existsSync(join('dist', icon.src))) throw new Error(`Missing PWA icon: ${icon.src}`);
}
const tags = [
  '<link rel="manifest" href="/manifest.json">',
  '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
  '<meta name="theme-color" content="#624B86">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="Labwise">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
  '<meta name="description" content="Your lab report, explained in your language. A voice-first conversation with a one-page doctor summary.">',
  '<script src="/register-sw.js" defer></script>',
];
let html = readFileSync(target, 'utf8');
const missing = tags.filter((tag) => !html.includes(tag));
if (missing.length > 0) {
  html = html.replace('</head>', `${missing.join('\n')}\n</head>`);
  writeFileSync(target, html);
}

// Cache ONLY public build assets. Never cache /api, report PDFs, uploads, or keys.
function assets(directory, prefix = '') {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relative = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return assets(join(directory, entry.name), relative);
    return /\.(html|js|css|ttf|png|ico|json)$/.test(entry.name) && entry.name !== 'sw.js' ? [relative] : [];
  });
}
const paths = assets('dist').sort();
const hash = createHash('sha256');
for (const path of paths) hash.update(path).update(readFileSync(join('dist', path)));
const cacheName = `labwise-shell-${hash.digest('hex').slice(0, 12)}`;
writeFileSync('dist/sw.js', `const CACHE = ${JSON.stringify(cacheName)};
const ASSETS = ${JSON.stringify(paths)};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('labwise-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || event.request.headers.has('X-Gemini-Api-Key')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.open(CACHE).then(cache => cache.match('/index.html'))));
  } else if (ASSETS.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname)).then(hit => hit || fetch(event.request)));
  }
});
`);
console.log(`[pwa] ${missing.length} tags injected; ${paths.length} public shell assets; ${cacheName}`);
