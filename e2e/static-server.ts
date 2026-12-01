import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
};

export interface StaticServer {
  /** Coupe vraiment le serveur : plus aucune requête réseau ne peut aboutir. */
  stop: () => Promise<void>;
}

/**
 * Sert le build `dist/` avec repli sur index.html (SPA).
 * Les tests hors ligne arrêtent ce serveur : c'est le service worker qui doit tout servir.
 * (`context.setOffline` de Playwright court-circuite le service worker, donc inutilisable ici.)
 */
export function startStaticServer(port: number, root = join(process.cwd(), 'dist')): Promise<StaticServer> {
  const server: Server = createServer((req, res) => {
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
    let file = join(root, path);
    if (!existsSync(file) || statSync(file).isDirectory()) {
      // Les fichiers manquants avec extension sont de vraies 404 ; le reste est une route de l'appli.
      if (extname(path) && extname(path) !== '.html') {
        res.writeHead(404).end();
        return;
      }
      file = join(root, 'index.html');
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(port, () =>
      resolve({
        stop: () =>
          new Promise<void>((done) => {
            server.close(() => done());
            server.closeAllConnections();
          }),
      }),
    );
  });
}
