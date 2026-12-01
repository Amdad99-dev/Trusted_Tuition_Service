'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const COMPRESSIBLE = /^(text\/|application\/json|application\/javascript|image\/svg\+xml)/i;
const acceptsGzip = (req) => /\bgzip\b/i.test(req.headers['accept-encoding'] || '');

/** Compresses pages (HTML/JSON) with gzip: about 5x smaller, so pages load faster on mobile data. */
function compressResponses(req, res, next) {
  if (!acceptsGzip(req)) return next();
  const send = res.send.bind(res);
  res.send = function patchedSend(body) {
    if (res.headersSent || res.getHeader('Content-Encoding') || !(typeof body === 'string' || Buffer.isBuffer(body))) return send(body);
    const buf = typeof body === 'string' ? Buffer.from(body) : body;
    if (!res.getHeader('Content-Type')) res.type('html');
    if (buf.length < 1024 || !COMPRESSIBLE.test(String(res.getHeader('Content-Type')))) return send(body);
    res.vary('Accept-Encoding');
    zlib.gzip(buf, { level: 4 }, (err, gz) => {
      if (err) return send(body);
      res.set('Content-Encoding', 'gzip');
      return send(gz);
    });
    return res;
  };
  return next();
}

/** Static CSS/JS/SVG are compressed once at start-up and served from memory with ETag caching. */
function staticGzip(publicDir, { maxAge = 0 } = {}) {
  const files = new Map();
  const add = (rel) => {
    const full = path.join(publicDir, rel);
    if (!fs.existsSync(full)) return;
    const raw = fs.readFileSync(full);
    files.set(`/${rel.replace(/\\/g, '/')}`, {
      gz: zlib.gzipSync(raw, { level: 9 }),
      etag: `W/"${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16)}"`,
      type: { '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml' }[path.extname(rel)],
    });
  };
  ['style.css', 'app.js', 'img/qr-whatsapp.svg', 'img/qr-facebook.svg'].forEach(add);

  return function staticGzipMiddleware(req, res, next) {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || !acceptsGzip(req)) return next();
    const f = files.get(req.path);
    if (!f) return next();
    res.set({ 'Content-Type': f.type, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', ETag: f.etag, 'Cache-Control': `public, max-age=${Math.floor(maxAge / 1000)}` });
    if (req.headers['if-none-match'] === f.etag) return res.status(304).end();
    res.set('Content-Length', String(f.gz.length));
    return res.end(req.method === 'HEAD' ? undefined : f.gz);
  };
}

module.exports = { compressResponses, staticGzip, precompressedStatic: staticGzip };
