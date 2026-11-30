const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createBridgeServer } = require('../src/main/bridge-server');

function httpGetJson(port, urlPath) {
  return new Promise((resolve, reject) => {
    http
      .get(`http://127.0.0.1:${port}${urlPath}`, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        });
      })
      .on('error', reject);
  });
}

function httpPostJson(port, urlPath, payload) {
  return new Promise((resolve, reject) => {
    const raw = JSON.stringify(payload);
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(raw)
        }
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        });
      }
    );
    req.on('error', reject);
    req.write(raw);
    req.end();
  });
}

test('bridgeServer serves /health, /status, /command, SSE /events, and cleans discovery file on stop', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gato-bridge-'));
  const bridgeFilePath = path.join(dir, 'gato-typewriter-bridge.json');
  const receivedCommands = [];
  let currentSnapshot = { state: 'setup', theme: 'ginger', todayCount: 1 };

  const server = createBridgeServer({
    bridgeFilePath,
    getSnapshot: () => currentSnapshot,
    onCommand: async (cmd) => {
      receivedCommands.push(cmd);
      return { ok: true, echoed: cmd.type };
    }
  });

  try {
    const { port } = await server.start();
    assert.ok(Number.isInteger(port) && port > 0);

    const discovery = JSON.parse(fs.readFileSync(bridgeFilePath, 'utf8'));
    assert.equal(discovery.gato.port, port);
    assert.equal(discovery.gato.pid, process.pid);

    const health = await httpGetJson(port, '/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.equal(health.body.app, 'gato');

    const status = await httpGetJson(port, '/status');
    assert.equal(status.status, 200);
    assert.deepEqual(status.body.snapshot, currentSnapshot);

    const cmdRes = await httpPostJson(port, '/command', { type: 'set-theme', theme: 'classic' });
    assert.equal(cmdRes.status, 200);
    assert.deepEqual(cmdRes.body, { ok: true, echoed: 'set-theme' });
    assert.deepEqual(receivedCommands, [{ type: 'set-theme', theme: 'classic' }]);

    // Verify SSE initial status + broadcast event
    const events = [];
    await new Promise((resolve, reject) => {
      const req = http.get(`http://127.0.0.1:${port}/events`, (res) => {
        res.setEncoding('utf8');
        let buf = '';
        res.on('data', (chunk) => {
          buf += chunk;
          if (buf.includes('event: session-completed')) {
            req.destroy();
            events.push(buf);
            resolve();
          }
        });
        setTimeout(() => {
          server.broadcast('session-completed', { sessionId: 's1' });
        }, 40);
      });
      req.on('error', reject);
      setTimeout(() => reject(new Error('SSE timeout')), 2000);
    });
    assert.match(events[0], /event: status/);
    assert.match(events[0], /event: session-completed/);
  } finally {
    await server.stop();
    const afterStop = JSON.parse(fs.readFileSync(bridgeFilePath, 'utf8'));
    assert.equal(afterStop.gato, undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
