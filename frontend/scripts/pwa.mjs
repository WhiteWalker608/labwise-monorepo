import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const target = 'dist/index.html';
if (!existsSync(target)) throw new Error('Run expo export -p web before PWA injection');
// Explicitly ship the reviewed public demo clips; generation is NEVER part of a build.
const demoClips = JSON.parse(readFileSync('public/demo-audio/manifest.json', 'utf8'));
if (demoClips.length !== 18) throw new Error('Expected all 18 demo voice recordings');
mkdirSync('dist/demo-audio', { recursive: true });
for (const clip of demoClips) {
  if (!/^\/demo-audio\/[a-z0-9-]+\.m4a$/.test(clip.audioUrl)) throw new Error('Invalid demo audio path');
  const bytes = readFileSync(join('public', clip.audioUrl));
  if (createHash('sha256').update(bytes).digest('hex') !== clip.sha256 || bytes.length !== clip.bytes) throw new Error(`Demo audio failed integrity check: ${clip.key}`);
  copyFileSync(join('public', clip.audioUrl), join('dist', clip.audioUrl));
}
copyFileSync('public/demo-audio/manifest.json', 'dist/demo-audio/manifest.json');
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

// Cache ONLY public build assets, including reviewed SAMPLE audio. Never cache /api,
// live/user audio, report PDFs, uploads, or keys.
function assets(directory, prefix = '') {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relative = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return assets(join(directory, entry.name), relative);
    return (/\.(html|js|css|ttf|png|ico|json)$/.test(entry.name) || (relative.startsWith('/demo-audio/') && /\.m4a$/.test(entry.name))) && entry.name !== 'sw.js' ? [relative] : [];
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
  // Let Nginx satisfy media Range requests correctly (not a cached full-body 200).
  if (event.request.headers.has('Range')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.open(CACHE).then(cache => cache.match('/index.html'))));
  } else if (ASSETS.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname)).then(hit => hit || fetch(event.request)));
  }
});
`);
console.log(`[pwa] ${missing.length} tags injected; ${paths.length} public shell assets; ${cacheName}`);
