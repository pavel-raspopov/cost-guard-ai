import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** Serve the built Angular app (SPA fallback to index.html) on a fixed port. */
export async function startStaticServer(root, port = 4200) {
  const distDir = resolve(root, 'apps/web/dist/web/browser');
  if (!existsSync(join(distDir, 'index.html'))) {
    throw new Error(`Web build missing at ${distDir} — run pnpm build first`);
  }

  const server = createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
    let filePath = normalize(join(distDir, urlPath));
    if (!filePath.startsWith(distDir)) {
      res.writeHead(403);
      res.end('forbidden');
      return;
    }
    if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
      // SPA fallback for client-side routes without a file extension.
      if (extname(urlPath) === '') {
        filePath = join(distDir, 'index.html');
      } else {
        res.writeHead(404);
        res.end('not found');
        return;
      }
    }
    res.writeHead(200, { 'content-type': MIME[extname(filePath)] ?? 'application/octet-stream' });
    createReadStream(filePath).pipe(res);
  });

  await new Promise((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(port, resolvePromise);
  });

  return {
    url: `http://localhost:${port}`,
    close: () =>
      new Promise((resolvePromise) => {
        server.close(() => resolvePromise());
      }),
  };
}
