import http from 'node:http';
import https from 'node:https';

function resolveBackendTarget() {
  const explicitUrl = (process.env.MANYAM_AI_BACKEND_URL || '').trim().replace(/\/$/, '');
  if (explicitUrl) {
    return new URL(explicitUrl);
  }
  const hostPort = (process.env.MANYAM_AI_BACKEND_HOSTPORT || '').trim();
  if (hostPort) {
    return new URL(hostPort.includes('://') ? hostPort : `http://${hostPort}`);
  }
  return null;
}

function isProxiedPath(urlPath) {
  const pathname = urlPath.split('?', 1)[0];
  return (
    pathname === '/health' ||
    pathname === '/model-status' ||
    pathname.startsWith('/api/v1/')
  );
}

export function proxyApiMiddleware() {
  const target = resolveBackendTarget();
  if (!target) {
    return async (req, res, next) => {
      const urlPath = req.url || '/';
      if (isProxiedPath(urlPath) && !urlPath.startsWith('/api/v1/auth/')) {
        res.writeHead(503, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify({ detail: 'AI backend URL is not configured on this web server. Set MANYAM_AI_BACKEND_URL.' }));
        return;
      }
      return next();
    };
  }

  const client = target.protocol === 'https:' ? https : http;
  const basePath = target.pathname === '/' ? '' : target.pathname.replace(/\/$/, '');

  return async (req, res, next) => {
    const urlPath = req.url || '/';
    if (!isProxiedPath(urlPath)) return next();

    await new Promise(resolve => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      const headers = { ...req.headers, host: target.host };
      delete headers['content-length'];
      if (req.headers['content-length'] !== undefined) {
        headers['content-length'] = req.headers['content-length'];
      }

      const proxyReq = client.request(
        {
          protocol: target.protocol,
          hostname: target.hostname,
          port: target.port || (target.protocol === 'https:' ? 443 : 80),
          method: req.method,
          path: `${basePath}${urlPath}`,
          headers,
          timeout: 180_000,
        },
        proxyRes => {
          // If upstream responds early (e.g. 401/404/413) while upload is streaming,
          // stop forwarding request chunks to avoid ECONNRESET / WinError 10054.
          if ((proxyRes.statusCode || 0) >= 400 && !req.readableEnded) {
            req.unpipe(proxyReq);
            req.resume();
          }
          if (!res.headersSent) {
            res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
          }
          proxyRes.pipe(res);
          proxyRes.on('end', done);
          proxyRes.on('error', err => {
            console.error(`[proxy] Upstream response error for ${req.method} ${urlPath}:`, err.message);
            if (!res.destroyed) res.end();
            done();
          });
        },
      );

      proxyReq.on('timeout', () => {
        proxyReq.destroy(new Error('Upstream request timed out'));
      });

      proxyReq.on('error', err => {
        console.error(`[proxy] Upstream request error for ${req.method} ${urlPath}:`, err.message);
        if (!res.headersSent) {
          res.writeHead(503, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          res.end(JSON.stringify({ detail: 'The AI backend is starting up or unavailable. Please retry in a few seconds.' }));
        } else if (!res.destroyed) {
          res.end();
        }
        done();
      });

      req.on('aborted', () => {
        if (!proxyReq.destroyed) proxyReq.destroy();
        done();
      });

      req.pipe(proxyReq);
    });
  };
}
