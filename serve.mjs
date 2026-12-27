// Serveur local de test : node serve.mjs, puis http://localhost:5178
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const root = join(import.meta.dirname, 'site'), port = 5178;
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.onnx': 'application/octet-stream', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), licence = /LICENSE[-\w]*$/.test(path), type = licence ? 'text/plain' : types[extname(path)] ?? (path.endsWith('\\') || path.endsWith('/') ? 'text/html' : null);
    if (!type || path.includes('..')) throw 0;
    const body = await readFile(join(root, extname(path) || licence ? path : join(path, 'index.html')));
    res.writeHead(200, { 'content-type': /^(text|application\/man)/.test(type) ? type + '; charset=utf-8' : type, 'cache-control': 'no-cache' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
