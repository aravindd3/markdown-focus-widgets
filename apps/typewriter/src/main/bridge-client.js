const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

function getBridgeFilePath(appDataDir) {
  return path.join(appDataDir, 'gato-typewriter-bridge.json');
}

function readGatoPort(bridgeFilePath) {
  try {
    if (!fs.existsSync(bridgeFilePath)) {
      return null;
    }
    const raw = fs.readFileSync(bridgeFilePath, 'utf8');
    const parsed = JSON.parse(raw);
    const port = parsed?.gato?.port;
    return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
  } catch {
    return null;
  }
}

function requestJson(port, method, urlPath, body = null, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const bodyText = body === null ? null : JSON.stringify(body);
    const headers = {};
    if (bodyText !== null) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
      headers['Content-Length'] = Buffer.byteLength(bodyText);
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        headers,
        timeout: timeoutMs
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          try {
            const text = Buffer.concat(chunks).toString('utf8');
            const parsed = text.trim() ? JSON.parse(text) : {};
            resolve({ statusCode: res.statusCode || 0, data: parsed });
          } catch (err) {
            reject(err);
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Bridge request timed out.'));
    });
    req.on('error', reject);

    if (bodyText !== null) {
      req.write(bodyText);
    }
    req.end();
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Connects Typewriter to a running Gato bridge server over loopback HTTP + SSE, with optional auto-launch.
 */
function createBridgeClient({
  bridgeFilePath,
  launchGato = null,
  onEvent = null,
  onConnectionChange = null,
  reconnectIntervalMs = 2000
}) {
  let sseReq = null;
  let reconnectTimer = null;
  let stopped = false;
  let connected = false;
  let latestSnapshot = null;

  function setConnected(nextConnected) {
    if (connected === nextConnected) {
      return;
    }
    connected = nextConnected;
    if (!nextConnected) {
      latestSnapshot = null;
    }
    if (typeof onConnectionChange === 'function') {
      onConnectionChange({ connected, snapshot: latestSnapshot });
    }
  }

  async function probeGato() {
    const port = readGatoPort(bridgeFilePath);
    if (!port) {
      return { alive: false, port: null };
    }
    try {
      const res = await requestJson(port, 'GET', '/health', null, 800);
      if (res.statusCode === 200 && res.data?.ok && res.data?.app === 'gato') {
        return { alive: true, port };
      }
    } catch {
      // Stale port in discovery file.
    }
    return { alive: false, port: null };
  }

  async function getStatus() {
    const probe = await probeGato();
    if (!probe.alive) {
      setConnected(false);
      return { ok: false, offline: true, snapshot: null };
    }
    try {
      const res = await requestJson(probe.port, 'GET', '/status', null, 1200);
      if (res.statusCode === 200 && res.data?.ok) {
        latestSnapshot = res.data.snapshot || null;
        return { ok: true, offline: false, snapshot: latestSnapshot };
      }
    } catch {
      // Fall through to offline response.
    }
    return { ok: false, offline: true, snapshot: null };
  }

  async function ensureRunning({ waitMs = 4500 } = {}) {
    const existing = await probeGato();
    if (existing.alive) {
      return { ok: true, port: existing.port, launched: false };
    }

    if (typeof launchGato !== 'function') {
      return { ok: false, error: 'Gato is not running.' };
    }

    const launched = await launchGato();
    if (launched === false) {
      return { ok: false, error: 'Could not launch Gato.' };
    }

    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline) {
      await sleep(150);
      const probe = await probeGato();
      if (probe.alive) {
        connectEvents().catch(() => {});
        return { ok: true, port: probe.port, launched: true };
      }
    }

    return { ok: false, error: 'Timed out waiting for Gato to start.' };
  }

  async function sendCommand(command, { autoLaunch = false } = {}) {
    let port = null;
    if (autoLaunch) {
      const ensured = await ensureRunning();
      if (!ensured.ok) {
        return ensured;
      }
      port = ensured.port;
    } else {
      const probe = await probeGato();
      if (!probe.alive) {
        return { ok: false, offline: true, error: 'Gato is not running.' };
      }
      port = probe.port;
    }

    try {
      const res = await requestJson(port, 'POST', '/command', command, 1800);
      if (!sseReq) {
        connectEvents().catch(() => {});
      }
      return res.data || { ok: res.statusCode === 200 };
    } catch (err) {
      return { ok: false, offline: true, error: err?.message || 'Bridge command failed.' };
    }
  }

  function dispatchSseFrame(rawFrame) {
    const lines = rawFrame.split(/\r?\n/);
    let eventName = 'message';
    const dataLines = [];

    for (const line of lines) {
      if (!line || line.startsWith(':')) {
        continue;
      }
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) {
      return;
    }

    try {
      const payload = JSON.parse(dataLines.join('\n'));
      if (eventName === 'status') {
        latestSnapshot = payload;
      }
      if (typeof onEvent === 'function') {
        onEvent(eventName, payload);
      }
    } catch {
      // Ignore malformed SSE JSON payload.
    }
  }

  async function connectEvents() {
    if (stopped || sseReq) {
      return;
    }
    const probe = await probeGato();
    if (!probe.alive) {
      setConnected(false);
      return;
    }

    let buffer = '';
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: probe.port,
        path: '/events',
        method: 'GET'
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          if (sseReq === req) {
            sseReq = null;
          }
          setConnected(false);
          return;
        }

        setConnected(true);
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          buffer += chunk;
          let idx = buffer.indexOf('\n\n');
          while (idx !== -1) {
            const rawFrame = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            dispatchSseFrame(rawFrame);
            idx = buffer.indexOf('\n\n');
          }
        });
        res.on('end', () => {
          if (sseReq === req) {
            sseReq = null;
          }
          setConnected(false);
        });
        res.on('error', () => {
          if (sseReq === req) {
            sseReq = null;
          }
          setConnected(false);
        });
      }
    );

    sseReq = req;
    req.on('error', () => {
      if (sseReq === req) {
        sseReq = null;
      }
      setConnected(false);
    });
    req.end();
  }

  function start() {
    stopped = false;
    connectEvents().catch(() => {});
    if (!reconnectTimer) {
      reconnectTimer = setInterval(() => {
        if (!stopped && !sseReq) {
          connectEvents().catch(() => {});
        }
      }, reconnectIntervalMs);
      if (typeof reconnectTimer.unref === 'function') {
        reconnectTimer.unref();
      }
    }
  }

  function stop() {
    stopped = true;
    if (reconnectTimer) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
    }
    if (sseReq) {
      sseReq.destroy();
      sseReq = null;
    }
    setConnected(false);
  }

  return {
    connectEvents,
    ensureRunning,
    getLatestSnapshot: () => latestSnapshot,
    getStatus,
    isConnected: () => connected,
    probeGato,
    sendCommand,
    start,
    stop
  };
}

module.exports = {
  createBridgeClient,
  getBridgeFilePath,
  readGatoPort
};
