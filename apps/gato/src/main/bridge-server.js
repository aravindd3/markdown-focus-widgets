const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const MAX_BODY_BYTES = 64 * 1024;

function getBridgeFilePath(appDataDir) {
  return path.join(appDataDir, 'gato-typewriter-bridge.json');
}

function readDiscovery(bridgeFilePath) {
  try {
    if (!fs.existsSync(bridgeFilePath)) {
      return {};
    }
    const raw = fs.readFileSync(bridgeFilePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeDiscovery(bridgeFilePath, data) {
  fs.mkdirSync(path.dirname(bridgeFilePath), { recursive: true });
  const tempPath = `${bridgeFilePath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, bridgeFilePath);
}

function writeJsonResponse(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error('Request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = raw.trim() ? JSON.parse(raw) : {};
        resolve(parsed);
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });

    req.on('error', reject);
  });
}

/**
 * Creates a loopback-only HTTP + SSE bridge server so Typewriter and Gato can coordinate locally.
 */
function createBridgeServer({ bridgeFilePath, getSnapshot, onCommand }) {
  let server = null;
  let boundPort = null;
  let pingTimer = null;
  const sseClients = new Set();

  function broadcast(eventName, payload) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  async function handleRequest(req, res) {
    const urlPath = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && urlPath === '/health') {
      writeJsonResponse(res, 200, { ok: true, app: 'gato', pid: process.pid });
      return;
    }

    if (req.method === 'GET' && urlPath === '/status') {
      writeJsonResponse(res, 200, { ok: true, snapshot: getSnapshot() });
      return;
    }

    if (req.method === 'GET' && urlPath === '/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive'
      });
      res.write(`event: status\ndata: ${JSON.stringify(getSnapshot())}\n\n`);
      sseClients.add(res);
      req.on('close', () => {
        sseClients.delete(res);
      });
      return;
    }

    if (req.method === 'POST' && urlPath === '/command') {
      try {
        const command = await readJsonBody(req);
        const result = await onCommand(command);
        writeJsonResponse(res, 200, result || { ok: true });
      } catch (err) {
        writeJsonResponse(res, 400, { ok: false, error: err?.message || 'Bad request.' });
      }
      return;
    }

    writeJsonResponse(res, 404, { ok: false, error: 'Not found.' });
  }

  function start() {
    if (server) {
      return Promise.resolve({ port: boundPort, bridgeFilePath });
    }

    return new Promise((resolve, reject) => {
      server = http.createServer((req, res) => {
        handleRequest(req, res).catch((err) => {
          if (!res.headersSent) {
            writeJsonResponse(res, 500, { ok: false, error: err?.message || 'Internal error.' });
          }
        });
      });

      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        boundPort = typeof address === 'object' && address ? address.port : null;

        if (bridgeFilePath && boundPort) {
          try {
            const current = readDiscovery(bridgeFilePath);
            current.gato = {
              port: boundPort,
              pid: process.pid,
              updatedAt: new Date().toISOString()
            };
            writeDiscovery(bridgeFilePath, current);
          } catch (err) {
            console.error('Failed writing bridge discovery file:', err);
          }
        }

        pingTimer = setInterval(() => {
          for (const res of sseClients) {
            try {
              res.write(': ping\n\n');
            } catch {
              sseClients.delete(res);
            }
          }
        }, 25000);
        if (typeof pingTimer.unref === 'function') {
          pingTimer.unref();
        }

        resolve({ port: boundPort, bridgeFilePath });
      });
    });
  }

  function stop() {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    for (const res of sseClients) {
      try {
        res.end();
      } catch {
        // Ignore socket shutdown errors.
      }
    }
    sseClients.clear();

    if (bridgeFilePath) {
      try {
        const current = readDiscovery(bridgeFilePath);
        if (current.gato && current.gato.pid === process.pid) {
          delete current.gato;
          writeDiscovery(bridgeFilePath, current);
        }
      } catch {
        // Ignore cleanup failures on exit.
      }
    }

    if (!server) {
      return Promise.resolve();
    }

    const closingServer = server;
    server = null;
    boundPort = null;
    return new Promise((resolve) => {
      closingServer.close(() => resolve());
    });
  }

  return {
    broadcast,
    getPort: () => boundPort,
    start,
    stop
  };
}

module.exports = {
  createBridgeServer,
  getBridgeFilePath
};
