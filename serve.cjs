// Secret Drawer Forge static server: node serve.cjs [port]   (127.0.0.1 only)
const http = require('http'), fs = require('fs'), path = require('path');
const root = __dirname, port = +process.argv[2] || 5216;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
http.createServer((req, res) => {
  // POST /api/save?name=file.3mf → writes the body into ./exports (used for testing exports)
  if (req.method === 'POST' && req.url.startsWith('/api/save')) {
    const name = (new URL(req.url, 'http://x').searchParams.get('name') || 'export.bin').replace(/[^\w.\-]+/g, '_');
    const parts = []; req.on('data', c => parts.push(c));
    req.on('end', () => {
      fs.mkdirSync(path.join(root, 'exports'), { recursive: true });
      fs.writeFileSync(path.join(root, 'exports', name), Buffer.concat(parts));
      res.writeHead(200); res.end('saved ' + name);
    });
    return;
  }
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(root, path.normalize(p));
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(port, '127.0.0.1', () => console.log(`Secret Drawer Forge → http://localhost:${port}/`));
