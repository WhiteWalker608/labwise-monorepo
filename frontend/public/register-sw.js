// Production export only. Never register a service worker from the Metro development server.
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Installation is optional; the ordinary web app continues working without it.
    });
  });
}
