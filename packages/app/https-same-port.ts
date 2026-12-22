// Serves https on the same port as http when a certificate is present (tools/make-cert.sh), so the home server needs no new port or
// container setting: a TLS connection starts with a handshake byte (0x16), anything else is plain http.
import { existsSync, readFileSync } from 'node:fs';
import { createServer as createHttpsServer } from 'node:https';
import type { Socket } from 'node:net';
import { join } from 'node:path';
import type { Plugin } from 'vite';

export function httpsOnSamePort(certDir: string): Plugin {
  return {
    name: 'allegroscore-https-same-port',
    configurePreviewServer(server) {
      const [keyFile, certFile] = [join(certDir, 'server.key'), join(certDir, 'server.crt')];
      if (!existsSync(certFile)) {
        server.config.logger.info(`https is off: no certificate in ${certDir} (docs/HTTPS.md)`);
        return;
      }
      const http = server.httpServer;
      // a certificate without its key is a broken setup: reading it throws, and the server does not start
      const tls = createHttpsServer({ key: readFileSync(keyFile), cert: readFileSync(certFile) }, (req, res) => http.emit('request', req, res));
      const plain = http.listeners('connection') as ((socket: Socket) => void)[];
      http.removeAllListeners('connection');
      http.on('connection', (socket: Socket) => {
        socket.once('error', () => socket.destroy());
        socket.once('data', (first: Buffer) => {
          socket.pause();
          socket.unshift(first);
          if (first[0] === 0x16) tls.emit('connection', socket);
          else for (const listener of plain) listener.call(http, socket);
          process.nextTick(() => socket.resume());
        });
      });
      server.config.logger.info('https is on: the same address also answers https:// (docs/HTTPS.md)');
    },
  };
}
