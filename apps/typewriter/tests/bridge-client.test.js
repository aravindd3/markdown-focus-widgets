const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBridgeServer } = require('../../gato/src/main/bridge-server');
const { createBridgeClient } = require('../src/main/bridge-client');

test('bridgeClient probes, queries status, receives SSE events, and sends commands to Gato bridge', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-bridge-'));
  const bridgeFilePath = path.join(dir, 'gato-typewriter-bridge.json');
  const receivedCommands = [];
  const receivedEvents = [];

  const server = createBridgeServer({
    bridgeFilePath,
    getSnapshot: () => ({
      state: 'timer',
      mode: 'focus',
      remainingText: '19:45',
      sessionTask: 'Algorithms',
      theme: 'midnight'
    }),
    onCommand: async (cmd) => {
      receivedCommands.push(cmd);
      if (cmd.type === 'focus-task' && !cmd.replaceIfActive) {
        return { ok: false, busy: true, activeTask: 'Algorithms', remainingText: '19:45' };
      }
      return { ok: true };
    }
  });

  const client = createBridgeClient({
    bridgeFilePath,
    onEvent: (eventName, payload) => {
      receivedEvents.push({ eventName, payload });
    }
  });

  try {
    // Offline before server starts
    const offline = await client.getStatus();
    assert.equal(offline.ok, false);
    assert.equal(offline.offline, true);

    await server.start();

    const status = await client.getStatus();
    assert.equal(status.ok, true);
    assert.equal(status.snapshot.remainingText, '19:45');

    // Busy check when replaceIfActive is false
    const busyRes = await client.sendCommand({
      type: 'focus-task',
      task: 'New task',
      replaceIfActive: false
    });
    assert.equal(busyRes.ok, false);
    assert.equal(busyRes.busy, true);

    // Replace when confirmed
    const replaceRes = await client.sendCommand({
      type: 'focus-task',
      task: 'New task',
      replaceIfActive: true
    });
    assert.equal(replaceRes.ok, true);
    assert.equal(receivedCommands.length, 2);

    await client.connectEvents();
    server.broadcast('theme-changed', { theme: 'classic' });

    await new Promise((resolve) => setTimeout(resolve, 120));
    assert.ok(receivedEvents.some((e) => e.eventName === 'status'));
    assert.ok(
      receivedEvents.some((e) => e.eventName === 'theme-changed' && e.payload.theme === 'classic')
    );
  } finally {
    client.stop();
    await server.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('bridgeClient ensureRunning invokes launchGato when offline and connects once bridge appears', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-launch-'));
  const bridgeFilePath = path.join(dir, 'gato-typewriter-bridge.json');
  let launchCalls = 0;

  const server = createBridgeServer({
    bridgeFilePath,
    getSnapshot: () => ({ state: 'setup', theme: 'ginger' }),
    onCommand: async () => ({ ok: true })
  });

  const client = createBridgeClient({
    bridgeFilePath,
    launchGato: () => {
      launchCalls += 1;
      setTimeout(() => {
        server.start().catch(() => {});
      }, 100);
      return true;
    }
  });

  try {
    const res = await client.sendCommand({ type: 'focus-task', task: 'Auto launch' }, { autoLaunch: true });
    assert.equal(res.ok, true);
    assert.equal(launchCalls, 1);
  } finally {
    client.stop();
    await server.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
