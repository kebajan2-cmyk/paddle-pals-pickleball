// Tiny static file server for local use: bun server.js
const root = import.meta.dir;
const port = Number(process.env.PORT) || 3000;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

Bun.serve({
  hostname: '127.0.0.1',
  port,
  async fetch(request) {
    const url = new URL(request.url);
    let path = decodeURIComponent(url.pathname);
    if (path === '/') path = '/index.html';

    const resolved = `${root}${path}`;
    if (!resolved.startsWith(root)) return new Response('Forbidden', { status: 403 });

    const file = Bun.file(resolved);
    if (!(await file.exists())) return new Response('Not found', { status: 404 });

    const ext = path.slice(path.lastIndexOf('.'));
    return new Response(file, {
      headers: { 'content-type': TYPES[ext] || 'application/octet-stream' },
    });
  },
});

console.log(`Pickleball Randomizer running at http://127.0.0.1:${port}`);
