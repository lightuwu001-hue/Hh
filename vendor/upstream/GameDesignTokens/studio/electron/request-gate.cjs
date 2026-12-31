/**
 * @gdt/studio — The only way out for the capture browser
 * A loopback proxy that lets through what `isAllowed` accepts. It sees every request the browser makes, also those of
 * workers, WebSockets and frames in another process, which DevTools interception misses or meets too late.
 *
 * Must not know: which hosts are allowed, or what is being captured.
 */
const { createServer, request } = require('node:http');
const { connect } = require('node:net');

/**
 * @param isAllowed ({ url, method }) => boolean. An encrypted connection is asked about once, as https://host/
 * @returns Promise<{ address, close }>
 */
function openRequestGate(isAllowed) {
  const sockets = new Set();
  // Idle connections must not keep the host process alive
  const track = (socket) => {
    socket.unref();
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    return socket;
  };

  const server = createServer((req, res) => {
    const refuse = (status) => {
      if (!res.headersSent) res.writeHead(status);
      res.end();
    };
    if (!URL.canParse(req.url) || !isAllowed({ url: req.url, method: req.method })) return refuse(403);
    const upstream = request(req.url, { method: req.method, headers: req.headers }, (reply) => {
      res.writeHead(reply.statusCode, reply.headers);
      reply.pipe(res);
    });
    upstream.on('error', () => refuse(502));
    req.pipe(upstream);
  });

  server.on('connect', (req, client, head) => {
    client.on('error', () => client.destroy());
    const url = `https://${req.url}/`;
    if (!URL.canParse(url) || !isAllowed({ url, method: 'GET' })) {
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    const { hostname, port } = new URL(url);
    const upstream = track(connect(Number(port) || 443, hostname));
    upstream.on('error', () => client.destroy());
    upstream.once('close', () => client.destroy());
    client.once('close', () => upstream.destroy());
    upstream.once('connect', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
  });
  server.on('connection', track);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.unref();
      resolve({
        address: `127.0.0.1:${server.address().port}`,
        close: () => {
          server.close();
          for (const socket of sockets) socket.destroy();
        },
      });
    });
  });
}

module.exports = { openRequestGate };
