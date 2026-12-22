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

export function proxyApiMiddleware() {
  const target = resolveBackendTarget();
  if (!target) {
    return async (req, res, next) => {
      const urlPath = req.url || '/';
      if (urlPath.startsWith('/api/v1/') && !urlPath.startsWith('/api/v1/auth/')) {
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
    if (!urlPath.startsWith('/api/v1/')) return next();

    await new Promise(resolve => {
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
          if (!res.headersSent) {
            res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
          }
          proxyRes.pipe(res);
          proxyRes.on('end', resolve);
          proxyRes.on('error', resolve);
        },
      );

      proxyReq.on('timeout', () => {
        proxyReq.destroy(new Error('Upstream request timed out'));
      });

      proxyReq.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(503, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          res.end(JSON.stringify({ detail: 'The AI backend is starting up or unavailable. Please retry in a few seconds.' }));
        } else if (!res.destroyed) {
          res.end();
        }
        resolve();
      });

      req.pipe(proxyReq);
    });
  };
}
